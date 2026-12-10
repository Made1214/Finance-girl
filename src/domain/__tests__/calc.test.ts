/// <reference types="jest" />
/** Cálculos (B-04, B-05): §5.3–§5.5, con tombstones (D-21). */
import {
  InvalidArgument,
  InvariantViolation,
  NO_FILTER,
  aggregateBuckets,
  availableCredit,
  balanceOf,
  categoryBreakdown,
  combinedBalanceByCurrency,
  computeBalances,
  explain,
  explainedValue,
  figureValue,
  listTotal,
  merchantRanking,
  monthlyEvolution,
  monthlyEvolutionFromBuckets,
  netFlowContribution,
  periodSummary,
  restrictTypes,
  signedAmount,
  summarize,
  toBucket,
  tombstone,
  type FigureRef,
  type MovementFilter,
  type YearMonth,
} from '../index';
import { d, money, NOV, ts, tuple, World, XXX, YYY } from './builders';

const DEL = ts('2026-12-31T00:00:00.000Z');
const ym = (s: string) => s as YearMonth;

describe('tombstones (D-21): ningún cálculo cuenta filas borradas', () => {
  const w = new World();
  const a = w.account('A', { opening: 1000 });
  const b = w.account('B');
  const g = w.expense(a, 300, '2026-11-02');
  const t = w.transfer(a, b, 100, '2026-11-03');
  w.refund(a, 50, '2026-11-04', { refundOf: g });
  const deadA = tombstone(g, DEL);
  const deadT = tombstone(t, DEL);
  const ms = w.movements.map((m) => (m.id === g.id ? deadA : m.id === t.id ? deadT : m));

  it('saldos, resumen, lista y efectos', () => {
    expect(balanceOf(a, ms, d('2026-11-30'))).toEqual(money(1050));
    expect(balanceOf(b, ms, d('2026-11-30'))).toEqual(money(0));
    expect(periodSummary(ms, NOV, w.ctx()).map(tuple)).toEqual([[0, 0, 50, -50, 50]]);
    expect(signedAmount(deadA, null)).toBe(0);
    expect(signedAmount(deadT, [b.id])).toBe(0);
    expect(listTotal(ms, NOV, w.ctx())).toEqual([money(50)]);
  });

  it('toBucket de un tombstone es un error de programación', () => {
    expect(() => toBucket(deadA)).toThrow(InvariantViolation);
  });

  it('una cuenta borrada no entra en el combinado', () => {
    const accounts = [a, tombstone(b, DEL)];
    expect(computeBalances(accounts, [], d('2026-11-30')).byAccount.has(b.id)).toBe(false);
    expect(combinedBalanceByCurrency(accounts, ms, d('2026-11-30'))).toEqual([
      { currency: XXX, amountMinor: 1050, archivedAmountMinor: 0 },
    ]);
  });
});

describe('summarize y buckets (§5.3)', () => {
  const w = new World();
  const a = w.account('A');
  const b = w.account('B');
  const c = w.account('C');
  w.income(a, 100, '2026-11-01');
  w.transfer(a, b, 40, '2026-11-02');
  w.transfer(b, a, 15, '2026-11-02');
  w.transfer(b, c, 7, '2026-11-02');
  w.transfer(a, b, 40, '2026-11-09');

  // summarize confía en que los buckets ya vienen filtrados: aquí no lo están (income de A cuenta).
  it('transfersIn/Out/balanceChange sobre S y movementCount con transferencias', () => {
    const buckets = w.movements.map(toBucket);
    expect(summarize(buckets, [b.id])).toEqual([
      {
        currency: XXX,
        income: 100,
        grossExpense: 0,
        refunds: 0,
        netExpense: 0,
        netFlow: 100,
        movementCount: 5,
        accounts: { transfersIn: 80, transfersOut: 22, balanceChange: 158 },
      },
    ]);
    expect(summarize(buckets, null)[0]?.accounts).toBeNull();
  });

  it('aggregateBuckets combina claves iguales (GROUP BY)', () => {
    const agg = aggregateBuckets(w.movements.map(toBucket));
    expect(agg).toHaveLength(4);
    expect(agg.find((x) => x.type === 'transfer' && x.accountId === a.id)).toMatchObject({
      totalMinor: 80,
      count: 2,
    });
    expect(summarize(agg, [b.id])).toEqual(summarize(w.movements.map(toBucket), [b.id]));
  });

  it('netFlowContribution (columna net_flow del CSV)', () => {
    expect(w.movements.map(netFlowContribution)).toEqual([100, 0, 0, 0, 0]);
  });

  it('una entrada por moneda, ordenadas por código', () => {
    const w2 = new World();
    const y = w2.account('Y', { currency: YYY });
    const x = w2.account('X');
    w2.income(y, 1, '2026-11-01');
    w2.income(x, 2, '2026-11-01');
    expect(summarize(w2.movements.map(toBucket), null).map((s) => s.currency)).toEqual([XXX, YYY]);
  });
});

