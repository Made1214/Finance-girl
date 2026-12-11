/**
 * Implementaciones falsas de AuthService y SyncService para desarrollar y probar las pantallas
 * sin Supabase (el Frente B entrega las reales en src/remote/). Sin red ni temporizadores.
 *
 * Reglas de la demo: cualquier correo con formato válido recibe código; el código correcto es
 * FAKE_EMAIL_CODE ("123456"); "000000" simula un código caducado. La contraseña solo existe
 * después de crearla con sesión iniciada (setPassword), igual que en el servidor (D-22).
 */
import type { Clock } from '@/domain';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type AuthAck,
  type AuthResult,
  type AuthService,
  type AuthSession,
  type SyncService,
  type SyncStatus,
} from './services';

export const FAKE_EMAIL_CODE = '123456';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export class FakeAuthService implements AuthService {
  private session: AuthSession | null;
  private readonly listeners = new Listeners();
  private readonly codesSentTo = new Set<string>();
  /** Contraseña por correo; el userId se conserva para que cada correo sea una sola cuenta. */
  private readonly passwords = new Map<string, string>();
  private readonly userIds = new Map<string, string>();
  private counter = 0;

  constructor(initial: AuthSession | null = null) {
    this.session = initial;
  }

  getSession(): AuthSession | null {
    return this.session;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.subscribe(listener);
  }

  private start(email: string | null, provider: AuthSession['provider']): AuthResult {
    let userId = email === null ? undefined : this.userIds.get(email);
    if (userId === undefined) {
      this.counter += 1;
      userId = `fake-user-${this.counter}`;
      if (email !== null) this.userIds.set(email, userId);
    }
    this.session = { userId, email, provider };
    this.listeners.emit();
    return { ok: true, session: this.session };
  }

  async sendEmailCode(email: string): Promise<AuthAck> {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return { ok: false, error: 'INVALID_EMAIL' };
    this.codesSentTo.add(e);
    return { ok: true };
  }

  async verifyEmailCode(email: string, code: string): Promise<AuthResult> {
    const e = email.trim().toLowerCase();
    if (!this.codesSentTo.has(e)) return { ok: false, error: 'INVALID_CODE' };
    if (code.trim() === '000000') return { ok: false, error: 'CODE_EXPIRED' };
    if (code.trim() !== FAKE_EMAIL_CODE) return { ok: false, error: 'INVALID_CODE' };
    return this.start(e, 'email');
  }

  async signInWithPassword(email: string, password: string): Promise<AuthResult> {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return { ok: false, error: 'INVALID_EMAIL' };
    const stored = this.passwords.get(e);
    if (stored === undefined || stored !== password)
      return { ok: false, error: 'INVALID_CREDENTIALS' };
    return this.start(e, 'email');
  }

  async setPassword(password: string): Promise<AuthAck> {
    const email = this.session?.email ?? null;
    if (email === null) return { ok: false, error: 'UNKNOWN' };
    if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH)
      return { ok: false, error: 'WEAK_PASSWORD' };
    if (this.passwords.get(email) === password) return { ok: false, error: 'SAME_PASSWORD' };
    this.passwords.set(email, password);
    return { ok: true };
  }

  async signInWithApple(): Promise<AuthResult> {
    return this.start(null, 'apple');
  }

  async signInWithGoogle(): Promise<AuthResult> {
    return this.start('demo@gmail.com', 'google');
  }

  async signOut(): Promise<void> {
    this.session = null;
    this.listeners.emit();
  }

  async deleteAccount(): Promise<AuthAck> {
    if (this.session === null) return { ok: false, error: 'UNAVAILABLE' };
    this.session = null;
    this.listeners.emit();
    return { ok: true };
  }
}

export interface FakeSyncOptions {
  readonly auth: AuthService;
  readonly clock: Clock;
  /** Cambios locales sin subir (en la demo, constante). */
  readonly pendingChanges?: () => number;
  /** Se ejecuta en cada sincronización con sesión (p. ej. restaurar datos en la demo). */
  readonly onSync?: () => Promise<void>;
}

export class FakeSyncService implements SyncService {
  private readonly listeners = new Listeners();
  private lastSyncedAt: SyncStatus['lastSyncedAt'] = null;
  private syncing = false;
  private cached: SyncStatus | null = null;

  constructor(private readonly options: FakeSyncOptions) {
    options.auth.subscribe(() => {
      if (options.auth.getSession() === null) this.lastSyncedAt = null;
      this.cached = null;
      this.listeners.emit();
    });
  }

  getStatus(): SyncStatus {
    // useSyncExternalStore exige el mismo objeto mientras no cambie el estado.
    if (this.cached !== null) return this.cached;
    const signedIn = this.options.auth.getSession() !== null;
    this.cached = {
      phase: !signedIn ? 'local-only' : this.syncing ? 'syncing' : 'idle',
      pendingChanges: this.syncing || !signedIn ? (this.options.pendingChanges?.() ?? 0) : 0,
      lastSyncedAt: this.lastSyncedAt,
      conflicts: 0,
    };
    return this.cached;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.subscribe(listener);
  }

  async syncNow(): Promise<SyncStatus> {
    if (this.options.auth.getSession() === null) return this.getStatus();
    this.syncing = true;
    this.cached = null;
    this.listeners.emit();
    try {
      await this.options.onSync?.();
      this.lastSyncedAt = this.options.clock.now();
    } finally {
      this.syncing = false;
      this.cached = null;
      this.listeners.emit();
    }
    return this.getStatus();
  }
}
