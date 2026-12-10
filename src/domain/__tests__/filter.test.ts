/// <reference types="jest" />
/** MovementFilter (§5.2, D-11, C-07): coincidencia, orden canónico, normalización y codec. */
import {
  NO_FILTER,
  applyFilter,
  compareMovements,
  decodeFilter,
  decodeFilterQuery,
  encodeFilter,
  encodeFilterQuery,
  matchesFilter,
  normalizeFilter,
  tombstone,
  transferScopeOf,
  validateFilter,
  withPeriod,
  type MovementFilter,
  type YearMonth,
} from '../index';
import { d, NOV, ts, World, XXX, YYY } from './builders';

function setup() {
  const w = new World();
  const p = w.account('Principal', { opening: 1000 });
  const s = w.account('Ahorros');
  const y = w.account('Yen', { currency: YYY });
  const inc = w.income(p, 100, '2026-11-01');
  const incCat = w.income(p, 100, '2026-11-02', { category: 'Sueldo' });
  const exp = w.expense(p, 50, '2026-11-03', {
    category: 'Comida',
    merchant: 'Café Ñandú',
    note: 'Cena con amigos',
  });
  const expNoMerchant = w.expense(s, 20, '2026-11-04', { category: 'Ocio' });
  const ref = w.refund(p, 10, '2026-11-05', { refundOf: exp });
  const tr = w.transfer(p, s, 30, '2026-11-06');
  const yen = w.expense(y, 5, '2026-12-01', { category: 'Comida' });
  return { w, p, s, y, inc, incCat, exp, expNoMerchant, ref, tr, yen };
}

describe('matchesFilter: tabla de §5.2', () => {
  const t = setup();
  const ids = (f: Partial<MovementFilter>) =>
    applyFilter(t.w.movements, { ...NO_FILTER, ...f }, t.w.ctx()).map((m) => m.id);

  it.each<[string, Partial<MovementFilter>, () => string[]]>([
    [
      'sin filtro: todo, en orden DESC',
      {},
      () => [t.yen.id, t.tr.id, t.ref.id, t.expNoMerchant.id, t.exp.id, t.incCat.id, t.inc.id],
    ],
    [
      'período inclusivo',
      { dateFrom: d('2026-11-02'), dateTo: d('2026-11-03') },
      () => [t.exp.id, t.incCat.id],
    ],
    ['solo dateFrom', { dateFrom: d('2026-11-06') }, () => [t.yen.id, t.tr.id]],
    [
      'cuentas: la transferencia coincide por destino',
      { accountIds: [t.s.id] },
      () => [t.tr.id, t.expNoMerchant.id],
    ],
    [
      'transferScope incoming',
      { accountIds: [t.s.id], types: ['transfer'], transferScope: 'incoming' },
      () => [t.tr.id],
    ],
    [
      'transferScope outgoing (no coincide)',
      { accountIds: [t.s.id], types: ['transfer'], transferScope: 'outgoing' },
      () => [],
    ],
    [
      'transferScope internal',
      { accountIds: [t.s.id, t.p.id], types: ['transfer'], transferScope: 'internal' },
      () => [t.tr.id],
    ],
    [
      'categoría null = ingreso sin categoría; transferencias nunca',
      { categoryIds: [null] },
      () => [t.inc.id],
    ],
    [
      'categoría: el reembolso coincide por la suya',
      { categoryIds: [t.exp.categoryId] },
      () => [t.yen.id, t.ref.id, t.exp.id],
    ],
    [
      'comercio null = gasto/reembolso sin comercio',
      { merchantIds: [null] },
      () => [t.yen.id, t.expNoMerchant.id],
    ],
    [
      'comercio: incluye sus reembolsos',
      { merchantIds: [t.exp.merchantId] },
      () => [t.ref.id, t.exp.id],
    ],
    ['tipos', { types: ['refund', 'income'] }, () => [t.ref.id, t.incCat.id, t.inc.id]],
    ['monedas', { currencies: [YYY] }, () => [t.yen.id]],
    ['texto en la nota (sin acentos ni mayúsculas)', { text: 'CENA' }, () => [t.exp.id]],
    ['texto en el comercio', { text: 'ñandú' }, () => [t.ref.id, t.exp.id]],
    ['texto en la categoría', { text: 'sueldo' }, () => [t.incCat.id]],
    [
      'texto en blanco = sin restricción',
      { text: '   ' },
      () => [t.yen.id, t.tr.id, t.ref.id, t.expNoMerchant.id, t.exp.id, t.incCat.id, t.inc.id],
    ],
    ['dimensiones con Y', { types: ['expense'], accountIds: [t.p.id] }, () => [t.exp.id]],
  ])('%s', (_label, f, expected) => {
    expect(ids(f)).toEqual(expected());
  });

  it('una fila marcada como borrada nunca coincide (D-21)', () => {
    expect(
      matchesFilter(tombstone(t.exp, ts('2026-12-01T00:00:00.000Z')), NO_FILTER, t.w.ctx()),
    ).toBe(false);
  });

  it('transferScopeOf', () => {
    expect(transferScopeOf(t.exp, [t.p.id])).toBeNull();
    expect(transferScopeOf(t.tr, [t.y.id])).toBeNull();
    expect(transferScopeOf(t.tr, [t.p.id])).toBe('outgoing');
  });

  it('withPeriod', () => {
    expect(withPeriod(NO_FILTER, { kind: 'month', month: '2026-11' as YearMonth })).toEqual(NOV);
  });
});

