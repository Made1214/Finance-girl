import {
  computeBalances,
  NO_FILTER,
  snapshotOf,
  applyRows,
  EMPTY_REPLICA,
  summarize,
  syncRowsOf,
  type DeviceId,
  type Movement,
  type SyncRow,
  type UtcTimestamp,
} from '@/domain';

import {
  account,
  category,
  clearOutbox,
  d,
  expense,
  income,
  openTestDb,
  outboxKeys,
  transfer,
  ts,
  uuid,
  XXX,
  type TestDb,
} from './helpers';

const DEV_A = uuid(10, 'dddddddd') as DeviceId;
const DEV_B = uuid(20, 'dddddddd') as DeviceId;
const DEV_REMOTE = uuid(30, 'dddddddd') as DeviceId;

const row = (entity: SyncRow['entity'], r: unknown, deviceId: DeviceId = DEV_REMOTE): SyncRow =>
  ({ entity, row: r, deviceId }) as SyncRow;

/** Estado EJ-01 escrito con los repositorios de `t`. */
async function seedEj01(t: TestDb) {
  const principal = account('Principal', { opening: 100000 });
  const ahorros = account('Ahorros');
  const sueldo = category('Sueldo S', 'income');
  const ropa = category('Ropa S');
  await t.data.unitOfWork.run(async (r) => {
    await r.accounts.insert(principal);
    await r.accounts.insert(ahorros);
    await r.categories.insert(sueldo);
    await r.categories.insert(ropa);
    await r.movements.insert(income(principal, 50000, { category: sueldo }));
    await r.movements.insert(expense(principal, 12000, ropa));
    await r.movements.insert(transfer(principal, ahorros, 20000));
  });
  return { principal, ahorros };
}

async function everything(t: TestDb): Promise<readonly SyncRow[]> {
  const entries = await t.data.sync.outbox.peek(10_000);
  return t.data.sync.store.rowsFor(entries);
}

describe('LocalSyncStore (§12.3)', () => {
  it('rowsFor devuelve el estado actual con el device_id que lo escribió', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    await clearOutbox(t);
    const { principal } = await seedEj01(t);
    const rows = await everything(t);
    expect(rows).toHaveLength(7);
    expect(rows.every((r) => r.deviceId === DEV_A)).toBe(true);
    expect(rows.find((r) => r.row.id === principal.id)?.row).toEqual(principal);
  });

  it('EJ-S3: un teléfono vacío que recibe todo queda con los mismos saldos', async () => {
    const a = await openTestDb({ deviceId: DEV_A });
    const { principal, ahorros } = await seedEj01(a);
    const b = await openTestDb({ deviceId: DEV_B });
    // Entrada desordenada: el orden de aplicación lo fija SYNC_APPLY_ORDER y las FK se difieren.
    await b.data.sync.store.applyRemote([...(await everything(a))].reverse());
    const accounts = await b.data.repositories.accounts.list({ includeArchived: true });
    const bal = computeBalances(
      accounts,
      await b.data.repositories.accounts.balanceBuckets(d('2026-11-30')),
      d('2026-11-30'),
    );
    expect(bal.byAccount.get(principal.id)?.amountMinor).toBe(118000);
    expect(bal.byAccount.get(ahorros.id)?.amountMinor).toBe(20000);
    expect(bal.combined).toEqual([{ currency: XXX, amountMinor: 138000, archivedAmountMinor: 0 }]);
    const [s] = summarize(await b.data.repositories.movements.buckets(NO_FILTER), null);
    expect(s?.netFlow).toBe(38000);
    expect(await b.data.sync.store.snapshot()).toEqual(await a.data.sync.store.snapshot());
    expect((await b.data.sync.state.get()).applyingRemote).toBe(false);
  });

  it('EJ-S4: aplicar dos veces el mismo lote no cambia nada', async () => {
    const a = await openTestDb({ deviceId: DEV_A });
    await seedEj01(a);
    const batch = await everything(a);
    const b = await openTestDb({ deviceId: DEV_B });
    await b.data.sync.store.applyRemote(batch);
    const once = await b.data.sync.store.snapshot();
    const outboxOnce = await outboxKeys(b);
    const rawOnce = await b.db.driver.all('SELECT * FROM movements ORDER BY id');
    await b.data.sync.store.applyRemote(batch);
    expect(await b.data.sync.store.snapshot()).toEqual(once);
    expect(await outboxKeys(b)).toEqual(outboxOnce);
    expect(await b.db.driver.all('SELECT * FROM movements ORDER BY id')).toEqual(rawOnce);
  });

  it('coincide con la fusión pura del dominio (applyRows) y respeta LWW por fila', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    const acc = account('A', { opening: 0 });
    await t.data.repositories.accounts.insert(acc);
    const local = (await t.data.repositories.accounts.getById(acc.id))!;
    const older = row('account', {
      ...local,
      name: 'Viejo',
      updatedAt: ts('2026-10-01T00:00:00.000Z'),
    });
    const newer = row('account', {
      ...local,
      name: 'Nuevo',
      updatedAt: ts('2026-12-31T00:00:00.000Z'),
    });
    // Empate de updated_at: gana el device_id mayor (DEV_REMOTE > DEV_A).
    const tie = row('account', { ...local, name: 'Empate' }, DEV_REMOTE);

    await t.data.sync.store.applyRemote([older]);
    expect((await t.data.repositories.accounts.getById(acc.id))?.name).toBe('A');
    expect(await outboxKeys(t)).toContain(`account:${acc.id}`); // la versión local sigue pendiente

    await t.data.sync.store.applyRemote([tie]);
    expect((await t.data.repositories.accounts.getById(acc.id))?.name).toBe('Empate');
    // La versión local perdió: su entrada pendiente se descarta.
    expect(await outboxKeys(t)).not.toContain(`account:${acc.id}`);

    await t.data.sync.store.applyRemote([newer, older]);
    const final = await t.data.sync.store.snapshot();
    expect(final.accounts.find((a) => a.id === acc.id)?.name).toBe('Nuevo');

    const pure = applyRows(
      applyRows(
        applyRows(
          EMPTY_REPLICA,
          syncRowsOf({ ...snapshotOf(EMPTY_REPLICA), accounts: [local] }, DEV_A),
        ).state,
        [older],
      ).state,
      [tie, newer, older],
    );
    expect(snapshotOf(pure.state).accounts).toEqual(final.accounts);
  });

  it('EJ-S2: un tombstone remoto más nuevo borra la fila y deja de contar', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    const acc = account('A');
    const cat = category('Comida R');
    await t.data.repositories.accounts.insert(acc);
    await t.data.repositories.categories.insert(cat);
    const m = expense(acc, 700, cat);
    await t.data.repositories.movements.insert(m);
    const stored = (await t.data.repositories.movements.getById(m.id))!;
    const deleted: Movement = {
      ...stored,
      deletedAt: ts('2026-12-30T00:00:00.000Z'),
      updatedAt: ts('2026-12-30T00:00:00.000Z'),
    };
    await t.data.sync.store.applyRemote([row('movement', deleted)]);
    expect(await t.data.repositories.movements.getById(m.id)).toBeNull();
    expect(await t.data.repositories.movements.buckets(NO_FILTER)).toEqual([]);
    const snap = await t.data.sync.store.snapshot();
    expect(snap.movements.find((x) => x.id === m.id)?.deletedAt).toBe('2026-12-30T00:00:00.000Z');
  });

  it('los triggers no abortan un lote remoto; un lote con FK rota se revierte entero', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    const acc = account('A');
    const salary = category('Sueldo R', 'income');
    // Gasto con categoría de ingreso: inválido para un trigger local, se acepta y validateStore lo marca.
    const bad = expense(acc, 10, salary);
    await t.data.sync.store.applyRemote([
      row('movement', bad),
      row('category', salary),
      row('account', acc),
    ]);
    expect((await t.data.repositories.movements.getById(bad.id))?.id).toBe(bad.id);

    const orphan = income(account('Fantasma'), 5);
    const other = account('B');
    await expect(
      t.data.sync.store.applyRemote([row('account', other), row('movement', orphan)]),
    ).rejects.toThrow(/FOREIGN KEY/);
    expect(await t.data.repositories.accounts.getById(other.id)).toBeNull();
    expect((await t.data.sync.state.get()).applyingRemote).toBe(false);
  });
});

