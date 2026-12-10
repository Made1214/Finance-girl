/// <reference types="jest" />
/**
 * Ejemplos EJ-01..EJ-21 de DATA-MODEL §7 como pruebas tabulares, con los valores exactos en
 * unidades menores. Moneda XXX (exponente 2, tabla de prueba C-06) salvo que se indique otra.
 */
import {
  accountEffect,
  aggregateBuckets,
  applyFilter,
  archiveAccount,
  availableCredit,
  balanceOf,
  canDeleteAccount,
  categoryBreakdown,
  civilDateAt,
  combinedBalanceByCurrency,
  deleteMovement,
  divRoundHalfAwayFromZero,
  editMovement,
  explain,
  explainedValue,
  formatCanonicalAmount,
  formatMoney,
  largestRemainderPermille,
  listTotal,
  merchantRanking,
  monthlyEvolution,
  NO_FILTER,
  parseAmountInput,
  parseOpeningBalanceInput,
  periodSummary,
  summarize,
  toBucket,
  undoDeleteMovement,
  validateMovement,
  type Account,
  type CurrencyCode,
  type DomainError,
  type FigureRef,
  type Movement,
  type MovementFilter,
  type NumberLocale,
  type YearMonth,
} from '../index';
import {
  codes,
  d,
  DEC,
  draft,
  EN_US,
  ES,
  fixedClock,
  JPY,
  KWD,
  money,
  NOV,
  OCT,
  TEST_CURRENCIES,
  ts,
  tuple,
  World,
  XXX,
} from './builders';

type Case = readonly [label: string, actual: () => unknown, expected: unknown];
const run = (cases: readonly Case[]): void => {
  it.each(cases)('%s', (_label, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
};

const thrownCode = (f: () => unknown): string | null => {
  try {
    f();
    return null;
  } catch (e) {
    return (e as DomainError).code;
  }
};

const nov = (w: World, ms: readonly Movement[] = w.movements, f: MovementFilter = NOV) =>
  periodSummary(ms, f, w.ctx());
const novTuple = (w: World, ms: readonly Movement[] = w.movements) => nov(w, ms).map(tuple);
const bal = (a: Account, ms: readonly Movement[], asOf: string) =>
  balanceOf(a, ms, d(asOf)).amountMinor;
const combined = (w: World, ms: readonly Movement[], asOf: string) =>
  combinedBalanceByCurrency(w.accounts, ms, d(asOf)).map((c) => [
    c.currency,
    c.amountMinor,
    c.archivedAmountMinor,
  ]);
const parse = (text: string, currency: CurrencyCode, locale: NumberLocale = ES) => {
  const r = parseAmountInput(text, currency, locale, TEST_CURRENCIES);
  return r.ok ? r.value : r.error;
};

/** Estado final de EJ-01, reutilizado por EJ-10, EJ-11, EJ-13, EJ-18 y EJ-19. */
function ej01() {
  const w = new World();
  const principal = w.account('Principal', { opening: 100000 });
  const ahorros = w.account('Ahorros', { opening: 0 });
  const m1 = w.income(principal, 50000, '2026-11-03', { category: 'Sueldo' });
  const m2 = w.expense(principal, 12000, '2026-11-05', { category: 'Comida' });
  const m3 = w.transfer(principal, ahorros, 20000, '2026-11-10');
  return { w, principal, ahorros, m1, m2, m3 };
}

/** Estado final de EJ-03 (r2 y r4 rechazados), reutilizado por EJ-10b. */
function ej03() {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000 });
  const g1 = w.expense(cuenta, 10000, '2026-11-05', { category: 'Ropa', merchant: 'Tienda A' });
  const r1 = w.refund(cuenta, 3000, '2026-11-08', { refundOf: g1 });
  const afterR1 = [...w.movements];
  const r2 = draft('refund', 7500, cuenta.id, '2026-11-12', {
    refundOfId: g1.id,
    categoryId: g1.categoryId,
    merchantId: g1.merchantId,
  });
  const r3 = draft('refund', 7000, cuenta.id, '2026-11-12', {
    refundOfId: g1.id,
    categoryId: g1.categoryId,
    merchantId: g1.merchantId,
  });
  const r2Result = validateMovement(r2, { ...w.vctx('2026-11-30'), movements: afterR1 });
  const r3Result = validateMovement(r3, { ...w.vctx('2026-11-30'), movements: afterR1 });
  w.refund(cuenta, 7000, '2026-11-12', { refundOf: g1 });
  const r4 = draft('refund', 1, cuenta.id, '2026-11-13', {
    refundOfId: g1.id,
    categoryId: g1.categoryId,
    merchantId: g1.merchantId,
  });
  const r4Result = validateMovement(r4, w.vctx('2026-11-30'));
  return { w, cuenta, g1, r1, afterR1, r2Result, r3Result, r4Result };
}

/** Estado final de EJ-05 (la transferencia entre monedas se rechaza), reutilizado por EJ-20. */
function ej05() {
  const w = new World();
  const a = w.account('A', { kind: 'bank', currency: XXX, opening: 100000 });
  const b = w.account('B', { kind: 'cash', currency: JPY, opening: 50000 });
  const e1 = w.expense(a, 20000, '2026-11-02', { category: 'Comida' });
  const e2 = w.expense(b, 3000, '2026-11-03', { category: 'Comida' });
  const i1 = w.income(b, 10000, '2026-11-04', { category: 'Sueldo' });
  return { w, a, b, e1, e2, i1 };
}

