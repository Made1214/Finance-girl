/**
 * Borrado total del teléfono (DAT-03, CA-DAT-03-2): una transacción que deja la base como recién
 * instalada salvo el device_id. Afecta SOLO a este dispositivo: la copia de la cuenta en el
 * servidor no se toca (para borrarla está "Eliminar cuenta", DAT-07). Por eso también desvincula
 * la cuenta (user_id = NULL, cursor 0): un borrado local no debe propagarse a la nube ni revivir en
 * la siguiente descarga (C-26).
 */
import { normalizeName, SEED_CATEGORIES, type Clock } from '@/domain';

import type { SqlDriver } from './driver/types';
import { SEED_DEVICE_ID, SEED_TIMESTAMP } from './migrations/0001_init';

/** Hijas antes que madres; además se difieren las FK hasta el COMMIT. */
const ENTITY_TABLES = ['movements', 'merchants', 'accounts', 'institutions', 'categories'] as const;

export async function wipeAllLocalData(
  driver: SqlDriver,
  clock: Pick<Clock, 'now'>,
): Promise<void> {
  const now = clock.now();
  await driver.transaction(async (tx) => {
    await tx.exec('PRAGMA defer_foreign_keys = ON');
    for (const table of ENTITY_TABLES) await tx.run(`DELETE FROM ${table}`);
    await tx.run('DELETE FROM sync_outbox');
    await tx.run('DELETE FROM app_settings');
    await tx.run(
      `UPDATE sync_state
          SET user_id = NULL, last_server_seq = 0, applying_remote = 0, last_synced_at = NULL
        WHERE singleton = 1`,
    );
    // Las mismas semillas que la migración 1 (versión fija, C-24), encoladas para el próximo
    // inicio de sesión igual que en una instalación nueva.
    for (const c of SEED_CATEGORIES) {
      await tx.run(
        `INSERT INTO categories
           (id, kind, name, normalized_name, sort_order, archived_at, created_at, updated_at, deleted_at, updated_by)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)`,
        [
          c.id,
          c.kind,
          c.name,
          normalizeName(c.name),
          c.sortOrder,
          SEED_TIMESTAMP,
          SEED_TIMESTAMP,
          SEED_DEVICE_ID,
        ],
      );
      await tx.run('INSERT INTO sync_outbox (entity, id, queued_at) VALUES (?, ?, ?)', [
        'category',
        c.id,
        now,
      ]);
    }
  });
}
