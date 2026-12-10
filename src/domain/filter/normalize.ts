import { compareCodeUnits } from '../money/rounding';
import { normalizeName } from '../model/names';
import { MOVEMENT_TYPES, type MovementType } from '../model/types';
import type { MovementFilter } from './filter';

function sortedUnique<T extends string>(xs: readonly T[] | null): readonly T[] | null {
  if (xs === null) return null;
  return [...new Set(xs)].sort(compareCodeUnits);
}

/** null ("sin …") va primero; el resto ordenado y sin duplicados. */
function sortedUniqueNullable<T extends string>(
  xs: readonly (T | null)[] | null,
): readonly (T | null)[] | null {
  if (xs === null) return null;
  const hasNull = xs.includes(null);
  const rest = sortedUnique(xs.filter((x): x is T => x !== null)) ?? [];
  return hasNull ? [null, ...rest] : rest;
}

function sortedTypes(xs: readonly MovementType[] | null): readonly MovementType[] | null {
  if (xs === null) return null;
  return MOVEMENT_TYPES.filter((t) => xs.includes(t));
}

/**
 * Forma canónica (ARCHITECTURE §3.1): listas ordenadas y sin duplicados, texto normalizado
 * (D-13; '' → null). Dos filtros equivalentes producen el mismo valor y la misma clave de caché.
 */
export function normalizeFilter(f: MovementFilter): MovementFilter {
  const text = f.text === null ? null : normalizeName(f.text);
  return {
    dateFrom: f.dateFrom,
    dateTo: f.dateTo,
    accountIds: sortedUnique(f.accountIds),
    transferScope: f.transferScope,
    categoryIds: sortedUniqueNullable(f.categoryIds),
    merchantIds: sortedUniqueNullable(f.merchantIds),
    types: sortedTypes(f.types),
    currencies: sortedUnique(f.currencies),
    text: text === null || text.length === 0 ? null : text,
  };
}
