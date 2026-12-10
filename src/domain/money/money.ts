import { AmountOverflow, CurrencyMismatch, InvalidArgument } from '../errors';

/** ISO 4217 alfabético: /^[A-Z]{3}$/ (DATA-MODEL §2.1). */
export type CurrencyCode = string & { readonly __brand: 'CurrencyCode' };
/** Siempre `Number.isSafeInteger(x) === true` (D-01, D-02). */
export type MinorUnits = number;

export interface Money {
  /** Con signo solo en valores derivados (saldos, netos). */
  readonly amountMinor: MinorUnits;
  readonly currency: CurrencyCode;
}

/** Límite de un monto de movimiento y del valor absoluto del saldo inicial (D-02). */
export const MAX_AMOUNT_MINOR = 999_999_999_999;

const CURRENCY_RE = /^[A-Z]{3}$/;

export function isCurrencyCode(s: string): s is CurrencyCode {
  return CURRENCY_RE.test(s);
}

export function asCurrencyCode(s: string): CurrencyCode {
  if (!isCurrencyCode(s)) throw new InvalidArgument(`Invalid currency code: ${s}`);
  return s;
}

export function money(amountMinor: MinorUnits, currency: CurrencyCode): Money {
  assertSafe(amountMinor);
  return { amountMinor, currency };
}

function assertSafe(x: number): void {
  if (!Number.isSafeInteger(x)) throw new AmountOverflow();
}

/**
 * Suma exacta (D-02). Si a y b son seguros, una suma exacta ≥ 2^53 se redondea a un valor
 * ≥ 2^53, que no es seguro: la comprobación detecta todo desbordamiento.
 */
export function addMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  assertSafe(a);
  assertSafe(b);
  const r = a + b;
  if (!Number.isSafeInteger(r)) throw new AmountOverflow();
  return r === 0 ? 0 : r; // nunca -0
}

export function negateMinor(a: MinorUnits): MinorUnits {
  assertSafe(a);
  return a === 0 ? 0 : -a;
}

export function subMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  return addMinor(a, negateMinor(b));
}

export function sumMinor(values: Iterable<MinorUnits>): MinorUnits {
  let acc = 0;
  for (const v of values) acc = addMinor(acc, v);
  return acc;
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new CurrencyMismatch();
  return { amountMinor: addMinor(a.amountMinor, b.amountMinor), currency: a.currency };
}

/** Entero que cumple INV-01 (`1 ≤ x ≤ 999_999_999_999`). */
export function isValidMovementAmount(x: number): boolean {
  return Number.isSafeInteger(x) && x >= 1 && x <= MAX_AMOUNT_MINOR;
}

/** Entero con `|x| ≤ 999_999_999_999` (saldo inicial, D-02). */
export function isValidOpeningBalance(x: number): boolean {
  return Number.isSafeInteger(x) && Math.abs(x) <= MAX_AMOUNT_MINOR;
}
