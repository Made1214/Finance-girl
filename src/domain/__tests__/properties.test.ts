/// <reference types="jest" />
/** Pruebas por propiedades del dominio (B-06, ARCHITECTURE §7). */
import * as fc from 'fast-check';
import {
  accountEffect,
  addMinor,
  aggregateBuckets,
  applyFilter,
  balanceBucketsOf,
  balanceOf,
  buildMovement,
  categoryBreakdown,
  categoryBreakdownFromBuckets,
  combinedBalanceByCurrency,
  computeBalances,
  decodeFilter,
  encodeFilter,
  explainedValue,
  figureValue,
  largestRemainderPermille,
  listTotal,
  merchantRanking,
  merchantRankingFromBuckets,
  monthlyEvolution,
  monthlyEvolutionFromBuckets,
  normalizeFilter,
  NO_FILTER,
  periodSummary,
  referenceSummary,
  refundableRemaining,
  restrictTypes,
  summarize,
  summaryOracle,
  toBucket,
  validateFilter,
  validateMovement,
  type AmountBucket,
  type CivilDate,
  type Movement,
  type MovementId,
  type UtcTimestamp,
  type YearMonth,
} from '../index';
import { figureRefArb, filterArb, worldArb } from './arbitraries';
import { draft, testUuid } from './builders';

const RUNS = { numRuns: 300 };
const live = (ms: readonly Movement[]) => ms.filter((m) => m.deletedAt === null);
const asOfArb = fc
  .constantFrom('2026-08-31', '2026-10-01', '2026-11-15', '2026-12-31')
  .map((s) => s as CivilDate);

/** Simula el GROUP BY del SQL: buckets agregados de los movimientos que coinciden, en orden aleatorio. */
const sqlBuckets = (
  ms: readonly Movement[],
  f: Parameters<typeof applyFilter>[1],
  ctx: Parameters<typeof applyFilter>[2],
): AmountBucket[] => [...aggregateBuckets(applyFilter(ms, f, ctx).map(toBucket))];

describe('conservación y saldos', () => {
  it('una transferencia no cambia el saldo combinado: efecto origen + destino = 0 (D-04)', () => {
    fc.assert(
      fc.property(worldArb, (w) => {
        for (const m of w.movements) {
          if (m.type !== 'transfer') continue;
          expect(accountEffect(m, m.accountId) + accountEffect(m, m.counterAccountId)).toBe(0);
        }
      }),
      RUNS,
    );
  });

  it('saldo = inicial vigente + Σ efectos hasta asOf (D-07, R-06)', () => {
    fc.assert(
      fc.property(worldArb, asOfArb, (w, asOf) => {
        for (const a of w.accounts) {
          const effects = live(w.movements)
            .filter((m) => m.occurredOn <= asOf)
            .reduce((acc, m) => addMinor(acc, accountEffect(m, a.id)), 0);
          const opening = asOf >= a.openingDate ? a.openingBalanceMinor : 0;
          expect(balanceOf(a, w.movements, asOf).amountMinor).toBe(opening + effects);
        }
      }),
      RUNS,
    );
  });

  it('Σ saldos de una moneda = Σ iniciales vigentes + ingresos − gastos netos (las transferencias se cancelan)', () => {
    fc.assert(
      fc.property(worldArb, asOfArb, (w, asOf) => {
        const summaries = periodSummary(w.movements, { ...NO_FILTER, dateTo: asOf }, w.ctx);
        for (const c of combinedBalanceByCurrency(w.accounts, w.movements, asOf)) {
          const openings = w.accounts
            .filter((a) => a.currency === c.currency && asOf >= a.openingDate)
            .reduce((acc, a) => acc + a.openingBalanceMinor, 0);
          const flow = summaries.find((s) => s.currency === c.currency)?.netFlow ?? 0;
          expect(c.amountMinor).toBe(openings + flow);
        }
      }),
      RUNS,
    );
  });

  it('computeBalances(buckets de saldo) = balanceOf por cuenta', () => {
    fc.assert(
      fc.property(worldArb, asOfArb, (w, asOf) => {
        const { byAccount } = computeBalances(
          w.accounts,
          balanceBucketsOf(w.movements, asOf),
          asOf,
        );
        for (const a of w.accounts)
          expect(byAccount.get(a.id)).toEqual(balanceOf(a, w.movements, asOf));
      }),
      RUNS,
    );
  });
});

