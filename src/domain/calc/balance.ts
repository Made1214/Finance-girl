import { addMinor, type CurrencyCode, type MinorUnits, type Money } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { Account, AccountId, CivilDate, Movement } from '../model/types';
import { accountEffect } from './effects';

function openingAt(account: Account, asOf: CivilDate): MinorUnits {
  // R-06: el saldo inicial aplica desde openingDate, inclusive.
  return asOf >= account.openingDate ? account.openingBalanceMinor : 0;
}

/**
 * Saldo a una fecha (D-07, R-05, R-06):
 * (asOf ≥ openingDate ? openingBalanceMinor : 0) + Σ accountEffect(m) con m.occurredOn ≤ asOf.
 * Los movimientos anteriores a la apertura cuentan desde su fecha; los tombstones no cuentan.
 */
export function balanceOf(
  account: Account,
  movements: readonly Movement[],
  asOf: CivilDate,
): Money {
  let total = openingAt(account, asOf);
  for (const m of movements) {
    if (m.deletedAt !== null || m.occurredOn > asOf) continue;
    const e = accountEffect(m, account.id);
    if (e !== 0) total = addMinor(total, e);
  }
  return { amountMinor: total, currency: account.currency };
}

/** Pre-agregado de efectos por cuenta hasta `asOf` (lo que devuelve el SQL de saldos, ARCHITECTURE §3.3). */
export interface AccountBalanceBucket {
  readonly accountId: AccountId;
  /** Σ accountEffect de los movimientos vivos con occurredOn ≤ asOf. */
  readonly effectMinor: MinorUnits;
}

/** Oráculo de los buckets de saldo: una sola pasada sobre los movimientos. */
export function balanceBucketsOf(
  movements: readonly Movement[],
  asOf: CivilDate,
): readonly AccountBalanceBucket[] {
  const acc = new Map<AccountId, MinorUnits>();
  const add = (id: AccountId, v: MinorUnits): void => {
    acc.set(id, addMinor(acc.get(id) ?? 0, v));
  };
  for (const m of movements) {
    if (m.deletedAt !== null || m.occurredOn > asOf) continue;
    add(m.accountId, accountEffect(m, m.accountId));
    if (m.counterAccountId !== null) add(m.counterAccountId, accountEffect(m, m.counterAccountId));
  }
  return [...acc.entries()]
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([accountId, effectMinor]) => ({ accountId, effectMinor }));
}

export interface CombinedBalance {
  readonly currency: CurrencyCode;
  /** Σ saldos de TODAS las cuentas vivas de la moneda, incluidas las archivadas (D-07, D-09). */
  readonly amountMinor: MinorUnits;
  /** Σ saldos de las archivadas. Si ≠ 0 → nota "Incluye {importe} en cuentas archivadas" (R-07). */
  readonly archivedAmountMinor: MinorUnits;
}

export interface ComputedBalances {
  readonly byAccount: ReadonlyMap<AccountId, Money>;
  readonly combined: readonly CombinedBalance[];
}

/**
 * Forma de producción (ARCHITECTURE §3.3): saldo inicial + buckets de efectos, y combinado por moneda.
 * Las cuentas marcadas como borradas no cuentan.
 */
export function computeBalances(
  accounts: readonly Account[],
  buckets: readonly AccountBalanceBucket[],
  asOf: CivilDate,
): ComputedBalances {
  const effects = new Map<AccountId, MinorUnits>();
  for (const b of buckets)
    effects.set(b.accountId, addMinor(effects.get(b.accountId) ?? 0, b.effectMinor));
  const byAccount = new Map<AccountId, Money>();
  const combined = new Map<
    CurrencyCode,
    { amountMinor: MinorUnits; archivedAmountMinor: MinorUnits }
  >();
  for (const a of accounts) {
    if (a.deletedAt !== null) continue;
    const amountMinor = addMinor(openingAt(a, asOf), effects.get(a.id) ?? 0);
    byAccount.set(a.id, { amountMinor, currency: a.currency });
    const c = combined.get(a.currency) ?? { amountMinor: 0, archivedAmountMinor: 0 };
    combined.set(a.currency, {
      amountMinor: addMinor(c.amountMinor, amountMinor),
      archivedAmountMinor:
        a.archivedAt !== null
          ? addMinor(c.archivedAmountMinor, amountMinor)
          : c.archivedAmountMinor,
    });
  }
  return {
    byAccount,
    combined: [...combined.entries()]
      .sort(([a], [b]) => compareCodeUnits(a, b))
      .map(([currency, v]) => ({ currency, ...v })),
  };
}

/**
 * Una entrada por cada moneda con al menos una cuenta viva (archivadas incluidas), aunque el
 * saldo sea 0; orden por código (§5.4).
 */
export function combinedBalanceByCurrency(
  accounts: readonly Account[],
  movements: readonly Movement[],
  asOf: CivilDate,
): readonly CombinedBalance[] {
  return computeBalances(accounts, balanceBucketsOf(movements, asOf), asOf).combined;
}

/** "Disponible" de una tarjeta = límite + saldo (D-05); null si no tiene límite. Puede ser negativo. */
export function availableCredit(account: Account, balance: Money): MinorUnits | null {
  if (account.kind !== 'credit_card' || account.creditLimitMinor === null) return null;
  return addMinor(account.creditLimitMinor, balance.amountMinor);
}
