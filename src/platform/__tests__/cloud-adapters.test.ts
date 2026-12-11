import {
  AuthFailure,
  type AuthService as RemoteAuthService,
  type AuthUser,
  type SyncStatus as RunnerStatus,
} from '@/remote';
import type { UtcTimestamp } from '@/domain';

import {
  CloudAuthService,
  CloudSyncService,
  LocalOnlyAuthService,
  LocalOnlySyncService,
  notifyingUnitOfWork,
  toAuthErrorCode,
  toSession,
  type SyncEngine,
} from '../cloud-adapters';

const T = (s: string) => s as UtcTimestamp;
const ANA: AuthUser = { id: 'user-ana', email: 'ana@example.com', provider: 'email' };

class FakeEngine implements SyncEngine {
  status: RunnerStatus = { kind: 'disabled' };
  readonly calls: string[] = [];
  private readonly listeners = new Set<(s: RunnerStatus) => void>();
  getStatus = (): RunnerStatus => this.status;
  subscribe(l: (s: RunnerStatus) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  emit(s: RunnerStatus): void {
    this.status = s;
    for (const l of this.listeners) l(s);
  }
  async start(): Promise<null> {
    this.calls.push('start');
    return null;
  }
  async signIn(userId: string): Promise<null> {
    this.calls.push(`signIn:${userId}`);
    return null;
  }
  async signOut(): Promise<void> {
    this.calls.push('signOut');
  }
  async syncNow(): Promise<null> {
    this.calls.push('syncNow');
    this.emit({ kind: 'idle', lastSyncedAt: T('2026-12-10T10:00:00.000Z'), issues: 0 });
    return null;
  }
  async pendingCount(): Promise<number> {
    return 0;
  }
}

class FakeRemoteAuth implements RemoteAuthService {
  user: AuthUser | null = null;
  failWith: AuthFailure | null = null;
  private listener: ((u: AuthUser | null) => void) | null = null;
  private check(): void {
    if (this.failWith !== null) throw this.failWith;
  }
  async currentUser() {
    return this.user;
  }
  async sendEmailCode() {
    this.check();
  }
  async verifyEmailCode() {
    this.check();
    this.user = ANA;
    return ANA;
  }
  passwordSetTo: string | null = null;
  async signInWithPassword() {
    this.check();
    this.user = ANA;
    return ANA;
  }
  async setPassword(password: string) {
    this.check();
    this.passwordSetTo = password;
  }
  async isAppleAvailable() {
    return true;
  }
  async signInWithApple() {
    this.check();
    this.user = { id: 'user-apple', email: null, provider: 'apple' };
    return this.user;
  }
  async isGoogleAvailable() {
    return false;
  }
  async signInWithGoogle(): Promise<AuthUser> {
    throw new AuthFailure('not_configured');
  }
  async signOut() {
    this.check();
    this.user = null;
  }
  async deleteAccount() {
    this.check();
    this.user = null;
  }
  onAuthStateChange(l: (u: AuthUser | null) => void) {
    this.listener = l;
    return () => {
      this.listener = null;
    };
  }
  fire(u: AuthUser | null): void {
    this.listener?.(u);
  }
}

function setup(opts: { user?: AuthUser | null; linked?: string | null } = {}) {
  const remote = new FakeRemoteAuth();
  remote.user = opts.user ?? null;
  const engine = new FakeEngine();
  let linked = opts.linked ?? null;
  const auth = new CloudAuthService(remote, engine, async () => linked);
  return { remote, engine, auth, setLinked: (v: string | null) => (linked = v) };
}

describe('CloudAuthService', () => {
  it('sin sesión guardada arranca en modo local', async () => {
    const { auth, engine } = setup();
    await auth.restore();
    expect(auth.getSession()).toBeNull();
    expect(engine.calls).toEqual(['start']);
  });

  it('restaura la sesión de la misma cuenta y arranca el motor (CA-DAT-05-5)', async () => {
    const { auth, engine } = setup({ user: ANA, linked: ANA.id });
    await auth.restore();
    expect(auth.getSession()).toEqual({ userId: ANA.id, email: ANA.email, provider: 'email' });
    expect(engine.calls).toEqual(['start']);
  });

  it('sesión guardada sin vínculo local (p. ej. tras un borrado): se trata como inicio de sesión', async () => {
    const { auth, engine } = setup({ user: ANA, linked: null });
    await auth.restore();
    expect(engine.calls).toEqual([`signIn:${ANA.id}`]);
  });

  it('vínculo local sin sesión (caducó): desvincula y queda en local', async () => {
    const { auth, engine } = setup({ user: null, linked: ANA.id });
    await auth.restore();
    expect(engine.calls).toEqual(['signOut', 'start']);
  });

  it('iniciar sesión con código avisa a las pantallas y al motor', async () => {
    const { auth, engine } = setup();
    await auth.restore();
    const seen: (string | null)[] = [];
    auth.subscribe(() => seen.push(auth.getSession()?.userId ?? null));
    expect(await auth.sendEmailCode('ana@example.com')).toEqual({ ok: true });
    const r = await auth.verifyEmailCode('ana@example.com', '123456');
    expect(r).toEqual({ ok: true, session: toSession(ANA) });
    expect(seen).toEqual([ANA.id]);
    expect(engine.calls).toContain(`signIn:${ANA.id}`);
  });

  it('iniciar sesión con contraseña también vincula el motor (D-22)', async () => {
    const { auth, engine } = setup();
    await auth.restore();
    const r = await auth.signInWithPassword('ana@example.com', 'una clave larga');
    expect(r).toEqual({ ok: true, session: toSession(ANA) });
    expect(engine.calls).toContain(`signIn:${ANA.id}`);
  });

  it('contraseña: errores propios y crear o cambiar (CA-DAT-05-7, CA-DAT-05-8)', async () => {
    const { auth, remote } = setup();
    remote.failWith = new AuthFailure('invalid_credentials');
    expect(await auth.signInWithPassword('a@b.co', 'incorrecta')).toEqual({
      ok: false,
      error: 'INVALID_CREDENTIALS',
    });
    expect(auth.getSession()).toBeNull();
    remote.failWith = new AuthFailure('weak_password');
    expect(await auth.setPassword('corta')).toEqual({ ok: false, error: 'WEAK_PASSWORD' });
    remote.failWith = new AuthFailure('same_password');
    expect(await auth.setPassword('la de siempre')).toEqual({ ok: false, error: 'SAME_PASSWORD' });
    remote.failWith = null;
    expect(await auth.setPassword('una clave nueva')).toEqual({ ok: true });
    expect(remote.passwordSetTo).toBe('una clave nueva');
  });

  it('errores remotos con los códigos de la UI', async () => {
    const { auth, remote } = setup();
    remote.failWith = new AuthFailure('invalid_code');
    expect(await auth.verifyEmailCode('a@b.co', '000000')).toEqual({
      ok: false,
      error: 'INVALID_CODE',
    });
    remote.failWith = new AuthFailure('rate_limited');
    expect(await auth.sendEmailCode('a@b.co')).toEqual({ ok: false, error: 'RATE_LIMITED' });
    remote.failWith = null;
    expect(await auth.signInWithGoogle()).toEqual({ ok: false, error: 'UNAVAILABLE' });
    expect(auth.getSession()).toBeNull();
  });

  it('cerrar sesión: primero el servidor, después el motor; si falla, la sesión sigue', async () => {
    const { auth, remote, engine } = setup({ user: ANA, linked: ANA.id });
    await auth.restore();
    remote.failWith = new AuthFailure('network');
    await expect(auth.signOut()).rejects.toThrow();
    expect(auth.getSession()).not.toBeNull();
    expect(engine.calls).not.toContain('signOut');
    remote.failWith = null;
    await auth.signOut();
    expect(auth.getSession()).toBeNull();
    expect(engine.calls).toContain('signOut');
  });

  it('eliminar la cuenta cierra la sesión y desvincula el motor (CA-DAT-07-3)', async () => {
    const { auth, remote, engine } = setup({ user: ANA, linked: ANA.id });
    await auth.restore();
    remote.failWith = new AuthFailure('network');
    expect(await auth.deleteAccount()).toEqual({ ok: false, error: 'NETWORK' });
    remote.failWith = null;
    expect(await auth.deleteAccount()).toEqual({ ok: true });
    expect(auth.getSession()).toBeNull();
    expect(engine.calls.filter((c) => c === 'signOut')).toHaveLength(1);
  });

  it('sesión revocada en el servidor: vuelve a modo local', async () => {
    const { auth, remote, engine } = setup({ user: ANA, linked: ANA.id });
    await auth.restore();
    remote.fire(null);
    expect(auth.getSession()).toBeNull();
    expect(engine.calls).toContain('signOut');
  });
});

describe('CloudSyncService', () => {
  it('traduce los estados del motor y mantiene la identidad si nada cambia', () => {
    const engine = new FakeEngine();
    const sync = new CloudSyncService(engine, T('2026-12-01T00:00:00.000Z'));
    expect(sync.getStatus()).toEqual({
      phase: 'local-only',
      pendingChanges: 0,
      lastSyncedAt: T('2026-12-01T00:00:00.000Z'),
      conflicts: 0,
    });
    let notified = 0;
    sync.subscribe(() => notified++);
    engine.emit({ kind: 'pending', count: 3 });
    expect(sync.getStatus()).toMatchObject({ phase: 'idle', pendingChanges: 3 });
    const same = sync.getStatus();
    engine.emit({ kind: 'pending', count: 3 });
    expect(sync.getStatus()).toBe(same);
    engine.emit({ kind: 'syncing', pending: 3 });
    expect(sync.getStatus().phase).toBe('syncing');
    engine.emit({ kind: 'offline', pending: 3 });
    expect(sync.getStatus()).toMatchObject({ phase: 'offline', pendingChanges: 3 });
    engine.emit({ kind: 'error', error: 'server', message: 'x', pending: 1 });
    expect(sync.getStatus().phase).toBe('error');
    engine.emit({ kind: 'idle', lastSyncedAt: T('2026-12-10T10:00:00.000Z'), issues: 2 });
    expect(sync.getStatus()).toEqual({
      phase: 'idle',
      pendingChanges: 0,
      lastSyncedAt: T('2026-12-10T10:00:00.000Z'),
      conflicts: 2,
    });
    // La última sincronización y los conflictos se conservan en los estados siguientes.
    engine.emit({ kind: 'offline', pending: 1 });
    expect(sync.getStatus()).toMatchObject({
      lastSyncedAt: T('2026-12-10T10:00:00.000Z'),
      conflicts: 2,
    });
    expect(notified).toBe(6);
  });

  it('syncNow espera al motor y devuelve el estado resultante', async () => {
    const engine = new FakeEngine();
    const sync = new CloudSyncService(engine, null);
    const s = await sync.syncNow();
    expect(engine.calls).toEqual(['syncNow']);
    expect(s.phase).toBe('idle');
  });
});

describe('modo solo local', () => {
  it('no permite iniciar sesión y el estado es local-only', async () => {
    const auth = new LocalOnlyAuthService();
    expect(auth.getSession()).toBeNull();
    expect(await auth.sendEmailCode()).toEqual({ ok: false, error: 'UNAVAILABLE' });
    expect(await auth.signInWithApple()).toEqual({ ok: false, error: 'UNAVAILABLE' });
    expect(await auth.signInWithPassword()).toEqual({ ok: false, error: 'UNAVAILABLE' });
    expect(await auth.setPassword()).toEqual({ ok: false, error: 'UNAVAILABLE' });
    const sync = new LocalOnlySyncService();
    expect((await sync.syncNow()).phase).toBe('local-only');
  });
});

describe('notifyingUnitOfWork', () => {
  it('avisa solo tras una escritura confirmada', async () => {
    let writes = 0;
    const uow = notifyingUnitOfWork({ run: (work) => work({} as never) }, () => writes++);
    expect(await uow.run(async () => 7)).toBe(7);
    await expect(
      uow.run(async () => {
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(writes).toBe(1);
  });
});

describe('toAuthErrorCode', () => {
  it('cualquier error desconocido es UNKNOWN', () => {
    expect(toAuthErrorCode(new Error('x'))).toBe('UNKNOWN');
    expect(toAuthErrorCode(new AuthFailure('not_available'))).toBe('UNAVAILABLE');
    expect(toAuthErrorCode(new AuthFailure('cancelled'))).toBe('CANCELLED');
  });
});