describe('orden canónico (D-10 ampliada, C-02)', () => {
  const m = (occurredOn: string, createdAt: string, id: string) => ({
    occurredOn: d(occurredOn),
    createdAt: ts(createdAt),
    id: id as never,
  });
  it('occurredOn DESC, createdAt DESC, id DESC', () => {
    const rows = [
      m('2026-11-01', '2026-11-01T00:00:00.000Z', 'a'),
      m('2026-11-02', '2026-11-01T00:00:00.000Z', 'a'),
      m('2026-11-01', '2026-11-02T00:00:00.000Z', 'a'),
      m('2026-11-01', '2026-11-02T00:00:00.000Z', 'b'),
    ];
    expect([...rows].sort(compareMovements)).toEqual([rows[1], rows[3], rows[2], rows[0]]);
    expect(compareMovements(rows[0]!, rows[0]!)).toBe(0);
  });
});

describe('validateFilter', () => {
  it.each<[Partial<MovementFilter>, string[]]>([
    [{}, []],
    [{ types: [] }, ['EMPTY_LIST']],
    [{ dateFrom: d('2026-11-02'), dateTo: d('2026-11-01') }, ['DATE_RANGE_INVERTED']],
    [{ dateFrom: d('2026-02-30') }, ['INVALID_DATE']],
    [
      { transferScope: 'incoming' },
      ['TRANSFER_SCOPE_REQUIRES_ACCOUNTS', 'TRANSFER_SCOPE_REQUIRES_TRANSFER_TYPE'],
    ],
    [
      { transferScope: 'incoming', accountIds: ['x' as never], types: ['transfer', 'income'] },
      ['TRANSFER_SCOPE_REQUIRES_TRANSFER_TYPE'],
    ],
  ])('%p → %p', (f, expected) => {
    expect(validateFilter({ ...NO_FILTER, ...f })).toEqual(expected);
  });
});

