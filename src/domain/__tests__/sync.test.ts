/// <reference types="jest" />
/** Motor de sincronización puro (§12, D-21, ADR 0002): LWW por fila, orden de aplicación, idempotencia. */
import * as fc from 'fast-check';
import {
  EMPTY_REPLICA,
  InvariantViolation,
  EMPTY_STORE,
  allRows,
  applyRows,
  balanceOf,
  canonicalJson,
  combinedBalanceByCurrency,
  compareVersions,
  incomingWins,
  makeDomainContext,
  nextVersionTimestamp,
  periodSummary,
  replicaFromSnapshot,
  shouldAcknowledge,
  snapshotOf,
  sortForApply,
  syncKey,
  syncRowsOf,
  validateStore,
  writeLocal,
  type DeviceId,
  type Movement,
  type ReplicaState,
  type StoreSnapshot,
  type SyncRow,
  type UtcTimestamp,
} from '../index';
import { d, NOV, testUuid, ts, World, XXX } from './builders';

const DEV_A = testUuid(0xa) as DeviceId;
const DEV_B = testUuid(0xb) as DeviceId;

/** Servidor falso: LWW como `push_changes` y `server_seq` monótono como `pull_changes` (§12.2). */
class FakeServer {
  state: ReplicaState = EMPTY_REPLICA;
  private seq = 0;
  private log = new Map<string, { row: SyncRow; seq: number }>();
  push(rows: readonly SyncRow[]): number {
    const r = applyRows(this.state, rows);
    this.state = r.state;
    for (const row of r.applied) this.log.set(syncKey(row), { row, seq: ++this.seq });
    return this.seq;
  }
  pull(since: number, limit = 500): { row: SyncRow; seq: number }[] {
    return [...this.log.values()]
      .filter((e) => e.seq > since)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit);
  }
}

/** Dispositivo: réplica local + cola de salida + cursor (§12.1, §12.3). */
class Device {
  state: ReplicaState = EMPTY_REPLICA;
  outbox = new Set<string>();
  lastServerSeq = 0;
  constructor(readonly id: DeviceId) {}
  write(row: SyncRow): void {
    this.state = writeLocal(this.state, row);
    this.outbox.add(syncKey(row));
  }
  writeMovement(m: Movement): void {
    this.write({ entity: 'movement', row: m, deviceId: this.id });
  }
  sync(server: FakeServer): void {
    // 1. Push del estado actual de cada fila de la cola; se borra lo que no cambió.
    const pushed = [...this.outbox]
      .map((k) => this.state.rows.get(k)!)
      .filter((r) => r !== undefined);
    if (pushed.length > 0) server.push(pushed);
    for (const p of pushed)
      if (shouldAcknowledge(p, this.state.rows.get(syncKey(p)))) this.outbox.delete(syncKey(p));
    // 2. Pull en lotes, aplicando por LWW.
    for (;;) {
      const batch = server.pull(this.lastServerSeq, 3);
      if (batch.length === 0) break;
      this.state = applyRows(
        this.state,
        batch.map((e) => e.row),
      ).state;
      this.lastServerSeq = batch[batch.length - 1]!.seq;
    }
  }
  snapshot(): StoreSnapshot {
    return snapshotOf(this.state);
  }
}

function ej01Snapshot() {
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
  return { w, principal, ahorros, m3, snapshot };
}

const at = (s: string): UtcTimestamp => ts(s);

describe('LWW por fila', () => {
  const { m3 } = ej01Snapshot();
  const v = (updatedAt: string, deviceId: DeviceId, amountMinor = m3.amountMinor): SyncRow => ({
    entity: 'movement',
    row: { ...m3, amountMinor, updatedAt: at(updatedAt) },
    deviceId,
  });

  it('gana el updated_at mayor; empate → device_id mayor; empate → contenido', () => {
    expect(
      compareVersions(v('2026-12-02T00:00:00.000Z', DEV_A), v('2026-12-01T00:00:00.000Z', DEV_B)),
    ).toBeGreaterThan(0);
    expect(
      compareVersions(v('2026-12-01T00:00:00.000Z', DEV_B), v('2026-12-01T00:00:00.000Z', DEV_A)),
    ).toBeGreaterThan(0);
    expect(
      compareVersions(
        v('2026-12-01T00:00:00.000Z', DEV_A, 2),
        v('2026-12-01T00:00:00.000Z', DEV_A, 1),
      ),
    ).toBeGreaterThan(0);
    expect(
      compareVersions(v('2026-12-01T00:00:00.000Z', DEV_A), v('2026-12-01T00:00:00.000Z', DEV_A)),
    ).toBe(0);
  });

  it('reaplicar la misma versión no la reemplaza', () => {
    const x = v('2026-12-01T00:00:00.000Z', DEV_A);
    expect(incomingWins(undefined, x)).toBe(true);
    expect(incomingWins(x, x)).toBe(false);
  });

  it('la cola se vacía solo si la fila no cambió durante el push (§12.3)', () => {
    const pushed = v('2026-12-01T00:00:00.000Z', DEV_A);
    expect(shouldAcknowledge(pushed, pushed)).toBe(true);
    expect(shouldAcknowledge(pushed, v('2026-12-01T00:00:01.000Z', DEV_A))).toBe(false);
    expect(shouldAcknowledge(pushed, undefined)).toBe(false);
  });

  it('una escritura local que no es más nueva se rechaza (evita divergir del servidor)', () => {
    const x = v('2026-12-01T00:00:00.000Z', DEV_A, 1);
    const state = writeLocal(EMPTY_REPLICA, x);
    expect(() => writeLocal(state, v('2026-12-01T00:00:00.000Z', DEV_A, 0))).toThrow(
      InvariantViolation,
    );
    expect(() => writeLocal(state, x)).toThrow(InvariantViolation);
    const bumped = v(
      nextVersionTimestamp(x.row.updatedAt, at('2026-12-01T00:00:00.000Z')),
      DEV_A,
      0,
    );
    expect(writeLocal(state, bumped).rows.get(syncKey(x))).toEqual(bumped);
  });

  it('canonicalJson ordena las claves', () => {
    expect(canonicalJson({ b: 1, a: [null, { d: 'x', c: true }] })).toBe(
      '{"a":[null,{"c":true,"d":"x"}],"b":1}',
    );
    expect(canonicalJson(undefined)).toBe('null');
  });
});

