import { Mutex } from './mutex';
import type {
  SqlConnection,
  SqlDriver,
  SqlExecutor,
  SqlParams,
  SqlRow,
  SqlRunResult,
} from './types';

/**
 * PRAGMAs de cada conexión (ARCHITECTURE §4.1, en este orden). `foreign_keys` no se guarda en el
 * archivo: hay que activarlo en cada conexión y fuera de una transacción.
 */
export const CONNECTION_PRAGMAS = [
  'PRAGMA journal_mode = WAL',
  'PRAGMA foreign_keys = ON',
  'PRAGMA synchronous = FULL',
  'PRAGMA busy_timeout = 5000',
] as const;

export class ForeignKeysNotEnabled extends Error {
  constructor() {
    super('PRAGMA foreign_keys could not be enabled on the write connection');
    this.name = 'ForeignKeysNotEnabled';
  }
}

/** Aplica los PRAGMAs y verifica que las claves foráneas quedaron activas. */
export async function configureConnection(conn: SqlExecutor): Promise<void> {
  for (const pragma of CONNECTION_PRAGMAS) await conn.exec(pragma);
  const fk = await conn.get<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (fk?.foreign_keys !== 1) throw new ForeignKeysNotEnabled();
}

/** Ejecutor de una transacción: falla si se usa después de COMMIT/ROLLBACK. */
function scopedExecutor(conn: SqlExecutor, isOpen: () => boolean): SqlExecutor {
  const check = (): void => {
    if (!isOpen()) throw new Error('Transaction executor used after the transaction ended');
  };
  return {
    exec: async (sql) => {
      check();
      return conn.exec(sql);
    },
    run: async (sql, params) => {
      check();
      return conn.run(sql, params);
    },
    all: async (sql, params) => {
      check();
      return conn.all(sql, params);
    },
    get: async (sql, params) => {
      check();
      return conn.get(sql, params);
    },
  };
}

/**
 * Núcleo común de los adaptadores: una única conexión de escritura, serializada con un mutex.
 * Las transacciones usan BEGIN IMMEDIATE sobre ESTA conexión (no `withExclusiveTransactionAsync`,
 * que abre otra conexión sin `foreign_keys`).
 */
export function createSerializedDriver(conn: SqlConnection, kind: string): SqlDriver {
  const mutex = new Mutex();
  let closed = false;
  const guard = <T>(task: () => Promise<T>): Promise<T> =>
    mutex.runExclusive(async () => {
      if (closed) throw new Error('Database is closed');
      return task();
    });

  return {
    kind,
    exec: (sql: string) => guard(() => conn.exec(sql)),
    run: (sql: string, params?: SqlParams): Promise<SqlRunResult> =>
      guard(() => conn.run(sql, params)),
    all: <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      guard(() => conn.all<T>(sql, params)),
    get: <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      guard(() => conn.get<T>(sql, params)),
    transaction: <T>(work: (tx: SqlExecutor) => Promise<T>) =>
      guard(async () => {
        let open = true;
        await conn.exec('BEGIN IMMEDIATE');
        try {
          const result = await work(scopedExecutor(conn, () => open));
          await conn.exec('COMMIT');
          return result;
        } catch (e) {
          try {
            await conn.exec('ROLLBACK');
          } catch {
            // SQLite pudo haber revertido ya la transacción (p. ej. SQLITE_FULL); se conserva el error original.
          }
          throw e;
        } finally {
          open = false;
        }
      }),
    close: () =>
      guard(async () => {
        closed = true;
        await conn.close();
      }),
  };
}
