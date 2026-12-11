/**
 * Falsos en memoria para probar el orquestador sin SQLite ni Supabase: un dispositivo (réplica
 * local + cola + estado) y un servidor con LWW y server_seq monótono, ambos sobre el motor puro
 * del dominio (src/domain/sync).
 */
import {
  EMPTY_REPLICA,
  applyRows,
  shouldAcknowledge,
  snapshotOf,
  syncKey,
  writeLocal,
  type Clock,
  type CivilDate,
  type DeviceId,
  type LocalSyncStore,
  type OutboxEntry,
  type PulledRow,
  type RemoteSyncPort,
  type ReplicaState,
  type StoreSnapshot,
  type SyncOutboxRepository,
  type SyncRow,
  type SyncStateRecord,
  type SyncStateRepository,
  type UtcTimestamp,
} from '@/domain';

import { RemoteError, type RemoteErrorKind } from '../errors';
import type { Timers } from '../sync-runner';

export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export class FakeClock implements Clock {
  constructor(private ms: number = Date.parse('2026-12-01T10:00:00.000Z')) {}
  now(): UtcTimestamp {
    return new Date(this.ms).toISOString() as UtcTimestamp;
  }
  today(): CivilDate {
    return this.now().slice(0, 10) as CivilDate;
  }
  advance(ms: number): void {
    this.ms += ms;
  }
}

/** Dispositivo en memoria: implementa LocalSyncStore, la cola y el estado de §12.1. */
export class MemoryDevice implements LocalSyncStore {
  replica: ReplicaState = EMPTY_REPLICA;
  readonly queue = new Map<string, OutboxEntry>();
  record: SyncStateRecord;
  applyCalls = 0;
  failApply: Error | null = null;

  constructor(
    readonly deviceId: DeviceId,
    private readonly clock: Clock,
    userId: string | null = null,
  ) {
    this.record = {
      deviceId,
      userId,
      lastServerSeq: 0,
      applyingRemote: false,
      lastSyncedAt: null,
    };
  }

  /** Escritura local: la fila y su entrada en la cola, en la misma "transacción". */
  write(row: SyncRow): void {
    this.replica = writeLocal(this.replica, row);
    this.queue.set(syncKey(row), {
      entity: row.entity,
      id: row.row.id,
      queuedAt: this.clock.now(),
    });
  }

  writeAll(rows: readonly SyncRow[]): void {
    for (const r of rows) this.write(r);
  }

  // LocalSyncStore
  async rowsFor(entries: readonly OutboxEntry[]): Promise<readonly SyncRow[]> {
    return entries
      .map((e) => this.replica.rows.get(`${e.entity}:${e.id}`))
      .filter((r): r is SyncRow => r !== undefined);
  }
  async snapshot(): Promise<StoreSnapshot> {
    return snapshotOf(this.replica);
  }
  async applyRemote(rows: readonly SyncRow[]): Promise<void> {
    if (this.failApply !== null) throw this.failApply;
    this.applyCalls += 1;
    this.replica = applyRows(this.replica, rows).state;
  }

  readonly outbox: SyncOutboxRepository = {
    peek: async (limit) => [...this.queue.values()].slice(0, limit),
    acknowledge: async (pushed) => {
      for (const p of pushed) {
        const key = syncKey(p);
        if (shouldAcknowledge(p, this.replica.rows.get(key))) this.queue.delete(key);
      }
    },
    size: async () => this.queue.size,
  };

  readonly state: SyncStateRepository = {
    get: async () => this.record,
    setLastServerSeq: async (seq, at) => {
      this.record = { ...this.record, lastServerSeq: seq, lastSyncedAt: at };
    },
    setUserId: async (userId) => {
      this.record = { ...this.record, userId };
    },
  };
}

/** Servidor en memoria con LWW por fila y server_seq global, como push_changes/pull_changes. */
export class MemoryServer {
  private replica: ReplicaState = EMPTY_REPLICA;
  private seq = 0;
  private readonly log = new Map<string, PulledRow>();

  push(rows: readonly SyncRow[]): number {
    const r = applyRows(this.replica, rows);
    this.replica = r.state;
    let max = 0;
    for (const row of r.applied) {
      this.seq += 1;
      max = this.seq;
      this.log.set(syncKey(row), { ...row, serverSeq: this.seq });
    }
    return max;
  }

  pull(since: number, limit: number): PulledRow[] {
    return [...this.log.values()]
      .filter((e) => e.serverSeq > since)
      .sort((a, b) => a.serverSeq - b.serverSeq)
      .slice(0, limit);
  }

  snapshot(): StoreSnapshot {
    return snapshotOf(this.replica);
  }

  get size(): number {
    return this.log.size;
  }
}

/** RemoteSyncPort de una sesión contra MemoryServer, con fallos inyectables. */
export class MemoryRemote implements RemoteSyncPort {
  pushCalls: number[] = [];
  pullCalls: { since: number; limit: number }[] = [];
  failure: RemoteErrorKind | null = null;
  /** Transforma lo que devuelve pull (p. ej. para simular un servidor defectuoso). */
  pullFilter: ((rows: PulledRow[]) => PulledRow[]) | null = null;
  /** Se ejecuta durante el push, antes de responder (p. ej. una escritura local concurrente). */
  duringPush: (() => void) | null = null;

  constructor(readonly server: MemoryServer) {}

  async pushChanges(rows: readonly SyncRow[]): Promise<{ readonly maxServerSeq: number }> {
    this.pushCalls.push(rows.length);
    if (this.failure !== null) throw new RemoteError(this.failure, `fake ${this.failure}`);
    const max = this.server.push(rows);
    this.duringPush?.();
    return { maxServerSeq: max };
  }

  async pullChanges(since: number, limit: number): Promise<readonly PulledRow[]> {
    this.pullCalls.push({ since, limit });
    if (this.failure !== null) throw new RemoteError(this.failure, `fake ${this.failure}`);
    const rows = this.server.pull(since, limit);
    return this.pullFilter === null ? rows : this.pullFilter(rows);
  }
}

/** Temporizadores manuales: el tiempo solo avanza con advance(). */
export class ManualTimers implements Timers {
  private now = 0;
  private nextId = 1;
  private tasks = new Map<number, { at: number; fn: () => void }>();

  set(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.now + ms, fn });
    return id;
  }

  clear(handle: unknown): void {
    this.tasks.delete(handle as number);
  }

  get pending(): number {
    return this.tasks.size;
  }

  /** Delay del próximo temporizador, o null. */
  nextDelay(): number | null {
    let min: number | null = null;
    for (const t of this.tasks.values()) min = min === null ? t.at : Math.min(min, t.at);
    return min === null ? null : min - this.now;
  }

  advance(ms: number): void {
    const target = this.now + ms;
    for (;;) {
      let due: [number, { at: number; fn: () => void }] | null = null;
      for (const e of this.tasks)
        if (e[1].at <= target && (due === null || e[1].at < due[1].at)) due = e;
      if (due === null) break;
      this.tasks.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = target;
  }
}

/** Deja correr las promesas pendientes. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}
