/**
 * C-01 / D-11: para datos y filtros aleatorios en SQLite real, el SQL (compileFilter + buckets +
 * keyset) y el dominio puro dan exactamente lo mismo:
 *   summarize(bucketsSQL(f)) = summaryOracle(ms, f) ; páginas SQL = applyFilter(ms, f) ;
 *   balanceBuckets(asOf) = balanceBucketsOf(ms, asOf).
 */
import * as fc from 'fast-check';

import {
  aggregateBuckets,
  applyFilter,
  balanceBucketsOf,
  summaryOracle,
  summarize,
  toBucket,
  NO_FILTER,
  type CivilDate,
  type DeviceId,
  type Movement,
  type MovementCursor,
  type MovementFilter,
  type SyncRow,
} from '@/domain';
import { compileFilter } from '@/data';
import { ACCOUNTS, filterArb, worldArb, type GenWorld } from '@/domain/__tests__/arbitraries';

import { openTestDb, type TestDb } from './helpers';

/** Filtros de transferencias (transferScope) sobre subconjuntos de cuentas: los más delicados. */
const scopedFilterArb: fc.Arbitrary<readonly MovementFilter[]> = fc
  .subarray(
    ACCOUNTS.map((a) => a.id),
    { minLength: 1 },
  )
  .map((accountIds) =>
    (['incoming', 'outgoing', 'internal'] as const).map((transferScope): MovementFilter => ({
      ...NO_FILTER,
      accountIds,
      transferScope,
      types: ['transfer'],
    })),
  );

const DEVICE = 'dddddddd-0000-4000-8000-0000000000ff' as DeviceId;

/** Carga el mundo con applyRemote (sin triggers: los datos generados pueden violar INV-07). */
async function load(w: GenWorld): Promise<TestDb> {
  const t = await openTestDb();
  const rows: SyncRow[] = [
    ...w.accounts.map((row): SyncRow => ({ entity: 'account', row, deviceId: DEVICE })),
    ...w.categories.map((row): SyncRow => ({ entity: 'category', row, deviceId: DEVICE })),
    ...w.merchants.map((row): SyncRow => ({ entity: 'merchant', row, deviceId: DEVICE })),
    ...w.movements.map((row): SyncRow => ({ entity: 'movement', row, deviceId: DEVICE })),
  ];
  await t.data.sync.store.applyRemote(rows);
  return t;
}

async function allPages(
  t: TestDb,
  f: Parameters<TestDb['data']['repositories']['movements']['page']>[0],
  size: number,
) {
  const out: Movement[] = [];
  let cursor: MovementCursor | undefined;
  for (;;) {
    const p = await t.data.repositories.movements.page(f, cursor, size);
    out.push(...p.items);
    if (p.next === null) return out;
    cursor = p.next;
  }
}

describe('Equivalencia SQL ↔ dominio (C-01, propiedades)', () => {
  it('summarize(bucketsSQL) = summaryOracle y páginas = applyFilter', async () => {
    await fc.assert(
      fc.asyncProperty(
        worldArb,
        fc.array(filterArb, { minLength: 1, maxLength: 4 }),
        scopedFilterArb,
        fc.integer({ min: 1, max: 7 }),
        async (w, randomFilters, scoped, pageSize) => {
          const t = await load(w);
          try {
            for (const f of [...randomFilters, ...scoped]) {
              const sqlBuckets = await t.data.repositories.movements.buckets(f);
              expect(summarize(sqlBuckets, f.accountIds)).toEqual(
                summaryOracle(w.movements, f, w.ctx),
              );
              const expected = applyFilter(w.movements, f, w.ctx);
              expect(aggregateBuckets(sqlBuckets)).toEqual(
                aggregateBuckets(expected.map(toBucket)),
              );
              const listed = await allPages(t, f, pageSize);
              expect(listed.map((m) => m.id)).toEqual(expected.map((m) => m.id));
              expect(listed).toEqual(expected);
            }
          } finally {
            await t.db.driver.close();
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('balanceBuckets(asOf) = balanceBucketsOf (D-07)', async () => {
    await fc.assert(
      fc.asyncProperty(
        worldArb,
        fc.constantFrom('2026-08-31', '2026-10-01', '2026-11-15', '2026-12-31'),
        async (w, asOf) => {
          const t = await load(w);
          try {
            expect(await t.data.repositories.accounts.balanceBuckets(asOf as CivilDate)).toEqual(
              balanceBucketsOf(w.movements, asOf as CivilDate),
            );
          } finally {
            await t.db.driver.close();
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('compileFilter', () => {
  it('siempre excluye tombstones y parametriza todos los valores', () => {
    const c = compileFilter({
      ...NO_FILTER,
      dateFrom: '2026-11-01' as CivilDate,
      currencies: ["X'); DROP TABLE movements; --" as never],
      text: 'café',
    });
    expect(c.where).toMatch(/^m\.deleted_at IS NULL AND /);
    expect(c.where).not.toContain('DROP');
    expect(c.params).toEqual(['2026-11-01', "X'); DROP TABLE movements; --"]);
    expect(c.needsTextFilter).toBe(true);
  });

  it('una lista vacía no coincide con nada (como [].includes)', () => {
    expect(compileFilter({ ...NO_FILTER, types: [] }).where).toBe('m.deleted_at IS NULL AND 0');
  });
});
