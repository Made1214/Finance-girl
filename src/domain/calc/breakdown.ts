import { addMinor, subMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import { compareCodeUnits, largestRemainderPermille } from '../money/rounding';
import type { DomainContext } from '../model/context';
import type { CategoryId, Movement, MovementType } from '../model/types';
import { applyFilter, type MovementFilter } from '../filter/filter';
import { toBucket, type AmountBucket } from './buckets';

/** Intersección de filter.types con los tipos permitidos (null = todos los permitidos). */
export function restrictTypes(
  filter: MovementFilter,
  allowed: readonly MovementType[],
): MovementFilter {
  const types =
    filter.types === null ? allowed : allowed.filter((t) => filter.types?.includes(t) === true);
  return { ...filter, types };
}

export interface CategoryRow {
  readonly categoryId: CategoryId;
  readonly grossExpense: MinorUnits;
  readonly refunds: MinorUnits;
  readonly netExpense: MinorUnits;
  /** null si netExpense ≤ 0 (R-04). */
  readonly sharePermille: number | null;
}

export interface CategoryBreakdown {
  readonly currency: CurrencyCode;
  /** Orden: netExpense desc, normalizedName asc, id asc. */
  readonly rows: readonly CategoryRow[];
  /** Σ netExpense de las filas con netExpense > 0. */
  readonly shareBase: MinorUnits;
  /** Σ netExpense de todas las filas (= periodSummary.netExpense). */
  readonly totalNetExpense: MinorUnits;
}

/** Forma de producción: sobre buckets ya filtrados (se ignoran los que no son expense/refund). */
export function categoryBreakdownFromBuckets(
  buckets: readonly AmountBucket[],
  ctx: DomainContext,
): readonly CategoryBreakdown[] {
  const byCurrency = new Map<
    CurrencyCode,
    Map<CategoryId, { gross: MinorUnits; refunds: MinorUnits }>
  >();
  for (const b of buckets) {
    if ((b.type !== 'expense' && b.type !== 'refund') || b.categoryId === null) continue;
    let rows = byCurrency.get(b.currency);
    if (rows === undefined) {
      rows = new Map();
      byCurrency.set(b.currency, rows);
    }
    const r = rows.get(b.categoryId) ?? { gross: 0, refunds: 0 };
    rows.set(
      b.categoryId,
      b.type === 'expense'
        ? { ...r, gross: addMinor(r.gross, b.totalMinor) }
        : { ...r, refunds: addMinor(r.refunds, b.totalMinor) },
    );
  }
  const nameOf = (id: CategoryId): string => ctx.categoriesById.get(id)?.normalizedName ?? '';
  return [...byCurrency.entries()]
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([currency, rows]) => {
      const base = [...rows.entries()].map(([categoryId, r]) => ({
        categoryId,
        grossExpense: r.gross,
        refunds: r.refunds,
        netExpense: subMinor(r.gross, r.refunds),
      }));
      const positive = base.filter((r) => r.netExpense > 0);
      // R-04: porcentajes por mayor resto solo entre las categorías con neto > 0.
      const shares = largestRemainderPermille(
        positive.map((r) => ({
          key: r.categoryId,
          sortName: nameOf(r.categoryId),
          amountMinor: r.netExpense,
        })),
      );
      const sorted = [...base].sort(
        (a, b) =>
          b.netExpense - a.netExpense ||
          compareCodeUnits(nameOf(a.categoryId), nameOf(b.categoryId)) ||
          compareCodeUnits(a.categoryId, b.categoryId),
      );
      return {
        currency,
        rows: sorted.map((r) => ({
          ...r,
          sharePermille: r.netExpense > 0 ? (shares.get(r.categoryId) ?? 0) : null,
        })),
        shareBase: positive.reduce((acc, r) => addMinor(acc, r.netExpense), 0),
        totalNetExpense: base.reduce((acc, r) => addMinor(acc, r.netExpense), 0),
      };
    });
}

/**
 * Desglose por categoría (§5.4, R-04). Fuerza types = ['expense', 'refund'] (intersección con
 * filter.types). totalNetExpense sigue igualando los "Gastos" del panel.
 */
export function categoryBreakdown(
  movements: readonly Movement[],
  filter: MovementFilter,
  ctx: DomainContext,
): readonly CategoryBreakdown[] {
  const f = restrictTypes(filter, ['expense', 'refund']);
  return categoryBreakdownFromBuckets(applyFilter(movements, f, ctx).map(toBucket), ctx);
}
