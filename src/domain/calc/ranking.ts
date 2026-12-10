import { addMinor, subMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { DomainContext } from '../model/context';
import type { MerchantId, Movement } from '../model/types';
import { applyFilter, type MovementFilter } from '../filter/filter';
import { toBucket, type AmountBucket } from './buckets';
import { restrictTypes } from './breakdown';

export type RankingMetric = 'amount' | 'frequency';

export interface MerchantRow {
  readonly merchantId: MerchantId;
  readonly grossExpense: MinorUnits;
  readonly refunds: MinorUnits;
  readonly netExpense: MinorUnits;
  /** Número de expense; los reembolsos NO restan (D-06). */
  readonly purchaseCount: number;
}

export interface MerchantRanking {
  readonly currency: CurrencyCode;
  readonly rows: readonly MerchantRow[];
  /** Gastos sin comercio. */
  readonly unassigned: { readonly netExpense: MinorUnits; readonly purchaseCount: number };
}

interface Acc {
  gross: MinorUnits;
  refunds: MinorUnits;
  purchases: number;
}

/** Forma de producción: sobre buckets ya filtrados (se ignoran los que no son expense/refund). */
export function merchantRankingFromBuckets(
  buckets: readonly AmountBucket[],
  metric: RankingMetric,
  ctx: DomainContext,
  limit?: number,
): readonly MerchantRanking[] {
  const byCurrency = new Map<CurrencyCode, { rows: Map<MerchantId, Acc>; unassigned: Acc }>();
  for (const b of buckets) {
    if (b.type !== 'expense' && b.type !== 'refund') continue;
    let cur = byCurrency.get(b.currency);
    if (cur === undefined) {
      cur = { rows: new Map(), unassigned: { gross: 0, refunds: 0, purchases: 0 } };
      byCurrency.set(b.currency, cur);
    }
    let a: Acc;
    if (b.merchantId === null) a = cur.unassigned;
    else {
      a = cur.rows.get(b.merchantId) ?? { gross: 0, refunds: 0, purchases: 0 };
      cur.rows.set(b.merchantId, a);
    }
    if (b.type === 'expense') {
      a.gross = addMinor(a.gross, b.totalMinor);
      a.purchases += b.count;
    } else {
      a.refunds = addMinor(a.refunds, b.totalMinor);
    }
  }
  const nameOf = (id: MerchantId): string => ctx.merchantsById.get(id)?.normalizedName ?? '';
  const tieBreak = (a: MerchantRow, b: MerchantRow): number =>
    compareCodeUnits(nameOf(a.merchantId), nameOf(b.merchantId)) ||
    compareCodeUnits(a.merchantId, b.merchantId);
  return [...byCurrency.entries()]
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([currency, cur]) => {
      let rows: MerchantRow[] = [...cur.rows.entries()].map(([merchantId, a]) => ({
        merchantId,
        grossExpense: a.gross,
        refunds: a.refunds,
        netExpense: subMinor(a.gross, a.refunds),
        purchaseCount: a.purchases,
      }));
      if (metric === 'amount') {
        // netExpense desc → purchaseCount desc → normalizedName asc → id asc (incluye solo-reembolsos).
        rows.sort(
          (a, b) =>
            b.netExpense - a.netExpense || b.purchaseCount - a.purchaseCount || tieBreak(a, b),
        );
      } else {
        // Solo purchaseCount > 0; purchaseCount desc → netExpense desc → normalizedName asc → id asc.
        rows = rows.filter((r) => r.purchaseCount > 0);
        rows.sort(
          (a, b) =>
            b.purchaseCount - a.purchaseCount || b.netExpense - a.netExpense || tieBreak(a, b),
        );
      }
      return {
        currency,
        rows: limit === undefined ? rows : rows.slice(0, Math.max(0, limit)),
        unassigned: {
          netExpense: subMinor(cur.unassigned.gross, cur.unassigned.refunds),
          purchaseCount: cur.unassigned.purchases,
        },
      };
    });
}

/** Ranking de comercios (§5.4). Fuerza types = ['expense', 'refund'] (intersección con filter.types). */
export function merchantRanking(
  movements: readonly Movement[],
  filter: MovementFilter,
  metric: RankingMetric,
  ctx: DomainContext,
  limit?: number,
): readonly MerchantRanking[] {
  const f = restrictTypes(filter, ['expense', 'refund']);
  return merchantRankingFromBuckets(
    applyFilter(movements, f, ctx).map(toBucket),
    metric,
    ctx,
    limit,
  );
}
