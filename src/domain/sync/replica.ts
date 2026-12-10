import { InvariantViolation } from '../errors';
import { compareCodeUnits } from '../money/rounding';
import type { StoreSnapshot } from '../model/store';
import type { DeviceId } from '../model/types';
import { compareVersions, incomingWins } from './lww';
import {
  SYNC_APPLY_ORDER,
  syncKey,
  type EntityRowMap,
  type SyncEntity,
  type SyncRow,
  type SyncRowOf,
} from './rows';

/** Estado de una réplica (dispositivo o servidor): última versión conocida de cada fila. */
export interface ReplicaState {
  readonly rows: ReadonlyMap<string, SyncRow>;
}

export const EMPTY_REPLICA: ReplicaState = { rows: new Map() };

/** Orden estable de aplicación: por entidad (§12.3) y, dentro de cada una, el orden recibido. */
export function sortForApply(rows: readonly SyncRow[]): readonly SyncRow[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        SYNC_APPLY_ORDER.indexOf(a.r.entity) - SYNC_APPLY_ORDER.indexOf(b.r.entity) || a.i - b.i,
    )
    .map(({ r }) => r);
}

export interface ApplyResult {
  readonly state: ReplicaState;
  /** Filas que reemplazaron (o crearon) la versión local, en orden de aplicación. */
  readonly applied: readonly SyncRow[];
  /** Filas ignoradas por LWW (versión local igual o más nueva). */
  readonly skipped: readonly SyncRow[];
}

/**
 * Fusión LWW por fila (§12.3, §12.4). Pura e idempotente: aplicar dos veces el mismo lote no cambia
 * nada (EJ-S4), y como compareVersions es un orden total, el resultado no depende del orden de
 * llegada (convergencia).
 */
export function applyRows(state: ReplicaState, rows: readonly SyncRow[]): ApplyResult {
  const next = new Map(state.rows);
  const applied: SyncRow[] = [];
  const skipped: SyncRow[] = [];
  for (const r of sortForApply(rows)) {
    const key = syncKey(r);
    if (incomingWins(next.get(key), r)) {
      next.set(key, r);
      applied.push(r);
    } else {
      skipped.push(r);
    }
  }
  return { state: { rows: next }, applied, skipped };
}

/**
 * Escritura local: debe ser una versión estrictamente más nueva que la existente (usar
 * nextVersionTimestamp). Si no, el servidor la descartaría por LWW y el dispositivo divergiría.
 */
export function writeLocal(state: ReplicaState, row: SyncRow): ReplicaState {
  const key = syncKey(row);
  const prev = state.rows.get(key);
  if (prev !== undefined && compareVersions(row, prev) <= 0) {
    throw new InvariantViolation(`Local write of ${key} is not newer than the stored version`);
  }
  const next = new Map(state.rows);
  next.set(key, row);
  return { rows: next };
}

function rowsOfEntity<E extends SyncEntity>(state: ReplicaState, entity: E): EntityRowMap[E][] {
  const out: EntityRowMap[E][] = [];
  for (const r of state.rows.values()) if (r.entity === entity) out.push((r as SyncRowOf<E>).row);
  return out.sort((a, b) => compareCodeUnits(a.id, b.id));
}

/** Instantánea con todas las filas (incluidas las marcadas), ordenadas por id. */
export function snapshotOf(state: ReplicaState): StoreSnapshot {
  return {
    institutions: rowsOfEntity(state, 'institution'),
    accounts: rowsOfEntity(state, 'account'),
    categories: rowsOfEntity(state, 'category'),
    merchants: rowsOfEntity(state, 'merchant'),
    movements: rowsOfEntity(state, 'movement'),
  };
}

/** Filas versionadas de una instantánea, todas atribuidas a `deviceId`. */
export function syncRowsOf(snapshot: StoreSnapshot, deviceId: DeviceId): readonly SyncRow[] {
  return [
    ...snapshot.institutions.map((row): SyncRow => ({ entity: 'institution', row, deviceId })),
    ...snapshot.accounts.map((row): SyncRow => ({ entity: 'account', row, deviceId })),
    ...snapshot.categories.map((row): SyncRow => ({ entity: 'category', row, deviceId })),
    ...snapshot.merchants.map((row): SyncRow => ({ entity: 'merchant', row, deviceId })),
    ...snapshot.movements.map((row): SyncRow => ({ entity: 'movement', row, deviceId })),
  ];
}

/** Réplica a partir de una instantánea local (filas escritas por `deviceId`). */
export function replicaFromSnapshot(snapshot: StoreSnapshot, deviceId: DeviceId): ReplicaState {
  return applyRows(EMPTY_REPLICA, syncRowsOf(snapshot, deviceId)).state;
}

/** Todas las versiones de la réplica (p. ej. para un push completo, §12.3 paso 4). */
export function allRows(state: ReplicaState): readonly SyncRow[] {
  return sortForApply(
    [...state.rows.values()].sort((a, b) => compareCodeUnits(syncKey(a), syncKey(b))),
  );
}
