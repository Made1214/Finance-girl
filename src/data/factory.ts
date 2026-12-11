import type {
  Clock,
  LocalSyncStore,
  Repositories,
  SyncOutboxRepository,
  SyncStateRepository,
  UnitOfWork,
} from '@/domain';

import type { SqlDriver } from './driver/types';
import {
  SqliteAccountRepository,
  SqliteCategoryRepository,
  SqliteInstitutionRepository,
  SqliteMerchantRepository,
  SqliteSettingsRepository,
} from './repositories/catalogs';
import { SqliteMovementRepository } from './repositories/movements';
import { deviceIdCache, driverSession, txSession, type Session } from './repositories/session';
import {
  SqliteLocalSyncStore,
  SqliteSyncOutboxRepository,
  SqliteSyncStateRepository,
} from './sync';

/** Todo lo que la raíz de composición necesita de la persistencia SQLite. */
export interface SqliteDataLayer {
  /**
   * Repositorios fuera de una transacción: cada escritura es atómica por sí sola (abre su propia
   * transacción). Para varias escrituras juntas usa `unitOfWork`.
   */
  readonly repositories: Repositories;
  /** Una transacción SQL; dentro, usa SOLO los repositorios recibidos (no reentrante). */
  readonly unitOfWork: UnitOfWork;
  readonly sync: {
    readonly store: LocalSyncStore;
    readonly outbox: SyncOutboxRepository;
    readonly state: SyncStateRepository;
  };
  readonly driver: SqlDriver;
}

function repositoriesFor(s: Session): Repositories {
  return {
    movements: new SqliteMovementRepository(s),
    accounts: new SqliteAccountRepository(s),
    categories: new SqliteCategoryRepository(s),
    merchants: new SqliteMerchantRepository(s),
    institutions: new SqliteInstitutionRepository(s),
    settings: new SqliteSettingsRepository(s),
  };
}

/**
 * Fábrica pública (B-10). El driver debe estar ya migrado (`migrate`). `clock.now()` marca las
 * versiones que crean los propios repositorios (archivar, borrar, desenlazar, fusionar) y la cola.
 */
export function createSqliteRepositories(
  driver: SqlDriver,
  deps: { readonly clock: Pick<Clock, 'now'> },
): SqliteDataLayer {
  const base = driverSession(driver, deps.clock, deviceIdCache());
  return {
    repositories: repositoriesFor(base),
    unitOfWork: {
      run: (work) => driver.transaction((tx) => work(repositoriesFor(txSession(tx, base)))),
    },
    sync: {
      store: new SqliteLocalSyncStore(driver),
      outbox: new SqliteSyncOutboxRepository(driver),
      state: new SqliteSyncStateRepository(driver),
    },
    driver,
  };
}
