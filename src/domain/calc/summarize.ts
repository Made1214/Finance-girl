import { addMinor, subMinor, type CurrencyCode, type MinorUnits } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { AccountId } from '../model/types';
import type { AmountBucket } from './buckets';

export interface AccountsSummary {
  /** Σ transfer con scope 'incoming'. */
  readonly transfersIn: MinorUnits;
  /** Σ transfer con scope 'outgoing'. */
  readonly transfersOut: MinorUnits;
  /** netFlow + transfersIn − transfersOut = Σ accountEffect sobre S. */
  readonly balanceChange: MinorUnits;
}

export interface PeriodSummary {
  readonly currency: CurrencyCode;
  /** Σ income */
  readonly income: MinorUnits;
  /** Σ expense */
  readonly grossExpense: MinorUnits;
  /** Σ refund */
  readonly refunds: MinorUnits;
  /** grossExpense − refunds (puede ser < 0, D-06) */
  readonly netExpense: MinorUnits;
  /** income − netExpense; excluye transferencias (D-07) */
  readonly netFlow: MinorUnits;
  /** Movimientos que coinciden (incluye transferencias). */
  readonly movementCount: number;
  /** Solo si filter.accountIds ≠ null. */
  readonly accounts: AccountsSummary | null;
}

interface Acc {
  income: MinorUnits;
  grossExpense: MinorUnits;
  refunds: MinorUnits;
  transfersIn: MinorUnits;
  transfersOut: MinorUnits;
  movementCount: number;
}

/**
 * Núcleo único (D-11, C-01): lo usan el panel (buckets del SQL) y el historial (toBucket de
 * cada fila). Una entrada por moneda presente en los buckets, ordenadas por código.
 */
export function summarize(
  buckets: readonly AmountBucket[],
  accountIds: readonly AccountId[] | null,
): readonly PeriodSummary[] {
  const byCurrency = new Map<CurrencyCode, Acc>();
  for (const b of buckets) {
    let a = byCurrency.get(b.currency);
    if (a === undefined) {
      a = {
        income: 0,
        grossExpense: 0,
        refunds: 0,
        transfersIn: 0,
        transfersOut: 0,
        movementCount: 0,
      };
      byCurrency.set(b.currency, a);
    }
    a.movementCount += b.count;
    switch (b.type) {
      case 'income':
        a.income = addMinor(a.income, b.totalMinor);
        break;
      case 'expense':
        a.grossExpense = addMinor(a.grossExpense, b.totalMinor);
        break;
      case 'refund':
        a.refunds = addMinor(a.refunds, b.totalMinor);
        break;
      case 'transfer': {
        if (accountIds === null) break;
        const src = accountIds.includes(b.accountId);
        const dst = b.counterAccountId !== null && accountIds.includes(b.counterAccountId);
        if (dst && !src) a.transfersIn = addMinor(a.transfersIn, b.totalMinor);
        if (src && !dst) a.transfersOut = addMinor(a.transfersOut, b.totalMinor);
        break;
      }
    }
  }
  return [...byCurrency.entries()]
    .sort(([x], [y]) => compareCodeUnits(x, y))
    .map(([currency, a]) => {
      const netExpense = subMinor(a.grossExpense, a.refunds);
      const netFlow = subMinor(a.income, netExpense);
      return {
        currency,
        income: a.income,
        grossExpense: a.grossExpense,
        refunds: a.refunds,
        netExpense,
        netFlow,
        movementCount: a.movementCount,
        accounts:
          accountIds === null
            ? null
            : {
                transfersIn: a.transfersIn,
                transfersOut: a.transfersOut,
                balanceChange: subMinor(addMinor(netFlow, a.transfersIn), a.transfersOut),
              },
      };
    });
}