describe('EJ-01 (D-08): caso base', () => {
  const { w, principal, ahorros, m1, m2, m3 } = ej01();
  const ms = w.movements;
  const netFlowFilter = explain({ kind: 'summary', base: NOV, currency: XXX, field: 'netFlow' });
  run([
    ['saldo Principal a 11-30', () => bal(principal, ms, '2026-11-30'), 118000],
    ['saldo Ahorros a 11-30', () => bal(ahorros, ms, '2026-11-30'), 20000],
    ['combinado XXX', () => combined(w, ms, '2026-11-30'), [[XXX, 138000, 0]]],
    [
      'Nov {income, gross, refunds, net, netFlow}',
      () => novTuple(w),
      [[50000, 12000, 0, 12000, 38000]],
    ],
    [
      'efecto de m3: −20000 + 20000',
      () => [accountEffect(m3, principal.id), accountEffect(m3, ahorros.id)],
      [-20000, 20000],
    ],
    ['saldo Principal a 10-31 (R-06)', () => bal(principal, ms, '2026-10-31'), 0],
    ['saldo Principal a 11-04', () => bal(principal, ms, '2026-11-04'), 150000],
    [
      'explain(netFlow) en orden canónico DESC',
      () => applyFilter(ms, netFlowFilter, w.ctx()).map((m) => m.id),
      [m2.id, m1.id],
    ],
    [
      'listTotal(explain(netFlow)) = netFlow',
      () => listTotal(ms, netFlowFilter, w.ctx()),
      [money(38000)],
    ],
    [
      'summarize(buckets agregados) = oráculo',
      () => summarize(aggregateBuckets(ms.map(toBucket)), null).map(tuple),
      [[50000, 12000, 0, 12000, 38000]],
    ],
  ]);
});

describe('EJ-02 (D-05): tarjeta, pago parcial y total', () => {
  const w = new World();
  const banco = w.account('Banco', { opening: 500000 });
  const tarjeta = w.account('Tarjeta', {
    kind: 'credit_card',
    opening: -100000,
    creditLimit: 500000,
  });
  w.expense(tarjeta, 30000, '2026-11-04');
  w.expense(tarjeta, 20000, '2026-11-06');
  w.transfer(banco, tarjeta, 60000, '2026-11-15');
  w.transfer(banco, tarjeta, 90000, '2026-11-25');
  const ms = w.movements;
  const avail = (asOf: string) => availableCredit(tarjeta, balanceOf(tarjeta, ms, d(asOf)));
  run([
    [
      'deuda inicial capturada en modo debt',
      () => parseOpeningBalanceInput('1.000,00', XXX, ES, 'debt', TEST_CURRENCIES),
      { ok: true, value: -100000 },
    ],
    ['combinado inicial', () => combined(w, ms, '2026-11-01'), [[XXX, 400000, 0]]],
    ['11-06: tarjeta', () => bal(tarjeta, ms, '2026-11-06'), -150000],
    ['11-06: combinado', () => combined(w, ms, '2026-11-06'), [[XXX, 350000, 0]]],
    ['11-06: disponible', () => avail('2026-11-06'), 350000],
    ['11-15: banco', () => bal(banco, ms, '2026-11-15'), 440000],
    ['11-15: tarjeta', () => bal(tarjeta, ms, '2026-11-15'), -90000],
    ['11-15: combinado', () => combined(w, ms, '2026-11-15'), [[XXX, 350000, 0]]],
    ['11-30: banco', () => bal(banco, ms, '2026-11-30'), 350000],
    ['11-30: tarjeta', () => bal(tarjeta, ms, '2026-11-30'), 0],
    ['11-30: combinado', () => combined(w, ms, '2026-11-30'), [[XXX, 350000, 0]]],
    ['11-30: disponible', () => avail('2026-11-30'), 500000],
    ['Nov: los pagos no son gasto', () => novTuple(w), [[0, 50000, 0, 50000, -50000]]],
  ]);
});

describe('EJ-03 (D-06): reembolso parcial, total y excedente', () => {
  const { w, cuenta, g1, afterR1, r2Result, r3Result, r4Result } = ej03();
  const tiendaA = w.merchant('Tienda A');
  const ranking = () =>
    merchantRanking(w.movements, NOV, 'amount', w.ctx())[0]?.rows.find(
      (r) => r.merchantId === tiendaA.id,
    );
  run([
    ['tras r1: Nov', () => novTuple(w, afterR1), [[0, 10000, 3000, 7000, -7000]]],
    ['tras r1: saldo', () => bal(cuenta, afterR1, '2026-11-30'), 93000],
    [
      'r2 (7500 con 7000 disponibles): rechazo',
      () => codes(r2Result),
      ['REFUND_EXCEEDS_REMAINING'],
    ],
    ['r3 (7000): aceptado', () => r3Result.ok, true],
    ['r4 (1 con 0 disponible): rechazo', () => codes(r4Result), ['REFUND_EXCEEDS_REMAINING']],
    ['final: Nov', () => novTuple(w), [[0, 10000, 10000, 0, 0]]],
    ['final: saldo', () => bal(cuenta, w.movements, '2026-11-30'), 100000],
    [
      'final: Tienda A 1 compra, neto 0',
      () => [ranking()?.purchaseCount, ranking()?.netExpense],
      [1, 0],
    ],
    ['g1 sigue con su monto', () => g1.amountMinor, 10000],
  ]);
});

