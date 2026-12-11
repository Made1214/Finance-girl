/// <reference types="jest" />
/** Adaptadores: RPC de sincronización, almacenamiento troceado de la sesión y configuración. */
import type { DeviceId, SyncRow } from '@/domain';

import { parseRemoteConfig } from '../config';
import { RemoteError, classifyRpcError, toRemoteError } from '../errors';
import { MAX_PUSH_ROWS, SupabaseRemoteSync, parsePulledRow, type RpcClient } from '../remote-sync';
import {
  createChunkedSecureStorage,
  safeKey,
  splitChunks,
  type SecureKeyValueStore,
} from '../secure-storage';
import { uuid } from './fakes';

const DEV = uuid(0xa) as DeviceId;

function merchantRow(n: number): SyncRow {
  return {
    entity: 'merchant',
    deviceId: DEV,
    row: {
      id: uuid(n),
      name: `Comercio ${n}`,
      normalizedName: `comercio ${n}`,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      deletedAt: null,
    },
  } as unknown as SyncRow;
}

function fakeRpc(handler: (fn: string, args?: Record<string, unknown>) => unknown): RpcClient & {
  calls: { fn: string; args?: Record<string, unknown> }[];
} {
  const calls: { fn: string; args?: Record<string, unknown> }[] = [];
  return {
    calls,
    async rpc(fn, args) {
      calls.push({ fn, args });
      const out = handler(fn, args);
      if (out instanceof Error) throw out;
      return out as { data: unknown; error: null };
    },
  };
}

describe('SupabaseRemoteSync', () => {
  it('push envía SyncRow sin extras y en trozos de 1000; devuelve el máximo', async () => {
    let seq = 0;
    const rpc = fakeRpc((_fn, args) => {
      seq += (args!.rows as unknown[]).length;
      return { data: seq, error: null, status: 200 };
    });
    const rows = Array.from({ length: 1500 }, (_, i) => ({ ...merchantRow(i + 1), serverSeq: 9 }));
    const res = await new SupabaseRemoteSync(rpc).pushChanges(rows);
    expect(res).toEqual({ maxServerSeq: 1500 });
    expect(rpc.calls.map((c) => (c.args!.rows as unknown[]).length)).toEqual([MAX_PUSH_ROWS, 500]);
    expect(rpc.calls[0]!.fn).toBe('push_changes');
    expect(Object.keys((rpc.calls[0]!.args!.rows as object[])[0]!).sort()).toEqual([
      'deviceId',
      'entity',
      'row',
    ]);
  });

  it('push acepta bigint como texto y null como 0', async () => {
    const r1 = new SupabaseRemoteSync(fakeRpc(() => ({ data: '42', error: null })));
    expect(await r1.pushChanges([merchantRow(1)])).toEqual({ maxServerSeq: 42 });
    const r2 = new SupabaseRemoteSync(fakeRpc(() => ({ data: null, error: null })));
    expect(await r2.pushChanges([merchantRow(1)])).toEqual({ maxServerSeq: 0 });
    expect(await r2.pushChanges([])).toEqual({ maxServerSeq: 0 });
  });

  it('pull convierte las filas de pull_changes en PulledRow', async () => {
    const row = merchantRow(1);
    const rpc = fakeRpc(() => ({
      data: [{ server_seq: 3, entity: 'merchant', device_id: DEV, data: row.row }],
      error: null,
    }));
    const out = await new SupabaseRemoteSync(rpc).pullChanges(2, 500);
    expect(rpc.calls).toEqual([{ fn: 'pull_changes', args: { since: 2, lim: 500 } }]);
    expect(out).toEqual([{ ...row, serverSeq: 3 }]);
  });

  it.each([
    [null],
    [{ server_seq: 1, entity: 'payment', device_id: DEV, data: { id: 'x' } }],
    [{ server_seq: 1.5, entity: 'merchant', device_id: DEV, data: { id: 'x' } }],
    [{ server_seq: 1, entity: 'merchant', device_id: 7, data: { id: 'x' } }],
    [{ server_seq: 1, entity: 'merchant', device_id: DEV, data: [] }],
  ])('pull rechaza filas con forma inesperada: %p', (raw) => {
    expect(() => parsePulledRow(raw)).toThrow(RemoteError);
  });

  it('pull rechaza un resultado que no es lista', async () => {
    const r = new SupabaseRemoteSync(fakeRpc(() => ({ data: {}, error: null })));
    await expect(r.pullChanges(0, 1)).rejects.toMatchObject({ kind: 'server' });
  });

  it('clasifica los errores: red, sesión, datos rechazados y servidor', async () => {
    const make = (res: unknown) => new SupabaseRemoteSync(fakeRpc(() => res));
    await expect(
      make({
        data: null,
        error: { message: 'TypeError: Network request failed', code: '' },
        status: 0,
      }).pullChanges(0, 1),
    ).rejects.toMatchObject({ kind: 'network' });
    await expect(
      make({
        data: null,
        error: { message: 'not_authenticated', code: '42501' },
        status: 403,
      }).pullChanges(0, 1),
    ).rejects.toMatchObject({ kind: 'auth' });
    await expect(
      make({
        data: null,
        error: { message: 'invalid_row', code: '22023' },
        status: 400,
      }).pushChanges([merchantRow(1)]),
    ).rejects.toMatchObject({ kind: 'rejected', code: '22023' });
    await expect(
      make({
        data: null,
        error: { message: 'boom', code: 'XX000' },
        status: 500,
      }).deleteMyAccount(),
    ).rejects.toMatchObject({ kind: 'server' });
    await expect(
      make(new TypeError('Network request failed')).pullChanges(0, 1),
    ).rejects.toMatchObject({
      kind: 'network',
    });
  });

  it('errores sueltos', () => {
    expect(classifyRpcError({ message: 'JWT expired', code: 'PGRST301' }, 401).kind).toBe('auth');
    expect(toRemoteError(new Error('request timeout')).kind).toBe('network');
    expect(toRemoteError('raro').kind).toBe('server');
    const e = new RemoteError('auth', 'x');
    expect(toRemoteError(e)).toBe(e);
  });
});

