/// <reference types="jest" />
/**
 * Migración del servidor sobre PGlite (Postgres real en WASM): RLS, push/pull, LWW igual que el
 * dominio, idempotencia, tombstones, server_seq monótono, purga y delete_my_account.
 */
import * as fc from 'fast-check';

import {
  SEED_CATEGORIES,
  compareVersions,
  normalizeName,
  syncKey,
  syncRowsOf,
  type Category,
  type DeviceId,
  type Movement,
  type StoreSnapshot,
  type SyncRow,
  type UtcTimestamp,
} from '@/domain';

import { World } from '../../src/domain/__tests__/builders';
import { closeTemplate, createTestDb, num, type TestDb, type Tx } from './harness';

jest.setTimeout(60_000);

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const ANA = uuid(0x1001);
const BEA = uuid(0x1002);
const DEV_A = uuid(0xa) as DeviceId;
const DEV_B = uuid(0xb) as DeviceId;
const DEV_C = uuid(0xc) as DeviceId;
const at = (s: string) => s as UtcTimestamp;

interface Pulled {
  serverSeq: number;
  row: SyncRow;
}

async function push(tx: Tx, rows: readonly SyncRow[]): Promise<number> {
  const r = await tx.query<{ s: unknown }>('select public.push_changes($1::jsonb) as s', [
    JSON.stringify(rows),
  ]);
  return num(r.rows[0]!.s);
}

async function pull(tx: Tx, since = 0, lim = 500): Promise<Pulled[]> {
  const r = await tx.query<{
    server_seq: unknown;
    entity: string;
    device_id: string;
    data: object;
  }>('select * from public.pull_changes($1, $2)', [since, lim]);
  return r.rows.map((x) => ({
    serverSeq: num(x.server_seq),
    row: { entity: x.entity, deviceId: x.device_id, row: x.data } as unknown as SyncRow,
  }));
}

function ej01(): { snapshot: StoreSnapshot; m3: Movement } {
  const w = new World();
  const principal = w.account('Principal', { opening: 100000 });
  const ahorros = w.account('Ahorros');
  w.income(principal, 50000, '2026-11-03', { category: 'Sueldo' });
  w.expense(principal, 12000, '2026-11-05', { category: 'Comida', merchant: 'Café' });
  const m3 = w.transfer(principal, ahorros, 20000, '2026-11-10', { note: 'Ahorro "mensual"\n✓' });
  return {
    m3,
    snapshot: {
      institutions: [
        {
          id: uuid(0x900) as never,
          name: 'Banco Ñ',
          normalizedName: 'banco n',
          createdAt: at('2026-01-01T00:00:00.000Z'),
          updatedAt: at('2026-01-01T00:00:00.000Z'),
          deletedAt: null,
        },
      ],
      accounts: w.accounts,
      categories: w.categories,
      merchants: w.merchants,
      movements: w.movements,
    },
  };
}

function seedCategory(i: number, updatedAt = '2026-12-01T00:00:00.000Z'): Category {
  const s = SEED_CATEGORIES[i]!;
  return {
    id: s.id,
    kind: s.kind,
    name: s.name,
    normalizedName: normalizeName(s.name),
    sortOrder: s.sortOrder,
    archivedAt: null,
    createdAt: at('2026-12-01T00:00:00.000Z'),
    updatedAt: at(updatedAt),
    deletedAt: null,
  };
}

let t: TestDb;

beforeEach(async () => {
  t = await createTestDb();
  await t.createUser(ANA, 'ana@example.com');
  await t.createUser(BEA, 'bea@example.com');
});

afterEach(async () => {
  await t.close();
});

afterAll(closeTemplate);

