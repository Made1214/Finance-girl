/**
 * Datos del panel (C-01): un solo `buckets(filtro del período)` alimenta resumen, categorías y
 * comercios con las funciones *FromBuckets del dominio; la evolución mensual usa los buckets del
 * rango de meses y los saldos al cierre de cada mes.
 */
import { useQuery } from '@tanstack/react-query';
import {
  addMonths,
  computeBalances,
  firstDayOf,
  lastDayOf,
  monthlyEvolutionFromBuckets,
  monthsBetween,
  NO_FILTER,
  periodRange,
  yearMonthOf,
  type CivilDate,
  type CurrencyCode,
  type MinorUnits,
  type MonthPoint,
  type Period,
  type YearMonth,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';

export interface EvolutionRow extends MonthPoint {
  /** Saldo combinado de la moneda al cierre del mes (o a hoy si el mes está en curso). */
  readonly closingBalance: MinorUnits;
  readonly hasMovements: boolean;
}

export interface Evolution {
  readonly currency: CurrencyCode;
  readonly rows: readonly EvolutionRow[];
}

/**
 * Meses desde el primero con movimientos o con apertura de cuenta, máximo 12 hasta el del período
 * seleccionado (CA-PAN-02-1); todos los meses aparecen aunque estén en cero (CA-PAN-02-2).
 */
export function useEvolution(period: Period, currency: CurrencyCode | null, today: CivilDate) {
  const { repositories } = useDeps();
  const to = yearMonthOf(periodRange(period).to);
  return useQuery({
    queryKey: ['buckets', 'evolution', currency ?? '', to, today],
    enabled: currency !== null,
    queryFn: async (): Promise<Evolution | null> => {
      if (currency === null) return null;
      const earliest = addMonths(to, -11);
      const buckets = await repositories.movements.buckets({
        ...NO_FILTER,
        currencies: [currency],
        dateFrom: firstDayOf(earliest),
        dateTo: lastDayOf(to),
      });
      const accounts = (await repositories.accounts.list({ includeArchived: true })).filter(
        (a) => a.currency === currency,
      );
      const starts: YearMonth[] = [
        ...buckets.map((b) => b.month),
        ...accounts.map((a) => yearMonthOf(a.openingDate)),
      ].filter((m) => m <= to);
      const first = starts.length === 0 ? to : starts.reduce((a, b) => (a < b ? a : b));
      const from = first > earliest ? first : earliest;
      const series = monthlyEvolutionFromBuckets(buckets, { from, to }, [currency])[0];
      const withMovements = new Set(buckets.map((b) => b.month));
      const rows: EvolutionRow[] = [];
      for (const month of monthsBetween(from, to)) {
        const point = series?.points.find((p) => p.month === month);
        if (point === undefined) continue;
        const end = lastDayOf(month);
        const asOf = end < today ? end : today;
        const balances = computeBalances(
          accounts,
          await repositories.accounts.balanceBuckets(asOf),
          asOf,
        );
        rows.push({
          ...point,
          closingBalance: balances.combined.find((c) => c.currency === currency)?.amountMinor ?? 0,
          hasMovements: withMovements.has(month),
        });
      }
      return { currency, rows };
    },
  });
}