describe('EJ-04 (D-06): reembolso en el mes siguiente y neto negativo', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000, openingDate: '2026-10-01' });
  const g1 = w.expense(cuenta, 8000, '2026-10-28', { category: 'Hogar' });
  const octBefore = periodSummary([...w.movements], OCT, w.ctx()).map(tuple);
  w.refund(cuenta, 8000, '2026-11-03', { refundOf: g1 });
  w.expense(cuenta, 2000, '2026-11-20', { category: 'Hogar' });
  const hogar = () =>
    categoryBreakdown(w.movements, NOV, w.ctx())[0]?.rows.find(
      (r) => r.categoryId === g1.categoryId,
    );
  run([
    ['Oct antes de r1', () => octBefore, [[0, 8000, 0, 8000, -8000]]],
    [
      'Oct después de r1 (idéntico)',
      () => periodSummary(w.movements, OCT, w.ctx()).map(tuple),
      [[0, 8000, 0, 8000, -8000]],
    ],
    ['Nov', () => novTuple(w), [[0, 2000, 8000, -6000, 6000]]],
    [
      'Hogar en Nov: neto −6000, sin porcentaje',
      () => [hogar()?.netExpense, hogar()?.sharePermille],
      [-6000, null],
    ],
    ['saldo a 10-31', () => bal(cuenta, w.movements, '2026-10-31'), 92000],
    ['saldo a 11-30', () => bal(cuenta, w.movements, '2026-11-30'), 98000],
  ]);
});

describe('EJ-05 (D-15): multimoneda', () => {
  const { w, a, b } = ej05();
  const t = validateMovement(
    draft('transfer', 1000, a.id, '2026-11-05', { counterAccountId: b.id }),
    w.vctx('2026-11-30'),
  );
  run([
    [
      'periodSummary Nov por moneda',
      () => nov(w).map((s) => [s.currency, tuple(s)]),
      [
        [JPY, [10000, 3000, 0, 3000, 7000]],
        [XXX, [0, 20000, 0, 20000, -20000]],
      ],
    ],
    [
      'combinado por moneda',
      () => combined(w, w.movements, '2026-11-30'),
      [
        [JPY, 57000, 0],
        [XXX, 80000, 0],
      ],
    ],
    ['transferencia entre monedas: rechazo', () => codes(t), ['CURRENCY_MISMATCH']],
  ]);
});

describe('EJ-06: exponente 0 (JPY), locale es', () => {
  const w = new World();
  const yen = w.account('Yen', { kind: 'cash', currency: JPY });
  w.expense(yen, 1500, '2026-11-02');
  w.income(yen, 100000, '2026-11-03');
  run([
    ['parse 1500', () => parse('1500', JPY), 1500],
    ['parse 1.500', () => parse('1.500', JPY), 1500],
    ['parse 1500,5', () => parse('1500,5', JPY), 'TOO_MANY_DECIMALS'],
    ['parse 1500,0', () => parse('1500,0', JPY), 'TOO_MANY_DECIMALS'],
    ['parse 1500,', () => parse('1500,', JPY), 'TOO_MANY_DECIMALS'],
    ['saldo', () => bal(yen, w.movements, '2026-11-30'), 98500],
    [
      'CSV del saldo',
      () => formatCanonicalAmount(balanceOf(yen, w.movements, d('2026-11-30'))),
      '98500',
    ],
    ['promedio (1000, 1001)', () => divRoundHalfAwayFromZero(1000 + 1001, 2), 1001],
    ['promedio (−1000, −1001)', () => divRoundHalfAwayFromZero(-1000 - 1001, 2), -1001],
    ['promedio (1000, 1000, 1001)', () => divRoundHalfAwayFromZero(1000 + 1000 + 1001, 3), 1000],
  ]);
});

describe('EJ-07: exponente 3 (KWD), locale es', () => {
  const w = new World();
  const cuenta = w.account('Cuenta KWD', { currency: KWD, opening: 1000 });
  w.income(cuenta, 12345, '2026-11-02');
  w.expense(cuenta, 500, '2026-11-03');
  run([
    ['parse 12,345', () => parse('12,345', KWD), 12345],
    ['parse 0,001', () => parse('0,001', KWD), 1],
    ['parse 12,3', () => parse('12,3', KWD), 12300],
    ['parse 0,5', () => parse('0,5', KWD), 500],
    ['parse 12,3456', () => parse('12,3456', KWD), 'TOO_MANY_DECIMALS'],
    ['saldo', () => bal(cuenta, w.movements, '2026-11-30'), 12845],
    [
      'CSV del saldo',
      () => formatCanonicalAmount(balanceOf(cuenta, w.movements, d('2026-11-30'))),
      '12.845',
    ],
  ]);
});

