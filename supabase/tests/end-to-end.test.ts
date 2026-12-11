/// <reference types="jest" />
/**
 * Extremo a extremo sin red: dos teléfonos con SQLite real (src/data sobre better-sqlite3), el
 * SyncRunner y SupabaseRemoteSync de src/remote, y el servidor de supabase/migrations sobre PGlite.
 * Cubre EJ-S3 (CA-DAT-06-1), borrado propagado (CA-DAT-06-4), sin conexión (CA-DAT-06-3),
 * categorías semilla compartidas y eliminación de cuenta (CA-DAT-07-3).
 */
import {
  balanceOf,
  combinedBalanceByCurrency,
  makeDomainContext,
  periodSummary,
  type DeviceId,
  type StoreSnapshot,
} from '@/domain';

import { SupabaseRemoteSync, type RpcClient, type RpcResponse } from '../../src/remote/remote-sync';
import { SyncRunner } from '../../src/remote/sync-runner';
import {
  account,
  category,
  d,
  expense,
  income,
  openTestDb,
  transfer,
  uuid as dataUuid,
  XXX,
  type TestDb as DeviceDb,
} from '../../test/helpers';
import { NOV } from '../../src/domain/__tests__/builders';
import { closeTemplate, createTestDb, num, type TestDb as ServerDb } from './harness';

jest.setTimeout(60_000);

const ANA = '00000000-0000-4000-8000-000000001001';
const DEV_A = dataUuid(10, 'dddddddd') as DeviceId;
const DEV_B = dataUuid(20, 'dddddddd') as DeviceId;

/** RpcClient que ejecuta las RPC en PGlite como `authenticated` con el sub de `userId`. */
function pgliteRpc(server: ServerDb, userId: () => string): RpcClient & { offline: boolean } {
  const client = {
    offline: false,
    async rpc(fn: string, args?: Record<string, unknown>): Promise<RpcResponse> {
      if (client.offline)
        return { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 };
      try {
        const data = await server.asUser(userId(), async (tx) => {
          if (fn === 'push_changes') {
            const r = await tx.query<{ s: unknown }>('select public.push_changes($1::jsonb) as s', [
              JSON.stringify(args?.rows),
            ]);
            return num(r.rows[0]!.s);
          }
          if (fn === 'pull_changes') {
            const r = await tx.query('select * from public.pull_changes($1, $2)', [
              args?.since,
              args?.lim,
            ]);
            return r.rows;
          }
          if (fn === 'delete_my_account') {
            await tx.query('select public.delete_my_account()');
            return null;
          }
          throw new Error(`unknown rpc ${fn}`);
        });
        return { data, error: null, status: 200 };
      } catch (e) {
        const err = e as { message: string; code?: string };
        return { data: null, error: { message: err.message, code: err.code ?? null }, status: 400 };
      }
    },
  };
  return client;
}

interface Phone {
  db: DeviceDb;
  rpc: ReturnType<typeof pgliteRpc>;
  remote: SupabaseRemoteSync;
  runner: SyncRunner;
}

async function phone(server: ServerDb, deviceId: DeviceId, user = () => ANA): Promise<Phone> {
  const db = await openTestDb({ deviceId });
  const rpc = pgliteRpc(server, user);
  const remote = new SupabaseRemoteSync(rpc);
  const runner = new SyncRunner({
    local: db.data.sync.store,
    outbox: db.data.sync.outbox,
    state: db.data.sync.state,
    remote,
    clock: db.clock,
  });
  return { db, rpc, remote, runner };
}

/** EJ-01 escrito con los repositorios del teléfono. */
async function writeEj01(p: Phone) {
  const principal = account('Principal', { opening: 100000 });
  const ahorros = account('Ahorros');
  const sueldo = category('Sueldo E2E', 'income');
  const comida = category('Comida E2E');
  const m3 = transfer(principal, ahorros, 20000, { on: '2026-11-10' });
  await p.db.data.unitOfWork.run(async (r) => {
    await r.accounts.insert(principal);
    await r.accounts.insert(ahorros);
    await r.categories.insert(sueldo);
    await r.categories.insert(comida);
    await r.movements.insert(income(principal, 50000, { category: sueldo, on: '2026-11-03' }));
    await r.movements.insert(expense(principal, 12000, comida, { on: '2026-11-05' }));
    await r.movements.insert(m3);
  });
  return { m3 };
}

