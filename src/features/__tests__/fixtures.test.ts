/**
 * Fixtures (src/fixtures): los repositorios en memoria tienen la semántica del dominio
 * (UnitOfWork atómica, tombstones, deshacer, cursor canónico) y el generador es determinista.
 */
import {
  applyFilter,
  makeDomainContext,
  NO_FILTER,
  periodSummary,
  summarize,
  validateStore,
  withPeriod,
  type Movement,
  type YearMonth,
} from '@/domain';
import { SETTING_KEYS as UI_KEYS } from '@/features/shared/settingKeys';
import {
  FixedClock,
  generateDataset,
  IDS,
  MemoryDatabase,
  scenarioCardAndRefunds,
  scenarioEj01,
  scenarioMultiCurrency,
  seededIdGenerator,
  SETTING_KEYS as FIXTURE_KEYS,
} from '@/fixtures';

function db(scenario = scenarioEj01()) {
  return new MemoryDatabase({
    clock: new FixedClock('2026-12-10', '15:00:00.000'),
    snapshot: scenario.snapshot,
    settings: scenario.settings,
  });
}

const december = withPeriod(NO_FILTER, { kind: 'month', month: '2026-12' as YearMonth });

describe('escenarios', () => {
  it.each([
    ['ej01', scenarioEj01()],
    ['card', scenarioCardAndRefunds()],
    ['multi', scenarioMultiCurrency()],
  ])('%s cumple validateStore', (_name, s) => {
    expect(validateStore(s.snapshot)).toEqual([]);
  });

  it('las claves de ajustes de fixtures y pantallas coinciden', () => {
    expect(FIXTURE_KEYS).toEqual(UI_KEYS);
  });
});

describe('MemoryDatabase', () => {
  it('buckets del puerto = periodSummary del dominio (F-EJ01: 500 / 120 / 380)', async () => {
    const d = db();
    const s = summarize(await d.repositories.movements.buckets(december), null);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ income: 50000, netExpense: 12000, netFlow: 38000 });
    const snap = d.snapshot();
    const ctx = makeDomainContext(snap);
    expect(periodSummary(snap.movements, december, ctx)[0]).toMatchObject(s[0] ?? {});
  });

  it('la UnitOfWork es atómica: si falla, no queda nada escrito', async () => {
    const d = db();
    d.failNextTransaction();
    await expect(
      d.unitOfWork.run(async (repos) => {
        await repos.movements.delete(IDS.expense);
      }),
    ).rejects.toThrow('Simulated write failure');
    expect(d.movement(IDS.expense)?.deletedAt).toBeNull();
    await expect(
      d.unitOfWork.run(async (repos) => {
        await repos.movements.delete(IDS.income);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(d.movement(IDS.income)?.deletedAt).toBeNull();
  });

  it('borrar deja tombstone y desenlaza reembolsos; deshacer restaura id, created_at y enlace', async () => {
    const d = db(scenarioCardAndRefunds());
    const before = d.movement(IDS.expense) as Movement;
    const snap = await d.unitOfWork.run((repos) => repos.movements.delete(IDS.expense));
    expect(d.movement(IDS.expense)?.deletedAt).not.toBeNull();
    expect(d.movement(IDS.refund)?.refundOfId).toBeNull();
    expect(d.liveMovements().some((m) => m.id === IDS.expense)).toBe(false);
    await d.unitOfWork.run((repos) => repos.movements.restore(snap));
    const after = d.movement(IDS.expense) as Movement;
    expect(after.deletedAt).toBeNull();
    expect(after.createdAt).toBe(before.createdAt);
    expect(after.updatedAt > before.updatedAt).toBe(true);
    expect(d.movement(IDS.refund)?.refundOfId).toBe(IDS.expense);
  });

  it('page() recorre en orden canónico con cursor sin repetir ni saltar', async () => {
    const snapshot = generateDataset({ seed: 3, months: 3, movementsPerMonth: 20 });
    const d = new MemoryDatabase({ clock: new FixedClock('2026-12-31'), snapshot });
    const seen: string[] = [];
    let page = await d.repositories.movements.page(NO_FILTER, undefined, 7);
    seen.push(...page.items.map((m) => m.id));
    while (page.next !== null) {
      page = await d.repositories.movements.page(NO_FILTER, page.next, 7);
      seen.push(...page.items.map((m) => m.id));
    }
    const ctx = makeDomainContext(snapshot);
    expect(seen).toEqual(applyFilter(snapshot.movements, NO_FILTER, ctx).map((m) => m.id));
  });

  it('no permite eliminar una cuenta con movimientos (INV-10); fusionar comercios mueve sus gastos', async () => {
    const d = db();
    await expect(d.unitOfWork.run((repos) => repos.accounts.delete(IDS.ahorros))).rejects.toThrow();
    const ids = seededIdGenerator(5);
    const clock = new FixedClock('2026-12-10');
    const now = clock.now();
    const otherId = ids.uuid() as never;
    await d.unitOfWork.run(async (repos) => {
      await repos.merchants.insert({
        id: otherId,
        name: 'Cafe Luna Centro',
        normalizedName: 'cafe luna centro',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      await repos.movements.update({
        ...(d.movement(IDS.expense) as Movement),
        merchantId: otherId,
        updatedAt: clock.now(),
      });
    });
    await d.unitOfWork.run((repos) => repos.merchants.merge(otherId, IDS.cafeLuna));
    expect(d.movement(IDS.expense)?.merchantId).toBe(IDS.cafeLuna);
    expect(await d.repositories.merchants.getById(otherId)).toBeNull();
  });
});

describe('generador', () => {
  it('es determinista y produce un almacén válido con reembolsos acotados', () => {
    const a = generateDataset({ seed: 11, months: 6, multiCurrency: true });
    const b = generateDataset({ seed: 11, months: 6, multiCurrency: true });
    expect(a).toEqual(b);
    expect(generateDataset({ seed: 12, months: 6 })).not.toEqual(a);
    expect(validateStore(a)).toEqual([]);
    expect(a.accounts.some((x) => x.archivedAt !== null)).toBe(true);
    expect(a.movements.some((m) => m.type === 'refund' && m.refundOfId !== null)).toBe(true);
  });
});