describe('EJ-08 (D-02): límites y desbordamiento', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 999999999999 });
  for (let i = 0; i < 9006; i++) w.income(cuenta, 999999999999, '2026-11-02');
  const after9006 = [...w.movements];
  w.income(cuenta, 999999999999, '2026-11-03');
  run([
    ['parse 9.999.999.999,99', () => parse('9.999.999.999,99', XXX), 999999999999],
    ['parse 10.000.000.000,00', () => parse('10.000.000.000,00', XXX), 'AMOUNT_OUT_OF_RANGE'],
    ['parse 0,00', () => parse('0,00', XXX), 'AMOUNT_OUT_OF_RANGE'],
    ['parse 0,01', () => parse('0,01', XXX), 1],
    ['saldo tras 9006 ingresos', () => bal(cuenta, after9006, '2026-11-30'), 9006999999990993],
    [
      'el saldo sigue siendo entero seguro',
      () => 9006999999990993 <= Number.MAX_SAFE_INTEGER,
      true,
    ],
    [
      'un ingreso más: AmountOverflow, sin resultado',
      () => thrownCode(() => balanceOf(cuenta, w.movements, d('2026-11-30'))),
      'AMOUNT_OVERFLOW',
    ],
  ]);
});

describe('EJ-09 (D-03): formato y decimales de más', () => {
  run([
    ...(
      [
        ['12,345', 'TOO_MANY_DECIMALS'],
        ['12,30', 1230],
        ['12,3', 1230],
        ['12,', 1200],
        [',5', 50],
        ['  12,5 ', 1250],
        ['1.234,56', 123456],
        ['12.345', 1234500],
        ['0012,50', 1250],
        ['1.23,45', 'INVALID_FORMAT'],
        ['12,3,4', 'INVALID_FORMAT'],
        ['-5', 'INVALID_FORMAT'],
        ['1e3', 'INVALID_FORMAT'],
        ['12 345', 'INVALID_FORMAT'],
        [',', 'INVALID_FORMAT'],
        ['', 'EMPTY'],
      ] as const
    ).map(([text, expected]): Case => [
      `es ${JSON.stringify(text)}`,
      () => parse(text, XXX, ES),
      expected,
    ]),
    ['en-US "1,234.56"', () => parse('1,234.56', XXX, EN_US), 123456],
    ['en-US "12.345"', () => parse('12.345', XXX, EN_US), 'TOO_MANY_DECIMALS'],
  ]);
});

describe('EJ-10 (D-12): editar el monto recalcula', () => {
  const a = ej01();
  const edited = editMovement(
    a.m2,
    { ...draftOfMovement(a.m2), amountMinor: 15000 },
    a.w.vctx('2026-11-30'),
    { clock: fixedClock('2026-11-30T12:00:00.000Z', '2026-11-30') },
  );
  if (edited.ok) a.w.replace(edited.movement);
  const b = ej03();
  const below = validateMovement(
    { ...draftOfMovement(b.g1), amountMinor: 9000 },
    b.w.vctx('2026-11-30', { editing: b.g1 }),
  );
  run([
    ['a) edición aceptada', () => edited.ok, true],
    ['a) Principal', () => bal(a.principal, a.w.movements, '2026-11-30'), 115000],
    ['a) Ahorros', () => bal(a.ahorros, a.w.movements, '2026-11-30'), 20000],
    ['a) combinado', () => combined(a.w, a.w.movements, '2026-11-30'), [[XXX, 135000, 0]]],
    ['a) Nov', () => novTuple(a.w), [[50000, 15000, 0, 15000, 35000]]],
    [
      'b) g1 10000 → 9000 con 10000 reembolsado: rechazo',
      () => codes(below),
      ['EXPENSE_BELOW_REFUNDED'],
    ],
  ]);
});

function draftOfMovement(m: Movement) {
  return draft(m.type, m.amountMinor, m.accountId, m.occurredOn, {
    counterAccountId: m.counterAccountId,
    categoryId: m.categoryId,
    merchantId: m.merchantId,
    refundOfId: m.refundOfId,
    note: m.note,
  });
}

describe('EJ-11 (D-12): borrar recalcula', () => {
  const { w, principal, ahorros, m1, m3 } = ej01();
  w.replace(...deleteMovement(m3, w.movements, ts('2026-12-01T10:00:00.000Z')).changes);
  const afterM3 = [...w.movements];
  w.replace(...deleteMovement(m1, w.movements, ts('2026-12-01T10:00:01.000Z')).changes);
  run([
    ['tras borrar m3: Principal', () => bal(principal, afterM3, '2026-11-30'), 138000],
    ['tras borrar m3: Ahorros', () => bal(ahorros, afterM3, '2026-11-30'), 0],
    [
      'tras borrar m3: combinado sin cambio',
      () => combined(w, afterM3, '2026-11-30'),
      [[XXX, 138000, 0]],
    ],
    ['tras borrar m3: netFlow', () => nov(w, afterM3)[0]?.netFlow, 38000],
    [
      'm3 queda como tombstone (D-21)',
      () => afterM3.find((m) => m.id === m3.id)?.deletedAt,
      '2026-12-01T10:00:00.000Z',
    ],
    ['tras borrar m1: Principal', () => bal(principal, w.movements, '2026-11-30'), 88000],
    ['tras borrar m1: combinado', () => combined(w, w.movements, '2026-11-30'), [[XXX, 88000, 0]]],
    ['tras borrar m1: Nov', () => novTuple(w), [[0, 12000, 0, 12000, -12000]]],
  ]);
});

