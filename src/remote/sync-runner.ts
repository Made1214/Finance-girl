/**
 * Orquestador de sincronización (DATA-MODEL §12.3, ADR 0002). Sin React ni Supabase: recibe los
 * puertos del dominio (LocalSyncStore, cola, estado, RemoteSyncPort), un reloj y temporizadores.
 *
 * - Push de la cola en lotes de 500 y después pull en lotes desde el cursor `last_server_seq`.
 * - Disparadores: arranque, primer plano, 5 s después de la última escritura (debounce),
 *   "Sincronizar ahora" e inicio de sesión. Una sola ejecución a la vez: lo que llega durante una
 *   sincronización provoca otra vuelta al terminar.
 * - Nunca lanza ni bloquea a quien lo llama: los fallos quedan en el estado observable y los de red
 *   o servidor se reintentan solos con espera creciente (CA-DAT-06-3).
 * - Tras aplicar cambios remotos ejecuta validateStore y publica las violaciones (§12.4).
 */
import {
  validateStore,
  type Clock,
  type LocalSyncStore,
  type PulledRow,
  type RemoteSyncPort,
  type StoreViolation,
  type SyncOutboxRepository,
  type SyncRow,
  type SyncStateRecord,
  type SyncStateRepository,
  type UtcTimestamp,
} from '@/domain';

import { RemoteError, type RemoteErrorKind } from './errors';

export type SyncStatus =
  /** Modo solo local: sin configuración de nube, sin sesión o detenido. */
  | { readonly kind: 'disabled' }
  | {
      readonly kind: 'idle';
      readonly lastSyncedAt: UtcTimestamp | null;
      /** Violaciones de invariantes tras la última fusión ("Revisar conflictos (n)"). */
      readonly issues: number;
    }
  | { readonly kind: 'syncing'; readonly pending: number }
  /** Hay cambios locales esperando a subir (debounce en curso). */
  | { readonly kind: 'pending'; readonly count: number }
  /** Sin conexión: los cambios esperan y se reintenta solo. */
  | { readonly kind: 'offline'; readonly pending: number }
  | {
      readonly kind: 'error';
      readonly error: RemoteErrorKind | 'local';
      readonly message: string;
      readonly pending: number;
    };

export type SyncTrigger = 'startup' | 'foreground' | 'local-write' | 'manual' | 'sign-in' | 'retry';

export interface SyncReport {
  readonly trigger: SyncTrigger;
  readonly pushed: number;
  readonly pulled: number;
  /** true si se descargó todo desde 0 (inicio de sesión o más de 85 días sin sincronizar). */
  readonly fullPull: boolean;
  readonly issues: readonly StoreViolation[];
  readonly lastServerSeq: number;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const defaultTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface SyncRunnerOptions {
  readonly local: LocalSyncStore;
  readonly outbox: SyncOutboxRepository;
  readonly state: SyncStateRepository;
  readonly remote: RemoteSyncPort;
  readonly clock: Clock;
  readonly timers?: Timers;
  /** Lote de push y de pull (§12.3): 500. */
  readonly batchSize?: number;
  /** Espera tras la última escritura local: 5000 ms. */
  readonly debounceMs?: number;
  /** Esperas entre reintentos automáticos; el último se repite. */
  readonly retryDelaysMs?: readonly number[];
  /**
   * Días sin sincronizar a partir de los cuales se hace un pull completo. El servidor purga los
   * tombstones a los 90 días (§12.3, paso 6); 85 deja margen para relojes desajustados.
   */
  readonly fullPullAfterDays?: number;
  /** Tras cada sincronización correcta (p. ej. invalidar las consultas de TanStack Query). */
  readonly onSynced?: (report: SyncReport) => void | Promise<void>;
}

export const SYNC_BATCH_SIZE = 500;
export const SYNC_DEBOUNCE_MS = 5000;
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 30_000, 60_000, 300_000];
const DAY_MS = 86_400_000;

function stripSeq(r: PulledRow): SyncRow {
  return { entity: r.entity, row: r.row, deviceId: r.deviceId } as SyncRow;
}

export class SyncRunner {
  private status: SyncStatus = { kind: 'disabled' };
  private readonly listeners = new Set<(s: SyncStatus) => void>();
  private readonly timers: Timers;
  private readonly batchSize: number;
  private readonly debounceMs: number;
  private readonly retryDelays: readonly number[];
  private readonly fullPullAfterMs: number;

  private enabled = false;
  private inFlight: Promise<SyncReport | null> | null = null;
  private rerun: SyncTrigger | null = null;
  private debounceHandle: unknown = null;
  private retryHandle: unknown = null;
  private retryAttempt = 0;
  private lastIssues: readonly StoreViolation[] = [];
  private issuesKnown = false;

