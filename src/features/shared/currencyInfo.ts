/**
 * Nombres de moneda en español y moneda sugerida por región (DAT-04: la moneda del dispositivo
 * aparece preseleccionada). Intl.DisplayNames puede faltar en algunos motores: se degrada al código.
 */
import { selectableCurrencies, type CurrencyCode, type CurrencyTable } from '@/domain';

const FALLBACK_NAMES: Readonly<Record<string, string>> = {
  MXN: 'Peso mexicano',
  USD: 'Dólar estadounidense',
  EUR: 'Euro',
  ARS: 'Peso argentino',
  CLP: 'Peso chileno',
  COP: 'Peso colombiano',
  PEN: 'Sol peruano',
  UYU: 'Peso uruguayo',
  GTQ: 'Quetzal',
  DOP: 'Peso dominicano',
  BOB: 'Boliviano',
  PYG: 'Guaraní',
  CRC: 'Colón costarricense',
  HNL: 'Lempira',
  NIO: 'Córdoba',
  VES: 'Bolívar',
  BRL: 'Real brasileño',
  GBP: 'Libra esterlina',
  JPY: 'Yen',
  CAD: 'Dólar canadiense',
  XXX: 'Moneda de prueba (2 decimales)',
  YYY: 'Moneda de prueba (sin decimales)',
};

let displayNames: { of(code: string): string | undefined } | null | undefined;

function intlNames(): { of(code: string): string | undefined } | null {
  if (displayNames !== undefined) return displayNames;
  try {
    const Ctor = (
      Intl as unknown as {
        DisplayNames?: new (l: string[], o: object) => { of(c: string): string | undefined };
      }
    ).DisplayNames;
    displayNames = Ctor === undefined ? null : new Ctor(['es'], { type: 'currency' });
  } catch {
    displayNames = null;
  }
  return displayNames;
}

export function currencyName(code: CurrencyCode): string {
  const fixed = FALLBACK_NAMES[code];
  if (fixed !== undefined) return fixed;
  const name = intlNames()?.of(code);
  return name !== undefined && name !== code ? name.charAt(0).toUpperCase() + name.slice(1) : code;
}

const REGION_CURRENCY: Readonly<Record<string, string>> = {
  MX: 'MXN',
  US: 'USD',
  ES: 'EUR',
  AR: 'ARS',
  CL: 'CLP',
  CO: 'COP',
  PE: 'PEN',
  UY: 'UYU',
  GT: 'GTQ',
  DO: 'DOP',
  BO: 'BOB',
  PY: 'PYG',
  CR: 'CRC',
  HN: 'HNL',
  NI: 'NIO',
  VE: 'VES',
  EC: 'USD',
  SV: 'USD',
  PA: 'USD',
  PR: 'USD',
  BR: 'BRL',
  GB: 'GBP',
  CA: 'CAD',
};

/** Moneda sugerida por la región del dispositivo, si es seleccionable en la tabla. */
export function regionCurrency(region: string | null, table: CurrencyTable): CurrencyCode | null {
  if (region === null) return null;
  const code = REGION_CURRENCY[region.toUpperCase()];
  return code !== undefined && selectableCurrencies(table).includes(code as CurrencyCode)
    ? (code as CurrencyCode)
    : null;
}

/** Búsqueda por código o nombre, sin distinguir mayúsculas ni acentos. */
export function searchCurrencies(query: string, table: CurrencyTable): readonly CurrencyCode[] {
  const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = fold(query.trim());
  const all = selectableCurrencies(table);
  if (q.length === 0) return all;
  return all.filter((c) => fold(c).includes(q) || fold(currencyName(c)).includes(q));
}
