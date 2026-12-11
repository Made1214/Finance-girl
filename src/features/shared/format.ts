/**
 * Presentación de importes y fechas (PRODUCT §8.1). Los importes usan los separadores del
 * dispositivo y el exponente de la moneda (formatMoney del dominio); los negativos llevan el
 * signo menos tipográfico (−) y una lectura accesible con la palabra "menos" (A11Y-05, A11Y-06).
 * Las fechas se escriben en español, sin depender de los datos de Intl del motor.
 */
import { useMemo } from 'react';
import {
  formatMoney,
  type CivilDate,
  type CurrencyCode,
  type CurrencyTable,
  type MinorUnits,
  type NumberLocale,
  type Period,
  type YearMonth,
} from '@/domain';
import { useDeps } from './deps';

export const MINUS = '−';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;
const MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sept',
  'oct',
  'nov',
  'dic',
] as const;

function parts(d: string): { y: number; m: number; day: number } {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return { y, m, day: day ?? 1 };
}

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "3 dic" */
export function formatShortDate(d: CivilDate): string {
  const { m, day } = parts(d);
  return `${day} ${MONTHS_SHORT[m - 1]}`;
}

/** "1 dic 2026" */
export function formatMediumDate(d: CivilDate): string {
  const { y, m, day } = parts(d);
  return `${day} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "3 de diciembre de 2026" (lectura accesible). */
export function formatLongDate(d: CivilDate): string {
  const { y, m, day } = parts(d);
  return `${day} de ${MONTHS[m - 1]} de ${y}`;
}

/** "diciembre de 2026" */
export function formatMonthLong(ym: YearMonth): string {
  const { y, m } = parts(`${ym}-01`);
  return `${MONTHS[m - 1]} de ${y}`;
}

/** "Diciembre 2026" (chips, CA-PAN-05-1). */
export function formatMonthTitle(ym: YearMonth): string {
  const { y, m } = parts(`${ym}-01`);
  return `${capitalize(MONTHS[m - 1] ?? '')} ${y}`;
}

/** "dic 2026" (ejes y tablas). */
export function formatMonthShort(ym: YearMonth): string {
  const { y, m } = parts(`${ym}-01`);
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "dic" (eje X de la evolución; el año va en el detalle y en la tabla). */
export function formatMonthAxis(ym: YearMonth): string {
  const { m } = parts(`${ym}-01`);
  return MONTHS_SHORT[m - 1] ?? '';
}

/** "diciembre de 2026", "año 2026"" o "2 dic 2026 – 3 dic 2026". */
export function formatPeriod(p: Period): string {
  switch (p.kind) {
    case 'month':
      return formatMonthLong(p.month);
    case 'year':
      return `año ${p.year}`;
    case 'custom':
      return `${formatMediumDate(p.from)} – ${formatMediumDate(p.to)}`;
  }
}

/** Encabezado de día del historial: "Hoy", "Ayer" o "3 dic" (§8.1). */
export function formatDayHeader(d: CivilDate, today: CivilDate, yesterday: CivilDate): string {
  if (d === today) return 'Hoy';
  if (d === yesterday) return 'Ayer';
  const { y } = parts(d);
  return y === parts(today).y ? formatShortDate(d) : formatMediumDate(d);
}

export interface MoneyFormatOptions {
  /** 'auto': "−" si es negativo; 'always': también "+" si es positivo. */
  readonly sign?: 'auto' | 'always' | 'never';
  /** Antepone el código ISO ("XXX 1.180,00"). Por defecto, sí (§8.1: varias monedas → código). */
  readonly code?: boolean;
}

export interface Formatter {
  readonly locale: NumberLocale;
  readonly table: CurrencyTable;
  /** "XXX 1.180,00", "XXX −120,00", "+180,00"… */
  money(amountMinor: MinorUnits, currency: CurrencyCode, options?: MoneyFormatOptions): string;
  /** Lectura para lector de pantalla: "menos 1.500 YYY", "1.180,00 XXX". */
  moneySpoken(amountMinor: MinorUnits, currency: CurrencyCode): string;
  /** Porcentaje desde permil con 1 decimal: 571 → "57,1 %". */
  permille(value: number): string;
  permilleSpoken(value: number): string;
}

export function createFormatter(locale: NumberLocale, table: CurrencyTable): Formatter {
  const body = (amountMinor: MinorUnits, currency: CurrencyCode): string =>
    formatMoney({ amountMinor: Math.abs(amountMinor), currency }, locale, { table });
  const pct = (value: number): string => {
    const abs = Math.abs(value);
    return `${value < 0 ? MINUS : ''}${Math.floor(abs / 10)}${locale.decimal}${abs % 10}`;
  };
  return {
    locale,
    table,
    money(amountMinor, currency, options = {}) {
      const sign = options.sign ?? 'auto';
      const prefix =
        sign === 'never'
          ? ''
          : amountMinor < 0
            ? MINUS
            : sign === 'always' && amountMinor > 0
              ? '+'
              : '';
      const text = `${prefix}${body(amountMinor, currency)}`;
      return options.code === false ? text : `${currency} ${text}`;
    },
    moneySpoken(amountMinor, currency) {
      return `${amountMinor < 0 ? 'menos ' : ''}${body(amountMinor, currency)} ${currency}`;
    },
    permille: (value) => `${pct(value)} %`,
    permilleSpoken: (value) => `${pct(value).replace(MINUS, 'menos ')} por ciento`,
  };
}

export function useFormatter(): Formatter {
  const { numberLocale, currencies } = useDeps();
  return useMemo(() => createFormatter(numberLocale, currencies), [numberLocale, currencies]);
}
