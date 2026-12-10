/** Generadores fast-check de mundos, filtros y cifras (ARCHITECTURE §7). */
import * as fc from 'fast-check';
import {
  MOVEMENT_TYPES,
  NO_FILTER,
  makeDomainContext,
  normalizeName,
  type Account,
  type AccountId,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type DomainContext,
  type FigureRef,
  type Merchant,
  type MerchantId,
  type Movement,
  type MovementFilter,
  type MovementId,
  type MovementType,
  type TransferScope,
  type UtcTimestamp,
  type YearMonth,
} from '../index';
import { testUuid, XXX, YYY } from './builders';

const T0 = ts('2026-01-01T00:00:00.000Z');
function ts(s: string): UtcTimestamp {
  return s as UtcTimestamp;
}

export interface GenWorld {
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly merchants: readonly Merchant[];
  readonly movements: readonly Movement[];
  readonly ctx: DomainContext;
}

/** Catálogo fijo: 3 cuentas XXX, 2 cuentas YYY (una archivada), categorías y comercios. */
const ACCOUNT_SPECS: readonly [string, CurrencyCode, string, boolean][] = [
  ['Principal', XXX, '2026-09-01', false],
  ['Ahorros', XXX, '2026-10-15', false],
  ['Tarjeta', XXX, '2026-09-01', true],
  ['Yen', YYY, '2026-09-01', false],
  ['Yen 2', YYY, '2026-11-01', false],
];
export const ACCOUNTS: readonly Account[] = ACCOUNT_SPECS.map(
  ([name, currency, openingDate, archived], i) => ({
    id: testUuid(100 + i) as AccountId,
    name,
    kind: 'bank',
    currency,
    openingBalanceMinor: (i % 3) * 50000 - 20000,
    openingDate: openingDate as CivilDate,
    institutionId: null,
    creditLimitMinor: null,
    archivedAt: archived ? ts('2026-11-15T00:00:00.000Z') : null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  }),
);
const CATEGORY_SPECS: readonly [string, 'expense' | 'income'][] = [
  ['Comida', 'expense'],
  ['Ocio', 'expense'],
  ['Transporte', 'expense'],
  ['Sueldo', 'income'],
  ['Ventas', 'income'],
];
export const CATEGORIES: readonly Category[] = CATEGORY_SPECS.map(([name, kind], i) => ({
  id: testUuid(200 + i) as CategoryId,
  kind,
  name,
  normalizedName: normalizeName(name),
  sortOrder: i,
  archivedAt: null,
  createdAt: T0,
  updatedAt: T0,
  deletedAt: null,
}));
export const MERCHANTS: readonly Merchant[] = ['Tienda A', 'Café Ñandú', 'Kiosco'].map(
  (name, i) => ({
    id: testUuid(300 + i) as MerchantId,
    name,
    normalizedName: normalizeName(name),
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  }),
);
const EXPENSE_CATS = CATEGORIES.filter((c) => c.kind === 'expense');
const INCOME_CATS = CATEGORIES.filter((c) => c.kind === 'income');
const NOTES = [null, 'cena con amigos', 'Pago CAFÉ', 'regalo'];

const DATES: readonly string[] = (() => {
  const out: string[] = [];
  for (const [m, days] of [
    ['09', 30],
    ['10', 31],
    ['11', 30],
    ['12', 31],
  ] as const) {
    for (let day = 1; day <= days; day += 3) out.push(`2026-${m}-${String(day).padStart(2, '0')}`);
  }
  return out;
})();

const rawMovement = fc.record({
  type: fc.constantFrom<MovementType>(...MOVEMENT_TYPES),
  amount: fc.oneof(
    fc.integer({ min: 1, max: 100_000 }),
    fc.integer({ min: 1, max: 999_999_999_999 }),
  ),
  account: fc.nat({ max: ACCOUNTS.length - 1 }),
  counterOffset: fc.integer({ min: 1, max: ACCOUNTS.length - 1 }),
  category: fc.nat({ max: 10 }),
  merchant: fc.integer({ min: -1, max: MERCHANTS.length - 1 }),
  date: fc.constantFrom(...DATES),
  createdSecond: fc.nat({ max: 50 }),
  note: fc.constantFrom(...NOTES),
  deletedRoll: fc.nat({ max: 9 }),
  refundLink: fc.nat({ max: 20 }),
});