describe('saldos (§5.4)', () => {
  it('combinado con monedas en 0 y archivadas (D-09, R-07)', () => {
    const w = new World();
    w.account('X', { opening: 0 });
    w.account('Y', { currency: YYY, opening: 500, archivedAt: '2026-11-15T00:00:00.000Z' });
    expect(combinedBalanceByCurrency(w.accounts, [], d('2026-11-30'))).toEqual([
      { currency: XXX, amountMinor: 0, archivedAmountMinor: 0 },
      { currency: YYY, amountMinor: 500, archivedAmountMinor: 500 },
    ]);
  });

  it('disponible de tarjeta: solo credit_card con límite; puede ser negativo', () => {
    const w = new World();
    const bank = w.account('Banco', { opening: 5 });
    const card = w.account('Tarjeta', { kind: 'credit_card', opening: -700, creditLimit: 500 });
    const noLimit = w.account('Sin límite', { kind: 'credit_card' });
    expect(availableCredit(bank, money(5))).toBeNull();
    expect(availableCredit(noLimit, money(0))).toBeNull();
    expect(availableCredit(card, balanceOf(card, [], d('2026-11-30')))).toBe(-200);
  });
});

describe('desglose, ranking y evolución (§5.4)', () => {
  const w = new World();
  const a = w.account('A');
  const g = w.expense(a, 500, '2026-11-02', { category: 'Comida', merchant: 'Zeta' });
  w.expense(a, 500, '2026-11-03', { category: 'Bebida', merchant: 'Alfa' });
  w.refund(a, 200, '2026-11-04', { refundOf: g, merchant: 'Solo reembolso' });
  w.income(a, 999, '2026-11-05');

  it('restrictTypes intersecta con los tipos del filtro', () => {
    expect(restrictTypes(NO_FILTER, ['expense', 'refund']).types).toEqual(['expense', 'refund']);
    expect(
      restrictTypes({ ...NO_FILTER, types: ['income', 'refund'] }, ['expense', 'refund']).types,
    ).toEqual(['refund']);
    expect(categoryBreakdown(w.movements, { ...NOV, types: ['income'] }, w.ctx())).toEqual([]);
  });

  it('categorías: desempate por nombre normalizado', () => {
    const rows = categoryBreakdown(w.movements, NOV, w.ctx())[0]?.rows ?? [];
    expect(
      rows.map((r) => [
        w.categories.find((c) => c.id === r.categoryId)?.name,
        r.netExpense,
        r.sharePermille,
      ]),
    ).toEqual([
      ['Bebida', 500, 625],
      ['Comida', 300, 375],
    ]);
  });

  it('ranking: amount incluye solo-reembolsos; frequency no; limit', () => {
    const name = (id: string) => w.merchants.find((m) => m.id === id)?.name;
    const amount = merchantRanking(w.movements, NOV, 'amount', w.ctx())[0]?.rows.map((r) => [
      name(r.merchantId),
      r.netExpense,
    ]);
    expect(amount).toEqual([
      ['Alfa', 500],
      ['Zeta', 500],
      ['Solo reembolso', -200],
    ]);
    expect(
      merchantRanking(w.movements, NOV, 'frequency', w.ctx())[0]?.rows.map((r) =>
        name(r.merchantId),
      ),
    ).toEqual(['Alfa', 'Zeta']);
    expect(merchantRanking(w.movements, NOV, 'amount', w.ctx(), 1)[0]?.rows).toHaveLength(1);
    expect(merchantRanking(w.movements, NOV, 'amount', w.ctx(), -3)[0]?.rows).toHaveLength(0);
  });

  it('evolución: series de filter.currencies aunque estén vacías; rango inválido', () => {
    const series = monthlyEvolution(
      w.movements,
      { ...NO_FILTER, currencies: [YYY, XXX] },
      { from: ym('2026-10'), to: ym('2026-11') },
      w.ctx(),
    );
    expect(series.map((s) => [s.currency, s.points.map((p) => p.netFlow)])).toEqual([
      [XXX, [0, -801 + 1000]],
      [YYY, [0, 0]],
    ]);
    expect(() =>
      monthlyEvolution(w.movements, NO_FILTER, { from: ym('2026-12'), to: ym('2026-11') }, w.ctx()),
    ).toThrow(InvalidArgument);
    expect(() =>
      monthlyEvolutionFromBuckets([], { from: ym('2026-12'), to: ym('2026-11') }, null),
    ).toThrow(InvalidArgument);
  });
});

