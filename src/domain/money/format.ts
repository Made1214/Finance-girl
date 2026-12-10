import { CURRENCIES, currencyExponent, type CurrencyTable } from './currencies';
import type { Money, MinorUnits } from './money';
import type { NumberLocale } from './parse';
import { InvalidArgument } from '../errors';

export interface MoneyParts {
  readonly negative: boolean;
  /** Dígitos de la parte entera, sin separadores (al menos '0'). */
  readonly integer: string;
  /** Exactamente `exponente` dígitos ('' si el exponente es 0). */
  readonly fraction: string;
}

/** Descompone con aritmética de cadenas; nunca divide por 10^e en coma flotante (§2.5). */
export function minorToParts(amountMinor: MinorUnits, exponent: number): MoneyParts {
  if (!Number.isSafeInteger(amountMinor))
    throw new InvalidArgument('amountMinor must be a safe integer');
  const negative = amountMinor < 0;
  const digits = String(Math.abs(amountMinor)).padStart(exponent + 1, '0');
  const cut = digits.length - exponent;
  return { negative, integer: digits.slice(0, cut), fraction: digits.slice(cut) };
}

function groupThousands(integer: string, group: string): string {
  let out = '';
  for (let i = 0; i < integer.length; i++) {
    if (i > 0 && (integer.length - i) % 3 === 0) out += group;
    out += integer[i];
  }
  return out;
}

export interface FormatMoneyOptions {
  readonly table?: CurrencyTable;
  /** Añade el código ISO detrás del número ("1.180,00 XXX"). Por defecto, no. */
  readonly withCode?: boolean;
}

/**
 * Presentación con separadores del locale y exactamente `exponente` decimales (§2.5).
 * El locale llega explícito: la UI lo obtiene con `numberLocaleFromIntl`.
 */
export function formatMoney(
  m: Money,
  locale: NumberLocale,
  options: FormatMoneyOptions = {},
): string {
  const exponent = currencyExponent(m.currency, options.table ?? CURRENCIES);
  const p = minorToParts(m.amountMinor, exponent);
  const body =
    groupThousands(p.integer, locale.group) + (exponent > 0 ? locale.decimal + p.fraction : '');
  const signed = (p.negative ? '-' : '') + body;
  return options.withCode === true ? `${signed} ${m.currency}` : signed;
}

/**
 * Formato canónico del CSV (§2.5, §8): punto decimal, sin miles, exactamente `exponente`
 * decimales y `-` si aplica. Ej.: `1180.00`, `-1000.00`, `0.05`, `98500`, `12.845`.
 */
export function formatCanonicalAmount(m: Money, table: CurrencyTable = CURRENCIES): string {
  const exponent = currencyExponent(m.currency, table);
  const p = minorToParts(m.amountMinor, exponent);
  return (p.negative ? '-' : '') + p.integer + (exponent > 0 ? `.${p.fraction}` : '');
}

/**
 * Separadores del locale vía `Intl.NumberFormat#formatToParts` (solo presentación, §2.2).
 * Si el motor no ofrece Intl, devuelve el locale `en` (`.` y `,`).
 */
export function numberLocaleFromIntl(localeTag: string): NumberLocale {
  try {
    const parts = new Intl.NumberFormat(localeTag, { useGrouping: true }).formatToParts(1234567.5);
    const decimal = parts.find((p) => p.type === 'decimal')?.value ?? '.';
    const group = parts.find((p) => p.type === 'group')?.value ?? (decimal === ',' ? '.' : ',');
    return { decimal, group };
  } catch {
    return { decimal: '.', group: ',' };
  }
}
