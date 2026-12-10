import { InvalidArgument } from '../errors';
import { normalizeName } from '../model/names';
import type { MinorUnits } from './money';

/**
 * Redondeo "half away from zero" de n/d, solo para valores derivados que se muestran (§2.6, D-03).
 * Exacto: el operador % de JS es exacto con enteros seguros.
 */
export function divRoundHalfAwayFromZero(n: MinorUnits, d: number): MinorUnits {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) {
    throw new InvalidArgument('divRoundHalfAwayFromZero requires safe integers and d ≠ 0');
  }
  const r = n % d;
  let q = (n - r) / d;
  if (2 * Math.abs(r) >= Math.abs(d)) q += Math.sign(n) * Math.sign(d);
  return q === 0 ? 0 : q;
}

export interface ShareInput<K extends string> {
  readonly key: K;
  readonly sortName: string;
  /** > 0 */
  readonly amountMinor: MinorUnits;
}

/** Comparación por unidades de código: determinista en cualquier dispositivo (sin locale). */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Porcentajes en permil por el método del mayor resto (§2.7, D-03): suman exactamente 1000.
 * BigInt solo aquí, porque `amount × 1000` puede superar 2^53.
 */
export function largestRemainderPermille<K extends string>(
  items: readonly ShareInput<K>[],
): ReadonlyMap<K, number> {
  for (const it of items) {
    if (!Number.isSafeInteger(it.amountMinor) || it.amountMinor <= 0) {
      throw new InvalidArgument('largestRemainderPermille requires amounts > 0');
    }
  }
  const base = items.reduce((acc, it) => acc + BigInt(it.amountMinor), 0n);
  const result = new Map<K, number>();
  if (base === 0n) return result;
  const rows = items.map((it) => {
    const scaled = BigInt(it.amountMinor) * 1000n;
    return {
      item: it,
      name: normalizeName(it.sortName),
      floor: Number(scaled / base),
      remainder: scaled % base,
    };
  });
  let missing = 1000 - rows.reduce((acc, r) => acc + r.floor, 0);
  const order = [...rows].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    if (a.item.amountMinor !== b.item.amountMinor) return b.item.amountMinor - a.item.amountMinor;
    const byName = compareCodeUnits(a.name, b.name);
    if (byName !== 0) return byName;
    return compareCodeUnits(a.item.key, b.item.key);
  });
  for (const r of rows) result.set(r.item.key, r.floor);
  for (const r of order) {
    if (missing <= 0) break;
    result.set(r.item.key, r.floor + 1);
    missing--;
  }
  return result;
}