function memoryStore(): SecureKeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`bad key ${k}`);
      if (new TextEncoder().encode(v).length > 2048) throw new Error('too big');
      data.set(k, v);
    },
    deleteItemAsync: async (k) => {
      data.delete(k);
    },
  };
}

describe('almacenamiento troceado de la sesión', () => {
  it('guarda y lee valores grandes en trozos de ≤ 2048 bytes', async () => {
    const store = memoryStore();
    const s = createChunkedSecureStorage(store);
    const value = JSON.stringify({ token: 'x'.repeat(3000), name: 'Ñandú 🎉'.repeat(200) });
    await s.setItem('sb-auth:token', value);
    expect(await s.getItem('sb-auth:token')).toBe(value);
    expect(store.data.get('sb-auth_token')).toMatch(/^chunks:\d+$/);
  });

  it('al encoger borra los trozos sobrantes; removeItem lo borra todo', async () => {
    const store = memoryStore();
    const s = createChunkedSecureStorage(store, 10);
    await s.setItem('k', 'a'.repeat(35));
    expect(store.data.size).toBe(5);
    await s.setItem('k', 'b'.repeat(12));
    expect(store.data.size).toBe(3);
    expect(await s.getItem('k')).toBe('b'.repeat(12));
    await s.removeItem('k');
    expect(store.data.size).toBe(0);
    expect(await s.getItem('k')).toBeNull();
  });

  it('un trozo perdido devuelve null; un valor antiguo sin trocear se lee tal cual', async () => {
    const store = memoryStore();
    const s = createChunkedSecureStorage(store, 10);
    await s.setItem('k', 'c'.repeat(25));
    store.data.delete('k.1');
    expect(await s.getItem('k')).toBeNull();
    store.data.set('legacy', '{"a":1}');
    expect(await s.getItem('legacy')).toBe('{"a":1}');
  });

  it('no parte pares sustitutos y limpia las claves', () => {
    const parts = splitChunks('a🎉🎉', 2);
    expect(parts).toEqual(['a', '🎉', '🎉']);
    expect(parts.join('')).toBe('a🎉🎉');
    expect(safeKey('sb-x:auth token')).toBe('sb-x_auth_token');
  });
});

describe('configuración EXPO_PUBLIC_*', () => {
  it('sin variables, modo local', () => {
    expect(parseRemoteConfig({ url: undefined, anonKey: 'k' })).toBeNull();
    expect(parseRemoteConfig({ url: 'https://x.supabase.co', anonKey: ' ' })).toBeNull();
    expect(parseRemoteConfig({ url: 'not a url', anonKey: 'k' })).toBeNull();
  });
  it('con variables válidas, modo nube', () => {
    expect(parseRemoteConfig({ url: ' https://abc.supabase.co/ ', anonKey: 'anon' })).toEqual({
      url: 'https://abc.supabase.co',
      anonKey: 'anon',
    });
    expect(parseRemoteConfig({ url: 'http://127.0.0.1:54321', anonKey: 'anon' })?.url).toBe(
      'http://127.0.0.1:54321',
    );
  });
});
