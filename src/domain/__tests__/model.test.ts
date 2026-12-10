/// <reference types="jest" />
/** Modelo: fechas civiles (D-10), IDs (§3.1), nombres (§3.4), semillas (§3.6) y comandos (§6.6, §6.7). */
import {
  InvalidArgument,
  SEED_CATEGORIES,
  addMonths,
  asAccountId,
  asCategoryId,
  asCivilDate,
  asDeviceId,
  asInstitutionId,
  asMerchantId,
  asMovementId,
  asUtcTimestamp,
  asYearMonth,
  buildMovement,
  civilDateAt,
  cleanName,
  cleanNote,
  createMovement,
  daysInMonth,
  draftOf,
  editMovement,
  isCivilDate,
  isUtcTimestamp,
  isUuidV4,
  isYearMonth,
  lastDayOf,
  makeDomainContext,
  monthsBetween,
  nextVersionTimestamp,
  normalizeName,
  periodRange,
  textLength,
  tombstone,
  yearMonthOf,
  type MovementId,
  type UtcTimestamp,
  type YearMonth,
} from '../index';
import { codes, counterIds, d, draft, fixedClock, testUuid, ts, World, XXX } from './builders';

const ym = (s: string) => s as YearMonth;

describe('fechas civiles (D-10)', () => {
  it.each([
    ['2026-11-30', true],
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2100-02-29', false],
    ['2000-02-29', true],
    ['2026-13-01', false],
    ['2026-04-31', false],
    ['2026-1-01', false],
    ['0000-01-01', false],
    ['2026-11-30T00:00', false],
  ])('isCivilDate(%p) = %p', (s, ok) => {
    expect(isCivilDate(s)).toBe(ok);
  });

  it('periodRange: mes, año y rango', () => {
    expect(periodRange({ kind: 'month', month: ym('2028-02') })).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(periodRange({ kind: 'month', month: ym('2026-11') })).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(periodRange({ kind: 'year', year: 2026 })).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(periodRange({ kind: 'custom', from: d('2026-11-05'), to: d('2026-11-05') })).toEqual({
      from: '2026-11-05',
      to: '2026-11-05',
    });
    expect(() =>
      periodRange({ kind: 'custom', from: d('2026-11-06'), to: d('2026-11-05') }),
    ).toThrow(InvalidArgument);
    expect(() => periodRange({ kind: 'year', year: 0 })).toThrow(InvalidArgument);
  });

  it('meses', () => {
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(lastDayOf(ym('2026-12'))).toBe('2026-12-31');
    expect(addMonths(ym('2026-11'), 3)).toBe('2027-02');
    expect(addMonths(ym('2026-01'), -1)).toBe('2025-12');
    expect(monthsBetween(ym('2026-11'), ym('2027-01'))).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(monthsBetween(ym('2027-01'), ym('2026-11'))).toEqual([]);
    expect(yearMonthOf(d('2026-11-30'))).toBe('2026-11');
    expect(isYearMonth('2026-00')).toBe(false);
    expect(asYearMonth('2026-12')).toBe('2026-12');
    expect(() => asYearMonth('2026-13')).toThrow(InvalidArgument);
  });

  it('EJ-17: fecha civil local de un instante con desfase fijo', () => {
    const i = ts('2026-12-01T04:30:00.000Z');
    expect(civilDateAt(i, -300)).toBe('2026-11-30');
    expect(civilDateAt(i, 540)).toBe('2026-12-01');
    expect(civilDateAt(i, 0)).toBe('2026-12-01');
    expect(() => civilDateAt('nope' as UtcTimestamp, 0)).toThrow(InvalidArgument);
  });

  it('nextVersionTimestamp: siempre posterior a la versión anterior', () => {
    expect(nextVersionTimestamp(null, ts('2026-12-01T00:00:00.000Z'))).toBe(
      '2026-12-01T00:00:00.000Z',
    );
    expect(
      nextVersionTimestamp(ts('2026-11-30T00:00:00.000Z'), ts('2026-12-01T00:00:00.000Z')),
    ).toBe('2026-12-01T00:00:00.000Z');
    expect(
      nextVersionTimestamp(ts('2026-12-01T00:00:00.000Z'), ts('2026-12-01T00:00:00.000Z')),
    ).toBe('2026-12-01T00:00:00.001Z');
    expect(
      nextVersionTimestamp(ts('2026-12-01T00:00:00.999Z'), ts('2026-11-01T00:00:00.000Z')),
    ).toBe('2026-12-01T00:00:01.000Z');
    expect(() => nextVersionTimestamp('x' as UtcTimestamp, ts('2026-01-01T00:00:00.000Z'))).toThrow(
      InvalidArgument,
    );
  });

  it('marcas de tiempo UTC con milisegundos', () => {
    expect(isUtcTimestamp('2026-12-01T04:30:00.000Z')).toBe(true);
    expect(isUtcTimestamp('2026-12-01T24:30:00.000Z')).toBe(false);
    expect(isUtcTimestamp('2026-12-01T04:30:00Z')).toBe(false);
    expect(asUtcTimestamp('2026-12-01T04:30:00.000Z')).toBe('2026-12-01T04:30:00.000Z');
    expect(() => asUtcTimestamp('x')).toThrow(InvalidArgument);
    expect(asCivilDate('2026-01-31')).toBe('2026-01-31');
    expect(() => asCivilDate('2026-02-30')).toThrow(InvalidArgument);
  });
});

