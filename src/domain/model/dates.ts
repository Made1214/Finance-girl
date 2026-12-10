import { InvalidArgument } from '../errors';
import type { CivilDate, UtcTimestamp, YearMonth } from './types';

const CIVIL_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/;
const UTC_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.\d{3}Z$/;

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Último día real del mes (2028-02 → 29). */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validYmd(y: number, m: number, d: number): boolean {
  return y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isCivilDate(s: string): s is CivilDate {
  const m = CIVIL_RE.exec(s);
  return m !== null && validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function asCivilDate(s: string): CivilDate {
  if (!isCivilDate(s)) throw new InvalidArgument(`Invalid civil date: ${s}`);
  return s;
}

export function isYearMonth(s: string): s is YearMonth {
  const m = YEAR_MONTH_RE.exec(s);
  return m !== null && Number(m[1]) >= 1 && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function asYearMonth(s: string): YearMonth {
  if (!isYearMonth(s)) throw new InvalidArgument(`Invalid year-month: ${s}`);
  return s;
}

export function isUtcTimestamp(s: string): s is UtcTimestamp {
  const m = UTC_RE.exec(s);
  return (
    m !== null &&
    validYmd(Number(m[1]), Number(m[2]), Number(m[3])) &&
    Number(m[4]) <= 23 &&
    Number(m[5]) <= 59 &&
    Number(m[6]) <= 59
  );
}

export function asUtcTimestamp(s: string): UtcTimestamp {
  if (!isUtcTimestamp(s)) throw new InvalidArgument(`Invalid UTC timestamp: ${s}`);
  return s;
}

/** substr(occurred_on, 1, 7) */
export function yearMonthOf(d: CivilDate): YearMonth {
  return d.slice(0, 7) as YearMonth;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

export function firstDayOf(ym: YearMonth): CivilDate {
  return `${ym}-01` as CivilDate;
}

export function lastDayOf(ym: YearMonth): CivilDate {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return `${ym}-${pad(daysInMonth(y, m), 2)}` as CivilDate;
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${pad(Math.floor(idx / 12), 4)}-${pad((idx % 12) + 1, 2)}` as YearMonth;
}

/** Todos los meses de from a to, ambos incluidos (vacío si from > to). */
export function monthsBetween(from: YearMonth, to: YearMonth): readonly YearMonth[] {
  const out: YearMonth[] = [];
  for (let ym = from; ym <= to; ym = addMonths(ym, 1)) out.push(ym);
  return out;
}

/**
 * Fecha civil local de un instante UTC con un desfase fijo en minutos (D-10, EJ-17).
 * P. ej. 2026-12-01T04:30:00.000Z con −300 → 2026-11-30.
 */
export function civilDateAt(instant: UtcTimestamp, utcOffsetMinutes: number): CivilDate {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) throw new InvalidArgument(`Invalid instant: ${instant}`);
  return new Date(ms + utcOffsetMinutes * 60_000).toISOString().slice(0, 10) as CivilDate;
}

/**
 * Marca `updatedAt` para una nueva versión de una fila: `now`, o 1 ms después de la versión
 * anterior si el reloj no avanzó (misma milésima o reloj atrasado). Garantiza que una escritura
 * local siempre gana por LWW a la versión que reemplaza (§12; no está explícito en DATA-MODEL).
 */
export function nextVersionTimestamp(
  previous: UtcTimestamp | null,
  now: UtcTimestamp,
): UtcTimestamp {
  if (previous === null || now > previous) return now;
  const ms = Date.parse(previous);
  if (Number.isNaN(ms)) throw new InvalidArgument(`Invalid timestamp: ${previous}`);
  return new Date(ms + 1).toISOString() as UtcTimestamp;
}

/** Período de cálculo (§5.1): mes calendario, año o rango (inclusivo, D-10). */
export type Period =
  | { readonly kind: 'month'; readonly month: YearMonth }
  | { readonly kind: 'year'; readonly year: number }
  | { readonly kind: 'custom'; readonly from: CivilDate; readonly to: CivilDate };

export function periodRange(p: Period): { readonly from: CivilDate; readonly to: CivilDate } {
  switch (p.kind) {
    case 'month':
      return { from: firstDayOf(p.month), to: lastDayOf(p.month) };
    case 'year': {
      if (!Number.isInteger(p.year) || p.year < 1 || p.year > 9999)
        throw new InvalidArgument('Invalid year');
      const y = pad(p.year, 4);
      return { from: `${y}-01-01` as CivilDate, to: `${y}-12-31` as CivilDate };
    }
    case 'custom':
      if (p.from > p.to) throw new InvalidArgument('Period from must be ≤ to');
      return { from: p.from, to: p.to };
  }
}
