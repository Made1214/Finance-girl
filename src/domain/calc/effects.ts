import { negateMinor, type MinorUnits } from '../money/money';
import type { AccountId, Movement } from '../model/types';

/**
 * Efecto de un movimiento sobre UNA cuenta (§5.4, D-04). Un tombstone no tiene efecto (D-21).
 * income/refund: +amount en su cuenta; expense: −amount; transfer: −amount en origen, +amount en destino.
 */
export function accountEffect(m: Movement, accountId: AccountId): MinorUnits {
  if (m.deletedAt !== null) return 0;
  switch (m.type) {
    case 'income':
    case 'refund':
      return m.accountId === accountId ? m.amountMinor : 0;
    case 'expense':
      return m.accountId === accountId ? negateMinor(m.amountMinor) : 0;
    case 'transfer':
      if (m.accountId === accountId) return negateMinor(m.amountMinor);
      if (m.counterAccountId === accountId) return m.amountMinor;
      return 0;
  }
}

/**
 * Efecto con signo para la suma de una lista del historial (§5.2).
 * transfer: sin accountIds → 0; con S → (destino∈S ? +amount : 0) + (origen∈S ? −amount : 0).
 */
export function signedAmount(m: Movement, accountIds: readonly AccountId[] | null): MinorUnits {
  if (m.deletedAt !== null) return 0;
  switch (m.type) {
    case 'income':
    case 'refund':
      return m.amountMinor;
    case 'expense':
      return negateMinor(m.amountMinor);
    case 'transfer': {
      if (accountIds === null) return 0;
      const inc = accountIds.includes(m.counterAccountId) ? m.amountMinor : 0;
      const out = accountIds.includes(m.accountId) ? m.amountMinor : 0;
      return inc - out; // ambos ≤ 999_999_999_999: exacto
    }
  }
}

/** Contribución al flujo neto (columna `net_flow` del CSV, §8): 0 en transferencias. */
export function netFlowContribution(m: Movement): MinorUnits {
  return signedAmount(m, null);
}
