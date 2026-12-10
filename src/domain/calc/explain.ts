import { InvalidArgument } from '../errors';
import { addMinor, negateMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import type { DomainContext } from '../model/context';
import { periodRange } from '../model/dates';
import type {
  Account,
  AccountId,
  CategoryId,
  CivilDate,
  MerchantId,
  Movement,
  MovementType,
  YearMonth,
} from '../model/types';
import { applyFilter, NO_FILTER, type MovementFilter } from '../filter/filter';
import { balanceOf } from './balance';
import { categoryBreakdown } from './breakdown';
import { monthlyEvolution } from './evolution';
import { listTotal, periodSummary } from './oracle';
import { merchantRanking, type RankingMetric } from './ranking';

export type SummaryField =
  | 'income'
  | 'grossExpense'
  | 'refunds'
  | 'netExpense'
  | 'netFlow'
  | 'transfersIn'
  | 'transfersOut'
  | 'balanceChange';
export type CategoryField = 'grossExpense' | 'refunds' | 'netExpense';
export type MonthField = 'income' | 'grossExpense' | 'refunds' | 'netExpense' | 'netFlow';

/** Referencia a una cifra del panel (§5.5, D-11). */
export type FigureRef =
  | {
      readonly kind: 'summary';
      readonly base: MovementFilter;
      readonly currency: CurrencyCode;
      readonly field: SummaryField;
    }
  | {
      readonly kind: 'category';
      readonly base: MovementFilter;
      readonly currency: CurrencyCode;
      readonly categoryId: CategoryId;
      readonly field: CategoryField;
    }
  | {
      readonly kind: 'merchant';
      readonly base: MovementFilter;
      readonly currency: CurrencyCode;
      readonly merchantId: MerchantId | null;
      readonly metric: RankingMetric;
    }
  | {
      readonly kind: 'month';
      readonly base: MovementFilter;
      readonly currency: CurrencyCode;
      readonly month: YearMonth;
      readonly field: MonthField;
    }
  | {
      readonly kind: 'balance';
      readonly currency: CurrencyCode;
      readonly accountIds: readonly AccountId[];
      readonly asOf: CivilDate;
    };

/** Tipos y signo de cada campo: cifra = signo × listTotal (tabla de §5.5). */
const FIELD_TYPES: Readonly<
  Record<
    Exclude<SummaryField, 'transfersIn' | 'transfersOut' | 'balanceChange'>,
    readonly MovementType[]
  >
> = {
  income: ['income'],
  grossExpense: ['expense'],
  refunds: ['refund'],
  netExpense: ['expense', 'refund'],
  netFlow: ['income', 'expense', 'refund'],
};
const NEGATIVE_FIELDS: readonly string[] = ['grossExpense', 'netExpense', 'transfersOut'];

/** Restringe una dimensión: si la base ya la restringe, se intersecta (puede quedar vacía: cifra 0). */
function narrow<T>(base: readonly T[] | null, values: readonly T[]): readonly T[] {
  return base === null ? values : values.filter((v) => base.includes(v));
}

/** transfersIn/transfersOut/balanceChange solo existen con filter.accountIds ≠ null (§5.4). */
function requireAccounts(base: MovementFilter, field: SummaryField): void {
  if (base.accountIds === null) throw new InvalidArgument(`${field} requires base.accountIds`);
}

/**
 * Cifra → filtro que la explica (§5.5): la base con currencies = [currency] y la restricción del
 * campo. Si la base ya restringe una dimensión, se intersecta; una lista vacía resultante significa
 * que la cifra es 0 por construcción (validateFilter la marcaría como EMPTY_LIST).
 */
export function explain(ref: FigureRef): MovementFilter {
  if (ref.kind === 'balance') {
    return {
      ...NO_FILTER,
      accountIds: ref.accountIds,
      dateTo: ref.asOf,
      currencies: [ref.currency],
    };
  }
  const base: MovementFilter = {
    ...ref.base,
    currencies: narrow(ref.base.currencies, [ref.currency]),
  };
  switch (ref.kind) {
    case 'summary':
      switch (ref.field) {
        case 'transfersIn':
        case 'transfersOut': {
          requireAccounts(ref.base, ref.field);
          const scope = ref.field === 'transfersIn' ? 'incoming' : 'outgoing';
          // El alcance también se intersecta: si la base pide otro alcance, la cifra es 0 (types = []).
          const conflict = base.transferScope !== null && base.transferScope !== scope;
          return {
            ...base,
            types: conflict ? [] : narrow(base.types, ['transfer']),
            transferScope: scope,
          };
        }
        case 'balanceChange':
          requireAccounts(ref.base, ref.field);
          return base;
        default:
          return { ...base, types: narrow(base.types, FIELD_TYPES[ref.field]) };
      }
    case 'category':
      return {
        ...base,
        categoryIds: narrow(base.categoryIds, [ref.categoryId]),
        types: narrow(base.types, FIELD_TYPES[ref.field]),
      };
    case 'merchant':
      return {
        ...base,
        merchantIds: narrow(base.merchantIds, [ref.merchantId]),
        types: narrow(base.types, ref.metric === 'amount' ? ['expense', 'refund'] : ['expense']),
      };
    case 'month': {
      const { from, to } = periodRange({ kind: 'month', month: ref.month });
      return {
        ...base,
        dateFrom: from,
        dateTo: to,
        types: narrow(base.types, FIELD_TYPES[ref.field]),
      };
    }
  }
}

function listTotalIn(
  ms: readonly Movement[],
  f: MovementFilter,
  currency: CurrencyCode,
  ctx: DomainContext,
): MinorUnits {
  return listTotal(ms, f, ctx).find((m) => m.currency === currency)?.amountMinor ?? 0;
}

function liveAccountsOf(
  ref: { readonly accountIds: readonly AccountId[]; readonly currency: CurrencyCode },
  ctx: DomainContext,
) {
  return [...new Set(ref.accountIds)]
    .map((id) => ctx.accountsById.get(id))
    .filter(
      (a): a is Account => a !== undefined && a.deletedAt === null && a.currency === ref.currency,
    );
}

/**
 * Valor de la cifra calculado desde la lista que la explica: signo × listTotal, número de filas
 * (frecuencia) o Σ saldos iniciales vigentes a asOf + listTotal (saldo; "Saldo explicado", EJ-19, EJ-21).
 */
export function explainedValue(
  ref: FigureRef,
  movements: readonly Movement[],
  ctx: DomainContext,
): number {
  const f = explain(ref);
  if (ref.kind === 'balance') {
    const opening = liveAccountsOf(ref, ctx)
      .filter((a) => a.openingDate <= ref.asOf)
      .reduce((acc, a) => addMinor(acc, a.openingBalanceMinor), 0);
    return addMinor(opening, listTotalIn(movements, f, ref.currency, ctx));
  }
  if (ref.kind === 'merchant' && ref.metric === 'frequency')
    return applyFilter(movements, f, ctx).length;
  const total = listTotalIn(movements, f, ref.currency, ctx);
  const field = ref.kind === 'merchant' ? 'netExpense' : ref.field;
  return NEGATIVE_FIELDS.includes(field) ? negateMinor(total) : total;
}

/** Valor de la cifra tal como lo muestra el panel (funciones agregadas de §5.4). */
export function figureValue(
  ref: FigureRef,
  movements: readonly Movement[],
  ctx: DomainContext,
): number {
  switch (ref.kind) {
    case 'balance':
      return liveAccountsOf(ref, ctx).reduce(
        (acc, a) => addMinor(acc, balanceOf(a, movements, ref.asOf).amountMinor),
        0,
      );
    case 'summary': {
      const s = periodSummary(movements, ref.base, ctx).find((x) => x.currency === ref.currency);
      if (s === undefined) return 0;
      if (
        ref.field === 'transfersIn' ||
        ref.field === 'transfersOut' ||
        ref.field === 'balanceChange'
      ) {
        requireAccounts(ref.base, ref.field);
        return s.accounts?.[ref.field] ?? 0;
      }
      return s[ref.field];
    }
    case 'category': {
      const b = categoryBreakdown(movements, ref.base, ctx).find(
        (x) => x.currency === ref.currency,
      );
      return b?.rows.find((r) => r.categoryId === ref.categoryId)?.[ref.field] ?? 0;
    }
    case 'merchant': {
      const r = merchantRanking(movements, ref.base, ref.metric, ctx).find(
        (x) => x.currency === ref.currency,
      );
      if (r === undefined) return 0;
      const row =
        ref.merchantId === null
          ? r.unassigned
          : r.rows.find((x) => x.merchantId === ref.merchantId);
      if (row === undefined) return 0;
      return ref.metric === 'amount' ? row.netExpense : row.purchaseCount;
    }
    case 'month': {
      const series = monthlyEvolution(
        movements,
        ref.base,
        { from: ref.month, to: ref.month },
        ctx,
      ).find((x) => x.currency === ref.currency);
      return series?.points[0]?.[ref.field] ?? 0;
    }
  }
}