describe('EJ-12 (D-12, R-01): borrar un gasto con reembolso enlazado y deshacer', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000 });
  const g1 = w.expense(cuenta, 10000, '2026-11-05', { category: 'Ropa' });
  const r1 = w.refund(cuenta, 4000, '2026-11-12', { refundOf: g1 });
  const before = [...w.movements];
  const del = deleteMovement(g1, w.movements, ts('2026-12-01T10:00:00.000Z'));
  w.replace(...del.changes);
  const afterDelete = [...w.movements];
  w.replace(...undoDeleteMovement(del.snapshot, w.movements, ts('2026-12-01T10:00:03.000Z')));
  run([
    ['antes: saldo', () => bal(cuenta, before, '2026-11-30'), 94000],
    ['antes: Nov', () => novTuple(w, before), [[0, 10000, 4000, 6000, -6000]]],
    [
      'tras borrar: r1 existe sin enlace',
      () => afterDelete.find((m) => m.id === r1.id)?.refundOfId,
      null,
    ],
    ['tras borrar: saldo', () => bal(cuenta, afterDelete, '2026-11-30'), 104000],
    ['tras borrar: Nov', () => novTuple(w, afterDelete), [[0, 0, 4000, -4000, 4000]]],
    ['deshacer: saldo', () => bal(cuenta, w.movements, '2026-11-30'), 94000],
    ['deshacer: r1 vuelve a enlazar g1', () => w.get(r1.id).refundOfId, g1.id],
    ['deshacer: g1 vivo', () => w.get(g1.id).deletedAt, null],
  ]);
});

describe('EJ-13 (D-09, R-07): archivar conserva historial y saldo', () => {
  const { w, principal, ahorros, m3 } = ej01();
  const archive = archiveAccount(ahorros, w.movements, d('2026-12-01'));
  const archived: Account = { ...ahorros, archivedAt: ts('2026-12-01T10:00:00.000Z') };
  w.replaceAccount(archived);
  const atDec1 = combinedBalanceByCurrency(w.accounts, w.movements, d('2026-12-01'));
  const note = `Incluye ${formatMoney(money(atDec1[0]?.archivedAmountMinor ?? 0), ES, { table: TEST_CURRENCIES })} en cuentas archivadas`;
  const vctx = w.vctx('2026-12-01');
  const expenseInArchived = validateMovement(
    draft('expense', 5000, ahorros.id, '2026-12-01', { categoryId: w.category('Comida').id }),
    vctx,
  );
  const transferToArchived = validateMovement(
    draft('transfer', 5000, principal.id, '2026-12-01', { counterAccountId: ahorros.id }),
    vctx,
  );
  const accFilter: MovementFilter = { ...NOV, accountIds: [ahorros.id] };
  const canDelete = canDeleteAccount(archived, w.movements);
  const netFlowWhileArchived = nov(w)[0]?.netFlow;
  w.replaceAccount({ ...archived, archivedAt: null });
  const afterUnarchive = validateMovement(
    draft('expense', 5000, ahorros.id, '2026-12-02', { categoryId: w.category('Comida').id }),
    w.vctx('2026-12-02'),
  );
  w.expense(w.account$('Ahorros'), 5000, '2026-12-02', { category: 'Comida' });
  run([
    [
      'advertencia al archivar',
      () => [archive.warnings, archive.balance.amountMinor],
      [['NONZERO_BALANCE'], 20000],
    ],
    [
      'combinado a 12-01 con archivadas',
      () => atDec1.map((c) => [c.amountMinor, c.archivedAmountMinor]),
      [[138000, 20000]],
    ],
    ['nota R-07', () => note, 'Incluye 200,00 en cuentas archivadas'],
    ['netFlow de Nov', () => netFlowWhileArchived, 38000],
    [
      'filtro {Nov, [Ahorros]} → [m3]',
      () => applyFilter(w.movements, accFilter, w.ctx()).map((m) => m.id),
      [m3.id],
    ],
    ['listTotal del filtro', () => listTotal(w.movements, accFilter, w.ctx()), [money(20000)]],
    ['gasto en cuenta archivada', () => codes(expenseInArchived), ['ACCOUNT_ARCHIVED']],
    ['transferencia hacia cuenta archivada', () => codes(transferToArchived), ['ACCOUNT_ARCHIVED']],
    ['eliminar Ahorros', () => canDelete, { ok: false, error: 'ACCOUNT_HAS_MOVEMENTS' }],
    ['tras desarchivar, el gasto se acepta', () => afterUnarchive.ok, true],
    [
      'tras desarchivar: Ahorros',
      () => bal(w.account$('Ahorros'), w.movements, '2026-12-31'),
      15000,
    ],
    [
      'tras desarchivar: combinado a 12-31',
      () => combined(w, w.movements, '2026-12-31'),
      [[XXX, 133000, 0]],
    ],
  ]);
});

