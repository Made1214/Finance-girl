import { SEED_CATEGORIES } from '@/domain';
import { wipeAllLocalData } from '@/data';

import {
  account,
  category,
  expense,
  income,
  merchant,
  openTestDb,
  refund,
  transfer,
} from './helpers';

describe('wipeAllLocalData (CA-DAT-03-2, C-26)', () => {
  it('deja la base como recién instalada salvo el device_id, y desvincula la cuenta', async () => {
    const t = await openTestDb();
    const principal = account('Principal', { opening: 100000 });
    const ahorros = account('Ahorros');
    const ropa = category('Ropa');
    const sueldo = category('Sueldo', 'income');
    const tienda = merchant('Tienda');
    const gasto = expense(principal, 5000, ropa, { merchant: tienda });
    await t.data.unitOfWork.run(async (r) => {
      await r.accounts.insert(principal);
      await r.accounts.insert(ahorros);
      await r.categories.insert(ropa);
      await r.categories.insert(sueldo);
      await r.merchants.insert(tienda);
      await r.movements.insert(income(principal, 50000, { category: sueldo }));
      await r.movements.insert(gasto);
      await r.movements.insert(refund(principal, 1000, ropa, { refundOf: gasto }));
      await r.movements.insert(transfer(principal, ahorros, 2000));
      await r.settings.set('onboarding.completed', '1');
    });
    await t.data.sync.state.setUserId('user-1');
    await t.data.sync.state.setLastServerSeq(42, t.clock.now());
    const before = await t.data.sync.state.get();

    await wipeAllLocalData(t.db.driver, t.clock);

    const repos = t.data.repositories;
    expect(await repos.accounts.list({ includeArchived: true })).toEqual([]);
    expect(await repos.institutions.list()).toEqual([]);
    const count = async (table: string): Promise<number> =>
      (await t.db.driver.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? -1;
    expect(await count('movements')).toBe(0);
    expect(await count('merchants')).toBe(0);
    expect(await count('app_settings')).toBe(0);
    expect(await repos.settings.get('onboarding.completed')).toBeNull();

    const cats = await repos.categories.list({ includeArchived: true });
    expect(cats.map((c) => c.id).sort()).toEqual(SEED_CATEGORIES.map((c) => c.id).sort());
    expect(await t.data.sync.outbox.size()).toBe(SEED_CATEGORIES.length);

    const after = await t.data.sync.state.get();
    expect(after).toMatchObject({
      deviceId: before.deviceId,
      userId: null,
      lastServerSeq: 0,
      applyingRemote: false,
      lastSyncedAt: null,
    });
    const fk = await t.db.driver.all('PRAGMA foreign_key_check');
    expect(fk).toEqual([]);
  });

  it('la base sigue usable después del borrado', async () => {
    const t = await openTestDb();
    await wipeAllLocalData(t.db.driver, t.clock);
    const nueva = account('Efectivo', { kind: 'cash', opening: 5000 });
    await t.data.unitOfWork.run((r) => r.accounts.insert(nueva));
    expect((await t.data.repositories.accounts.list()).map((a) => a.name)).toEqual(['Efectivo']);
  });
});