describe('explain (§5.5)', () => {
  const w = new World();
  const a = w.account('A', { opening: 100 });
  const b = w.account('B', { opening: 7, openingDate: '2026-12-01' });
  w.income(a, 1000, '2026-11-01');
  w.expense(a, 300, '2026-11-02', { category: 'Comida' });
  w.transfer(a, b, 50, '2026-11-03');
  const base: MovementFilter = { ...NOV, accountIds: [a.id] };

  it.each<[string, FigureRef, Partial<MovementFilter>]>([
    ['income', { kind: 'summary', base, currency: XXX, field: 'income' }, { types: ['income'] }],
    [
      'grossExpense',
      { kind: 'summary', base, currency: XXX, field: 'grossExpense' },
      { types: ['expense'] },
    ],
    ['refunds', { kind: 'summary', base, currency: XXX, field: 'refunds' }, { types: ['refund'] }],
    [
      'netExpense',
      { kind: 'summary', base, currency: XXX, field: 'netExpense' },
      { types: ['expense', 'refund'] },
    ],
    [
      'netFlow',
      { kind: 'summary', base, currency: XXX, field: 'netFlow' },
      { types: ['income', 'expense', 'refund'] },
    ],
    [
      'transfersIn',
      { kind: 'summary', base, currency: XXX, field: 'transfersIn' },
      { types: ['transfer'], transferScope: 'incoming' },
    ],
    [
      'transfersOut',
      { kind: 'summary', base, currency: XXX, field: 'transfersOut' },
      { types: ['transfer'], transferScope: 'outgoing' },
    ],
    ['balanceChange', { kind: 'summary', base, currency: XXX, field: 'balanceChange' }, {}],
    [
      'month',
      { kind: 'month', base, currency: XXX, month: ym('2026-10'), field: 'income' },
      { types: ['income'], dateFrom: d('2026-10-01'), dateTo: d('2026-10-31') },
    ],
  ])('%s: base + currencies + restricción del campo', (_l, ref, added) => {
    expect(explain(ref)).toEqual({ ...base, currencies: [XXX], ...added });
  });

  it('intersecta con la base; una intersección vacía da cifra 0', () => {
    const narrowed: MovementFilter = { ...NOV, types: ['expense'], currencies: [YYY] };
    const ref: FigureRef = { kind: 'summary', base: narrowed, currency: XXX, field: 'income' };
    expect(explain(ref)).toMatchObject({ types: [], currencies: [] });
    expect(explainedValue(ref, w.movements, w.ctx())).toBe(0);
    expect(figureValue(ref, w.movements, w.ctx())).toBe(0);
  });

  it('el alcance de transferencia también se intersecta (base incoming → transfersOut = 0)', () => {
    const scoped: MovementFilter = { ...base, types: ['transfer'], transferScope: 'incoming' };
    const out: FigureRef = { kind: 'summary', base: scoped, currency: XXX, field: 'transfersOut' };
    expect(explain(out)).toMatchObject({ types: [], transferScope: 'outgoing' });
    expect(explainedValue(out, w.movements, w.ctx())).toBe(0);
    expect(figureValue(out, w.movements, w.ctx())).toBe(0);
    const outScoped: FigureRef = { ...out, base: { ...scoped, transferScope: 'outgoing' } };
    expect(explain(outScoped)).toMatchObject({ types: ['transfer'], transferScope: 'outgoing' });
    expect(explainedValue(outScoped, w.movements, w.ctx())).toBe(50);
    expect(figureValue(outScoped, w.movements, w.ctx())).toBe(50);
  });

  it('transfersIn/Out y balanceChange requieren cuentas (§5.4)', () => {
    const ref: FigureRef = { kind: 'summary', base: NOV, currency: XXX, field: 'balanceChange' };
    expect(() => explain(ref)).toThrow(InvalidArgument);
    expect(() => figureValue(ref, w.movements, w.ctx())).toThrow(InvalidArgument);
    expect(() => explain({ ...ref, field: 'transfersIn' })).toThrow(InvalidArgument);
  });

  it('saldo explicado: solo saldos iniciales vigentes y cuentas de la moneda', () => {
    const ref: FigureRef = {
      kind: 'balance',
      currency: XXX,
      accountIds: [a.id, b.id, a.id],
      asOf: d('2026-11-30'),
    };
    expect(explain(ref)).toEqual({
      ...NO_FILTER,
      accountIds: [a.id, b.id, a.id],
      dateTo: '2026-11-30',
      currencies: [XXX],
    });
    expect(explainedValue(ref, w.movements, w.ctx())).toBe(800);
    expect(figureValue(ref, w.movements, w.ctx())).toBe(800);
    expect(figureValue({ ...ref, asOf: d('2026-12-01') }, w.movements, w.ctx())).toBe(807);
    expect(figureValue({ ...ref, currency: YYY }, w.movements, w.ctx())).toBe(0);
  });

  it('cifras sin fila devuelven 0', () => {
    const missing = '00000000-0000-4000-8000-0000000fffff' as never;
    expect(
      figureValue(
        { kind: 'category', base: NOV, currency: XXX, categoryId: missing, field: 'netExpense' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
    expect(
      figureValue(
        { kind: 'category', base: NOV, currency: YYY, categoryId: missing, field: 'netExpense' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
    expect(
      figureValue(
        { kind: 'merchant', base: NOV, currency: XXX, merchantId: missing, metric: 'amount' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
    expect(
      figureValue(
        { kind: 'merchant', base: NOV, currency: YYY, merchantId: null, metric: 'amount' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
    expect(
      figureValue(
        { kind: 'month', base: NOV, currency: YYY, month: ym('2026-11'), field: 'netFlow' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
    expect(
      figureValue(
        { kind: 'summary', base: NOV, currency: YYY, field: 'income' },
        w.movements,
        w.ctx(),
      ),
    ).toBe(0);
  });
});
