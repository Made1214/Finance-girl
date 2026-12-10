import { CURRENCIES, currencyExponent, type CurrencyTable } from './currencies';
import { MAX_AMOUNT_MINOR, type CurrencyCode, type MinorUnits } from './money';

/** Separadores de la configuración regional del dispositivo (D-03). */
export interface NumberLocale {
  readonly decimal: string;
  readonly group: string;
}
export type ParseAmountError =
  'EMPTY' | 'INVALID_FORMAT' | 'TOO_MANY_DECIMALS' | 'AMOUNT_OUT_OF_RANGE';
export type ParseAmountResult =
  | { readonly ok: true; readonly value: MinorUnits }
  | { readonly ok: false; readonly error: ParseAmountError };

const MAX_DIGITS = 12; // 999_999_999_999

type DigitsResult =
  | { readonly ok: true; readonly digits: string }
  | { readonly ok: false; readonly error: ParseAmountError };

/**
 * Pasos 2 a 8 del algoritmo de §2.4 sobre una cadena ya recortada y sin signo.
 * Devuelve los dígitos en unidades menores, sin ceros a la izquierda ('' = 0).
 */
function parseDigits(text: string, exponent: number, locale: NumberLocale): DigitsResult {
  const { decimal, group } = locale;
  // 2. Solo dígitos ASCII y los dos separadores del locale.
  let rest = text;
  while (rest.length > 0) {
    if (rest.startsWith(decimal)) rest = rest.slice(decimal.length);
    else if (rest.startsWith(group)) rest = rest.slice(group.length);
    else if (rest.charCodeAt(0) >= 48 && rest.charCodeAt(0) <= 57) rest = rest.slice(1);
    else return { ok: false, error: 'INVALID_FORMAT' };
  }
  // 3. Como máximo un separador decimal.
  const parts = text.split(decimal);
  if (parts.length > 2) return { ok: false, error: 'INVALID_FORMAT' };
  const intRaw = parts[0] ?? '';
  const hasDecimal = parts.length === 2;
  const dec = parts[1] ?? '';
  // 4. Miles solo en la parte entera: primer grupo de 1 a 3 dígitos y los siguientes de 3.
  if (dec.includes(group)) return { ok: false, error: 'INVALID_FORMAT' };
  let int = intRaw;
  if (intRaw.includes(group)) {
    const groups = intRaw.split(group);
    const first = groups[0] ?? '';
    if (first.length < 1 || first.length > 3) return { ok: false, error: 'INVALID_FORMAT' };
    if (groups.slice(1).some((g) => g.length !== 3)) return { ok: false, error: 'INVALID_FORMAT' };
    int = groups.join('');
  }
  // 5. Exponente 0: cualquier separador decimal sobra.
  if (exponent === 0 && hasDecimal) return { ok: false, error: 'TOO_MANY_DECIMALS' };
  // 6. Más decimales que el exponente: se rechaza, nunca se redondea.
  if (dec.length > exponent) return { ok: false, error: 'TOO_MANY_DECIMALS' };
  // 7. No pueden faltar ambas partes.
  if (int.length === 0 && dec.length === 0) return { ok: false, error: 'INVALID_FORMAT' };
  // 8. Construcción por cadenas.
  const digits = (int + dec.padEnd(exponent, '0')).replace(/^0+/, '');
  if (digits.length > MAX_DIGITS) return { ok: false, error: 'AMOUNT_OUT_OF_RANGE' };
  return { ok: true, digits };
}

/** Monto de un movimiento: `1 ≤ x ≤ 999_999_999_999` (§2.4, EJ-06..EJ-09). */
export function parseAmountInput(
  text: string,
  currency: CurrencyCode,
  locale: NumberLocale,
  table: CurrencyTable = CURRENCIES,
): ParseAmountResult {
  const exponent = currencyExponent(currency, table);
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, error: 'EMPTY' };
  const r = parseDigits(trimmed, exponent, locale);
  if (!r.ok) return r;
  const value = r.digits.length === 0 ? 0 : Number(r.digits);
  if (value < 1 || value > MAX_AMOUNT_MINOR) return { ok: false, error: 'AMOUNT_OUT_OF_RANGE' };
  return { ok: true, value };
}

/**
 * Saldo inicial (§2.4): admite 0. En `balance` admite un `-` inicial; en `debt`
 * (tarjeta, D-05) la deuda se escribe en positivo y se devuelve `-deuda`.
 */
export function parseOpeningBalanceInput(
  text: string,
  currency: CurrencyCode,
  locale: NumberLocale,
  mode: 'balance' | 'debt',
  table: CurrencyTable = CURRENCIES,
): ParseAmountResult {
  const exponent = currencyExponent(currency, table);
  let trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, error: 'EMPTY' };
  let negative = false;
  if (mode === 'balance' && trimmed.startsWith('-')) {
    negative = true;
    trimmed = trimmed.slice(1);
    if (trimmed.length === 0) return { ok: false, error: 'INVALID_FORMAT' };
  }
  const r = parseDigits(trimmed, exponent, locale);
  if (!r.ok) return r;
  const abs = r.digits.length === 0 ? 0 : Number(r.digits);
  if (abs > MAX_AMOUNT_MINOR) return { ok: false, error: 'AMOUNT_OUT_OF_RANGE' };
  const signed = negative || mode === 'debt' ? -abs : abs;
  return { ok: true, value: signed === 0 ? 0 : signed };
}
