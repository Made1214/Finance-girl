/**
 * Adaptadores de src/remote a los contratos que consumen las pantallas (src/features/account):
 * - CloudAuthService: sesión síncrona, errores con los códigos de la UI y, al iniciar o cerrar
 *   sesión, avisa al motor de sincronización (§12.3, paso 4; DAT-07).
 * - CloudSyncService: traduce SyncRunner.getStatus() a SyncStatus con identidad estable (apto para
 *   useSyncExternalStore).
 * - LocalOnlyAuthService / LocalOnlySyncService: sin configuración de nube (D-21, cuenta opcional).
 */
import type { UnitOfWork, UtcTimestamp } from '@/domain';
import type {
  AuthAck,
  AuthErrorCode,
  AuthResult,
  AuthService,
  AuthSession,
  SyncService,
  SyncStatus,
} from '@/features/account/services';
import {
  AuthFailure,
  type AuthService as RemoteAuthService,
  type AuthUser,
  type SyncStatus as RunnerStatus,
} from '@/remote';

/** Lo que el adaptador necesita del SyncRunner (permite probarlo con un doble). */
export interface SyncEngine {
  getStatus(): RunnerStatus;
  subscribe(listener: (s: RunnerStatus) => void): () => void;
  start(): Promise<unknown>;
  signIn(userId: string): Promise<unknown>;
  signOut(): Promise<void>;
  syncNow(): Promise<unknown>;
  pendingCount(): Promise<number>;
}

export function toSession(user: AuthUser): AuthSession {
  const provider =
    user.provider === 'apple' || user.provider === 'google' ? user.provider : 'email';
  return { userId: user.id, email: user.email, provider };
}

export function toAuthErrorCode(e: unknown): AuthErrorCode {
  if (!(e instanceof AuthFailure)) return 'UNKNOWN';
  switch (e.code) {
    case 'invalid_email':
      return 'INVALID_EMAIL';
    case 'invalid_code':
      return 'INVALID_CODE';
    case 'invalid_credentials':
      return 'INVALID_CREDENTIALS';
    case 'weak_password':
      return 'WEAK_PASSWORD';
    case 'same_password':
      return 'SAME_PASSWORD';
    case 'rate_limited':
      return 'RATE_LIMITED';
    case 'cancelled':
      return 'CANCELLED';
    case 'not_available':
    case 'not_configured':
      return 'UNAVAILABLE';
    case 'network':
      return 'NETWORK';
    case 'not_signed_in':
    case 'unknown':
      return 'UNKNOWN';
  }
}

class Listeners {
  private readonly set = new Set<() => void>();
  subscribe(l: () => void): () => void {
    this.set.add(l);
    return () => this.set.delete(l);
  }
  emit(): void {
    for (const l of this.set) l();
  }
}

export class CloudAuthService implements AuthService {
  private session: AuthSession | null = null;
  private readonly listeners = new Listeners();
  private unsubscribeRemote: (() => void) | null = null;

  constructor(
    private readonly remote: RemoteAuthService,
    private readonly engine: SyncEngine,
    /** userId que el estado local (sync_state) tiene vinculado, o null. */
    private readonly linkedUserId: () => Promise<string | null>,
  ) {}

  /**
   * Restaura la sesión guardada (CA-DAT-05-5) y arranca el motor. Si la sesión es de otra cuenta
   * que la vinculada en la base (o la base se desvinculó con un borrado total), se trata como un
   * inicio de sesión nuevo: primero se suben los datos locales y luego se descarga todo.
   */
  async restore(): Promise<void> {
    let user: AuthUser | null = null;
    try {
      user = await this.remote.currentUser();
    } catch {
      user = null;
    }
    this.session = user === null ? null : toSession(user);
    this.unsubscribeRemote = this.remote.onAuthStateChange((u) => this.onRemoteChange(u));
    if (user === null) {
      if ((await this.linkedUserId()) !== null) await this.engine.signOut();
      await this.engine.start();
      return;
    }
    if ((await this.linkedUserId()) === user.id) void this.engine.start();
    else void this.engine.signIn(user.id);
  }

  dispose(): void {
    this.unsubscribeRemote?.();
    this.unsubscribeRemote = null;
  }

  /** Sesión caducada o revocada en el servidor: vuelve a modo local sin tocar los datos. */
  private onRemoteChange(user: AuthUser | null): void {
    if (user === null && this.session !== null) {
      this.session = null;
      void this.engine.signOut();
      this.listeners.emit();
    }
  }

  getSession(): AuthSession | null {
    return this.session;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.subscribe(listener);
  }

  private async signedIn(work: () => Promise<AuthUser>): Promise<AuthResult> {
    try {
      const user = await work();
      this.session = toSession(user);
      this.listeners.emit();
      void this.engine.signIn(user.id);
      return { ok: true, session: this.session };
    } catch (e) {
      return { ok: false, error: toAuthErrorCode(e) };
    }
  }

