import { compareCodeUnits } from '../money/rounding';
import type { SyncRow } from './rows';

/** Serialización canónica (claves ordenadas): desempate final y comparación de contenido. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort(compareCodeUnits)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

/**
 * Orden total de versiones de una misma fila (LWW, §12.2–§12.4): `updatedAt` mayor gana; empate
 * → `deviceId` mayor; empate → contenido canónico mayor. El último desempate no está en §12:
 * garantiza convergencia aunque un mismo dispositivo escriba dos versiones en el mismo milisegundo.
 * > 0 si `a` gana a `b`; 0 si son la misma versión.
 */
export function compareVersions(a: SyncRow, b: SyncRow): number {
  return (
    compareCodeUnits(a.row.updatedAt, b.row.updatedAt) ||
    compareCodeUnits(a.deviceId, b.deviceId) ||
    compareCodeUnits(canonicalJson(a.row), canonicalJson(b.row))
  );
}

/** ¿La versión entrante reemplaza a la local? Estrictamente mayor: reaplicar es un no-op (EJ-S4). */
export function incomingWins(local: SyncRow | undefined, incoming: SyncRow): boolean {
  return local === undefined || compareVersions(incoming, local) > 0;
}

/**
 * Tras un push correcto, la entrada de la cola se borra solo si la fila no cambió mientras tanto
 * (se compara updated_at, §12.3 paso 1).
 */
export function shouldAcknowledge(pushed: SyncRow, current: SyncRow | undefined): boolean {
  return current !== undefined && current.row.updatedAt === pushed.row.updatedAt;
}
