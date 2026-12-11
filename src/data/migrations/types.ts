import type { UtcTimestamp } from '@/domain';

import type { SqlExecutor } from '../driver/types';

/** Datos que una migración no puede inventar: el instante y el UUID del dispositivo. */
export interface MigrationContext {
  readonly now: UtcTimestamp;
  /** UUID v4 nuevo (para `sync_state.device_id`). */
  readonly newUuid: () => string;
}

/**
 * Migración solo hacia adelante (ARCHITECTURE §4.3). Una migración publicada es inmutable;
 * un error se corrige con una migración nueva.
 */
export interface Migration {
  readonly version: number;
  readonly name: string;
  /** Reconstruye tablas: el runner desactiva FK fuera de la transacción y comprueba foreign_key_check. */
  readonly foreignKeysOff?: boolean;
  up(tx: SqlExecutor, ctx: MigrationContext): Promise<void>;
}

/** Respaldo previo a migrar una base que ya tiene datos. Devuelve la ruta del respaldo. */
export interface PreMigrationBackup {
  backup(info: { readonly fromVersion: number; readonly toVersion: number }): Promise<string>;
}

export type MigrationOutcome =
  | {
      readonly status: 'up_to_date' | 'migrated';
      readonly fromVersion: number;
      readonly version: number;
      readonly backupPath: string | null;
    }
  /** La base es de una versión más nueva de la app: no se toca (abrir en solo lectura). */
  | { readonly status: 'too_new'; readonly fromVersion: number; readonly version: number };