describe('EJ-14 (D-11): filtro por comercio = ranking', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000 });
  const a1 = w.expense(cuenta, 6000, '2026-11-02', { category: 'Compras', merchant: 'A' });
  const a2 = w.expense(cuenta, 2500, '2026-11-09', { category: 'Compras', merchant: 'A' });
  const ra = w.refund(cuenta, 1000, '2026-11-15', { refundOf: a1 });
  for (const day of ['03', '10', '17'])
    w.expense(cuenta, 2000, `2026-11-${day}`, { category: 'Compras', merchant: 'B' });
  w.expense(cuenta, 7500, '2026-11-20', { category: 'Compras', merchant: 'C' });
  w.expense(cuenta, 1000, '2026-11-21', { category: 'Compras' });
  const name = (id: string | null) => w.merchants.find((m) => m.id === id)?.name;
  const byAmount = () => merchantRanking(w.movements, NOV, 'amount', w.ctx())[0];
  const byFreq = () => merchantRanking(w.movements, NOV, 'frequency', w.ctx())[0];
  const refA: FigureRef = {
    kind: 'merchant',
    base: NOV,
    currency: XXX,
    merchantId: w.merchant('A').id,
    metric: 'amount',
  };
  const refB: FigureRef = {
    kind: 'merchant',
    base: NOV,
    currency: XXX,
    merchantId: w.merchant('B').id,
    metric: 'frequency',
  };
  run([
    [
      'ranking amount: A, C, B',
      () =>
        byAmount()?.rows.map((r) => [
          name(r.merchantId),
          r.netExpense,
          r.grossExpense,
          r.refunds,
          r.purchaseCount,
        ]),
      [
        ['A', 7500, 8500, 1000, 2],
        ['C', 7500, 7500, 0, 1],
        ['B', 6000, 6000, 0, 3],
      ],
    ],
    [
      'ranking frequency: B 3, A 2, C 1',
      () => byFreq()?.rows.map((r) => [name(r.merchantId), r.purchaseCount]),
      [
        ['B', 3],
        ['A', 2],
        ['C', 1],
      ],
    ],
    ['unassigned.netExpense', () => byAmount()?.unassigned.netExpense, 1000],
    [
      'explain(A, amount) → filas',
      () => applyFilter(w.movements, explain(refA), w.ctx()).map((m) => m.id),
      [ra.id, a2.id, a1.id],
    ],
    ['explain(A, amount): −listTotal', () => explainedValue(refA, w.movements, w.ctx()), 7500],
    [
      'explain(B, frequency) → 3 filas',
      () => applyFilter(w.movements, explain(refB), w.ctx()).length,
      3,
    ],
    ['Nov', () => novTuple(w), [[0, 23000, 1000, 22000, -22000]]],
    ['saldo', () => bal(cuenta, w.movements, '2026-11-30'), 78000],
  ]);
});

describe('EJ-15 (D-03, R-04): porcentajes por mayor resto', () => {
  const items = [
    { key: 'comida', sortName: 'Comida', amountMinor: 3335 },
    { key: 'ocio', sortName: 'Ocio', amountMinor: 3335 },
    { key: 'transporte', sortName: 'Transporte', amountMinor: 3330 },
  ];
  const naive = items.map((i) => divRoundHalfAwayFromZero(i.amountMinor * 1000, 10000));
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000, openingDate: '2026-10-01' });
  const ropaOct = w.expense(cuenta, 5000, '2026-10-20', { category: 'Ropa' });
  w.expense(cuenta, 10000, '2026-11-02', { category: 'Comida' });
  w.expense(cuenta, 10000, '2026-11-03', { category: 'Ocio' });
  w.expense(cuenta, 10000, '2026-11-04', { category: 'Transporte' });
  w.refund(cuenta, 3000, '2026-11-10', { refundOf: ropaOct });
  w.expense(cuenta, 1000, '2026-11-12', { category: 'Ropa' });
  const cname = (id: string) => w.categories.find((c) => c.id === id)?.name;
  const breakdown = () => categoryBreakdown(w.movements, NOV, w.ctx())[0];
  run([
    [
      'a) redondeo ingenuo suma 1001',
      () => [naive, naive.reduce((s, x) => s + x, 0)],
      [[334, 334, 333], 1001],
    ],
    [
      'a) mayor resto 334 / 333 / 333',
      () => Object.fromEntries(largestRemainderPermille(items)),
      { comida: 334, ocio: 333, transporte: 333 },
    ],
    [
      'b) filas: permil y Ropa sin porcentaje',
      () => breakdown()?.rows.map((r) => [cname(r.categoryId), r.netExpense, r.sharePermille]),
      [
        ['Comida', 10000, 334],
        ['Ocio', 10000, 333],
        ['Transporte', 10000, 333],
        ['Ropa', -2000, null],
      ],
    ],
    ['b) shareBase', () => breakdown()?.shareBase, 30000],
    ['b) totalNetExpense', () => breakdown()?.totalNetExpense, 28000],
    [
      'b) Nov: bruto, reembolsos, neto',
      () => nov(w).map((s) => [s.grossExpense, s.refunds, s.netExpense]),
      [[31000, 3000, 28000]],
    ],
  ]);
});