function expectEj01(s: StoreSnapshot): void {
  const live = s.movements.filter((m) => m.deletedAt === null);
  const [principal, ahorros] = ['Principal', 'Ahorros'].map((n) =>
    s.accounts.find((a) => a.name === n)!,
  );
  expect(balanceOf(principal!, live, d('2026-11-30')).amountMinor).toBe(118000);
  expect(balanceOf(ahorros!, live, d('2026-11-30')).amountMinor).toBe(20000);
  expect(combinedBalanceByCurrency(s.accounts, live, d('2026-11-30'))).toEqual([
    { currency: XXX, amountMinor: 138000, archivedAmountMinor: 0 },
  ]);
  expect(periodSummary(live, NOV, makeDomainContext(s))[0]?.netFlow).toBe(38000);
}

let server: ServerDb;
const phones: Phone[] = [];

beforeEach(async () => {
  server = await createTestDb();
  await server.createUser(ANA, 'ana@example.com');
});

afterEach(async () => {
  for (const p of phones.splice(0)) {
    p.runner.stop();
    await p.db.db.driver.close();
  }
  await server.close();
});

afterAll(closeTemplate);

async function newPhone(deviceId: DeviceId, user?: () => string): Promise<Phone> {
  const p = await phone(server, deviceId, user);
  phones.push(p);
  return p;
}

describe('dos teléfonos, SQLite real y servidor Postgres', () => {
  it('EJ-S3: el teléfono B inicia sesión y obtiene los saldos de EJ-01 (CA-DAT-06-1)', async () => {
    const a = await newPhone(DEV_A);
    await writeEj01(a);
    const ra = await a.runner.signIn(ANA);
    expect(ra).toMatchObject({ fullPull: true, issues: [] });
    expect(ra!.pushed).toBeGreaterThanOrEqual(7);
    expect(await a.db.data.sync.outbox.size()).toBe(0);

    const b = await newPhone(DEV_B);
    const rb = await b.runner.signIn(ANA);
    expect(rb?.issues).toEqual([]);
    const sb = await b.db.data.sync.store.snapshot();
    expectEj01(sb);
    // Las 18 categorías semilla tienen el mismo UUID en ambos teléfonos: no se duplican.
    const seeds = sb.categories.filter((c) => c.deletedAt === null);
    expect(new Set(seeds.map((c) => c.id)).size).toBe(seeds.length);

    await a.runner.syncNow();
    const sa = await a.db.data.sync.store.snapshot();
    expect(sb.accounts).toEqual(sa.accounts);
    expect(sb.movements).toEqual(sa.movements);
    expect(sb.categories).toEqual(sa.categories);
  });

  it('borrado en A desaparece en B; sin conexión se acumula y sube al volver (CA-DAT-06-3/4)', async () => {
    const a = await newPhone(DEV_A);
    const { m3 } = await writeEj01(a);
    await a.runner.signIn(ANA);
    const b = await newPhone(DEV_B);
    await b.runner.signIn(ANA);

    a.rpc.offline = true;
    await a.db.data.repositories.movements.delete(m3.id);
    a.runner.notifyLocalWrite();
    expect(await a.runner.syncNow()).toBeNull();
    expect(a.runner.getStatus()).toMatchObject({ kind: 'offline' });
    expect(await a.runner.pendingCount()).toBeGreaterThan(0);

    a.rpc.offline = false;
    await a.runner.syncNow();
    expect(a.runner.getStatus()).toMatchObject({ kind: 'idle' });
    expect(await a.runner.pendingCount()).toBe(0);

    await b.runner.onForeground();
    const sb = await b.db.data.sync.store.snapshot();
    expect(sb.movements.find((m) => m.id === m3.id)?.deletedAt).not.toBeNull();
    const sa = await a.db.data.sync.store.snapshot();
    expect(sb.movements).toEqual(sa.movements);
  });

  it('eliminar la cuenta vacía el servidor; una cuenta nueva empieza vacía (CA-DAT-07-3)', async () => {
    const a = await newPhone(DEV_A);
    await writeEj01(a);
    await a.runner.signIn(ANA);
    await a.remote.deleteMyAccount();
    await a.runner.signOut();
    const users = await server.db.query('select count(*) as n from auth.users');
    expect(num((users.rows[0] as { n: unknown }).n)).toBe(0);

    const NEW = '00000000-0000-4000-8000-000000001009';
    await server.createUser(NEW, 'ana@example.com');
    const b = await newPhone(DEV_B, () => NEW);
    const rb = await b.runner.signIn(NEW);
    // Solo vuelve lo que B mismo subió (sus categorías semilla), nada de la cuenta borrada.
    const sb = await b.db.data.sync.store.snapshot();
    expect(sb.accounts).toEqual([]);
    expect(sb.movements).toEqual([]);
    expect(rb?.pulled).toBe(rb?.pushed);
  });
});