describe('normalizeFilter y codec de ruta (ARCHITECTURE §3.1)', () => {
  const t = setup();
  const f: MovementFilter = {
    ...NO_FILTER,
    dateFrom: d('2026-11-01'),
    dateTo: d('2026-11-30'),
    accountIds: [t.s.id, t.p.id, t.s.id],
    categoryIds: [t.exp.categoryId, null],
    merchantIds: [null],
    types: ['refund', 'expense', 'refund'],
    currencies: [YYY, XXX],
    text: '  Café  Ñandú & co ',
  };

  it('ordena, quita duplicados, pone null primero y normaliza el texto', () => {
    expect(normalizeFilter(f)).toEqual({
      ...f,
      accountIds: [t.p.id, t.s.id].sort(),
      categoryIds: [null, t.exp.categoryId],
      types: ['expense', 'refund'],
      currencies: [XXX, YYY],
      text: 'cafe nandu & co',
    });
    expect(normalizeFilter({ ...NO_FILTER, text: '   ' }).text).toBeNull();
  });

  it('encode → decode = normalize (objeto y cadena)', () => {
    expect(encodeFilter(NO_FILTER)).toEqual({ v: '1' });
    expect(decodeFilter(encodeFilter(f))).toEqual({ ok: true, filter: normalizeFilter(f) });
    const q = encodeFilterQuery(f);
    expect(q.startsWith('v=1&from=2026-11-01&to=2026-11-30&acc=')).toBe(true);
    expect(q).toContain('cat=none%2C');
    expect(q).toContain('q=cafe%20nandu%20%26%20co');
    expect(decodeFilterQuery(`?${q}`)).toEqual({ ok: true, filter: normalizeFilter(f) });
    const scoped: MovementFilter = {
      ...NO_FILTER,
      accountIds: [t.p.id],
      types: ['transfer'],
      transferScope: 'outgoing',
    };
    expect(decodeFilterQuery(encodeFilterQuery(scoped))).toEqual({ ok: true, filter: scoped });
  });

  it('acepta parámetros de Expo Router con arreglos de un elemento', () => {
    expect(decodeFilter({ v: ['1'], type: ['expense'] })).toEqual({
      ok: true,
      filter: { ...NO_FILTER, types: ['expense'] },
    });
  });

  it.each<[Record<string, string | string[]>, unknown]>([
    [{}, { ok: false, error: 'UNSUPPORTED_VERSION', param: 'v' }],
    [{ v: '2' }, { ok: false, error: 'UNSUPPORTED_VERSION', param: 'v' }],
    [
      { v: '1', from: '2026-02-30' },
      { ok: false, error: 'INVALID_PARAM', param: 'from' },
    ],
    [
      { v: '1', acc: 'abc' },
      { ok: false, error: 'INVALID_PARAM', param: 'acc' },
    ],
    [
      { v: '1', acc: '' },
      { ok: false, error: 'INVALID_PARAM', param: 'acc' },
    ],
    [
      { v: '1', type: 'gift' },
      { ok: false, error: 'INVALID_PARAM', param: 'type' },
    ],
    [
      { v: '1', cur: 'usd' },
      { ok: false, error: 'INVALID_PARAM', param: 'cur' },
    ],
    [
      { v: '1', scope: 'sideways' },
      { ok: false, error: 'INVALID_PARAM', param: 'scope' },
    ],
    [
      { v: '1', type: ['expense', 'income'] },
      { ok: false, error: 'INVALID_PARAM', param: 'type' },
    ],
    [
      { v: '1', scope: 'incoming' },
      { ok: false, error: 'TRANSFER_SCOPE_REQUIRES_ACCOUNTS', param: null },
    ],
  ])('decodeFilter rechaza %p', (raw, expected) => {
    expect(decodeFilter(raw)).toEqual(expected);
  });

  it('decodeFilterQuery tolera pares vacíos y rechaza escapes rotos', () => {
    expect(decodeFilterQuery('v=1&&type=income')).toEqual({
      ok: true,
      filter: { ...NO_FILTER, types: ['income'] },
    });
    expect(decodeFilterQuery('v=1&q=%E0%A4%A')).toEqual({
      ok: false,
      error: 'INVALID_PARAM',
      param: 'q',
    });
    expect(decodeFilterQuery('v=1&q=caf%C3%A9+bar')).toEqual({
      ok: true,
      filter: { ...NO_FILTER, text: 'cafe bar' },
    });
    expect(decodeFilterQuery('v')).toEqual({ ok: false, error: 'UNSUPPORTED_VERSION', param: 'v' });
  });
});
