/**
 * Contexto compartido por los repositorios SQLite: ejecutor (conexión o transacción en curso),
 * reloj, device_id y la cola de salida (§12.1).
 */
import {
  nextVersionTimestamp,
  type Clock,
  type DeviceId,
  type EntityRowMap,
  type SyncEntity,
  type UtcTimestamp,
} from '@/domain';

import type { SqlDriver, SqlExecutor } from '../driver/types';
import { NotFound } from '../errors';
import { selectSql, TABLES, updateParams, updateSql, writeParams, writeSql } from '../sql/rows';

export interface Session {
  /** Lecturas (y escrituras dentro de `write`). */
  readonly q: SqlExecutor;
  /** Ejecuta `work` en una transacción: la del UnitOfWork si existe, o una nueva. */
  write<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  readonly clock: Pick<Clock, 'now'>;
  deviceId(q: SqlExecutor): Promise<DeviceId>;
}

/** Lee `sync_state.device_id` una sola vez por capa de datos (no cambia nunca). */
export function deviceIdCache(): (q: SqlExecutor) => Promise<DeviceId> {
  let cached: DeviceId | null = null;
  return async (q) => {
    if (cached !== null) return cached;
    const row = await q.get<{ device_id: string }>(
      'SELECT device_id FROM sync_state WHERE singleton = 1',
    );
    if (row === null) throw new Error('sync_state is missing: run migrations first');
    cached = row.device_id as DeviceId;
    return cached;
  };
}

export function driverSession(
  driver: SqlDriver,
  clock: Pick<Clock, 'now'>,
  deviceId: (q: SqlExecutor) => Promise<DeviceId>,
): Session {
  return { q: driver, write: (work) => driver.transaction(work), clock, deviceId };
}

/** Sesión dentro de una transacción abierta (UnitOfWork): `write` no abre otra. */
export function txSession(tx: SqlExecutor, base: Session): Session {
  return { q: tx, write: (work) => work(tx), clock: base.clock, deviceId: base.deviceId };
}

export async function enqueue(
  tx: SqlExecutor,
  entity: SyncEntity,
  id: string,
  queuedAt: UtcTimestamp,
): Promise<void> {
  await tx.run('INSERT OR REPLACE INTO sync_outbox (entity, id, queued_at) VALUES (?, ?, ?)', [
    entity,
    id,
    queuedAt,
  ]);
}

/** Lee una fila (viva o marcada) sin filtrar. */
export async function loadAny<E extends SyncEntity>(
  q: SqlExecutor,
  entity: E,
  id: string,
): Promise<EntityRowMap[E] | null> {
  const spec = TABLES[entity];
  const r = await q.get(`${selectSql(spec)} WHERE id = ?`, [id]);
  return r === null ? null : spec.fromRow(r);
}

/** Escritura local de una fila nueva + cola de salida, en la misma transacción. */
export async function insertLocal<E extends SyncEntity>(
  s: Session,
  tx: SqlExecutor,
  entity: E,
  row: EntityRowMap[E],
): Promise<void> {
  const spec = TABLES[entity];
  const deviceId = await s.deviceId(tx);
  await tx.run(writeSql(spec, 'insert'), writeParams(spec, row, deviceId));
  await enqueue(tx, entity, row.id, s.clock.now());
}

/**
 * Nueva versión local de una fila existente + cola. `updated_at` crece estrictamente por fila
 * (C-20): si la versión recibida no es más nueva que la guardada, se usa la guardada + 1 ms.
 * Devuelve la fila tal como quedó.
 */
export async function updateLocal<E extends SyncEntity>(
  s: Session,
  tx: SqlExecutor,
  entity: E,
  row: EntityRowMap[E],
): Promise<EntityRowMap[E]> {
  const spec = TABLES[entity];
  const stored = await loadAny(tx, entity, row.id);
  if (stored === null) throw new NotFound(entity, row.id);
  const updatedAt = nextVersionTimestamp(stored.updatedAt, row.updatedAt);
  const next = { ...row, createdAt: stored.createdAt, updatedAt } as EntityRowMap[E];
  const deviceId = await s.deviceId(tx);
  await tx.run(updateSql(spec), updateParams(spec, next, deviceId));
  await enqueue(tx, entity, row.id, s.clock.now());
  return next;
}
