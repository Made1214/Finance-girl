/**
 * API pública de la capa de datos (ARCHITECTURE §2, B-09/B-10). Sin adaptadores concretos: la
 * app importa además '@/data/driver/expo' y las pruebas '@/data/driver/node'.
 */
export type {
  SqlConnection,
  SqlDriver,
  SqlExecutor,
  SqlParams,
  SqlRow,
  SqlRunResult,
  SqlValue,
} from './driver/types';
export {
  CONNECTION_PRAGMAS,
  configureConnection,
  createSerializedDriver,
  ForeignKeysNotEnabled,
} from './driver/serialized';
export { Mutex } from './driver/mutex';
export * from './migrations';
export { compileFilter, CANONICAL_ORDER, type CompiledFilter } from './sql/compileFilter';
export { bucketSql, DEFAULT_PAGE_SIZE } from './repositories/movements';
export { AccountHasMovements, NotFound, triggerCodeOf, type TriggerCode } from './errors';
export { OUTBOX_BATCH_SIZE } from './sync';
export { createSqliteRepositories, type SqliteDataLayer } from './factory';
export { wipeAllLocalData } from './maintenance';
