/** Períodos del panel y del historial (D-10): mes por defecto, año o rango, inclusivos. */
import {
  addMonths,
  firstDayOf,
  isCivilDate,
  lastDayOf,
  periodRange,
  withPeriod,
  yearMonthOf,
  type CivilDate,
  type MovementFilter,
  type Period,
} from '@/domain';

export function monthOf(today: CivilDate): Period {
  return { kind: 'month', month: yearMonthOf(today) };
}

/** Período anterior/siguiente del mismo tipo (rango: se desplaza su misma duración en días). */
export function shiftPeriod(p: Period, delta: number): Period {
  switch (p.kind) {
    case 'month':
      return { kind: 'month', month: addMonths(p.month, delta) };
    case 'year':
      return { kind: 'year', year: p.year + delta };
    case 'custom': {
      const from = Date.parse(`${p.from}T00:00:00Z`);
      const to = Date.parse(`${p.to}T00:00:00Z`);
      const span = (to - from) / 86_400_000 + 1;
      const move = (ms: number): CivilDate =>
        new Date(ms + delta * span * 86_400_000).toISOString().slice(0, 10) as CivilDate;
      return { kind: 'custom', from: move(from), to: move(to) };
    }
  }
}

/** Cambia el tipo de período conservando la referencia temporal. */
export function convertPeriod(p: Period, kind: Period['kind']): Period {
  const { from, to } = periodRange(p);
  switch (kind) {
    case 'month':
      return { kind: 'month', month: yearMonthOf(to) };
    case 'year':
      return { kind: 'year', year: Number(to.slice(0, 4)) };
    case 'custom':
      return { kind: 'custom', from, to };
  }
}

/** Período que describe exactamente las fechas de un filtro (mes, año o rango); null si no tiene. */
export function periodOfFilter(f: MovementFilter): Period | null {
  if (f.dateFrom === null || f.dateTo === null) return null;
  const ym = yearMonthOf(f.dateFrom);
  if (f.dateFrom === firstDayOf(ym) && f.dateTo === lastDayOf(ym))
    return { kind: 'month', month: ym };
  const y = f.dateFrom.slice(0, 4);
  if (f.dateFrom === `${y}-01-01` && f.dateTo === `${y}-12-31`)
    return { kind: 'year', year: Number(y) };
  return { kind: 'custom', from: f.dateFrom, to: f.dateTo };
}

export { withPeriod };

/** Fecha civil del día anterior. */
export function previousDay(d: CivilDate): CivilDate {
  return new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10) as CivilDate;
}

/** Saldo "al cierre" del período: su último día, pero nunca después de hoy (R-05). */
export function balanceDateFor(p: Period, today: CivilDate): CivilDate {
  const { to } = periodRange(p);
  return to < today ? to : today;
}

export function isValidRange(from: string, to: string): boolean {
  return isCivilDate(from) && isCivilDate(to) && from <= to;
}