describe('EJ-16: evolución mensual con un mes vacío', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { openingDate: '2026-09-01' });
  const ahorro = w.account('Ahorro', { openingDate: '2026-09-01' });
  w.income(cuenta, 100000, '2026-09-01');
  w.expense(cuenta, 30000, '2026-09-15');
  w.transfer(cuenta, ahorro, 10000, '2026-10-10');
  const g = w.expense(cuenta, 20000, '2026-11-05');
  w.refund(cuenta, 5000, '2026-11-20', { refundOf: g });
  const range = { from: '2026-09' as YearMonth, to: '2026-11' as YearMonth };
  const series = () => monthlyEvolution(w.movements, NO_FILTER, range, w.ctx());
  run([
    [
      'puntos por mes (10 aparece en cero)',
      () => series().map((s) => [s.currency, s.points.map((p) => [p.month, tuple(p)])]),
      [
        [
          XXX,
          [
            ['2026-09', [100000, 30000, 0, 30000, 70000]],
            ['2026-10', [0, 0, 0, 0, 0]],
            ['2026-11', [0, 20000, 5000, 15000, -15000]],
          ],
        ],
      ],
    ],
    ['combinado a 11-30', () => combined(w, w.movements, '2026-11-30'), [[XXX, 55000, 0]]],
    [
      'combinado = 70000 + 0 − 15000',
      () => series()[0]?.points.reduce((s, p) => s + p.netFlow, 0),
      55000,
    ],
  ]);
});

describe('EJ-17 (D-10): cruce de medianoche y cambio de zona', () => {
  const instant = ts('2026-12-01T04:30:00.000Z');
  const w = new World();
  const cuenta = w.account('Cuenta');
  const todayBogota = civilDateAt(instant, -300);
  const late = w.expense(cuenta, 4500, todayBogota, { createdAt: instant });
  const early = w.expense(cuenta, 1000, '2026-11-30', { createdAt: '2026-11-30T15:00:00.000Z' });
  run([
    ['hoy en UTC−05:00', () => todayBogota, '2026-11-30'],
    ['hoy en UTC+09:00', () => civilDateAt(instant, 540), '2026-12-01'],
    ['Nov grossExpense (antes y después del viaje)', () => nov(w)[0]?.grossExpense, 5500],
    ['diciembre: sin resumen', () => periodSummary(w.movements, DEC, w.ctx()), []],
    [
      'orden canónico DESC',
      () => applyFilter(w.movements, NO_FILTER, w.ctx()).map((m) => m.id),
      [late.id, early.id],
    ],
  ]);
});

describe('EJ-18: validaciones de transferencia y fecha', () => {
  const { w, principal, ahorros } = ej01();
  const v = (dr: ReturnType<typeof draft>) => validateMovement(dr, w.vctx('2026-11-30'));
  const comida = w.category('Comida').id;
  const beforeOpening = v(
    draft('expense', 1000, principal.id, '2026-10-31', { categoryId: comida }),
  );
  run([
    [
      'transfer Principal→Principal',
      () =>
        codes(
          v(
            draft('transfer', 1000, principal.id, '2026-11-20', { counterAccountId: principal.id }),
          ),
        ),
      ['SAME_ACCOUNT'],
    ],
    [
      'transfer con categoría',
      () =>
        codes(
          v(
            draft('transfer', 1000, principal.id, '2026-11-20', {
              counterAccountId: ahorros.id,
              categoryId: comida,
            }),
          ),
        ),
      ['CATEGORY_NOT_ALLOWED'],
    ],
    [
      'transfer de 0',
      () =>
        codes(
          v(draft('transfer', 0, principal.id, '2026-11-20', { counterAccountId: ahorros.id })),
        ),
      ['AMOUNT_OUT_OF_RANGE'],
    ],
    [
      'expense el 10-31: se acepta con aviso',
      () => [beforeOpening.ok, beforeOpening.warnings],
      [true, ['BEFORE_OPENING_DATE']],
    ],
    [
      'expense sin categoría',
      () => codes(v(draft('expense', 1000, principal.id, '2026-11-20'))),
      ['CATEGORY_REQUIRED'],
    ],
  ]);
});

describe('EJ-19: filtro por cuenta con transferencias', () => {
  const { w, principal, ahorros } = ej01();
  const s = (ids: Account[]) =>
    nov(w, w.movements, { ...NOV, accountIds: ids.map((a) => a.id) })[0];
  const outRef: FigureRef = {
    kind: 'summary',
    base: { ...NOV, accountIds: [principal.id] },
    currency: XXX,
    field: 'transfersOut',
  };
  run([
    ['a) [Ahorros]: tupla', () => tuple(s([ahorros])), [0, 0, 0, 0, 0]],
    [
      'a) [Ahorros]: cuentas',
      () => s([ahorros])?.accounts,
      { transfersIn: 20000, transfersOut: 0, balanceChange: 20000 },
    ],
    ['b) [Principal]: tupla', () => tuple(s([principal])), [50000, 12000, 0, 12000, 38000]],
    [
      'b) [Principal]: cuentas',
      () => s([principal])?.accounts,
      { transfersIn: 0, transfersOut: 20000, balanceChange: 18000 },
    ],
    [
      'b) explain(transfersOut): −listTotal',
      () => explainedValue(outRef, w.movements, w.ctx()),
      20000,
    ],
    ['c) [Principal, Ahorros]: netFlow', () => s([principal, ahorros])?.netFlow, 38000],
    [
      'c) [Principal, Ahorros]: cuentas (interna)',
      () => s([principal, ahorros])?.accounts,
      { transfersIn: 0, transfersOut: 0, balanceChange: 38000 },
    ],
    [
      'saldo explicado: listTotal',
      () =>
        listTotal(
          w.movements,
          { ...NO_FILTER, dateTo: d('2026-11-30'), accountIds: [principal.id] },
          w.ctx(),
        ),
      [money(18000)],
    ],
    [
      'saldo explicado: 100000 + 18000',
      () =>
        explainedValue(
          { kind: 'balance', currency: XXX, accountIds: [principal.id], asOf: d('2026-11-30') },
          w.movements,
          w.ctx(),
        ),
      118000,
    ],
  ]);
});

