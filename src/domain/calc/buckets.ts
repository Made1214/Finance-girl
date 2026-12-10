import { InvariantViolation } from '../errors';
import { addMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import { yearMonthOf } from '../model/dates';
import type {
  AccountId,
  CategoryId,
  MerchantId,
  Movement,
  MovementType,
  YearMonth,
} from '../model/types';

/**
 * Unidad de pre-agregación (§5.3, C-01). Equivale a una fila de
 * `GROUP BY currency, type, account_id, counter_account_id, category_id, merchant_id, month`.
 * ARCHITECTURE §3.1 la llama `Bucket` (con `sum`); manda DATA-MODEL (C-07).
 */
export interface AmountBucket {
  readonly currency: CurrencyCode;
  readonly type: MovementType;
  readonly accountId: AccountId;
  readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly merchantId: MerchantId | null;
  /** substr(occurred_on, 1, 7) */
  readonly month: YearMonth;
  /** Σ amount_minor (> 0). */
  readonly totalMinor: MinorUnits;
  /** Número de movimientos. */
  readonly count: number;
}

/** Alias de ARCHITECTURE §3.1. */
export type Bucket = AmountBucket;

/** Un movimiento es un bucket con count = 1. Un tombstone no puede agregarse (D-21). */
export function toBucket(m: Movement): AmountBucket {
  if (m.deletedAt !== null)
    throw new InvariantViolation(`Tombstoned movement ${m.id} cannot be aggregated`);
  return {
    currency: m.currency,
    type: m.type,
    accountId: m.accountId,
    counterAccountId: m.counterAccountId,
    categoryId: m.categoryId,
    merchantId: m.merchantId,
    month: yearMonthOf(m.occurredOn),
    totalMinor: m.amountMinor,
    count: 1,
  };
}

function bucketKey(b: AmountBucket): string {
  return [
    b.currency,
    b.type,
    b.accountId,
    b.counterAccountId ?? '',
    b.categoryId ?? '',
    b.merchantId ?? '',
    b.month,
  ].join('|');
}

/**
 * Equivalente puro del `GROUP BY` del SQL: combina buckets con la misma clave.
 * Lo usan los repositorios en memoria y las pruebas de equivalencia con el oráculo.
 */
export function aggregateBuckets(buckets: readonly AmountBucket[]): readonly AmountBucket[] {
  const byKey = new Map<string, AmountBucket>();
  for (const b of buckets) {
    const k = bucketKey(b);
    const prev = byKey.get(k);
    byKey.set(
      k,
      prev === undefined
        ? b
        : {
            ...prev,
            totalMinor: addMinor(prev.totalMinor, b.totalMinor),
            count: prev.count + b.count,
          },
    );
  }
  return [...byKey.entries()].sort(([a], [b]) => compareCodeUnits(a, b)).map(([, b]) => b);
}
