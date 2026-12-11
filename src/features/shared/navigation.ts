/**
 * Navegación con el filtro en la URL (ARCHITECTURE §5): el historial filtrado es enlazable y
 * restaurable. Codec canónico del dominio: encodeFilter/decodeFilter (v=1).
 */
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  decodeFilter,
  encodeFilter,
  NO_FILTER,
  withPeriod,
  type CivilDate,
  type MovementFilter,
} from '@/domain';
import { monthOf } from './period';

const FILTER_KEYS = ['v', 'from', 'to', 'acc', 'scope', 'cat', 'mer', 'type', 'cur', 'q'] as const;

/** Todos los parámetros del codec; los ausentes en undefined para que setParams los quite. */
export function filterParams(f: MovementFilter): Record<string, string | undefined> {
  const encoded = encodeFilter(f);
  return Object.fromEntries(FILTER_KEYS.map((k) => [k, encoded[k]]));
}

/** Filtro por defecto del historial: el mes en curso (CA-BUS-01-1). */
export function defaultHistoryFilter(today: CivilDate): MovementFilter {
  return withPeriod(NO_FILTER, monthOf(today));
}

/** Filtro desde los parámetros de ruta; sin `v` (pestaña sin filtro) → mes en curso. */
export function filterFromParams(
  raw: Readonly<Record<string, string | string[] | undefined>>,
  today: CivilDate,
): { readonly filter: MovementFilter; readonly invalid: boolean } {
  if (raw['v'] === undefined) return { filter: defaultHistoryFilter(today), invalid: false };
  const r = decodeFilter(raw);
  return r.ok
    ? { filter: r.filter, invalid: false }
    : { filter: defaultHistoryFilter(today), invalid: true };
}

/** Abre Movimientos con el filtro que explica una cifra (D-11, PAN-05). */
export function useOpenMovements(): (f: MovementFilter) => void {
  const router = useRouter();
  return useCallback(
    (f: MovementFilter) => router.push({ pathname: '/movements', params: encodeFilter(f) }),
    [router],
  );
}