describe('porcentajes por mayor resto (D-03)', () => {
  it('suman exactamente 1000 y cada parte difiere del exacto en menos de 1', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 999_999_999_999 }), { minLength: 1, maxLength: 30 }),
        (amounts) => {
          const items = amounts.map((amountMinor, i) => ({
            key: `k${i}`,
            sortName: `n${i % 3}`,
            amountMinor,
          }));
          const shares = largestRemainderPermille(items);
          expect([...shares.values()].reduce((a, b) => a + b, 0)).toBe(1000);
          const base = amounts.reduce((a, b) => a + BigInt(b), 0n);
          for (const it of items) {
            const exactTimesBase = BigInt(it.amountMinor) * 1000n;
            const got = BigInt(shares.get(it.key) ?? -1);
            expect(got * base <= exactTimesBase + base && got * base + base > exactTimesBase).toBe(
              true,
            );
          }
        },
      ),
      RUNS,
    );
  });

  it('el desglose por categoría reparte 1000 entre las categorías con neto > 0 (R-04)', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        for (const b of categoryBreakdown(w.movements, f, w.ctx)) {
          const positive = b.rows.filter((r) => r.netExpense > 0);
          const total = positive.reduce((a, r) => a + (r.sharePermille ?? 0), 0);
          expect(total).toBe(positive.length > 0 ? 1000 : 0);
          expect(
            b.rows.filter((r) => r.netExpense <= 0).every((r) => r.sharePermille === null),
          ).toBe(true);
        }
      }),
      RUNS,
    );
  });
});

describe('una sola suma (D-11, C-01)', () => {
  it('summarize(buckets del "SQL") = oráculo = referencia independiente', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        const oracle = summaryOracle(w.movements, f, w.ctx);
        expect(summarize(sqlBuckets(w.movements, f, w.ctx), f.accountIds)).toEqual(oracle);
        expect(referenceSummary(w.movements, f, w.ctx)).toEqual(oracle);
      }),
      RUNS,
    );
  });

  it('summarize es invariante al orden de los buckets', () => {
    fc.assert(
      fc.property(worldArb, filterArb, fc.integer(), (w, f, seed) => {
        const buckets = applyFilter(w.movements, f, w.ctx).map(toBucket);
        const shuffled = [...buckets].sort(
          (a, b) => ((a.totalMinor * 31 + seed) % 7) - ((b.totalMinor * 31 + seed) % 7),
        );
        expect(summarize(shuffled, f.accountIds)).toEqual(summarize(buckets, f.accountIds));
      }),
      RUNS,
    );
  });

  it('las formas de producción sobre buckets agregados = formas de oráculo', () => {
    const range = { from: '2026-09' as YearMonth, to: '2026-12' as YearMonth };
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        const fc1 = restrictTypes(f, ['expense', 'refund']);
        expect(categoryBreakdownFromBuckets(sqlBuckets(w.movements, fc1, w.ctx), w.ctx)).toEqual(
          categoryBreakdown(w.movements, f, w.ctx),
        );
        for (const metric of ['amount', 'frequency'] as const) {
          expect(
            merchantRankingFromBuckets(sqlBuckets(w.movements, fc1, w.ctx), metric, w.ctx),
          ).toEqual(merchantRanking(w.movements, f, metric, w.ctx));
        }
        const fm = { ...f, dateFrom: '2026-09-01' as CivilDate, dateTo: '2026-12-31' as CivilDate };
        expect(
          monthlyEvolutionFromBuckets(sqlBuckets(w.movements, fm, w.ctx), range, f.currencies),
        ).toEqual(monthlyEvolution(w.movements, f, range, w.ctx));
      }),
      RUNS,
    );
  });

  it('listTotal = balanceChange con cuentas, o netFlow sin cuentas', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        const totals = listTotal(w.movements, f, w.ctx);
        const summary = periodSummary(w.movements, f, w.ctx);
        expect(totals.map((t) => t.currency)).toEqual(summary.map((s) => s.currency));
        for (const s of summary) {
          const expected = f.accountIds === null ? s.netFlow : s.accounts?.balanceChange;
          expect(totals.find((t) => t.currency === s.currency)?.amountMinor).toBe(expected);
        }
      }),
      RUNS,
    );
  });

  it('para toda cifra: figure(ref) = valor de la lista que la explica (§5.5)', () => {
    fc.assert(
      fc.property(worldArb, figureRefArb, (w, ref) => {
        expect(explainedValue(ref, w.movements, w.ctx)).toBe(figureValue(ref, w.movements, w.ctx));
      }),
      { numRuns: 400 },
    );
  });

  it('el desglose por categoría suma el gasto neto del panel (R-04)', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        const fe = restrictTypes(f, ['expense', 'refund']);
        const panel = periodSummary(w.movements, fe, w.ctx);
        for (const b of categoryBreakdown(w.movements, f, w.ctx)) {
          expect(b.totalNetExpense).toBe(panel.find((s) => s.currency === b.currency)?.netExpense);
        }
      }),
      RUNS,
    );
  });
});

