/**
 * Mapeo fila SQL ↔ entidad del dominio (DATA-MODEL §3.2, §4, §12.1). Cada tabla sincronizable
 * declara sus columnas una sola vez; las sentencias INSERT/UPDATE/UPSERT se derivan de ellas.
 */
import {
  InvariantViolation,
  type Account,
  type AccountId,
  type AccountKind,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type CurrencyCode,
  type DeviceId,
  type EntityRowMap,
  type Institution,
  type InstitutionId,
  type Merchant,
  type MerchantId,
  type Movement,
  type MovementId,
  type MovementType,
  type SyncEntity,
  type SyncRow,
  type UtcTimestamp,
} from '@/domain';

import type { SqlRow, SqlValue } from '../driver/types';

export interface TableSpec<E extends SyncEntity> {
  readonly entity: E;
  readonly table: string;
  /** Columnas de negocio + auditoría, sin updated_by. La primera es `id`. */
  readonly columns: readonly string[];
  toParams(row: EntityRowMap[E]): SqlValue[];
  fromRow(row: SqlRow): EntityRowMap[E];
}

const str = (v: unknown): string => v as string;
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : str(v));
const num = (v: unknown): number => v as number;
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));
const ts = (v: unknown): UtcTimestamp => v as UtcTimestamp;
const tsOrNull = (v: unknown): UtcTimestamp | null => strOrNull(v) as UtcTimestamp | null;

const AUDIT = ['created_at', 'updated_at', 'deleted_at'] as const;
const audit = (r: SqlRow) => ({
  createdAt: ts(r.created_at),
  updatedAt: ts(r.updated_at),
  deletedAt: tsOrNull(r.deleted_at),
});
const auditParams = (e: {
  createdAt: UtcTimestamp;
  updatedAt: UtcTimestamp;
  deletedAt: UtcTimestamp | null;
}): SqlValue[] => [e.createdAt, e.updatedAt, e.deletedAt];

export const INSTITUTIONS: TableSpec<'institution'> = {
  entity: 'institution',
  table: 'institutions',
  columns: ['id', 'name', 'normalized_name', ...AUDIT],
  toParams: (i) => [i.id, i.name, i.normalizedName, ...auditParams(i)],
  fromRow: (r): Institution => ({
    id: str(r.id) as InstitutionId,
    name: str(r.name),
    normalizedName: str(r.normalized_name),
    ...audit(r),
  }),
};

export const ACCOUNTS: TableSpec<'account'> = {
  entity: 'account',
  table: 'accounts',
  columns: [
    'id',
    'name',
    'kind',
    'currency',
    'opening_balance_minor',
    'opening_date',
    'institution_id',
    'credit_limit_minor',
    'archived_at',
    ...AUDIT,
  ],
  toParams: (a) => [
    a.id,
    a.name,
    a.kind,
    a.currency,
    a.openingBalanceMinor,
    a.openingDate,
    a.institutionId,
    a.creditLimitMinor,
    a.archivedAt,
    ...auditParams(a),
  ],
  fromRow: (r): Account => ({
    id: str(r.id) as AccountId,
    name: str(r.name),
    kind: str(r.kind) as AccountKind,
    currency: str(r.currency) as CurrencyCode,
    openingBalanceMinor: num(r.opening_balance_minor),
    openingDate: str(r.opening_date) as CivilDate,
    institutionId: strOrNull(r.institution_id) as InstitutionId | null,
    creditLimitMinor: numOrNull(r.credit_limit_minor),
    archivedAt: tsOrNull(r.archived_at),
    ...audit(r),
  }),
};

export const CATEGORIES: TableSpec<'category'> = {
  entity: 'category',
  table: 'categories',
  columns: ['id', 'kind', 'name', 'normalized_name', 'sort_order', 'archived_at', ...AUDIT],
  toParams: (c) => [
    c.id,
    c.kind,
    c.name,
    c.normalizedName,
    c.sortOrder,
    c.archivedAt,
    ...auditParams(c),
  ],
  fromRow: (r): Category => ({
    id: str(r.id) as CategoryId,
    kind: str(r.kind) as CategoryKind,
    name: str(r.name),
    normalizedName: str(r.normalized_name),
    sortOrder: num(r.sort_order),
    archivedAt: tsOrNull(r.archived_at),
    ...audit(r),
  }),
};

export const MERCHANTS: TableSpec<'merchant'> = {
  entity: 'merchant',
  table: 'merchants',
  columns: ['id', 'name', 'normalized_name', ...AUDIT],
  toParams: (m) => [m.id, m.name, m.normalizedName, ...auditParams(m)],
  fromRow: (r): Merchant => ({
    id: str(r.id) as MerchantId,
    name: str(r.name),
    normalizedName: str(r.normalized_name),
    ...audit(r),
  }),
};

