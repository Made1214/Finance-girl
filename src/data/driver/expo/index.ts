/**
 * Adaptador expo-sqlite 58 (API async, https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/).
 * Delgado a propósito: no hay dispositivo en CI; la lógica vive en el núcleo común probado en Node.
 *
 * - Una conexión de escritura (`useNewConnection: true`) con los PRAGMAs de ARCHITECTURE §4.1,
 *   serializada por el mutex de `createSerializedDriver`.
 * - Transacciones con BEGIN IMMEDIATE en esa misma conexión. NO se usa
 *   `withExclusiveTransactionAsync`: abre otra conexión sin `foreign_keys`.
 */
import { Paths } from 'expo-file-system';
import {
  backupDatabaseAsync,
  deleteDatabaseAsync,
  openDatabaseAsync,
  type SQLiteBindValue,
  type SQLiteDatabase,
} from 'expo-sqlite';

import type { Clock, IdGenerator } from '@/domain';

import { createSqliteRepositories, type SqliteDataLayer } from '../../factory';
import { integrityProblems, migrate, MigrationIntegrityError } from '../../migrations/runner';
import type { MigrationOutcome, PreMigrationBackup } from '../../migrations/types';
import { configureConnection, createSerializedDriver } from '../serialized';
import type { SqlConnection, SqlDriver, SqlParams, SqlRow } from '../types';

export const DATABASE_NAME = 'finance-girl.db';
const BACKUP_BASE = 'finance-girl';

/**
 * Carpeta de respaldos previos a migrar (C-23): el directorio de caché de la app (`cacheDir` en Android,
 * `Library/Caches` en iOS), que ambos sistemas excluyen de sus respaldos. Así no hace falta un plugin
 * nativo para `isExcludedFromBackup` en iOS. El SO puede purgar la caché: son copias de seguridad
 * temporales del arranque, no la fuente de verdad.
 */
export function backupDirectory(): string {
  return `${fileUriToPath(Paths.cache.uri).replace(/\/$/, '')}/finance-girl-migration-backups`;
}

/** expo-sqlite recibe rutas de sistema de archivos, no URIs `file://`. */
export function fileUriToPath(uri: string): string {
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

function toConnection(db: SQLiteDatabase): SqlConnection {
  const bind = (params?: SqlParams): SQLiteBindValue[] => (params === undefined ? [] : [...params]);
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params) => {
      const r = await db.runAsync(sql, bind(params));
      return { changes: r.changes };
    },
    all: <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      db.getAllAsync<T>(sql, bind(params)),
    get: <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      db.getFirstAsync<T>(sql, bind(params)),
    close: () => db.closeAsync(),
  };
}

export interface ExpoDatabase {
  readonly driver: SqlDriver;
  /** Conexión nativa, solo para respaldo; no ejecutes consultas por aquí. */
  readonly native: SQLiteDatabase;
}

export async function openExpoDatabase(
  name: string = DATABASE_NAME,
  directory?: string,
): Promise<ExpoDatabase> {
  const native = await openDatabaseAsync(name, { useNewConnection: true }, directory);
  const conn = toConnection(native);
  await configureConnection(conn);
  return { driver: createSerializedDriver(conn, 'expo-sqlite'), native };
}

/** `backupDatabaseAsync` a `<caché>/finance-girl-migration-backups/finance-girl.pre-v{N}.db`; conserva los 2 más recientes. */
export function expoPreMigrationBackup(
  db: ExpoDatabase,
  directory = backupDirectory(),
): PreMigrationBackup {
  return {
    async backup({ toVersion }) {
      const name = `${BACKUP_BASE}.pre-v${toVersion}.db`;
      await deleteDatabaseAsync(name, directory).catch(() => undefined);
      const dest = await openDatabaseAsync(name, { useNewConnection: true }, directory);
      try {
        await db.driver.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        await backupDatabaseAsync({ sourceDatabase: db.native, destDatabase: dest });
      } finally {
        await dest.closeAsync();
      }
      for (let v = toVersion - 2; v >= 1; v -= 1) {
        await deleteDatabaseAsync(`${BACKUP_BASE}.pre-v${v}.db`, directory).catch(() => undefined);
      }
      return `${directory}/${name}`;
    },
  };
}

export type AppDatabase =
  | {
      readonly status: 'ready';
      readonly data: SqliteDataLayer;
      readonly migration: MigrationOutcome;
    }
  /** Base de una versión más nueva de la app: abierta en solo lectura ("Actualiza la app"). */
  | {
      readonly status: 'read_only_newer_schema';
      readonly data: SqliteDataLayer;
      readonly migration: MigrationOutcome;
    };

/** Arranque de la app (ARCHITECTURE §4.1, §4.3): abrir, PRAGMAs, respaldo previo y migrar. */
export async function openAppDatabase(deps: {
  readonly clock: Clock;
  readonly ids: IdGenerator;
}): Promise<AppDatabase> {
  const db = await openExpoDatabase();
  const migration = await migrate(db.driver, {
    clock: deps.clock,
    ids: deps.ids,
    backup: expoPreMigrationBackup(db),
  });
  // §4.4: una base restaurada puede no ser coherente; se revisa siempre al abrir.
  const problems = await integrityProblems(db.driver);
  if (problems.length > 0)
    throw new MigrationIntegrityError(
      problems,
      migration.status === 'too_new' ? null : migration.backupPath,
    );
  if (migration.status === 'too_new') {
    await db.driver.exec('PRAGMA query_only = ON');
    return {
      status: 'read_only_newer_schema',
      data: createSqliteRepositories(db.driver, deps),
      migration,
    };
  }
  return { status: 'ready', data: createSqliteRepositories(db.driver, deps), migration };
}
