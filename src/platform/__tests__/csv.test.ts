import { asCivilDate, type Movement, type StoreSnapshot } from '@/domain';
import { FIXTURE_CURRENCIES, scenarioCardAndRefunds, scenarioEj01 } from '@/fixtures';

import {
  ACCOUNT_COLUMNS,
  buildCsvExport,
  CSV_BOM,
  exportFileNames,
  exportStamp,
  MOVEMENT_COLUMNS,
  neutralizeFormula,
  quoteField,
} from '../csv';

const asOf = asCivilDate('2026-12-10');
const opts = { asOf, currencies: FIXTURE_CURRENCIES };

/** Parser RFC 4180 mínimo para comprobar que el archivo se relee igual. */
function parseCsv(text: string): string[][] {
  expect(text.startsWith(CSV_BOM)).toBe(true);
  const body = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && body[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else field += ch;
  }
  expect(field).toBe('');
  expect(row).toEqual([]);
  return rows;
}

function records(text: string): Record<string, string>[] {
  const [head, ...rest] = parseCsv(text);
  return rest.map((r) => Object.fromEntries((head ?? []).map((h, i) => [h, r[i] ?? ''])));
}

describe('buildCsvExport (DATA-MODEL §8)', () => {
  it('EJ-01: cabeceras fijas, BOM, CRLF y orden canónico', () => {
    const out = buildCsvExport(scenarioEj01().snapshot, opts);
    const mov = parseCsv(out.movementsCsv);
    const acc = parseCsv(out.accountsCsv);
    expect(mov[0]).toEqual([...MOVEMENT_COLUMNS]);
    expect(acc[0]).toEqual([...ACCOUNT_COLUMNS]);
    expect(out.movementsCsv.split('\r\n').length).toBe(mov.length + 1);
    expect(out.movementsCsv).not.toMatch(/[^\r]\n/);
    expect(out.movementRows).toBe(3);
    expect(out.accountRows).toBe(2);
    const types = records(out.movementsCsv).map((r) => r.type);
    expect(types).toEqual(['transfer', 'expense', 'income']);
  });

  it('EJ-01: montos, flujo neto y saldos derivados', () => {
    const out = buildCsvExport(scenarioEj01().snapshot, opts);
    const mov = records(out.movementsCsv);
    const byType = Object.fromEntries(mov.map((r) => [r.type, r]));
    expect(byType.income).toMatchObject({
      format_version: '1',
      amount_minor: '50000',
      amount: '500.00',
      currency: 'XXX',
      currency_exponent: '2',
      net_flow: '500.00',
      account_name: 'Principal',
      category_kind: 'income',
    });
    expect(byType.expense).toMatchObject({ amount: '120.00', net_flow: '-120.00' });
    expect(byType.transfer).toMatchObject({
      net_flow: '0.00',
      account_name: 'Principal',
      counter_account_name: 'Ahorros',
      category_id: '',
    });
    const netFlow = mov.reduce((s, r) => s + Math.round(Number(r.net_flow) * 100), 0);
    expect(netFlow).toBe(38000);

    const acc = records(out.accountsCsv);
    expect(acc.map((a) => [a.name, a.balance_minor, a.balance, a.balance_as_of])).toEqual([
      ['Principal', '118000', '1180.00', '2026-12-10'],
      ['Ahorros', '20000', '200.00', '2026-12-10'],
    ]);
    expect(acc[0]).toMatchObject({
      kind: 'bank',
      opening_balance_minor: '100000',
      opening_balance: '1000.00',
      institution_name: 'Banco A',
      credit_limit: '',
      archived_at: '',
    });
  });

  it('tarjeta: deuda negativa y límite sin alterar por la protección de fórmulas', () => {
    const out = buildCsvExport(scenarioCardAndRefunds().snapshot, opts);
    const card = records(out.accountsCsv).find((a) => a.kind === 'credit_card');
    expect(card).toMatchObject({
      opening_balance_minor: '-30000',
      opening_balance: '-300.00',
      credit_limit_minor: '200000',
      credit_limit: '2000.00',
    });
  });

  it('excluye filas borradas y escapa notas con comas, comillas, saltos y fórmulas', () => {
    const base = scenarioEj01().snapshot;
    const [first, second, third] = base.movements as [Movement, Movement, Movement];
    const snapshot: StoreSnapshot = {
      ...base,
      movements: [
        { ...first, note: '=SUM(A1:A9)' },
        { ...second, note: 'Cena, con "amigos"\ny postre' },
        { ...third, deletedAt: third.createdAt },
      ],
    };
    const out = buildCsvExport(snapshot, opts);
    expect(out.movementRows).toBe(2);
    const notes = records(out.movementsCsv).map((r) => r.note);
    expect(notes).toContain("'=SUM(A1:A9)");
    expect(notes).toContain('Cena, con "amigos"\ny postre');
    expect(out.movementsCsv).toContain('"Cena, con ""amigos""\ny postre"');
  });

  it('almacén vacío: solo cabeceras', () => {
    const empty: StoreSnapshot = {
      institutions: [],
      accounts: [],
      categories: [],
      merchants: [],
      movements: [],
    };
    const out = buildCsvExport(empty, opts);
    expect(out.movementsCsv).toBe(`${CSV_BOM}${MOVEMENT_COLUMNS.join(',')}\r\n`);
    expect(out.accountRows).toBe(0);
  });
});

describe('utilidades', () => {
  it('quoteField sigue RFC 4180', () => {
    expect(quoteField('abc')).toBe('abc');
    expect(quoteField('a,b')).toBe('"a,b"');
    expect(quoteField('a"b')).toBe('"a""b"');
    expect(quoteField('a\r\nb')).toBe('"a\r\nb"');
  });

  it('neutralizeFormula solo antepone apóstrofo a = + - @ TAB CR', () => {
    for (const s of ['=1', '+1', '-1', '@x', '\tx', '\rx'])
      expect(neutralizeFormula(s)).toBe(`'${s}`);
    expect(neutralizeFormula('Café')).toBe('Café');
    expect(neutralizeFormula("'ya")).toBe("'ya");
  });

  it('nombres de archivo con marca local', () => {
    const stamp = exportStamp(new Date(2026, 11, 10, 9, 5, 7));
    expect(stamp).toBe('20261210-090507');
    expect(exportFileNames(stamp)).toEqual({
      movements: 'finance-girl_movements_v1_20261210-090507.csv',
      accounts: 'finance-girl_accounts_v1_20261210-090507.csv',
      zip: 'finance-girl_export_v1_20261210-090507.zip',
    });
  });
});