describe('EJ-20 (§6.6): edición que cambia cuenta, moneda o tipo', () => {
  const { w, a, b, e1, i1 } = ej05();
  const clock = { clock: fixedClock('2026-11-30T12:00:00.000Z', '2026-11-30') };
  const toB = { ...draftOfMovement(e1), accountId: b.id };
  const noReentry = validateMovement(toB, w.vctx('2026-11-30', { editing: e1 }));
  const reentered = editMovement(
    e1,
    { ...toB, amountMinor: 3000 },
    w.vctx('2026-11-30', { amountReentered: true }),
    clock,
  );
  const after = new World();
  Object.assign(after, { accounts: w.accounts, categories: w.categories, merchants: w.merchants });
  after.movements = w.movements.map((m) =>
    reentered.ok && m.id === e1.id ? reentered.movement : m,
  );
  const sueldo = w.category('Sueldo', 'income').id;
  const toExpense = validateMovement(
    { ...draftOfMovement(i1), type: 'expense', categoryId: sueldo },
    w.vctx('2026-11-30', { editing: i1 }),
  );
  const toTransfer = validateMovement(
    { ...draftOfMovement(e1), type: 'transfer', counterAccountId: a.id },
    w.vctx('2026-11-30', { editing: e1 }),
  );
  run([
    ['e1 → B sin recapturar', () => codes(noReentry), ['AMOUNT_REQUIRED_ON_CURRENCY_CHANGE']],
    [
      'recapturado: aceptado',
      () => [reentered.ok, reentered.ok && reentered.movement.currency],
      [true, JPY],
    ],
    ['recapturado: A', () => bal(a, after.movements, '2026-11-30'), 100000],
    ['recapturado: B', () => bal(b, after.movements, '2026-11-30'), 54000],
    [
      'recapturado: Nov (XXX ya no aparece)',
      () => nov(after).map((s) => [s.currency, tuple(s)]),
      [[JPY, [10000, 6000, 0, 6000, 4000]]],
    ],
    ['i1 → expense con categoría Sueldo', () => codes(toExpense), ['CATEGORY_KIND_MISMATCH']],
    [
      'e1 → transfer con destino A y categoría',
      () => codes(toTransfer),
      ['SAME_ACCOUNT', 'CATEGORY_NOT_ALLOWED'],
    ],
  ]);
});

describe('EJ-21 (R-05, R-06): fecha futura y movimiento anterior a la apertura', () => {
  const w = new World();
  const cuenta = w.account('Cuenta', { opening: 100000, openingDate: '2026-11-10' });
  const otros = w.category('Otros').id;
  const vExpense = validateMovement(
    draft('expense', 5000, cuenta.id, '2026-11-05', { categoryId: otros }),
    w.vctx('2026-12-10'),
  );
  const vIncome = validateMovement(
    draft('income', 20000, cuenta.id, '2026-12-20'),
    w.vctx('2026-12-10'),
  );
  w.expense(cuenta, 5000, '2026-11-05', { category: 'Otros' });
  w.income(cuenta, 20000, '2026-12-20');
  const balanceRef = (asOf: string): FigureRef => ({
    kind: 'balance',
    currency: XXX,
    accountIds: [cuenta.id],
    asOf: d(asOf),
  });
  run([
    [
      'gasto anterior a la apertura: aviso',
      () => [vExpense.ok, vExpense.warnings],
      [true, ['BEFORE_OPENING_DATE']],
    ],
    ['ingreso futuro: aviso', () => [vIncome.ok, vIncome.warnings], [true, ['FUTURE_DATE']]],
    ['saldo a 11-04', () => bal(cuenta, w.movements, '2026-11-04'), 0],
    ['saldo a 11-09 (sin saldo inicial)', () => bal(cuenta, w.movements, '2026-11-09'), -5000],
    ['saldo a 11-10', () => bal(cuenta, w.movements, '2026-11-10'), 95000],
    ['saldo actual (12-10)', () => bal(cuenta, w.movements, '2026-12-10'), 95000],
    ['saldo a 12-20', () => bal(cuenta, w.movements, '2026-12-20'), 115000],
    ['Nov', () => novTuple(w), [[0, 5000, 0, 5000, -5000]]],
    [
      'Dic (el futuro cuenta en su período)',
      () => periodSummary(w.movements, DEC, w.ctx()).map(tuple),
      [[20000, 0, 0, 0, 20000]],
    ],
    [
      'saldo explicado a 11-09',
      () => explainedValue(balanceRef('2026-11-09'), w.movements, w.ctx()),
      -5000,
    ],
    [
      'saldo explicado a 12-10',
      () => explainedValue(balanceRef('2026-12-10'), w.movements, w.ctx()),
      95000,
    ],
  ]);
});
