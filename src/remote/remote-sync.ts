/**
 * RemoteSyncPort sobre las RPC de Supabase (DATA-MODEL §12.2, supabase/migrations):
 *   push_changes(rows jsonb) → bigint
 *   pull_changes(since bigint, lim int) → table(server_seq, entity, device_id, data)
 * Cada cambio viaja tal cual es el SyncRow del dominio: { entity, deviceId, row }.
 */
import {
  SYNC_APPLY_ORDER,
  type DeviceId,
  type PulledRow,
  type RemoteSyncPort,
  type SyncEntity,
  type SyncRow,
} from '@/domain';

import { RemoteError, classifyRpcError, toRemoteError, type RpcErrorLike } from './errors';

export interface RpcResponse {
  readonly data: unknown;
  readonly error: RpcErrorLike | null;
  /** Estado HTTP; 0 si la petición no llegó al servidor. */
  readonly status?: number;
}

/** Lo único que el adaptador necesita del cliente de Supabase (falso en las pruebas). */
export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<RpcResponse>;
}

/** Máximo de cambios por llamada que acepta push_changes. */
export const MAX_PUSH_ROWS = 1000;

async function call(client: RpcClient, fn: string, args?: Record<string, unknown>) {
  let res: RpcResponse;
  try {
    res = await client.rpc(fn, args);
  } catch (e) {
    throw toRemoteError(e);
  }
  if (res.error !== null) throw classifyRpcError(res.error, res.status);
  return res.data;
}

function toSafeInteger(v: unknown, what: string): number {
  const n = typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isSafeInteger(n))
    throw new RemoteError('server', `Unexpected ${what}: ${String(v)}`);
  return n;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Valida la forma de una fila de pull_changes y la convierte en PulledRow. */
export function parsePulledRow(raw: unknown): PulledRow {
  if (!isObject(raw)) throw new RemoteError('server', 'Unexpected pull row');
  const entity = raw.entity;
  if (typeof entity !== 'string' || !SYNC_APPLY_ORDER.includes(entity as SyncEntity))
    throw new RemoteError('server', `Unexpected entity: ${String(entity)}`);
  const deviceId = raw.device_id;
  if (typeof deviceId !== 'string') throw new RemoteError('server', 'Unexpected device_id');
  const data = raw.data;
  if (!isObject(data) || typeof data.id !== 'string')
    throw new RemoteError('server', 'Unexpected row data');
  return {
    entity,
    row: data,
    deviceId: deviceId as DeviceId,
    serverSeq: toSafeInteger(raw.server_seq, 'server_seq'),
  } as unknown as PulledRow;
}

/** Forma de cable de un cambio: el SyncRow sin propiedades extra (p. ej. serverSeq). */
export function toWireChange(r: SyncRow): SyncRow {
  return { entity: r.entity, deviceId: r.deviceId, row: r.row } as SyncRow;
}

export class SupabaseRemoteSync implements RemoteSyncPort {
  constructor(private readonly client: RpcClient) {}

  async pushChanges(rows: readonly SyncRow[]): Promise<{ readonly maxServerSeq: number }> {
    let maxServerSeq = 0;
    for (let i = 0; i < rows.length; i += MAX_PUSH_ROWS) {
      const chunk = rows.slice(i, i + MAX_PUSH_ROWS).map(toWireChange);
      const data = await call(this.client, 'push_changes', { rows: chunk });
      maxServerSeq = Math.max(maxServerSeq, toSafeInteger(data ?? 0, 'push result'));
    }
    return { maxServerSeq };
  }

  async pullChanges(since: number, limit: number): Promise<readonly PulledRow[]> {
    const data = await call(this.client, 'pull_changes', { since, lim: limit });
    if (!Array.isArray(data)) throw new RemoteError('server', 'Unexpected pull result');
    return data.map(parsePulledRow);
  }

  /** DAT-07: borra la cuenta y todos sus datos del servidor. */
  async deleteMyAccount(): Promise<void> {
    await call(this.client, 'delete_my_account');
  }
}