describe('push_changes / pull_changes', () => {
  it('ida y vuelta de EJ-01: pull devuelve exactamente las filas del dominio, en orden de server_seq', async () => {
    const { snapshot } = ej01();
    const rows = syncRowsOf(snapshot, DEV_A);
    const max = await t.asUser(ANA, (tx) => push(tx, rows));
    const pulled = await t.asUser(ANA, (tx) => pull(tx));
    expect(pulled).toHaveLength(rows.length);
    expect(max).toBe(pulled.at(-1)!.serverSeq);
    const seqs = pulled.map((p) => p.serverSeq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
    const byKey = new Map(pulled.map((p) => [syncKey(p.row), p.row]));
    for (const r of rows) expect(byKey.get(syncKey(r))).toEqual(r);
  });

  it('idempotencia (EJ-S4): reenviar el mismo lote no cambia nada ni asigna server_seq', async () => {
    const rows = syncRowsOf(ej01().snapshot, DEV_A);
    const first = await t.asUser(ANA, (tx) => push(tx, rows));
    expect(await t.asUser(ANA, (tx) => push(tx, rows))).toBe(0);
    expect(await t.asUser(ANA, (tx) => pull(tx, first))).toEqual([]);
  });

  it('LWW: updated_at mayor gana; la versión vieja se ignora; empate → device_id; empate → contenido', async () => {
    const { m3 } = ej01();
    const v = (updatedAt: string, deviceId: DeviceId, amountMinor = 20000): SyncRow => ({
      entity: 'movement',
      deviceId,
      row: { ...m3, amountMinor, updatedAt: at(updatedAt) },
    });
    const current = async () =>
      (await t.asUser(ANA, (tx) => pull(tx))).find((p) => p.row.row.id === m3.id)!.row;

    await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T10:00:00.000Z', DEV_A)]));
    expect(await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T09:59:59.999Z', DEV_C, 1)]))).toBe(
      0,
    );
    expect(await current()).toEqual(v('2026-12-01T10:00:00.000Z', DEV_A));

    expect(
      await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T10:00:00.000Z', DEV_B, 5)])),
    ).toBeGreaterThan(0);
    expect(await current()).toEqual(v('2026-12-01T10:00:00.000Z', DEV_B, 5));
    expect(await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T10:00:00.000Z', DEV_A, 9)]))).toBe(
      0,
    );

    // Mismo instante y dispositivo: gana el JSON canónico mayor ("amountMinor":6 > "amountMinor":5).
    await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T10:00:00.000Z', DEV_B, 6)]));
    expect((await current()).row).toMatchObject({ amountMinor: 6 });
    await t.asUser(ANA, (tx) => push(tx, [v('2026-12-01T10:00:00.000Z', DEV_B, 10)]));
    expect((await current()).row).toMatchObject({ amountMinor: 6 }); // '"amountMinor":10' < ':6'
  });

  it('LWW del servidor = compareVersions del dominio para cualquier secuencia de versiones', async () => {
    const { m3 } = ej01();
    const ids = [m3.id, uuid(0x501), uuid(0x502)];
    const versionArb = fc
      .record({
        id: fc.constantFrom(...ids),
        second: fc.nat({ max: 5 }),
        device: fc.constantFrom(DEV_A, DEV_B, DEV_C),
        amount: fc.integer({ min: 1, max: 12 }),
        note: fc.constantFrom(null, 'a', 'b', 'ñ', '🎉', 'Z'),
        deleted: fc.boolean(),
      })
      .map((r): SyncRow => ({
        entity: 'movement',
        deviceId: r.device,
        row: {
          ...m3,
          id: r.id as Movement['id'],
          amountMinor: r.amount,
          note: r.note,
          updatedAt: at(`2026-12-01T00:00:0${r.second}.000Z`),
          deletedAt: r.deleted ? at('2026-12-01T00:00:00.000Z') : null,
        },
      }));
    let user = 0x3000;
    await fc.assert(
      fc.asyncProperty(
        fc.array(versionArb, { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 1, max: 4 }),
        async (versions, chunk) => {
          const uid = uuid(++user);
          await t.createUser(uid);
          let lastSeq = 0;
          for (let i = 0; i < versions.length; i += chunk) {
            await t.asUser(uid, (tx) => push(tx, versions.slice(i, i + chunk)));
          }
          const pulled = await t.asUser(uid, (tx) => pull(tx));
          for (const p of pulled) {
            expect(p.serverSeq).toBeGreaterThan(lastSeq);
            lastSeq = p.serverSeq;
          }
          const got = new Map(pulled.map((p) => [p.row.row.id, p.row]));
          for (const id of new Set(versions.map((v) => v.row.id))) {
            const max = versions
              .filter((v) => v.row.id === id)
              .reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b));
            expect(got.get(id)).toEqual(max);
          }
        },
      ),
      { numRuns: 40 },
    );
  });

  it('tombstones: el borrado viaja en pull con deletedAt y una versión vieja no lo revive', async () => {
    const { m3 } = ej01();
    const live: SyncRow = { entity: 'movement', deviceId: DEV_A, row: m3 };
    const seq1 = await t.asUser(ANA, (tx) => push(tx, [live]));
    const tomb: SyncRow = {
      entity: 'movement',
      deviceId: DEV_B,
      row: {
        ...m3,
        deletedAt: at('2026-12-05T00:00:00.000Z'),
        updatedAt: at('2026-12-05T00:00:00.000Z'),
      },
    };
    const seq2 = await t.asUser(ANA, (tx) => push(tx, [tomb]));
    expect(seq2).toBeGreaterThan(seq1);
    expect(await t.asUser(ANA, (tx) => push(tx, [live]))).toBe(0);
    const pulled = await t.asUser(ANA, (tx) => pull(tx, seq1));
    expect(pulled).toEqual([{ serverSeq: seq2, row: tomb }]);
  });

  it('server_seq monótono entre tablas y escrituras; pull pagina sin repetir ni saltarse filas', async () => {
    const rows = syncRowsOf(ej01().snapshot, DEV_A);
    const seen: number[] = [];
    for (const r of rows) {
      const s = await t.asUser(ANA, (tx) => push(tx, [r]));
      seen.push(s);
    }
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    const pages: Pulled[] = [];
    let since = 0;
    for (;;) {
      const page = await t.asUser(ANA, (tx) => pull(tx, since, 3));
      if (page.length === 0) break;
      expect(page.length).toBeLessThanOrEqual(3);
      pages.push(...page);
      since = page.at(-1)!.serverSeq;
    }
    expect(pages.map((p) => p.serverSeq)).toEqual(seen);
    // lim se acota a 1..1000.
    expect(await t.asUser(ANA, (tx) => pull(tx, 0, 0))).toHaveLength(1);
  });
});

