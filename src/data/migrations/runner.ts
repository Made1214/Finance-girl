import type { Clock, IdGenerator } from '@/domain';

import type { SqlDriver } from '../driver/types';
import { migration0001 } from './0001_init';
import type { Migration, MigrationOutcome, PreMigrationBackup } from './types';

/** Todas las migraciones, en orden. Versiones consecutivas desde 1. */
export const MIGRATIONS: readonly Migration[] = [migration0001];

export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;

/** La base pertenece a una versión más nueva de la app ("Actualiza la app", ARCHITECTURE §4.3). */
export class DatabaseTooNew extends Error {
  constructor(
    readonly dbVersion: number,
    readonly appVersion: number,
  ) {
    super(`Database schema v${dbVersion} is newer than this app (v${appVersion})`);
    this.name = 'DatabaseTooNew';
  }
}

/** quick_check o foreign_key_check falló tras migrar. Restaurar desde `backupPath` si existe. */
export class MigrationIntegrityError extends Error {
  constructor(
    readonly details: readonly string[],
    readonly backupPath: string | null,
  ) {
    super(`Database integrity check failed: ${details.join('; ')}`);
    this.name = 'MigrationIntegrityError';
  }
}

export async function readUserVersion(driver: Pick<SqlDriver, 'get'>): Promise<number> {
  const row = await driver.get<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** `quick_check` + `foreign_key_check`; lista vacía = íntegra. */
export async function integrityProblems(driver: Pick<SqlDriver, 'all'>): Promise<string[]> {
  const problems: string[] = [];
  const quick = await driver.all<{ quick_check: string }>('PRAGMA quick_check');
  for (const r of quick) if (r.quick_check !== 'ok') problems.push(`quick_check: ${r.quick_check}`);
  const fk = await driver.all<{ table: string; rowid: number; parent: string }>(
    'PRAGMA foreign_key_check',
  );
  for (const r of fk) problems.push(`foreign_key_check: ${r.table}#${r.rowid} → ${r.parent}`);
  return problems;
}

export interface MigrateOptions {
  readonly clock: Pick<Clock, 'now'>;
  readonly ids: IdGenerator;
  /** Respaldo previo si la base ya tiene un esquema (user_version > 0). */
  readonly backup?: PreMigrationBackup;
  /** Para pruebas: lista de migraciones distinta. */
  readonly migrations?: readonly Migration[];
}

/**
 * Runner por `PRAGMA user_version` (ARCHITECTURE §4.3): solo hacia adelante; cada migración en su
 * propia transacción con `user_version = N` dentro. Una base más nueva que la app no se toca.
 */
export async function migrate(
  driver: SqlDriver,
  options: MigrateOptions,
): Promise<MigrationOutcome> {
  const migrations = options.migrations ?? MIGRATIONS;
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migration versions must be consecutive (${m.name})`);
  });
  const latest = migrations.length;
  const fromVersion = await readUserVersion(driver);
  if (fromVersion > latest) return { status: 'too_new', fromVersion, version: fromVersion };
  if (fromVersion === latest) {
    return { status: 'up_to_date', fromVersion, version: fromVersion, backupPath: null };
  }

  const backupPath =
    fromVersion > 0 && options.backup !== undefined
      ? await options.backup.backup({ fromVersion, toVersion: latest })
      : null;

  for (const m of migrations.slice(fromVersion)) {
    if (m.foreignKeysOff === true) await driver.exec('PRAGMA foreign_keys = OFF');
    try {
      await driver.transaction(async (tx) => {
        await m.up(tx, { now: options.clock.now(), newUuid: () => options.ids.uuid() });
        if (m.foreignKeysOff === true) {
          const fk = await tx.all('PRAGMA foreign_key_check');
          if (fk.length > 0) throw new MigrationIntegrityError([`v${m.version}: FK`], backupPath);
        }
        await tx.exec(`PRAGMA user_version = ${m.version}`);
      });
    } finally {
      if (m.foreignKeysOff === true) await driver.exec('PRAGMA foreign_keys = ON');
    }
  }

  const problems = await integrityProblems(driver);
  if (problems.length > 0) throw new MigrationIntegrityError(problems, backupPath);
  return { status: 'migrated', fromVersion, version: latest, backupPath };
}

/** Vacía el WAL al pasar a segundo plano (ARCHITECTURE §4.4: respaldo del SO más consistente). */
export async function checkpointWal(driver: Pick<SqlDriver, 'exec'>): Promise<void> {
  await driver.exec('PRAGMA wal_checkpoint(TRUNCATE)');
}
