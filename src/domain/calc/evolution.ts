import { InvalidArgument } from '../errors';
import { addMinor, subMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { DomainContext } from '../model/context';
import { firstDayOf, lastDayOf, monthsBetween } from '../model/dates';
import type { Movement, YearMonth } from '../model/types';
import { applyFilter, type MovementFilter } from '../filter/filter';
import { toBucket, type AmountBucket } from './buckets';

export interface MonthPoint {
  readonly month: YearMonth;
  readonly income: MinorUnits;
  readonly grossExpense: MinorUnits;
  readonly refunds: MinorUnits;
  readonly netExpense: MinorUnits;
  readonly netFlow: MinorUnits;
}

export interface MonthlySeries {
  readonly currency: CurrencyCode;
  readonly points: readonly MonthPoint[];
}

export interface MonthRange {
  readonly from: YearMonth;
  readonly to: YearMonth;
}

/**
 * Forma de producción: TODOS los meses del rango (aunque estén en cero), una serie por moneda:
 * las de `currencies` si se dan, o las presentes en los buckets del rango. Transferencias fuera (D-07).
 */
export function monthlyEvolutionFromBuckets(
  buckets: readonly AmountBucket[],
  range: MonthRange,
  currencies: readonly CurrencyCode[] | null,
): readonly MonthlySeries[] {
  if (range.from > range.to) throw new InvalidArgument('monthlyEvolution: from must be ≤ to');
  const months = monthsBetween(range.from, range.to);
  const inRange = buckets.filter((b) => b.month >= range.from && b.month <= range.to);
  const curList = currencies ?? [...new Set(inRange.map((b) => b.currency))];
  return [...new Set(curList)].sort(compareCodeUnits).map((currency) => {
    const acc = new Map<
      YearMonth,
      { income: MinorUnits; gross: MinorUnits; refunds: MinorUnits }
    >();
    for (const b of inRange) {
      if (b.currency !== currency) continue;
      const a = acc.get(b.month) ?? { income: 0, gross: 0, refunds: 0 };
      if (b.type === 'income') a.income = addMinor(a.income, b.totalMinor);
      else if (b.type === 'expense') a.gross = addMinor(a.gross, b.totalMinor);
      else if (b.type === 'refund') a.refunds = addMinor(a.refunds, b.totalMinor);
      acc.set(b.month, a);
    }
    return {
      currency,
      points: months.map((month) => {
        const a = acc.get(month) ?? { income: 0, gross: 0, refunds: 0 };
        const netExpense = subMinor(a.gross, a.refunds);
        return {
          month,
          income: a.income,
          grossExpense: a.gross,
          refunds: a.refunds,
          netExpense,
          netFlow: subMinor(a.income, netExpense),
        };
      }),
    };
  });
}

/** Evolución mensual (§5.4). Ignora dateFrom/dateTo del filtro: el rango manda. */
export function monthlyEvolution(
  movements: readonly Movement[],
  filter: MovementFilter,
  range: MonthRange,
  ctx: DomainContext,
): readonly MonthlySeries[] {
  if (range.from > range.to) throw new InvalidArgument('monthlyEvolution: from must be ≤ to');
  const f: MovementFilter = {
    ...filter,
    dateFrom: firstDayOf(range.from),
    dateTo: lastDayOf(range.to),
  };
  return monthlyEvolutionFromBuckets(
    applyFilter(movements, f, ctx).map(toBucket),
    range,
    filter.currencies,
  );
}