describe('identificadores UUID v4 (§3.1)', () => {
  it('solo minúsculas y versión 4', () => {
    expect(isUuidV4('d408ccaa-2e2c-40bb-8d69-e7a9e438a83c')).toBe(true);
    expect(isUuidV4('D408CCAA-2E2C-40BB-8D69-E7A9E438A83C')).toBe(false);
    expect(isUuidV4('d408ccaa-2e2c-10bb-8d69-e7a9e438a83c')).toBe(false);
    expect(isUuidV4('d408ccaa-2e2c-40bb-cd69-e7a9e438a83c')).toBe(false);
  });
  it('constructores marcados', () => {
    const id = testUuid(7);
    for (const f of [
      asAccountId,
      asCategoryId,
      asMerchantId,
      asMovementId,
      asInstitutionId,
      asDeviceId,
    ]) {
      expect(f(id)).toBe(id);
      expect(() => f('not-a-uuid')).toThrow(InvalidArgument);
    }
  });
});

describe('nombres (§3.4, D-13)', () => {
  it('limpia y normaliza', () => {
    expect(cleanName('  Café   Ñandú  ')).toBe('Café Ñandú');
    expect(normalizeName('  Café   Ñandú  ')).toBe('cafe nandu');
    expect(normalizeName('İSTANBUL')).toBe('istanbul');
    expect(normalizeName('Peña')).toBe(normalizeName('Pena'));
    expect(cleanName('a \tb')).toBe('a b');
  });
  it('longitud en puntos de código', () => {
    expect(textLength('ñ😀')).toBe(2);
  });
});

describe('semillas (§3.6)', () => {
  it('18 categorías con UUID fijos válidos y únicos', () => {
    expect(SEED_CATEGORIES).toHaveLength(18);
    expect(new Set(SEED_CATEGORIES.map((c) => c.id)).size).toBe(18);
    expect(SEED_CATEGORIES.every((c) => isUuidV4(c.id))).toBe(true);
    expect(SEED_CATEGORIES.filter((c) => c.kind === 'expense')).toHaveLength(12);
    expect(SEED_CATEGORIES.find((c) => c.name === 'Comida')?.id).toBe(
      'd408ccaa-2e2c-40bb-8d69-e7a9e438a83c',
    );
    expect(new Set(SEED_CATEGORIES.map((c) => `${c.kind}|${normalizeName(c.name)}`)).size).toBe(18);
  });
});

