/**
 * Parte local de la sincronización (DATA-MODEL §12.1, §12.3): cola `sync_outbox`, estado
 * `sync_state` y aplicación de lotes remotos con LWW (incomingWins del dominio).
 */
import {
  shouldAcknowledge,
  incomingWins,
  sortForApply,
  type DeviceId,
  type LocalSyncStore,
  type OutboxEntry,
  type StoreSnapshot,
  type SyncEntity,
  type SyncOutboxRepository,
  type SyncRow,
  type SyncStateRecord,
  type SyncStateRepository,
  type UtcTimestamp,
} from '@/domain';

import type { SqlDriver, SqlExecutor } from '../driver/types';
import { selectSql, syncRowFrom, TABLES, writeParams, writeSql } from '../sql/rows';

/** Lotes de 500 (§12.3 paso 1). */
export const OUTBOX_BATCH_SIZE = 500;

async function loadSyncRow(
  q: SqlExecutor,
  entity: SyncEntity,
  id: string,
): Promise<SyncRow | undefined> {
  const spec = TABLES[entity];
  const r = await q.get(`${selectSql(spec)} WHERE id = ?`, [id]);
  return r === null ? undefined : syncRowFrom(spec, r);
}

export class SqliteSyncOutboxRepository implements SyncOutboxRepository {
  constructor(private readonly driver: SqlDriver) {}

  async peek(limit: number = OUTBOX_BATCH_SIZE): Promise<readonly OutboxEntry[]> {
    const rows = await this.driver.all<{ entity: string; id: string; queued_at: string }>(
      'SELECT entity, id, queued_at FROM sync_outbox ORDER BY queued_at, entity, id LIMIT ?',
      [limit],
    );
    return rows.map((r) => ({
      entity: r.entity as SyncEntity,
      id: r.id,
      queuedAt: r.queued_at as UtcTimestamp,
    }));
  }

  /** Borra las entradas subidas salvo las de filas que cambiaron mientras tanto (§12.3 paso 1). */
  async acknowledge(pushed: readonly SyncRow[]): Promise<void> {
    if (pushed.length === 0) return;
    await this.driver.transaction(async (tx) => {
      for (const p of pushed) {
        const current = await loadSyncRow(tx, p.entity, p.row.id);
        if (shouldAcknowledge(p, current)) {
          await tx.run('DELETE FROM sync_outbox WHERE entity = ? AND id = ?', [p.entity, p.row.id]);
        }
      }
    });
  }

  async size(): Promise<number> {
    const r = await this.driver.get<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox');
    return r?.n ?? 0;
  }
}

export class SqliteSyncStateRepository implements SyncStateRepository {
  constructor(private readonly driver: SqlDriver) {}

  async get(): Promise<SyncStateRecord> {
    const r = await this.driver.get<{
      device_id: string;
      user_id: string | null;
      last_server_seq: number;
      applying_remote: number;
      last_synced_at: string | null;
    }>('SELECT * FROM sync_state WHERE singleton = 1');
    if (r === null) throw new Error('sync_state is missing: run migrations first');
    return {
      deviceId: r.device_id as DeviceId,
      userId: r.user_id,
      lastServerSeq: r.last_server_seq,
      applyingRemote: r.applying_remote === 1,
      lastSyncedAt: r.last_synced_at as UtcTimestamp | null,
    };
  }

  /** El cursor solo avanza: un valor menor que el guardado se ignora. */
  async setLastServerSeq(seq: number, at: UtcTimestamp): Promise<void> {
    if (!Number.isSafeInteger(seq) || seq < 0) throw new Error(`Invalid server_seq ${seq}`);
    await this.driver.run(
      `UPDATE sync_state SET last_server_seq = MAX(last_server_seq, ?), last_synced_at = ?
        WHERE singleton = 1`,
      [seq, at],
    );
  }

  /** Cambiar de usuaria reinicia el cursor (el siguiente pull es completo, §12.3 paso 4). */
  async setUserId(userId: string | null): Promise<void> {
    await this.driver.run(
      `UPDATE sync_state
          SET last_server_seq = CASE WHEN user_id IS ? THEN last_server_seq ELSE 0 END,
              user_id = ?
        WHERE singleton = 1`,
      [userId, userId],
    );
  }
}

export class SqliteLocalSyncStore implements LocalSyncStore {
  constructor(private readonly driver: SqlDriver) {}

  async rowsFor(entries: readonly OutboxEntry[]): Promise<readonly SyncRow[]> {
    const out: SyncRow[] = [];
    for (const e of entries) {
      const r = await loadSyncRow(this.driver, e.entity, e.id);
      if (r !== undefined) out.push(r);
    }
    return out;
  }

  /** Todas las filas, incluidas las marcadas, ordenadas por id (como snapshotOf del dominio). */
  async snapshot(): Promise<StoreSnapshot> {
    const all = async <E extends SyncEntity>(entity: E) => {
      const spec = TABLES[entity];
      const rows = await this.driver.all(`${selectSql(spec)} ORDER BY id`);
      return rows.map(spec.fromRow);
    };
    return {
      institutions: await all('institution'),
      accounts: await all('account'),
      categories: await all('category'),
      merchants: await all('merchant'),
      movements: await all('movement'),
    };
  }

  /**
   * §12.3 paso 2: una transacción con applying_remote = 1 (los triggers de validación no abortan)
   * y defer_foreign_keys (las FK se comprueban al COMMIT), en el orden SYNC_APPLY_ORDER. Una fila
   * remota reemplaza a la local solo si gana por LWW; reaplicar el mismo lote no cambia nada (EJ-S4).
   * Si una fila local pendiente pierde, su entrada de la cola se descarta.
   */
  async applyRemote(rows: readonly SyncRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.driver.transaction(async (tx) => {
      await tx.exec('PRAGMA defer_foreign_keys = ON');
      await tx.run('UPDATE sync_state SET applying_remote = 1 WHERE singleton = 1');
      for (const incoming of sortForApply(rows)) {
        const local = await loadSyncRow(tx, incoming.entity, incoming.row.id);
        if (!incomingWins(local, incoming)) continue;
        const spec = TABLES[incoming.entity];
        await tx.run(
          writeSql(spec, 'upsert'),
          writeParams(spec, incoming.row as never, incoming.deviceId),
        );
        await tx.run('DELETE FROM sync_outbox WHERE entity = ? AND id = ?', [
          incoming.entity,
          incoming.row.id,
        ]);
      }
      await tx.run('UPDATE sync_state SET applying_remote = 0 WHERE singleton = 1');
    });
  }
}
