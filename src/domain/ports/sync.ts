/**
 * Tipos de sincronización (§12, ADR 0002). La cola y el estado son tablas locales de la capa
 * data; el dominio solo define su forma y la lógica pura (src/domain/sync).
 */
import type { StoreSnapshot } from '../model/store';
import type { DeviceId, UtcTimestamp } from '../model/types';
import type { SyncEntity, SyncRow } from '../sync/rows';

/** Fila de `sync_outbox`: una entrada por fila; se sube su estado más reciente (§12.1). */
export interface OutboxEntry {
  readonly entity: SyncEntity;
  readonly id: string;
  readonly queuedAt: UtcTimestamp;
}

/** Fila única de `sync_state` (§12.1). */
export interface SyncStateRecord {
  readonly deviceId: DeviceId;
  /** null = sin cuenta (solo local). */
  readonly userId: string | null;
  readonly lastServerSeq: number;
  readonly applyingRemote: boolean;
  readonly lastSyncedAt: UtcTimestamp | null;
}

/** Fila remota tal como la devuelve `pull_changes`, con su secuencia de servidor. */
export type PulledRow = SyncRow & { readonly serverSeq: number };

export interface SyncOutboxRepository {
  /** Hasta `limit` entradas (lotes de 500, §12.3). */
  peek(limit: number): Promise<readonly OutboxEntry[]>;
  /** Borra las entradas subidas cuyo updated_at no cambió mientras tanto (§12.3, paso 1). */
  acknowledge(pushed: readonly SyncRow[]): Promise<void>;
  size(): Promise<number>;
}

export interface SyncStateRepository {
  get(): Promise<SyncStateRecord>;
  setLastServerSeq(seq: number, at: UtcTimestamp): Promise<void>;
  setUserId(userId: string | null): Promise<void>;
}

/** Lectura y escritura local para el motor (incluye tombstones). */
export interface LocalSyncStore {
  /** Estado actual de las filas de la cola, con el device_id de quien las escribió. */
  rowsFor(entries: readonly OutboxEntry[]): Promise<readonly SyncRow[]>;
  snapshot(): Promise<StoreSnapshot>;
  /** Aplica un lote remoto en una transacción con applying_remote = 1 y defer_foreign_keys (§12.3). */
  applyRemote(rows: readonly SyncRow[]): Promise<void>;
}

/** RPC del servidor (ARCHITECTURE §10.1, `RemoteSyncPort`). */
export interface RemoteSyncPort {
  /** Aplica por LWW en el servidor; devuelve el server_seq máximo aplicado. */
  pushChanges(rows: readonly SyncRow[]): Promise<{ readonly maxServerSeq: number }>;
  /** Filas con server_seq > since, en orden de server_seq, incluidas las marcadas. */
  pullChanges(since: number, limit: number): Promise<readonly PulledRow[]>;
}
