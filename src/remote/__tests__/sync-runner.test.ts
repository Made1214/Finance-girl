/// <reference types="jest" />
/** Orquestador de sincronización (§12.3, ADR 0002) con dispositivos y servidor en memoria. */
import {
  balanceOf,
  combinedBalanceByCurrency,
  makeDomainContext,
  periodSummary,
  syncRowsOf,
  validateStore,
  type DeviceId,
  type Movement,
  type StoreSnapshot,
  type SyncRow,
  type UtcTimestamp,
} from '@/domain';

import { d, NOV, World, XXX } from '../../domain/__tests__/builders';
import { SyncRunner, type SyncStatus } from '../sync-runner';
import {
  FakeClock,
  ManualTimers,
  MemoryDevice,
  MemoryRemote,
  MemoryServer,
  flush,
  uuid,
} from './fakes';

const USER = uuid(0x1001);
const DEV_A = uuid(0xa) as DeviceId;
const DEV_B = uuid(0xb) as DeviceId;

function ej01() {
  const w = new World();
  const principal = w.account('Principal', { opening: 100000 });
  const ahorros = w.account('Ahorros');
  w.income(principal, 50000, '2026-11-03', { category: 'Sueldo' });
  w.expense(principal, 12000, '2026-11-05', { category: 'Comida' });
  const m3 = w.transfer(principal, ahorros, 20000, '2026-11-10');
  const snapshot: StoreSnapshot = {
    institutions: [],
    accounts: w.accounts,
    categories: w.categories,
    merchants: w.merchants,
    movements: w.movements,
  };
  return { snapshot, m3 };
}

/** Saldos de EJ-01 en B (EJ-S3, CA-DAT-06-1). */
function expectEj01Balances(s: StoreSnapshot): void {
  const [principal, ahorros] = ['Principal', 'Ahorros'].map((n) =>
    s.accounts.find((a) => a.name === n)!,
  );
  expect(balanceOf(principal!, s.movements, d('2026-11-30')).amountMinor).toBe(118000);
  expect(balanceOf(ahorros!, s.movements, d('2026-11-30')).amountMinor).toBe(20000);
  expect(combinedBalanceByCurrency(s.accounts, s.movements, d('2026-11-30'))).toEqual([
    { currency: XXX, amountMinor: 138000, archivedAmountMinor: 0 },
  ]);
  expect(periodSummary(s.movements, NOV, makeDomainContext(s))[0]?.netFlow).toBe(38000);
}

function setup(opts: { batchSize?: number } = {}) {
  const clock = new FakeClock();
  const timers = new ManualTimers();
  const server = new MemoryServer();
  const make = (deviceId: DeviceId, userId: string | null = USER) => {
    const device = new MemoryDevice(deviceId, clock, userId);
    const remote = new MemoryRemote(server);
    const statuses: SyncStatus[] = [];
    const synced: number[] = [];
    const runner = new SyncRunner({
      local: device,
      outbox: device.outbox,
      state: device.state,
      remote,
      clock,
      timers,
      batchSize: opts.batchSize,
      onSynced: (r) => {
        synced.push(r.pulled);
      },
    });
    runner.subscribe((s) => statuses.push(s));
    return { device, remote, runner, statuses, synced };
  };
  return { clock, timers, server, make };
}

const at = (s: string) => s as UtcTimestamp;

