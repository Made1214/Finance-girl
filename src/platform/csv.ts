/**
 * Exportación CSV v1 (DATA-MODEL §8, D-17). Puro: recibe la foto del almacén y devuelve el texto
 * de los dos archivos. Empaquetar, escribir y compartir vive en export-service.ts.
 */
import {
  balanceOf,
  compareMovements,
  currencyExponent,
  formatCanonicalAmount,
  netFlowContribution,
  type Account,
  type CivilDate,
  type CurrencyCode,
  type CurrencyTable,
  type MinorUnits,
  type Movement,
  type StoreSnapshot,
} from '@/domain';

export const CSV_FORMAT_VERSION = '1';
export const CSV_BOM = '﻿';
const CRLF = '\r\n';

export const MOVEMENT_COLUMNS = [
  'format_version',
  'movement_id',
  'type',
  'occurred_on',
  'amount_minor',
  'amount',
  'currency',
  'currency_exponent',
  'net_flow',
  'account_id',
  'account_name',
  'counter_account_id',
  'counter_account_name',
  'category_id',
  'category_name',
  'category_kind',
  'merchant_id',
  'merchant_name',
  'refund_of_id',
  'note',
  'created_at',
  'updated_at',
] as const;

export const ACCOUNT_COLUMNS = [
  'format_version',
  'account_id',
  'name',
  'kind',
  'currency',
  'currency_exponent',
  'opening_balance_minor',
  'opening_balance',
  'opening_date',
  'institution_id',
  'institution_name',
  'credit_limit_minor',
  'credit_limit',
  'archived_at',
  'balance_as_of',
  'balance_minor',
  'balance',
  'created_at',
  'updated_at',
] as const;

type Row<C extends readonly string[]> = Record<C[number], string>;

/** RFC 4180: entre comillas si lleva coma, comillas, CR o LF; las comillas internas se duplican. */
export function quoteField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Columnas de texto (`*_name`, `note`): apóstrofo delante de = + - @ TAB CR (§8). */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function text(value: string | null | undefined): string {
  return value === null || value === undefined ? '' : neutralizeFormula(value);
}

function line<C extends readonly string[]>(columns: C, row: Row<C>): string {
  return columns.map((c: C[number]) => quoteField(row[c])).join(',');
}

function header(columns: readonly string[]): string {
  return columns.join(',');
}

export interface CsvExport {
  readonly movementsCsv: string;
  readonly accountsCsv: string;
  readonly movementRows: number;
  readonly accountRows: number;
}

export interface CsvExportOptions {
  /** Día de `balance_as_of` (hoy). */
  readonly asOf: CivilDate;
  readonly currencies: CurrencyTable;
}

/** Genera los dos CSV (con BOM y CRLF) a partir de las filas vivas de la foto. */
export function buildCsvExport(snapshot: StoreSnapshot, options: CsvExportOptions): CsvExport {
  const live = <T extends { readonly deletedAt: unknown }>(rows: readonly T[]): T[] =>
    rows.filter((r) => r.deletedAt === null);
  const accounts = live(snapshot.accounts);
  const movements = live(snapshot.movements).sort(compareMovements);
  // Los nombres se resuelven también contra filas marcadas como borradas: un movimiento vivo
  // nunca debería apuntar a ellas, pero si pasa (§12.4) el CSV conserva el nombre.
  const allAccounts = new Map(snapshot.accounts.map((a) => [a.id as string, a]));
  const categories = new Map(snapshot.categories.map((c) => [c.id as string, c]));
  const merchants = new Map(snapshot.merchants.map((m) => [m.id as string, m]));
  const institutions = new Map(snapshot.institutions.map((i) => [i.id as string, i]));
  const exponent = (c: CurrencyCode): string => String(currencyExponent(c, options.currencies));
  const amount = (minor: MinorUnits, currency: CurrencyCode): string =>
    formatCanonicalAmount({ amountMinor: minor, currency }, options.currencies);

  const movementLines = movements.map((m: Movement) => {
    const category = m.categoryId === null ? undefined : categories.get(m.categoryId);
    return line(MOVEMENT_COLUMNS, {
      format_version: CSV_FORMAT_VERSION,
      movement_id: m.id,
      type: m.type,
      occurred_on: m.occurredOn,
      amount_minor: String(m.amountMinor),
      amount: amount(m.amountMinor, m.currency),
      currency: m.currency,
      currency_exponent: exponent(m.currency),
      net_flow: amount(netFlowContribution(m), m.currency),
      account_id: m.accountId,
      account_name: text(allAccounts.get(m.accountId)?.name),
      counter_account_id: m.counterAccountId ?? '',
      counter_account_name:
        m.counterAccountId === null ? '' : text(allAccounts.get(m.counterAccountId)?.name),
      category_id: m.categoryId ?? '',
      category_name: text(category?.name),
      category_kind: category?.kind ?? '',
      merchant_id: m.merchantId ?? '',
      merchant_name: m.merchantId === null ? '' : text(merchants.get(m.merchantId)?.name),
      refund_of_id: m.refundOfId ?? '',
      note: text(m.note),
      created_at: m.createdAt,
      updated_at: m.updatedAt,
    });
  });

  const orderedAccounts = [...accounts].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1,
  );
  const accountLines = orderedAccounts.map((a: Account) => {
    const balance = balanceOf(a, movements, options.asOf);
    return line(ACCOUNT_COLUMNS, {
      format_version: CSV_FORMAT_VERSION,
      account_id: a.id,
      name: text(a.name),
      kind: a.kind,
      currency: a.currency,
      currency_exponent: exponent(a.currency),
      opening_balance_minor: String(a.openingBalanceMinor),
      opening_balance: amount(a.openingBalanceMinor, a.currency),
      opening_date: a.openingDate,
      institution_id: a.institutionId ?? '',
      institution_name:
        a.institutionId === null ? '' : text(institutions.get(a.institutionId)?.name),
      credit_limit_minor: a.creditLimitMinor === null ? '' : String(a.creditLimitMinor),
      credit_limit: a.creditLimitMinor === null ? '' : amount(a.creditLimitMinor, a.currency),
      archived_at: a.archivedAt ?? '',
      balance_as_of: options.asOf,
      balance_minor: String(balance.amountMinor),
      balance: formatCanonicalAmount(balance, options.currencies),
      created_at: a.createdAt,
      updated_at: a.updatedAt,
    });
  });

  const file = (columns: readonly string[], lines: readonly string[]): string =>
    CSV_BOM + [header(columns), ...lines].map((l) => l + CRLF).join('');
  return {
    movementsCsv: file(MOVEMENT_COLUMNS, movementLines),
    accountsCsv: file(ACCOUNT_COLUMNS, accountLines),
    movementRows: movementLines.length,
    accountRows: accountLines.length,
  };
}

/** Marca de tiempo local `YYYYMMDD-HHmmss` del nombre de archivo (§8). */
export function exportStamp(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

export function exportFileNames(stamp: string): {
  readonly movements: string;
  readonly accounts: string;
  readonly zip: string;
} {
  return {
    movements: `finance-girl_movements_v1_${stamp}.csv`,
    accounts: `finance-girl_accounts_v1_${stamp}.csv`,
    zip: `finance-girl_export_v1_${stamp}.zip`,
  };
}