  async sendEmailCode(email: string): Promise<AuthAck> {
    try {
      await this.remote.sendEmailCode(email);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: toAuthErrorCode(e) };
    }
  }

  verifyEmailCode(email: string, code: string): Promise<AuthResult> {
    return this.signedIn(() => this.remote.verifyEmailCode(email, code));
  }

  signInWithPassword(email: string, password: string): Promise<AuthResult> {
    return this.signedIn(() => this.remote.signInWithPassword(email, password));
  }

  async setPassword(password: string): Promise<AuthAck> {
    try {
      await this.remote.setPassword(password);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: toAuthErrorCode(e) };
    }
  }

  signInWithApple(): Promise<AuthResult> {
    return this.signedIn(() => this.remote.signInWithApple());
  }

  signInWithGoogle(): Promise<AuthResult> {
    return this.signedIn(() => this.remote.signInWithGoogle());
  }

  async signOut(): Promise<void> {
    await this.remote.signOut();
    await this.engine.signOut();
    this.session = null;
    this.listeners.emit();
  }

  async deleteAccount(): Promise<AuthAck> {
    try {
      await this.remote.deleteAccount();
    } catch (e) {
      return { ok: false, error: toAuthErrorCode(e) };
    }
    await this.engine.signOut();
    this.session = null;
    this.listeners.emit();
    return { ok: true };
  }
}

export class CloudSyncService implements SyncService {
  private status: SyncStatus;
  private lastSyncedAt: UtcTimestamp | null;
  private conflicts = 0;
  private readonly listeners = new Listeners();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly engine: SyncEngine,
    initialLastSyncedAt: UtcTimestamp | null,
  ) {
    this.lastSyncedAt = initialLastSyncedAt;
    this.status = this.map(engine.getStatus());
    this.unsubscribe = engine.subscribe((s) => this.update(s));
  }

  dispose(): void {
    this.unsubscribe();
  }

  private map(s: RunnerStatus): SyncStatus {
    const base = { lastSyncedAt: this.lastSyncedAt, conflicts: this.conflicts };
    switch (s.kind) {
      case 'disabled':
        return { ...base, phase: 'local-only', pendingChanges: 0 };
      case 'idle':
        this.lastSyncedAt = s.lastSyncedAt;
        this.conflicts = s.issues;
        return {
          phase: 'idle',
          pendingChanges: 0,
          lastSyncedAt: s.lastSyncedAt,
          conflicts: s.issues,
        };
      case 'pending':
        return { ...base, phase: 'idle', pendingChanges: s.count };
      case 'syncing':
        return { ...base, phase: 'syncing', pendingChanges: s.pending };
      case 'offline':
        return { ...base, phase: 'offline', pendingChanges: s.pending };
      case 'error':
        return { ...base, phase: 'error', pendingChanges: s.pending };
    }
  }

  private update(s: RunnerStatus): void {
    const next = this.map(s);
    const prev = this.status;
    if (
      prev.phase === next.phase &&
      prev.pendingChanges === next.pendingChanges &&
      prev.lastSyncedAt === next.lastSyncedAt &&
      prev.conflicts === next.conflicts
    )
      return;
    this.status = next;
    this.listeners.emit();
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.subscribe(listener);
  }

  async syncNow(): Promise<SyncStatus> {
    await this.engine.syncNow();
    return this.status;
  }
}

const LOCAL_ONLY: SyncStatus = {
  phase: 'local-only',
  pendingChanges: 0,
  lastSyncedAt: null,
  conflicts: 0,
};

/** Sin configuración de nube: no hay inicio de sesión posible y todo queda en el teléfono. */
export class LocalOnlyAuthService implements AuthService {
  getSession(): AuthSession | null {
    return null;
  }
  subscribe(): () => void {
    return () => undefined;
  }
  async sendEmailCode(): Promise<AuthAck> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async verifyEmailCode(): Promise<AuthResult> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async signInWithPassword(): Promise<AuthResult> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async setPassword(): Promise<AuthAck> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async signInWithApple(): Promise<AuthResult> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async signInWithGoogle(): Promise<AuthResult> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
  async signOut(): Promise<void> {}
  async deleteAccount(): Promise<AuthAck> {
    return { ok: false, error: 'UNAVAILABLE' };
  }
}

export class LocalOnlySyncService implements SyncService {
  getStatus(): SyncStatus {
    return LOCAL_ONLY;
  }
  subscribe(): () => void {
    return () => undefined;
  }
  async syncNow(): Promise<SyncStatus> {
    return LOCAL_ONLY;
  }
}

/** Tras cada escritura confirmada, programa la subida (debounce de 5 s del motor). */
export function notifyingUnitOfWork(inner: UnitOfWork, onWrite: () => void): UnitOfWork {
  return {
    run: async (work) => {
      const result = await inner.run(work);
      onWrite();
      return result;
    },
  };
}