describe('SyncOutboxRepository y SyncStateRepository', () => {
  it('peek por lotes, acknowledge solo de filas sin cambios, size', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    expect(await t.data.sync.outbox.size()).toBe(18); // semillas
    await clearOutbox(t);
    const accs = [account('A1'), account('A2'), account('A3')];
    for (const a of accs) await t.data.repositories.accounts.insert(a);
    const firstTwo = await t.data.sync.outbox.peek(2);
    expect(firstTwo.map((e) => e.id)).toEqual([accs[0]!.id, accs[1]!.id]);
    const pushed = await t.data.sync.store.rowsFor(firstTwo);
    // A2 cambia mientras se sube: su entrada debe quedarse.
    await t.data.repositories.accounts.setArchived(accs[1]!.id, true);
    await t.data.sync.outbox.acknowledge(pushed);
    expect(await outboxKeys(t)).toEqual(
      [accs[1]!.id, accs[2]!.id].sort().map((id) => `account:${id}`),
    );
    expect(await t.data.sync.outbox.size()).toBe(2);
  });

  it('cursor last_server_seq solo avanza; cambiar de usuaria lo reinicia', async () => {
    const t = await openTestDb({ deviceId: DEV_A });
    const at = ts('2026-12-10T00:00:00.000Z') as UtcTimestamp;
    expect(await t.data.sync.state.get()).toEqual({
      deviceId: DEV_A,
      userId: null,
      lastServerSeq: 0,
      applyingRemote: false,
      lastSyncedAt: null,
    });
    await t.data.sync.state.setUserId('user-1');
    await t.data.sync.state.setLastServerSeq(42, at);
    await t.data.sync.state.setLastServerSeq(7, at);
    expect(await t.data.sync.state.get()).toMatchObject({
      userId: 'user-1',
      lastServerSeq: 42,
      lastSyncedAt: at,
    });
    await t.data.sync.state.setUserId('user-1');
    expect((await t.data.sync.state.get()).lastServerSeq).toBe(42);
    await t.data.sync.state.setUserId('user-2');
    expect((await t.data.sync.state.get()).lastServerSeq).toBe(0);
  });
});