describe('comandos de movimiento', () => {
  const clock = fixedClock('2026-11-20T10:00:00.000Z', '2026-11-20');

  it('createMovement: valida, limpia la nota y usa reloj e IDs inyectados', () => {
    const w = new World();
    const a = w.account('A');
    const r = createMovement(
      draft('expense', 500, a.id, '2026-11-20', {
        categoryId: w.category('Comida').id,
        note: '  hola  ',
      }),
      w.vctx('2026-11-20'),
      {
        clock,
        ids: counterIds(),
      },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.movement).toMatchObject({
      id: testUuid(1_000_000),
      type: 'expense',
      currency: XXX,
      note: 'hola',
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
      deletedAt: null,
    });
  });

  it('createMovement: devuelve los errores y rechaza un IdGenerator inválido', () => {
    const w = new World();
    const a = w.account('A');
    const bad = createMovement(draft('expense', 0, a.id, '2026-11-20'), w.vctx('2026-11-20'), {
      clock,
      ids: counterIds(),
    });
    expect(codes(bad)).toEqual(['AMOUNT_OUT_OF_RANGE', 'CATEGORY_REQUIRED']);
    expect(() =>
      createMovement(draft('income', 5, a.id, '2026-11-20'), w.vctx('2026-11-20'), {
        clock,
        ids: { uuid: () => 'x' },
      }),
    ).toThrow(InvalidArgument);
  });

  it('buildMovement rechaza campos que no aplican al tipo', () => {
    const meta = {
      id: testUuid(1) as MovementId,
      createdAt: ts('2026-11-01T00:00:00.000Z'),
      updatedAt: ts('2026-11-01T00:00:00.000Z'),
      deletedAt: null,
    };
    const acc = asAccountId(testUuid(2));
    const cat = asCategoryId(testUuid(3));
    expect(() =>
      buildMovement(
        draft('income', 1, acc, '2026-11-01', { merchantId: asMerchantId(testUuid(4)) }),
        XXX,
        meta,
      ),
    ).toThrow(InvalidArgument);
    expect(() => buildMovement(draft('expense', 1, acc, '2026-11-01'), XXX, meta)).toThrow(
      InvalidArgument,
    );
    expect(() =>
      buildMovement(
        draft('expense', 1, acc, '2026-11-01', { categoryId: cat, refundOfId: meta.id }),
        XXX,
        meta,
      ),
    ).toThrow(InvalidArgument);
    expect(() => buildMovement(draft('refund', 1, acc, '2026-11-01'), XXX, meta)).toThrow(
      InvalidArgument,
    );
    expect(() =>
      buildMovement(
        draft('refund', 1, acc, '2026-11-01', { categoryId: cat, counterAccountId: acc }),
        XXX,
        meta,
      ),
    ).toThrow(InvalidArgument);
    expect(() => buildMovement(draft('transfer', 1, acc, '2026-11-01'), XXX, meta)).toThrow(
      InvalidArgument,
    );
    expect(() =>
      buildMovement(
        draft('transfer', 1, acc, '2026-11-01', { counterAccountId: acc, categoryId: cat }),
        XXX,
        meta,
      ),
    ).toThrow(InvalidArgument);
    expect(
      buildMovement(draft('refund', 1, acc, '2026-11-01', { categoryId: cat }), XXX, meta).type,
    ).toBe('refund');
  });

  it('editMovement: gasto con reembolsos → transferencia, confirmado, desenlaza (§6.6)', () => {
    const w = new World();
    const a = w.account('A');
    const b = w.account('B');
    const g = w.expense(a, 1000, '2026-11-02', { category: 'Ropa' });
    const r = w.refund(a, 400, '2026-11-03', { refundOf: g });
    const toTransfer = {
      ...draftOf(g),
      type: 'transfer' as const,
      categoryId: null,
      counterAccountId: b.id,
    };
    expect(codes(editMovement(g, toTransfer, w.vctx('2026-11-20'), { clock }))).toEqual([
      'EXPENSE_HAS_REFUNDS',
    ]);
    const ok = editMovement(g, toTransfer, w.vctx('2026-11-20', { confirmUnlinkRefunds: true }), {
      clock,
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.movement).toMatchObject({
      id: g.id,
      type: 'transfer',
      createdAt: g.createdAt,
      updatedAt: '2026-11-20T10:00:00.000Z',
    });
    expect(ok.unlinkedRefunds.map((m) => [m.id, m.refundOfId, m.updatedAt])).toEqual([
      [r.id, null, '2026-11-20T10:00:00.000Z'],
    ]);
    // Editar sin cambiar tipo ni moneda no desenlaza.
    const same = editMovement(g, { ...draftOf(g), note: 'x' }, w.vctx('2026-11-20'), { clock });
    expect(same.ok && same.unlinkedRefunds).toEqual([]);
  });

  it('tombstone marca deletedAt y updatedAt', () => {
    const w = new World();
    const a = w.account('A');
    expect(tombstone(a, ts('2026-12-01T00:00:00.000Z'))).toMatchObject({
      deletedAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
  });

  it('cleanNote y makeDomainContext', () => {
    expect(cleanNote('   ')).toBeNull();
    expect(cleanNote(null)).toBeNull();
    expect(makeDomainContext({}).accountsById.size).toBe(0);
  });
});