describe('SyncRunner: EJ-S3 y protocolo', () => {
  it('EJ-S3: un teléfono nuevo que inicia sesión recupera EJ-01 con los mismos saldos', async () => {
    const { make, server } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    const ra = await a.runner.start();
    expect(ra?.pushed).toBe(7);
    expect(await a.device.outbox.size()).toBe(0);
    expect(server.size).toBe(7);

    const b = make(DEV_B, null);
    expect(await b.runner.start()).toBeNull();
    expect(b.runner.getStatus()).toEqual({ kind: 'disabled' });
    const rb = await b.runner.signIn(USER);
    expect(rb).toMatchObject({ pushed: 0, pulled: 7, fullPull: true, issues: [] });
    const s = await b.device.snapshot();
    expectEj01Balances(s);
    expect(s).toEqual(await a.device.snapshot());
    expect(validateStore(s)).toEqual([]);
    expect(b.device.record).toMatchObject({ userId: USER, lastServerSeq: 7 });
    expect(b.runner.getStatus()).toEqual({
      kind: 'idle',
      lastSyncedAt: b.device.record.lastSyncedAt,
      issues: 0,
    });
    expect(b.synced).toEqual([7]);
  });

  it('push en lotes de 500 y pull en lotes, avanzando el cursor', async () => {
    const { make, clock } = setup();
    const a = make(DEV_A);
    const { snapshot } = ej01();
    const base = snapshot.movements[0]!;
    const rows: SyncRow[] = [...syncRowsOf(snapshot, DEV_A)];
    for (let i = 0; i < 1200; i++) {
      const m = { ...base, id: uuid(0x50000 + i) } as Movement;
      rows.push({ entity: 'movement', row: m, deviceId: DEV_A });
    }
    a.device.writeAll(rows);
    await a.runner.start();
    expect(a.remote.pushCalls).toEqual([500, 500, 207]);
    expect(await a.device.outbox.size()).toBe(0);

    const b = make(DEV_B);
    clock.advance(1000);
    const r = await b.runner.start();
    expect(r?.pulled).toBe(1207);
    expect(b.remote.pullCalls.map((c) => c.since)).toEqual([0, 500, 1000]);
    expect(b.device.record.lastServerSeq).toBe(1207);
    expect(b.device.applyCalls).toBe(3);
    // Otra sincronización sin cambios: un único pull desde el cursor.
    b.remote.pullCalls = [];
    expect(await b.runner.syncNow()).toMatchObject({ pushed: 0, pulled: 0, fullPull: false });
    expect(b.remote.pullCalls).toEqual([{ since: 1207, limit: 500 }]);
  });

  it('debounce de 5 s tras escribir; varias escrituras → una sincronización; estado pending(n)', async () => {
    const { make, timers } = setup();
    const a = make(DEV_A);
    await a.runner.start();
    const { snapshot } = ej01();
    const rows = syncRowsOf(snapshot, DEV_A);
    a.device.write(rows[0]!);
    a.runner.notifyLocalWrite();
    await flush();
    expect(a.runner.getStatus()).toEqual({ kind: 'pending', count: 1 });
    timers.advance(3000);
    a.device.write(rows[1]!);
    a.runner.notifyLocalWrite();
    await flush();
    expect(a.runner.getStatus()).toEqual({ kind: 'pending', count: 2 });
    timers.advance(4999);
    await flush();
    expect(a.remote.pushCalls).toEqual([]);
    timers.advance(1);
    await a.runner.whenIdle();
    expect(a.remote.pushCalls).toEqual([2]);
    expect(a.runner.getStatus().kind).toBe('idle');
  });

  it('las llamadas concurrentes se juntan: una en curso y una vuelta más', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    a.remote.pullCalls = [];
    const p1 = a.runner.syncNow();
    const p2 = a.runner.onForeground();
    const p3 = a.runner.syncNow();
    await Promise.all([p1, p2, p3]);
    expect(a.remote.pullCalls).toHaveLength(2);
  });

  it('sin conexión: estado offline con pendientes, reintento automático y vuelta a idle (CA-DAT-06-3)', async () => {
    const { make, timers } = setup();
    const a = make(DEV_A);
    await a.runner.start();
    a.remote.failure = 'network';
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A).slice(0, 3));
    expect(await a.runner.syncNow()).toBeNull();
    expect(a.runner.getStatus()).toEqual({ kind: 'offline', pending: 3 });
    expect(timers.nextDelay()).toBe(5000);
    timers.advance(5000);
    await a.runner.whenIdle();
    expect(a.runner.getStatus()).toEqual({ kind: 'offline', pending: 3 });
    expect(timers.nextDelay()).toBe(15000);
    a.remote.failure = null;
    timers.advance(15000);
    await a.runner.whenIdle();
    expect(a.runner.getStatus().kind).toBe('idle');
    expect(await a.device.outbox.size()).toBe(0);
    expect(timers.pending).toBe(0);
  });

  it('error de sesión: estado error sin reintento automático', async () => {
    const { make, timers } = setup();
    const a = make(DEV_A);
    await a.runner.start();
    a.remote.failure = 'auth';
    await a.runner.syncNow();
    expect(a.runner.getStatus()).toMatchObject({ kind: 'error', error: 'auth', pending: 0 });
    expect(timers.pending).toBe(0);
    a.remote.failure = 'server';
    await a.runner.syncNow();
    expect(a.runner.getStatus()).toMatchObject({ kind: 'error', error: 'server' });
    expect(timers.pending).toBe(1);
  });

  it('un fallo local queda como error "local" y no corre el cursor', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    const b = make(DEV_B);
    b.device.failApply = new Error('SQLITE_BUSY');
    await b.runner.start();
    expect(b.runner.getStatus()).toMatchObject({ kind: 'error', error: 'local' });
    expect(b.device.record.lastServerSeq).toBe(0);
  });

  it('una fila que cambia durante el push sigue en la cola y sube en la siguiente vuelta', async () => {
    const { make, clock } = setup();
    const a = make(DEV_A);
    const { snapshot, m3 } = ej01();
    a.device.writeAll(syncRowsOf(snapshot, DEV_A));
    a.remote.duringPush = () => {
      a.remote.duringPush = null;
      clock.advance(1000);
      a.device.write({
        entity: 'movement',
        row: { ...m3, note: 'editada', updatedAt: at('2026-12-01T10:00:01.000Z') },
        deviceId: DEV_A,
      });
    };
    await a.runner.start();
    expect(await a.device.outbox.size()).toBe(1);
    expect(a.runner.getStatus()).toEqual({ kind: 'pending', count: 1 });
    await a.runner.syncNow();
    expect(await a.device.outbox.size()).toBe(0);
    const b = make(DEV_B);
    await b.runner.start();
    expect((await b.device.snapshot()).movements.find((m) => m.id === m3.id)?.note).toBe('editada');
  });

  it('EJ-S1 y EJ-S2 entre dos dispositivos convergen con LWW', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    const b = make(DEV_B);
    const { snapshot, m3 } = ej01();
    a.device.writeAll(syncRowsOf(snapshot, DEV_A));
    await a.runner.start();
    await b.runner.start();
    a.device.write({
      entity: 'movement',
      row: { ...m3, amountMinor: 25000, updatedAt: at('2026-12-01T10:00:00.000Z') },
      deviceId: DEV_A,
    });
    b.device.write({
      entity: 'movement',
      row: { ...m3, note: 'ahorro', updatedAt: at('2026-12-01T10:05:00.000Z') },
      deviceId: DEV_B,
    });
    await a.runner.syncNow();
    await b.runner.syncNow();
    await a.runner.syncNow();
    const ma = (await a.device.snapshot()).movements.find((m) => m.id === m3.id)!;
    expect([ma.amountMinor, ma.note]).toEqual([20000, 'ahorro']);
    expect(await a.device.snapshot()).toEqual(await b.device.snapshot());
    // EJ-S2: A borra después → desaparece en ambos.
    a.device.write({
      entity: 'movement',
      row: {
        ...ma,
        deletedAt: at('2026-12-01T11:00:00.000Z'),
        updatedAt: at('2026-12-01T11:00:00.000Z'),
      },
      deviceId: DEV_A,
    });
    await a.runner.syncNow();
    await b.runner.syncNow();
    const mb = (await b.device.snapshot()).movements.find((m) => m.id === m3.id)!;
    expect(mb.deletedAt).toBe('2026-12-01T11:00:00.000Z');
    expect(await a.device.snapshot()).toEqual(await b.device.snapshot());
  });

  it('primer inicio de sesión con datos locales: sube primero y descarga todo desde 0 (§12.3 paso 4)', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    // B usó la app sin cuenta: tiene su propio movimiento en la cola.
    const b = make(DEV_B, null);
    const w = new World();
    const own = w.account('Efectivo B', { kind: 'cash' });
    b.device.write({
      entity: 'account',
      row: { ...own, id: uuid(0x777) as typeof own.id },
      deviceId: DEV_B,
    });
    await b.runner.start();
    expect(b.remote.pushCalls).toEqual([]);
    expect(await b.runner.pendingCount()).toBe(1);
    const r = await b.runner.signIn(USER);
    expect(r).toMatchObject({ pushed: 1, pulled: 8, fullPull: true });
    expect(b.remote.pullCalls[0]?.since).toBe(0);
    await a.runner.syncNow();
    expect((await a.device.snapshot()).accounts.map((x) => x.name).sort()).toEqual([
      'Ahorros',
      'Efectivo B',
      'Principal',
    ]);
  });

  it('cambiar de cuenta reinicia el cursor; cerrar sesión vuelve a modo local', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    expect(a.device.record.lastServerSeq).toBe(7);
    await a.runner.signOut();
    expect(a.runner.getStatus()).toEqual({ kind: 'disabled' });
    expect(a.device.record.userId).toBeNull();
    a.runner.notifyLocalWrite();
    expect(await a.runner.syncNow()).toBeNull();
    await a.runner.signIn(uuid(0x2002));
    expect(a.remote.pullCalls.at(-1)?.since).toBe(0);
    expect(a.device.record.userId).toBe(uuid(0x2002));
  });

  it('más de 85 días sin sincronizar: pull completo desde 0 (purga de tombstones a 90 días)', async () => {
    const { make, clock } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    clock.advance(80 * 86_400_000);
    await a.runner.syncNow();
    expect(a.remote.pullCalls.at(-1)?.since).toBe(7);
    clock.advance(86 * 86_400_000);
    const r = await a.runner.syncNow();
    expect(r?.fullPull).toBe(true);
    expect(a.remote.pullCalls.at(-1)?.since).toBe(0);
  });

  it('server_seq que no crece → error del servidor, sin aplicar el lote', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    a.device.writeAll(syncRowsOf(ej01().snapshot, DEV_A));
    await a.runner.start();
    const b = make(DEV_B);
    b.remote.pullFilter = (rows) => rows.map((r) => ({ ...r, serverSeq: 1 }));
    await b.runner.start();
    expect(b.runner.getStatus()).toMatchObject({ kind: 'error', error: 'server' });
    expect(b.device.applyCalls).toBe(0);
  });

  it('publica las violaciones de validateStore tras la fusión (§12.4)', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    const { snapshot } = ej01();
    const rows = syncRowsOf(snapshot, DEV_A).filter((r) => r.entity !== 'account');
    a.device.writeAll(rows);
    await a.runner.start();
    const b = make(DEV_B);
    const r = await b.runner.start();
    expect(r?.issues.length).toBeGreaterThan(0);
    expect(r?.issues.every((i) => i.code === 'REFERENCE_MISSING')).toBe(true);
    expect(b.runner.getStatus()).toMatchObject({ kind: 'idle', issues: r?.issues.length });
    expect(b.runner.getIssues()).toBe(r?.issues);
  });

  it('el estado pasa por syncing y los observadores pueden darse de baja', async () => {
    const { make } = setup();
    const a = make(DEV_A);
    const seen: string[] = [];
    const off = a.runner.subscribe((s) => seen.push(s.kind));
    await a.runner.start();
    off();
    await a.runner.syncNow();
    expect(seen).toEqual(['syncing', 'idle']);
    a.runner.stop();
    expect(a.statuses.at(-1)).toEqual({ kind: 'disabled' });
  });
});