  constructor(private readonly opts: SyncRunnerOptions) {
    this.timers = opts.timers ?? defaultTimers;
    this.batchSize = opts.batchSize ?? SYNC_BATCH_SIZE;
    this.debounceMs = opts.debounceMs ?? SYNC_DEBOUNCE_MS;
    this.retryDelays = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.fullPullAfterMs = (opts.fullPullAfterDays ?? 85) * DAY_MS;
  }

  // --- Estado observable (compatible con useSyncExternalStore) --------------------------------

  getStatus = (): SyncStatus => this.status;

  subscribe = (listener: (s: SyncStatus) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Violaciones de la última fusión, para "Revisar conflictos". */
  getIssues(): readonly StoreViolation[] {
    return this.lastIssues;
  }

  private setStatus(s: SyncStatus): void {
    this.status = s;
    for (const l of [...this.listeners]) l(s);
  }

  // --- Ciclo de vida ---------------------------------------------------------------------------

  /** Al abrir la app: si hay sesión, sincroniza. */
  async start(): Promise<SyncReport | null> {
    const st = await this.opts.state.get();
    this.enabled = st.userId !== null;
    if (!this.enabled) {
      this.setStatus({ kind: 'disabled' });
      return null;
    }
    return this.request('startup');
  }

  /**
   * Tras iniciar sesión (§12.3, paso 4). Si la cuenta es otra que la última del dispositivo, el
   * cursor vuelve a 0: primero se suben las filas locales y después se descarga todo.
   */
  async signIn(userId: string): Promise<SyncReport | null> {
    const st = await this.opts.state.get();
    if (st.userId !== userId) {
      await this.opts.state.setUserId(userId);
      if (st.lastServerSeq !== 0) await this.opts.state.setLastServerSeq(0, this.opts.clock.now());
    }
    this.enabled = true;
    return this.request('sign-in');
  }

  /** Al cerrar sesión o eliminar la cuenta: vuelve al modo local. No toca los datos locales. */
  async signOut(): Promise<void> {
    this.stop();
    await this.opts.state.setUserId(null);
  }

  /** Detiene temporizadores y reintentos (p. ej. al desmontar). */
  stop(): void {
    this.enabled = false;
    this.clearDebounce();
    this.clearRetry();
    this.setStatus({ kind: 'disabled' });
  }

  // --- Disparadores ----------------------------------------------------------------------------

  /** Al volver a primer plano. */
  onForeground(): Promise<SyncReport | null> {
    return this.request('foreground');
  }

  /** "Sincronizar ahora". */
  syncNow(): Promise<SyncReport | null> {
    return this.request('manual');
  }

  /** Después de cada escritura local: sincroniza 5 s después de la última. */
  notifyLocalWrite(): void {
    if (!this.enabled) return;
    this.clearDebounce();
    this.debounceHandle = this.timers.set(() => {
      this.debounceHandle = null;
      void this.request('local-write');
    }, this.debounceMs);
    void this.refreshPending();
  }

  /** Espera a que termine la sincronización en curso, si la hay (p. ej. antes de cerrar sesión). */
  async whenIdle(): Promise<void> {
    while (this.inFlight !== null) await this.inFlight;
  }

  /** Número de cambios sin subir (TX-20 "Tienes N cambios sin subir"). */
  pendingCount(): Promise<number> {
    return this.opts.outbox.size();
  }

  private async refreshPending(): Promise<void> {
    if (this.inFlight !== null) return;
    const n = await this.opts.outbox.size().catch(() => null);
    if (n === null || !this.enabled || this.inFlight !== null) return;
    const s = this.status;
    if (s.kind === 'offline') this.setStatus({ ...s, pending: n });
    else if (s.kind === 'error') this.setStatus({ ...s, pending: n });
    else if (n > 0) this.setStatus({ kind: 'pending', count: n });
  }

  private clearDebounce(): void {
    if (this.debounceHandle !== null) this.timers.clear(this.debounceHandle);
    this.debounceHandle = null;
  }

  private clearRetry(): void {
    if (this.retryHandle !== null) this.timers.clear(this.retryHandle);
    this.retryHandle = null;
  }

  private scheduleRetry(): void {
    this.clearRetry();
    const i = Math.min(this.retryAttempt, this.retryDelays.length - 1);
    const delay = this.retryDelays[i];
    if (delay === undefined) return;
    this.retryAttempt += 1;
    this.retryHandle = this.timers.set(() => {
      this.retryHandle = null;
      void this.request('retry');
    }, delay);
  }

  /** Una sola ejecución a la vez; lo que llega mientras tanto se junta en una vuelta más. */
  private request(trigger: SyncTrigger): Promise<SyncReport | null> {
    if (!this.enabled) return Promise.resolve(null);
    if (trigger !== 'local-write') this.clearDebounce();
    if (this.inFlight !== null) {
      this.rerun = trigger;
      return this.inFlight;
    }
    const run = async (): Promise<SyncReport | null> => {
      let t: SyncTrigger | null = trigger;
      let report: SyncReport | null = null;
      while (t !== null && this.enabled) {
        this.rerun = null;
        report = await this.runOnce(t);
        t = report === null ? null : this.rerun;
      }
      return report;
    };
    this.inFlight = run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  // --- Una sincronización ----------------------------------------------------------------------

  private async runOnce(trigger: SyncTrigger): Promise<SyncReport | null> {
    this.clearRetry();
    let pending = 0;
    try {
      pending = await this.opts.outbox.size();
      this.setStatus({ kind: 'syncing', pending });
      const st = await this.opts.state.get();
      if (st.userId === null) {
        this.enabled = false;
        this.setStatus({ kind: 'disabled' });
        return null;
      }
      const pushed = await this.pushAll();
      const { pulled, fullPull, lastServerSeq } = await this.pullAll(st);
      if (pulled > 0 || !this.issuesKnown) {
        this.lastIssues = validateStore(await this.opts.local.snapshot());
        this.issuesKnown = true;
      }
      const report: SyncReport = {
        trigger,
        pushed,
        pulled,
        fullPull,
        issues: this.lastIssues,
        lastServerSeq,
      };
      this.retryAttempt = 0;
      const after = await this.opts.state.get();
      const left = await this.opts.outbox.size();
      if (!this.enabled) return report;
      this.setStatus(
        left > 0
          ? { kind: 'pending', count: left }
          : { kind: 'idle', lastSyncedAt: after.lastSyncedAt, issues: this.lastIssues.length },
      );
      await this.opts.onSynced?.(report);
      return report;
    } catch (e) {
      pending = await this.opts.outbox.size().catch(() => pending);
      if (!this.enabled) return null;
      if (!(e instanceof RemoteError)) {
        // Fallo local (SQLite, validateStore…): no se reintenta solo.
        const message = e instanceof Error ? e.message : String(e);
        this.setStatus({ kind: 'error', error: 'local', message, pending });
        return null;
      }
      if (e.kind === 'network') {
        this.setStatus({ kind: 'offline', pending });
        this.scheduleRetry();
      } else {
        this.setStatus({ kind: 'error', error: e.kind, message: e.message, pending });
        if (e.kind === 'server') this.scheduleRetry();
      }
      return null;
    }
  }

  /** §12.3 paso 1: la cola en lotes; se borra de la cola lo que no cambió durante el envío. */
  private async pushAll(): Promise<number> {
    const { outbox, local, remote } = this.opts;
    const initial = await outbox.size();
    // Cota de vueltas: lo que se escriba durante el push se sube en la siguiente sincronización.
    const maxRounds = Math.ceil(initial / this.batchSize) + 1;
    let pushed = 0;
    for (let round = 0; round < maxRounds; round++) {
      const entries = await outbox.peek(this.batchSize);
      if (entries.length === 0) break;
      const rows = await local.rowsFor(entries);
      if (rows.length > 0) await remote.pushChanges(rows);
      await outbox.acknowledge(rows);
      pushed += rows.length;
      if (entries.length < this.batchSize) break;
    }
    return pushed;
  }

  /** §12.3 paso 2: pull en lotes desde el cursor; el cursor avanza tras aplicar cada lote. */
  private async pullAll(
    st: SyncStateRecord,
  ): Promise<{ pulled: number; fullPull: boolean; lastServerSeq: number }> {
    const { local, remote, state, clock } = this.opts;
    const now = clock.now();
    const stale =
      st.lastSyncedAt !== null &&
      Date.parse(now) - Date.parse(st.lastSyncedAt) > this.fullPullAfterMs;
    let since = stale ? 0 : st.lastServerSeq;
    const fullPull = since === 0;
    let pulled = 0;
    for (;;) {
      const batch = await remote.pullChanges(since, this.batchSize);
      if (batch.length === 0) break;
      let last = since;
      for (const r of batch) {
        if (r.serverSeq <= last)
          throw new RemoteError('server', `Non-increasing server_seq ${r.serverSeq} after ${last}`);
        last = r.serverSeq;
      }
      await local.applyRemote(batch.map(stripSeq));
      since = last;
      pulled += batch.length;
      await state.setLastServerSeq(since, clock.now());
      if (batch.length < this.batchSize) break;
    }
    if (pulled === 0) await state.setLastServerSeq(since, now);
    return { pulled, fullPull, lastServerSeq: since };
  }
}
