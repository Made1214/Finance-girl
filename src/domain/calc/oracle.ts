import { addMinor, subMinor, type CurrencyCode, type MinorUnits, type Money } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { DomainContext } from '../model/context';
import type { Movement } from '../model/types';
import { applyFilter, type MovementFilter } from '../filter/filter';
import { toBucket } from './buckets';
import { accountEffect, signedAmount } from './effects';
import { summarize, type PeriodSummary } from './summarize';

/**
 * Oráculo (§5.3): summarize(applyFilter(ms, f, ctx).map(toBucket), f.accountIds).
 * Es la forma de §5.4 que usan los EJ; la producción llama a summarize con los buckets del SQL.
 */
export function summaryOracle(
  ms: readonly Movement[],
  f: MovementFilter,
  ctx: DomainContext,
): readonly PeriodSummary[] {
  return summarize(applyFilter(ms, f, ctx).map(toBucket), f.accountIds);
}

/**
 * Resumen del período (§5.4). Una entrada por moneda presente en los movimientos que coinciden,
 * por código; transfers nunca entran en income/expense/netFlow; las fechas futuras cuentan (R-05).
 */
export function periodSummary(
  movements: readonly Movement[],
  filter: MovementFilter,
  ctx: DomainContext,
): readonly PeriodSummary[] {
  return summaryOracle(movements, filter, ctx);
}

/** Σ signedAmount(m, f.accountIds) por moneda sobre la lista filtrada (§5.2); orden por código. */
export function listTotal(
  ms: readonly Movement[],
  f: MovementFilter,
  ctx: DomainContext,
): readonly Money[] {
  const totals = new Map<CurrencyCode, MinorUnits>();
  for (const m of applyFilter(ms, f, ctx)) {
    totals.set(m.currency, addMinor(totals.get(m.currency) ?? 0, signedAmount(m, f.accountIds)));
  }
  return [...totals.entries()]
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([currency, amountMinor]) => ({ amountMinor, currency }));
}

/**
 * Implementación de referencia independiente (ARCHITECTURE §3.3, `referenceSummary`): recorre
 * los movimientos sin buckets ni summarize. Las pruebas de propiedades verifican que
 * summarize(buckets agregados) = summaryOracle = referenceSummary.
 */
export function referenceSummary(
  ms: readonly Movement[],
  f: MovementFilter,
  ctx: DomainContext,
): readonly PeriodSummary[] {
  const rows = applyFilter(ms, f, ctx);
  const currencies = [...new Set(rows.map((m) => m.currency))].sort(compareCodeUnits);
  return currencies.map((currency) => {
    const inCur = rows.filter((m) => m.currency === currency);
    const total = (type: Movement['type']): MinorUnits =>
      inCur.filter((m) => m.type === type).reduce((acc, m) => addMinor(acc, m.amountMinor), 0);
    const income = total('income');
    const grossExpense = total('expense');
    const refunds = total('refund');
    const netExpense = subMinor(grossExpense, refunds);
    const netFlow = subMinor(income, netExpense);
    const S = f.accountIds;
    let accounts: PeriodSummary['accounts'] = null;
    if (S !== null) {
      let transfersIn = 0;
      let transfersOut = 0;
      let balanceChange = 0;
      for (const m of inCur) {
        for (const id of new Set(S)) balanceChange = addMinor(balanceChange, accountEffect(m, id));
        if (m.type !== 'transfer') continue;
        const src = S.includes(m.accountId);
        const dst = S.includes(m.counterAccountId);
        if (dst && !src) transfersIn = addMinor(transfersIn, m.amountMinor);
        if (src && !dst) transfersOut = addMinor(transfersOut, m.amountMinor);
      }
      accounts = { transfersIn, transfersOut, balanceChange };
    }
    return {
      currency,
      income,
      grossExpense,
      refunds,
      netExpense,
      netFlow,
      movementCount: inCur.length,
      accounts,
    };
  });
}