describe('filtro y orden', () => {
  it('applyFilter devuelve el orden canónico estricto y solo filas vivas', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        const rows = applyFilter(w.movements, f, w.ctx);
        for (let i = 1; i < rows.length; i++) {
          const a = rows[i - 1]!;
          const b = rows[i]!;
          const key = (m: Movement) => [m.occurredOn, m.createdAt, m.id].join('|');
          expect(key(a) > key(b)).toBe(true);
        }
        expect(rows.every((m) => m.deletedAt === null)).toBe(true);
      }),
      RUNS,
    );
  });

  it('decode(encode(f)) = normalize(f), y normalizar no cambia el resultado', () => {
    fc.assert(
      fc.property(worldArb, filterArb, (w, f) => {
        expect(validateFilter(f)).toEqual([]);
        expect(decodeFilter(encodeFilter(f))).toEqual({ ok: true, filter: normalizeFilter(f) });
        expect(applyFilter(w.movements, normalizeFilter(f), w.ctx)).toEqual(
          applyFilter(w.movements, f, w.ctx),
        );
      }),
      RUNS,
    );
  });
});

describe('reembolsos (D-06)', () => {
  it('insertando solo lo que validateMovement acepta, ningún gasto queda sobre-reembolsado', () => {
    fc.assert(
      fc.property(
        worldArb,
        fc.array(fc.record({ target: fc.nat(), amount: fc.integer({ min: 1, max: 200_000 }) }), {
          maxLength: 15,
        }),
        (w, attempts) => {
          // Mundo base sin reembolsos enlazados: solo los que pasan la validación.
          let ms: Movement[] = w.movements.filter((m) => m.type !== 'refund');
          const expenses = live(ms).filter((m) => m.type === 'expense');
          if (expenses.length === 0) return;
          attempts.forEach((a, i) => {
            const target = expenses[a.target % expenses.length]!;
            const dr = draft('refund', a.amount, target.accountId, '2026-12-31', {
              refundOfId: target.id,
              categoryId: target.categoryId,
            });
            const ctx = {
              ...w.ctx,
              movements: ms,
              today: '2026-12-31' as CivilDate,
              editing: null,
              amountReentered: false,
              confirmUnlinkRefunds: false,
            };
            const r = validateMovement(dr, ctx);
            if (!r.ok) return;
            const at = '2026-12-31T00:00:00.000Z' as UtcTimestamp;
            ms = [
              ...ms,
              buildMovement(dr, r.currency, {
                id: testUuid(900_000 + i) as MovementId,
                createdAt: at,
                updatedAt: at,
                deletedAt: null,
              }),
            ];
          });
          for (const e of expenses) expect(refundableRemaining(e, ms)).toBeGreaterThanOrEqual(0);
        },
      ),
      RUNS,
    );
  });
});

describe('generadores', () => {
  it('las cifras generadas no son triviales (> 30 % distintas de 0, muestra con semilla fija)', () => {
    const samples = fc.sample(fc.tuple(worldArb, figureRefArb), { numRuns: 400, seed: 20261210 });
    const nonZero = samples.filter(([w, ref]) => figureValue(ref, w.movements, w.ctx) !== 0).length;
    expect(nonZero / samples.length).toBeGreaterThan(0.3);
  });
});
