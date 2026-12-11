/** Utilidades de las pruebas de integración de src/data (better-sqlite3 en Node). */
import {
  normalizeName,
  type Account,
  type AccountId,
  type AccountKind,
  type Category,
  type CategoryId,
  type CivilDate,
  type Clock,
  type CurrencyCode,
  type IdGenerator,
  type Merchant,
  type MerchantId,
  type Movement,
  type MovementId,
  type UtcTimestamp,
} from '@/domain';
import { createSqliteRepositories, migrate, type SqliteDataLayer } from '@/data';
import { openNodeDatabase, type NodeDatabase } from '@/data/driver/node';

export const XXX = 'XXX' as CurrencyCode;
export const YYY = 'YYY' as CurrencyCode;
export const d = (s: string): CivilDate => s as CivilDate;
export const ts = (s: string): UtcTimestamp => s as UtcTimestamp;

/** UUID v4 válido y determinista. */
export function uuid(n: number, prefix = '00000000'): string {
  return `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

/** Reloj de prueba: cada `now()` avanza 1 ms desde `start` (o lo que fije `set`). */
export class TestClock implements Clock {
  private ms: number;
  constructor(start = '2026-12-01T10:00:00.000Z') {
    this.ms = Date.parse(start);
  }
  set(iso: string): void {
    this.ms = Date.parse(iso);
  }
  now(): UtcTimestamp {
    this.ms += 1;
    return new Date(this.ms).toISOString() as UtcTimestamp;
  }
  today(): CivilDate {
    return new Date(this.ms).toISOString().slice(0, 10) as CivilDate;
  }
}

export function counterIds(prefix = 'dddddddd'): IdGenerator {
  let n = 0;
  return { uuid: () => uuid(++n, prefix) };
}

export interface TestDb {
  readonly db: NodeDatabase;
  readonly data: SqliteDataLayer;
  readonly clock: TestClock;
  readonly deviceId: string;
}

/** Base en memoria (o en `filename`), migrada y con repositorios. */
export async function openTestDb(
  options: { filename?: string; deviceId?: string; clock?: TestClock } = {},
): Promise<TestDb> {
  const db = await openNodeDatabase(options.filename ?? ':memory:');
  const clock = options.clock ?? new TestClock();
  const deviceId = options.deviceId ?? uuid(1, 'dddddddd');
  await migrate(db.driver, { clock, ids: { uuid: () => deviceId } });
  return { db, data: createSqliteRepositories(db.driver, { clock }), clock, deviceId };
}

const T0 = ts('2026-11-01T00:00:00.000Z');

let seq = 0;
const nextId = (): string => uuid(++seq, 'aaaaaaaa');

export function account(
  name: string,
  opts: {
    id?: string;
    kind?: AccountKind;
    currency?: CurrencyCode;
    opening?: number;
    openingDate?: string;
    institutionId?: string | null;
  } = {},
): Account {
  return {
    id: (opts.id ?? nextId()) as AccountId,
    name,
    kind: opts.kind ?? 'bank',
    currency: opts.currency ?? XXX,
    openingBalanceMinor: opts.opening ?? 0,
    openingDate: d(opts.openingDate ?? '2026-11-01'),
    institutionId: (opts.institutionId ?? null) as Account['institutionId'],
    creditLimitMinor: null,
    archivedAt: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  };
}

export function category(name: string, kind: 'expense' | 'income' = 'expense'): Category {
  return {
    id: nextId() as CategoryId,
    kind,
    name,
    normalizedName: normalizeName(name),
    sortOrder: 0,
    archivedAt: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  };
}

export function merchant(name: string): Merchant {
  return {
    id: nextId() as MerchantId,
    name,
    normalizedName: normalizeName(name),
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  };
}

interface MovementOpts {
  readonly on?: string;
  readonly createdAt?: string;
  readonly category?: Category | null;
  readonly merchant?: Merchant | null;
  readonly refundOf?: Movement | null;
  readonly note?: string | null;
  readonly id?: string;
}

function base(acc: Account, amount: number, o: MovementOpts) {
  const created = ts(o.createdAt ?? '2026-11-02T00:00:00.000Z');
  return {
    id: (o.id ?? nextId()) as MovementId,
    amountMinor: amount,
    currency: acc.currency,
    accountId: acc.id,
    occurredOn: d(o.on ?? '2026-11-10'),
    note: o.note ?? null,
    createdAt: created,
    updatedAt: created,
    deletedAt: null,
  };
}

export const income = (acc: Account, amount: number, o: MovementOpts = {}): Movement => ({
  ...base(acc, amount, o),
  type: 'income',
  categoryId: o.category?.id ?? null,
  merchantId: null,
  counterAccountId: null,
  refundOfId: null,
});

export const expense = (
  acc: Account,
  amount: number,
  cat: Category,
  o: MovementOpts = {},
): Movement => ({
  ...base(acc, amount, o),
  type: 'expense',
  categoryId: cat.id,
  merchantId: o.merchant?.id ?? null,
  counterAccountId: null,
  refundOfId: null,
});

export const refund = (
  acc: Account,
  amount: number,
  cat: Category,
  o: MovementOpts = {},
): Movement => ({
  ...base(acc, amount, o),
  type: 'refund',
  categoryId: cat.id,
  merchantId: o.merchant?.id ?? null,
  counterAccountId: null,
  refundOfId: o.refundOf?.id ?? null,
});

export const transfer = (
  from: Account,
  to: Account,
  amount: number,
  o: MovementOpts = {},
): Movement => ({
  ...base(from, amount, o),
  type: 'transfer',
  categoryId: null,
  merchantId: null,
  counterAccountId: to.id,
  refundOfId: null,
});

export async function outboxKeys(t: TestDb): Promise<string[]> {
  const rows = await t.db.driver.all<{ entity: string; id: string }>(
    'SELECT entity, id FROM sync_outbox ORDER BY entity, id',
  );
  return rows.map((r) => `${r.entity}:${r.id}`);
}

export async function clearOutbox(t: TestDb): Promise<void> {
  await t.db.driver.run('DELETE FROM sync_outbox');
}