function toMovement(
  raw: {
    type: MovementType;
    amount: number;
    account: number;
    counterOffset: number;
    category: number;
    merchant: number;
    date: string;
    createdSecond: number;
    note: string | null;
    deletedRoll: number;
    refundLink: number;
  },
  i: number,
  prev: readonly Movement[],
): Movement {
  const account = ACCOUNTS[raw.account]!;
  const base = {
    id: testUuid(10_000 + i) as MovementId,
    amountMinor: raw.amount,
    currency: account.currency,
    accountId: account.id,
    occurredOn: raw.date as CivilDate,
    note: raw.note,
    createdAt: ts(`${raw.date}T12:00:${String(raw.createdSecond).padStart(2, '0')}.000Z`),
    updatedAt: ts(`${raw.date}T12:00:${String(raw.createdSecond).padStart(2, '0')}.000Z`),
    deletedAt: raw.deletedRoll === 0 ? ts('2026-12-31T00:00:00.000Z') : null,
  };
  const merchantId = raw.merchant < 0 ? null : MERCHANTS[raw.merchant]!.id;
  switch (raw.type) {
    case 'income': {
      const categoryId = raw.category >= INCOME_CATS.length ? null : INCOME_CATS[raw.category]!.id;
      return {
        ...base,
        type: 'income',
        categoryId,
        merchantId: null,
        counterAccountId: null,
        refundOfId: null,
      };
    }
    case 'expense':
      return {
        ...base,
        type: 'expense',
        categoryId: EXPENSE_CATS[raw.category % EXPENSE_CATS.length]!.id,
        merchantId,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'refund': {
      const targets = prev.filter((m) => m.type === 'expense' && m.currency === account.currency);
      const target = raw.refundLink < targets.length ? targets[raw.refundLink]! : null;
      return {
        ...base,
        type: 'refund',
        categoryId: target?.categoryId ?? EXPENSE_CATS[raw.category % EXPENSE_CATS.length]!.id,
        merchantId: target === null ? merchantId : target.merchantId,
        counterAccountId: null,
        refundOfId: target?.id ?? null,
      };
    }
    case 'transfer': {
      const sameCurrency = ACCOUNTS.filter(
        (a) => a.currency === account.currency && a.id !== account.id,
      );
      const counter = sameCurrency[raw.counterOffset % sameCurrency.length]!;
      return {
        ...base,
        type: 'transfer',
        categoryId: null,
        merchantId: null,
        counterAccountId: counter.id,
        refundOfId: null,
      };
    }
  }
}

export const worldArb: fc.Arbitrary<GenWorld> = fc
  .array(rawMovement, { minLength: 8, maxLength: 60, size: 'large' })
  .map((raws) => {
    const movements: Movement[] = [];
    raws.forEach((raw, i) => movements.push(toMovement(raw, i, movements)));
    return {
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      merchants: MERCHANTS,
      movements,
      ctx: makeDomainContext({ accounts: ACCOUNTS, categories: CATEGORIES, merchants: MERCHANTS }),
    };
  });

/** null (sin restricción) 3 de cada 4 veces: filtros realistas, no vacíos casi siempre. */
const maybe = <T>(arb: fc.Arbitrary<T>): fc.Arbitrary<T | null> =>
  fc.oneof({ arbitrary: fc.constant(null), weight: 3 }, { arbitrary: arb, weight: 1 });
const subset = <T>(xs: readonly T[]): fc.Arbitrary<readonly T[] | null> =>
  maybe(fc.subarray([...xs], { minLength: 1 }));

export const filterArb: fc.Arbitrary<MovementFilter> = fc
  .record({
    from: maybe(fc.constantFrom(...DATES)),
    to: maybe(fc.constantFrom(...DATES)),
    accountIds: subset(ACCOUNTS.map((a) => a.id)),
    scope: maybe(fc.constantFrom<TransferScope>('incoming', 'outgoing', 'internal')),
    categoryIds: subset<CategoryId | null>([null, ...CATEGORIES.map((c) => c.id)]),
    merchantIds: subset<MerchantId | null>([null, ...MERCHANTS.map((m) => m.id)]),
    types: subset(MOVEMENT_TYPES),
    currencies: subset([XXX, YYY]),
    text: maybe(fc.constantFrom('café', 'CENA', 'ocio', 'zzz', ' ')),
  })
  .map((r): MovementFilter => {
    const [from, to] =
      r.from !== null && r.to !== null && r.from > r.to ? [r.to, r.from] : [r.from, r.to];
    const useScope = r.scope !== null && r.accountIds !== null;
    return {
      ...NO_FILTER,
      dateFrom: from as CivilDate | null,
      dateTo: to as CivilDate | null,
      accountIds: r.accountIds,
      transferScope: useScope ? r.scope : null,
      categoryIds: useScope ? null : r.categoryIds,
      merchantIds: useScope ? null : r.merchantIds,
      types: useScope ? ['transfer'] : r.types,
      currencies: r.currencies,
      text: useScope ? null : r.text,
    };
  });

const MONTHS: readonly YearMonth[] = ['2026-09', '2026-10', '2026-11', '2026-12'] as YearMonth[];

const ACCOUNT_FIELDS = ['transfersIn', 'transfersOut', 'balanceChange'] as const;

export const figureRefArb: fc.Arbitrary<FigureRef> = fc.oneof(
  fc.record({
    kind: fc.constant('summary' as const),
    base: filterArb,
    currency: fc.constantFrom(XXX, YYY),
    field: fc.constantFrom('income', 'grossExpense', 'refunds', 'netExpense', 'netFlow' as const),
  }),
  // transfersIn/Out y balanceChange requieren cuentas en la base (§5.4).
  fc.record({
    kind: fc.constant('summary' as const),
    base: fc
      .tuple(
        filterArb,
        fc.subarray(
          ACCOUNTS.map((a) => a.id),
          { minLength: 1 },
        ),
      )
      .map(([f, ids]) => ({ ...f, accountIds: f.accountIds ?? ids })),
    currency: fc.constantFrom(XXX, YYY),
    field: fc.constantFrom(...ACCOUNT_FIELDS),
  }),
  fc.record({
    kind: fc.constant('category' as const),
    base: filterArb,
    currency: fc.constantFrom(XXX, YYY),
    categoryId: fc.constantFrom(...EXPENSE_CATS.map((c) => c.id)),
    field: fc.constantFrom('grossExpense', 'refunds', 'netExpense' as const),
  }),
  fc.record({
    kind: fc.constant('merchant' as const),
    base: filterArb,
    currency: fc.constantFrom(XXX, YYY),
    merchantId: fc.constantFrom<MerchantId | null>(null, ...MERCHANTS.map((m) => m.id)),
    metric: fc.constantFrom('amount', 'frequency' as const),
  }),
  fc.record({
    kind: fc.constant('month' as const),
    base: filterArb,
    currency: fc.constantFrom(XXX, YYY),
    month: fc.constantFrom(...MONTHS),
    field: fc.constantFrom('income', 'grossExpense', 'refunds', 'netExpense', 'netFlow' as const),
  }),
  fc.record({
    kind: fc.constant('balance' as const),
    currency: fc.constantFrom(XXX, YYY),
    accountIds: fc.subarray(
      ACCOUNTS.map((a) => a.id),
      { minLength: 1 },
    ),
    asOf: fc.constantFrom(...DATES).map((s) => s as CivilDate),
  }),
);