/** Fila de `movements` → unión discriminada. Lanza si la fila viola INV-02/04/05/06. */
export function movementFromRow(r: SqlRow): Movement {
  const base = {
    id: str(r.id) as MovementId,
    amountMinor: num(r.amount_minor),
    currency: str(r.currency) as CurrencyCode,
    accountId: str(r.account_id) as AccountId,
    occurredOn: str(r.occurred_on) as CivilDate,
    note: strOrNull(r.note),
    ...audit(r),
  };
  const categoryId = strOrNull(r.category_id) as CategoryId | null;
  const merchantId = strOrNull(r.merchant_id) as MerchantId | null;
  const counterAccountId = strOrNull(r.counter_account_id) as AccountId | null;
  const refundOfId = strOrNull(r.refund_of_id) as MovementId | null;
  const type = str(r.type) as MovementType;
  const bad = (): never => {
    throw new InvariantViolation(`Malformed movement row ${base.id}`);
  };
  switch (type) {
    case 'income':
      return {
        ...base,
        type,
        categoryId,
        merchantId: null,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'expense':
      return {
        ...base,
        type,
        categoryId: categoryId ?? bad(),
        merchantId,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'refund':
      return {
        ...base,
        type,
        categoryId: categoryId ?? bad(),
        merchantId,
        counterAccountId: null,
        refundOfId,
      };
    case 'transfer':
      return {
        ...base,
        type,
        categoryId: null,
        merchantId: null,
        counterAccountId: counterAccountId ?? bad(),
        refundOfId: null,
      };
    default:
      return bad();
  }
}

export const MOVEMENTS: TableSpec<'movement'> = {
  entity: 'movement',
  table: 'movements',
  columns: [
    'id',
    'type',
    'amount_minor',
    'currency',
    'account_id',
    'counter_account_id',
    'category_id',
    'merchant_id',
    'refund_of_id',
    'occurred_on',
    'note',
    ...AUDIT,
  ],
  toParams: (m) => [
    m.id,
    m.type,
    m.amountMinor,
    m.currency,
    m.accountId,
    m.counterAccountId,
    m.categoryId,
    m.merchantId,
    m.refundOfId,
    m.occurredOn,
    m.note,
    ...auditParams(m),
  ],
  fromRow: movementFromRow,
};

export const TABLES: { readonly [E in SyncEntity]: TableSpec<E> } = {
  institution: INSTITUTIONS,
  account: ACCOUNTS,
  category: CATEGORIES,
  merchant: MERCHANTS,
  movement: MOVEMENTS,
};

/** SELECT de todas las columnas (incluido updated_by). */
export function selectSql<E extends SyncEntity>(spec: TableSpec<E>, alias = ''): string {
  const p = alias === '' ? '' : `${alias}.`;
  return `SELECT ${[...spec.columns, 'updated_by'].map((c) => p + c).join(', ')} FROM ${spec.table}${alias === '' ? '' : ` ${alias}`}`;
}

const placeholders = (n: number): string => Array.from({ length: n }, () => '?').join(', ');

/** INSERT (escritura local) o UPSERT por id (aplicación remota: nunca INSERT OR REPLACE, que borraría). */
export function writeSql<E extends SyncEntity>(
  spec: TableSpec<E>,
  mode: 'insert' | 'upsert',
): string {
  const cols = [...spec.columns, 'updated_by'];
  const insert = `INSERT INTO ${spec.table} (${cols.join(', ')}) VALUES (${placeholders(cols.length)})`;
  if (mode === 'insert') return insert;
  const set = cols
    .slice(1)
    .map((c) => `${c} = excluded.${c}`)
    .join(', ');
  return `${insert} ON CONFLICT (id) DO UPDATE SET ${set}`;
}

/** UPDATE de todas las columnas salvo id y created_at; parámetros: [...valores, id]. */
export function updateSql<E extends SyncEntity>(spec: TableSpec<E>): string {
  const cols = [...spec.columns.filter((c) => c !== 'id' && c !== 'created_at'), 'updated_by'];
  return `UPDATE ${spec.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`;
}

export function updateParams<E extends SyncEntity>(
  spec: TableSpec<E>,
  row: EntityRowMap[E],
  deviceId: DeviceId,
): SqlValue[] {
  const values = spec.toParams(row);
  const kept = spec.columns
    .map((c, i) => ({ c, v: values[i] as SqlValue }))
    .filter(({ c }) => c !== 'id' && c !== 'created_at')
    .map(({ v }) => v);
  return [...kept, deviceId, row.id];
}

export function writeParams<E extends SyncEntity>(
  spec: TableSpec<E>,
  row: EntityRowMap[E],
  deviceId: DeviceId,
): SqlValue[] {
  return [...spec.toParams(row), deviceId];
}

/** Fila con updated_by → SyncRow (§12.3). */
export function syncRowFrom<E extends SyncEntity>(spec: TableSpec<E>, r: SqlRow): SyncRow {
  return {
    entity: spec.entity,
    row: spec.fromRow(r),
    deviceId: str(r.updated_by) as DeviceId,
  } as SyncRow;
}