describe('aislamiento entre usuarias (RLS) y categorías semilla', () => {
  it('cada usuaria solo ve sus filas; los UUID semilla no chocan entre usuarias', async () => {
    const anaCat = seedCategory(0);
    const beaCat = {
      ...seedCategory(0, '2026-12-02T00:00:00.000Z'),
      name: 'Comida B',
      normalizedName: 'comida b',
    };
    await t.asUser(ANA, (tx) => push(tx, [{ entity: 'category', deviceId: DEV_A, row: anaCat }]));
    await t.asUser(BEA, (tx) => push(tx, [{ entity: 'category', deviceId: DEV_B, row: beaCat }]));
    const a = await t.asUser(ANA, (tx) => pull(tx));
    const b = await t.asUser(BEA, (tx) => pull(tx));
    expect(a.map((p) => p.row.row)).toEqual([anaCat]);
    expect(b.map((p) => p.row.row)).toEqual([beaCat]);
  });

  it('lectura directa de las tablas: RLS filtra por auth.uid(); sin DELETE; anon sin acceso', async () => {
    await t.asUser(ANA, (tx) => push(tx, syncRowsOf(ej01().snapshot, DEV_A)));
    const own = await t.asUser(ANA, (tx) =>
      tx.query('select count(*) as n from finance.movements'),
    );
    expect(num((own.rows[0] as { n: unknown }).n)).toBe(3);
    const other = await t.asUser(BEA, (tx) =>
      tx.query('select count(*) as n from finance.movements'),
    );
    expect(num((other.rows[0] as { n: unknown }).n)).toBe(0);
    await expect(
      t.asUser(BEA, (tx) => tx.query(`update finance.movements set note = 'x'`)),
    ).resolves.toMatchObject({ affectedRows: 0 });
    await expect(t.asUser(ANA, (tx) => tx.query('delete from finance.movements'))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      t.asUser(BEA, (tx) =>
        tx.query(
          `insert into finance.merchants (user_id, id, name, normalized_name, created_at, updated_at, updated_by)
           values ($1, $2, 'x', 'x', now(), now(), $2)`,
          [ANA, uuid(0x99)],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(t.asAnon((tx) => tx.query('select * from finance.movements'))).rejects.toThrow(
      /permission denied/,
    );
    await expect(t.asAnon((tx) => pull(tx))).rejects.toThrow(/permission denied/);
    await expect(t.asAnon((tx) => push(tx, []))).rejects.toThrow(/permission denied/);
  });

  it('sin sesión (auth.uid() nulo) push y pull no hacen nada', async () => {
    await expect(
      t.db.transaction(async (tx) => {
        await tx.exec('set local role authenticated');
        return push(tx, []);
      }),
    ).rejects.toThrow(/not_authenticated/);
  });
});

describe('validación de filas (D-02, D-10): un cambio inválido aborta el lote completo', () => {
  const { m3, snapshot } = ej01();
  const mv = (patch: Record<string, unknown>): SyncRow =>
    ({ entity: 'movement', deviceId: DEV_A, row: { ...m3, ...patch } }) as unknown as SyncRow;

  it.each([
    ['monto 0', mv({ amountMinor: 0 })],
    ['monto > 999.999.999.999', mv({ amountMinor: 1_000_000_000_000 })],
    ['monto decimal', mv({ amountMinor: 1.5 })],
    ['monto como texto', mv({ amountMinor: '100' })],
    ['moneda minúscula', mv({ currency: 'xxx' })],
    ['fecha inexistente', mv({ occurredOn: '2026-02-30' })],
    ['fecha con hora', mv({ occurredOn: '2026-02-03T00:00:00Z' })],
    ['segundo 60', mv({ updatedAt: '2026-12-01T10:00:60.000Z' })],
    ['timestamp sin milisegundos', mv({ updatedAt: '2026-12-01T10:00:00Z' })],
    ['UUID en mayúsculas', mv({ id: 'ABCDEF00-0000-4000-8000-000000000001' })],
    ['transferencia sin destino', mv({ counterAccountId: null })],
    ['transferencia a la misma cuenta', mv({ counterAccountId: m3.accountId })],
    ['nota vacía', mv({ note: '' })],
    ['nota de 501', mv({ note: 'x'.repeat(501) })],
    ['clave de más', mv({ extra: 1 })],
    ['entidad desconocida', { ...mv({}), entity: 'payment' } as unknown as SyncRow],
    [
      'clave de menos',
      {
        entity: 'merchant',
        deviceId: DEV_A,
        row: {
          id: uuid(0x77),
          name: 'x',
          createdAt: m3.createdAt,
          updatedAt: m3.updatedAt,
          deletedAt: null,
        },
      } as unknown as SyncRow,
    ],
    [
      'efectivo con institución',
      {
        entity: 'account',
        deviceId: DEV_A,
        row: { ...snapshot.accounts[0]!, kind: 'cash', institutionId: uuid(0x900) },
      } as SyncRow,
    ],
    [
      'nombre con espacios',
      {
        entity: 'category',
        deviceId: DEV_A,
        row: { ...seedCategory(1), name: ' Comida' },
      } as SyncRow,
    ],
  ])('%s', async (_label, bad) => {
    const good = syncRowsOf(snapshot, DEV_A);
    await expect(t.asUser(ANA, (tx) => push(tx, [...good, bad]))).rejects.toThrow();
    expect(await t.asUser(ANA, (tx) => pull(tx))).toEqual([]);
  });

  it('más de 1000 cambios por llamada se rechazan', async () => {
    const rows = Array.from({ length: 1001 }, () => mv({}));
    await expect(t.asUser(ANA, (tx) => push(tx, rows))).rejects.toThrow(/more than 1000/);
  });

  it('se aceptan los límites exactos', async () => {
    const ok = [
      mv({ amountMinor: 999_999_999_999, note: 'x'.repeat(500) }),
      {
        entity: 'account',
        deviceId: DEV_A,
        row: {
          ...snapshot.accounts[0]!,
          openingBalanceMinor: -999_999_999_999,
          kind: 'credit_card',
          creditLimitMinor: 1,
        },
      } as SyncRow,
    ];
    expect(await t.asUser(ANA, (tx) => push(tx, ok))).toBeGreaterThan(0);
  });
});

describe('purga de tombstones y eliminación de cuenta', () => {
  it('purge_tombstones elimina solo las marcas de más de 90 días; no la puede llamar un cliente', async () => {
    const { snapshot } = ej01();
    const [m1, m2, m3] = snapshot.movements;
    const old = at('2026-01-01T00:00:00.000Z');
    await t.asUser(ANA, (tx) =>
      push(tx, [
        { entity: 'movement', deviceId: DEV_A, row: { ...m1!, deletedAt: old, updatedAt: old } },
        { entity: 'movement', deviceId: DEV_A, row: m2! },
        {
          entity: 'movement',
          deviceId: DEV_A,
          row: {
            ...m3!,
            deletedAt: at('2026-12-01T00:00:00.000Z'),
            updatedAt: at('2026-12-01T00:00:00.000Z'),
          },
        },
      ]),
    );
    await t.db.exec(`update finance.movements set deleted_at = now() - interval '5 days'
                     where deleted_at > '2026-06-01'`);
    const purged = await t.db.query<{ n: unknown }>('select finance.purge_tombstones() as n');
    expect(num(purged.rows[0]!.n)).toBe(1);
    const left = await t.asUser(ANA, (tx) => pull(tx));
    expect(left.map((p) => p.row.row.id).sort()).toEqual([m2!.id, m3!.id].sort());
    await expect(
      t.asUser(ANA, (tx) => tx.query('select finance.purge_tombstones()')),
    ).rejects.toThrow(/permission denied/);
  });

  it('delete_my_account borra la cuenta y sus datos, y nada de las demás (DAT-07)', async () => {
    await t.asUser(ANA, (tx) => push(tx, syncRowsOf(ej01().snapshot, DEV_A)));
    await t.asUser(BEA, (tx) => push(tx, syncRowsOf(ej01().snapshot, DEV_B)));
    await t.asUser(ANA, (tx) => tx.query('select public.delete_my_account()'));
    const users = await t.db.query<{ id: string }>('select id from auth.users order by id');
    expect(users.rows.map((u) => u.id)).toEqual([BEA]);
    for (const table of ['institutions', 'accounts', 'categories', 'merchants', 'movements']) {
      const r = await t.db.query<{ n: unknown }>(
        `select count(*) filter (where user_id = $1) as n from finance.${table}`,
        [ANA],
      );
      expect(num(r.rows[0]!.n)).toBe(0);
    }
    expect(await t.asUser(BEA, (tx) => pull(tx))).toHaveLength(9);
    await expect(t.asAnon((tx) => tx.query('select public.delete_my_account()'))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('una usuaria nueva con el mismo correo empieza vacía', async () => {
    await t.asUser(ANA, (tx) => push(tx, syncRowsOf(ej01().snapshot, DEV_A)));
    await t.asUser(ANA, (tx) => tx.query('select public.delete_my_account()'));
    const again = uuid(0x1003);
    await t.createUser(again, 'ana@example.com');
    expect(await t.asUser(again, (tx) => pull(tx))).toEqual([]);
  });
});