describe('orden de aplicación (§12.3)', () => {
  it('institutions → accounts → categories → merchants → movements, estable dentro de cada entidad', () => {
    const { snapshot } = ej01Snapshot();
    const rows = [...syncRowsOf(snapshot, DEV_A)].reverse();
    const order = sortForApply(rows).map((r) => r.entity);
    expect(order).toEqual([
      'account',
      'account',
      'category',
      'category',
      'movement',
      'movement',
      'movement',
    ]);
    const movementIds = sortForApply(rows)
      .filter((r) => r.entity === 'movement')
      .map((r) => r.row.id);
    expect(movementIds).toEqual(rows.filter((r) => r.entity === 'movement').map((r) => r.row.id));
    expect(snapshotOf(EMPTY_REPLICA)).toEqual(EMPTY_STORE);
  });
});

describe('ejemplos de §12.4', () => {
  function twoDevices() {
    const { snapshot, m3 } = ej01Snapshot();
    const server = new FakeServer();
    const a = new Device(DEV_A);
    for (const r of syncRowsOf(snapshot, DEV_A)) a.write(r);
    a.sync(server);
    const b = new Device(DEV_B);
    b.sync(server);
    return { server, a, b, m3 };
  }

  it('EJ-S1, convergencia: gana la edición posterior de B; la de A se pierde (LWW por fila)', () => {
    const { server, a, b, m3 } = twoDevices();
    a.writeMovement({ ...m3, amountMinor: 25000, updatedAt: at('2026-12-01T10:00:00.000Z') });
    b.writeMovement({ ...m3, note: 'ahorro', updatedAt: at('2026-12-01T10:05:00.000Z') });
    a.sync(server);
    b.sync(server);
    a.sync(server);
    for (const dev of [a, b]) {
      const m = dev.snapshot().movements.find((x) => x.id === m3.id)!;
      expect([m.amountMinor, m.note]).toEqual([20000, 'ahorro']);
    }
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.outbox.size + b.outbox.size).toBe(0);
  });

  it.each([
    ['gana el borrado', '2026-12-01T10:05:00.000Z', '2026-12-01T10:00:00.000Z', true],
    ['gana la edición', '2026-12-01T10:00:00.000Z', '2026-12-01T10:05:00.000Z', false],
  ])('EJ-S2, borrado frente a edición: %s', (_l, deletedAt, editedAt, gone) => {
    const { server, a, b, m3 } = twoDevices();
    a.writeMovement({ ...m3, deletedAt: at(deletedAt), updatedAt: at(deletedAt) });
    b.writeMovement({ ...m3, note: 'editada', updatedAt: at(editedAt) });
    b.sync(server);
    a.sync(server);
    b.sync(server);
    expect(a.snapshot()).toEqual(b.snapshot());
    const m = a.snapshot().movements.find((x) => x.id === m3.id)!;
    expect(m.deletedAt !== null).toBe(gone);
    const ctx = makeDomainContext(a.snapshot());
    expect(
      periodSummary(a.snapshot().movements, { ...NOV, types: ['transfer'] }, ctx),
    ).toHaveLength(gone ? 0 : 1);
  });

  it('EJ-S3, teléfono nuevo: B vacío inicia sesión y obtiene los mismos saldos', () => {
    const { server, b } = twoDevices();
    const s = b.snapshot();
    const ctx = makeDomainContext(s);
    const [principal, ahorros] = ['Principal', 'Ahorros'].map((n) =>
      s.accounts.find((x) => x.name === n)!,
    );
    expect(balanceOf(principal!, s.movements, d('2026-11-30')).amountMinor).toBe(118000);
    expect(balanceOf(ahorros!, s.movements, d('2026-11-30')).amountMinor).toBe(20000);
    expect(combinedBalanceByCurrency(s.accounts, s.movements, d('2026-11-30'))).toEqual([
      { currency: XXX, amountMinor: 138000, archivedAmountMinor: 0 },
    ]);
    expect(periodSummary(s.movements, NOV, ctx)[0]?.netFlow).toBe(38000);
    expect(validateStore(s)).toEqual([]);
    expect(b.lastServerSeq).toBe(server.pull(0).length);
  });

  it('EJ-S4, idempotencia: aplicar dos veces el mismo lote no cambia nada', () => {
    const { snapshot } = ej01Snapshot();
    const batch = syncRowsOf(snapshot, DEV_A);
    const once = applyRows(EMPTY_REPLICA, batch);
    const twice = applyRows(once.state, batch);
    expect(twice.applied).toEqual([]);
    expect(twice.skipped).toHaveLength(batch.length);
    expect(snapshotOf(twice.state)).toEqual(snapshotOf(once.state));
    expect(snapshotOf(replicaFromSnapshot(snapshot, DEV_A))).toEqual(snapshotOf(once.state));
    expect(allRows(once.state)).toHaveLength(batch.length);
  });
});

describe('propiedades del motor', () => {
  const { m3, snapshot } = ej01Snapshot();
  const ids = [m3.id, testUuid(0x501), testUuid(0x502)];
  const versionArb = fc
    .record({
      id: fc.constantFrom(...ids),
      second: fc.nat({ max: 20 }),
      device: fc.constantFrom(DEV_A, DEV_B, testUuid(0xc) as DeviceId),
      amount: fc.integer({ min: 1, max: 5 }),
      deleted: fc.boolean(),
    })
    .map((r): SyncRow => ({
      entity: 'movement',
      deviceId: r.device,
      row: {
        ...m3,
        id: r.id as Movement['id'],
        amountMinor: r.amount,
        updatedAt: at(`2026-12-01T00:00:${String(r.second).padStart(2, '0')}.000Z`),
        deletedAt: r.deleted ? at('2026-12-01T00:00:00.000Z') : null,
      },
    }));

  it('convergencia: cualquier orden, duplicados y troceo en lotes dan el mismo estado', () => {
    fc.assert(
      fc.property(
        fc
          .array(versionArb, { minLength: 1, maxLength: 30 })
          .chain((vs) =>
            fc.tuple(
              fc.constant(vs),
              fc.shuffledSubarray(vs, { minLength: vs.length }),
              fc.array(fc.constantFrom(...vs)),
              fc.integer({ min: 1, max: 5 }),
            ),
          ),
        ([vs, permuted, dupes, chunk]) => {
          const one = applyRows(EMPTY_REPLICA, vs).state;
          let other = EMPTY_REPLICA;
          const stream = [...permuted, ...dupes];
          for (let i = 0; i < stream.length; i += chunk)
            other = applyRows(other, stream.slice(i, i + chunk)).state;
          expect(snapshotOf(other)).toEqual(snapshotOf(one));
          // El ganador de cada fila es la versión máxima.
          for (const id of new Set(vs.map((v) => v.row.id))) {
            const max = vs
              .filter((v) => v.row.id === id)
              .reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b));
            expect(one.rows.get(`movement:${id}`)).toEqual(max);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('protocolo completo: escrituras y sincronizaciones intercaladas convergen en todos los dispositivos', () => {
    const op = fc.oneof(
      fc.record({
        kind: fc.constant('write' as const),
        dev: fc.nat({ max: 2 }),
        id: fc.constantFrom(...ids),
        amount: fc.integer({ min: 1, max: 9 }),
        del: fc.boolean(),
      }),
      fc.record({ kind: fc.constant('sync' as const), dev: fc.nat({ max: 2 }) }),
    );
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), fc.boolean(), (ops, sameInstant) => {
        const server = new FakeServer();
        const devices = [DEV_A, DEV_B, testUuid(0xc) as DeviceId].map((id) => new Device(id));
        for (const r of syncRowsOf(snapshot, DEV_A)) devices[0]!.write(r);
        let clock = Date.parse('2026-12-01T00:00:00.000Z');
        for (const o of ops) {
          const dev = devices[o.dev]!;
          if (o.kind === 'sync') {
            dev.sync(server);
            continue;
          }
          if (!sameInstant) clock += 1000; // con sameInstant, empates de updated_at entre dispositivos
          const now = new Date(clock).toISOString() as UtcTimestamp;
          // Cada versión local supera a la que reemplaza, aunque el reloj no avance.
          const updatedAt = nextVersionTimestamp(
            dev.state.rows.get(`movement:${o.id}`)?.row.updatedAt ?? null,
            now,
          );
          dev.writeMovement({
            ...m3,
            id: o.id as Movement['id'],
            amountMinor: o.amount,
            updatedAt,
            deletedAt: o.del ? now : null,
          });
        }
        for (let round = 0; round < 2; round++) for (const dev of devices) dev.sync(server);
        const expected = snapshotOf(server.state);
        for (const dev of devices) {
          expect(dev.snapshot()).toEqual(expected);
          expect(dev.outbox.size).toBe(0);
        }
      }),
      { numRuns: 300 },
    );
  });
});
