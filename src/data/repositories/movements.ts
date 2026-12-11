import {
  aggregateBuckets,
  AmountOverflow,
  deleteMovement,
  makeDomainContext,
  matchesFilter,
  toBucket,
  undoDeleteMovement,
  InvalidArgument,
  type AccountId,
  type AmountBucket,
  type CategoryId,
  type CurrencyCode,
  type DeletedMovementSnapshot,
  type DomainContext,
  type MerchantId,
  type MinorUnits,
  type Movement,
  type MovementCursor,
  type MovementFilter,
  type MovementId,
  type MovementRepository,
  type MovementType,
  type Page,
  type YearMonth,
} from '@/domain';

import type { SqlExecutor, SqlValue } from '../driver/types';
import { NotFound } from '../errors';
import { CANONICAL_ORDER, compileFilter } from '../sql/compileFilter';
import { CATEGORIES, MERCHANTS, MOVEMENTS, selectSql } from '../sql/rows';
import { insertLocal, loadAny, updateLocal, type Session } from './session';

export const DEFAULT_PAGE_SIZE = 50;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

/** Comprueba que un SUM leído de SQLite es un entero seguro (D-02). */
export function safeSum(value: unknown, overflowFlag: unknown = 0): MinorUnits {
  const n = value as number;
  if (overflowFlag === 1 || !Number.isSafeInteger(n)) throw new AmountOverflow();
  return n;
}

/**
 * Consulta de buckets de §5.3 (C-01). `overflow` detecta sumas que no caben en un entero seguro
 * antes de que pierdan precisión al cruzar a JS.
 */
export function bucketSql(where: string): string {
  return `SELECT currency, type, account_id, counter_account_id, category_id, merchant_id,
       substr(occurred_on, 1, 7) AS month, SUM(amount_minor) AS total_minor, COUNT(*) AS count,
       (SUM(amount_minor) > ${MAX_SAFE}) AS overflow
  FROM movements m WHERE ${where}
  GROUP BY currency, type, account_id, counter_account_id, category_id, merchant_id, month
  ORDER BY currency, type, account_id, counter_account_id, category_id, merchant_id, month`;
}

interface BucketRow extends Record<string, unknown> {
  currency: string;
  type: string;
  account_id: string;
  counter_account_id: string | null;
  category_id: string | null;
  merchant_id: string | null;
  month: string;
  total_minor: number;
  count: number;
  overflow: number;
}

function bucketFromRow(r: BucketRow): AmountBucket {
  return {
    currency: r.currency as CurrencyCode,
    type: r.type as MovementType,
    accountId: r.account_id as AccountId,
    counterAccountId: r.counter_account_id as AccountId | null,
    categoryId: r.category_id as CategoryId | null,
    merchantId: r.merchant_id as MerchantId | null,
    month: r.month as YearMonth,
    totalMinor: safeSum(r.total_minor, r.overflow),
    count: r.count,
  };
}

/** Catálogos para el filtro de texto (nombres normalizados de comercios y categorías). */
async function textContext(q: SqlExecutor): Promise<DomainContext> {
  const [categories, merchants] = await Promise.all([
    q.all(selectSql(CATEGORIES)),
    q.all(selectSql(MERCHANTS)),
  ]);
  return makeDomainContext({
    categories: categories.map(CATEGORIES.fromRow),
    merchants: merchants.map(MERCHANTS.fromRow),
  });
}

const cursorOf = (m: Movement): MovementCursor => ({
  occurredOn: m.occurredOn,
  createdAt: m.createdAt,
  id: m.id,
});

export class SqliteMovementRepository implements MovementRepository {
  constructor(private readonly s: Session) {}

  async page(
    filter: MovementFilter,
    cursor?: MovementCursor,
    limit: number = DEFAULT_PAGE_SIZE,
  ): Promise<Page<Movement>> {
    if (!Number.isInteger(limit) || limit < 1) throw new InvalidArgument(`Invalid limit ${limit}`);
    const q = this.s.q;
    const c = compileFilter(filter);
    const ctx = c.needsTextFilter ? await textContext(q) : null;
    const batch = ctx === null ? limit + 1 : Math.max(2 * limit, 200);
    const items: Movement[] = [];
    let after: MovementCursor | null = cursor ?? null;
    let hasMore = false;
    for (;;) {
      const keyset = after === null ? '' : ' AND (m.occurred_on, m.created_at, m.id) < (?, ?, ?)';
      const params: SqlValue[] = [...c.params];
      if (after !== null) params.push(after.occurredOn, after.createdAt, after.id);
      params.push(batch);
      const rows = await q.all(
        `${selectSql(MOVEMENTS, 'm')} WHERE ${c.where}${keyset} ORDER BY ${CANONICAL_ORDER} LIMIT ?`,
        params,
      );
      for (const r of rows) {
        const m = MOVEMENTS.fromRow(r);
        if (ctx !== null && !matchesFilter(m, filter, ctx)) continue;
        if (items.length === limit) {
          hasMore = true;
          break;
        }
        items.push(m);
      }
      const last = rows[rows.length - 1];
      if (hasMore || rows.length < batch || last === undefined) break;
      after = cursorOf(MOVEMENTS.fromRow(last));
    }
    const lastItem = items[items.length - 1];
    return { items, next: hasMore && lastItem !== undefined ? cursorOf(lastItem) : null };
  }

  async buckets(filter: MovementFilter): Promise<readonly AmountBucket[]> {
    const q = this.s.q;
    const c = compileFilter(filter);
    if (!c.needsTextFilter) {
      const rows = await q.all<BucketRow>(bucketSql(c.where), c.params);
      return rows.map(bucketFromRow);
    }
    // Texto (§5.3): el SQL filtra por lo demás y el dominio aplica matchesFilter + toBucket.
    const ctx = await textContext(q);
    const rows = await q.all(`${selectSql(MOVEMENTS, 'm')} WHERE ${c.where}`, c.params);
    return aggregateBuckets(
      rows
        .map(MOVEMENTS.fromRow)
        .filter((m) => matchesFilter(m, filter, ctx))
        .map(toBucket),
    );
  }

  async getById(id: MovementId): Promise<Movement | null> {
    return getLive(this.s.q, id);
  }

  async refundsOf(expenseId: MovementId): Promise<readonly Movement[]> {
    return liveRefundsOf(this.s.q, expenseId);
  }

  async refundableRemaining(expenseId: MovementId): Promise<MinorUnits> {
    const q = this.s.q;
    const expense = await getLive(q, expenseId);
    if (expense === null) throw new NotFound('movement', expenseId);
    if (expense.type !== 'expense') return 0;
    const row = await q.get<{ refunded: number }>(
      `SELECT COALESCE(SUM(amount_minor), 0) AS refunded FROM movements
        WHERE refund_of_id = ? AND type = 'refund' AND deleted_at IS NULL`,
      [expenseId],
    );
    return expense.amountMinor - safeSum(row?.refunded ?? 0);
  }

  async insert(m: Movement): Promise<void> {
    await this.s.write((tx) => insertLocal(this.s, tx, 'movement', m));
  }

  /**
   * Nueva versión. Si un gasto deja de serlo o cambia de moneda, los reembolsos deben
   * desenlazarse ANTES (update de cada reembolso de `editMovement().unlinkedRefunds`), o el
   * trigger EXPENSE_HAS_REFUNDS aborta la transacción.
   */
  async update(m: Movement): Promise<void> {
    await this.s.write(async (tx) => {
      await updateLocal(this.s, tx, 'movement', m);
    });
  }

  async delete(id: MovementId): Promise<DeletedMovementSnapshot> {
    return this.s.write(async (tx) => {
      const target = await getLive(tx, id);
      if (target === null) throw new NotFound('movement', id);
      const refunds = target.type === 'expense' ? await liveRefundsOf(tx, id) : [];
      const { changes, snapshot } = deleteMovement(target, refunds, this.s.clock.now());
      // Desenlazar primero los reembolsos: el trigger impide marcar un gasto con reembolsos vivos.
      const [tombstone, ...unlinked] = changes;
      for (const r of unlinked) await updateLocal(this.s, tx, 'movement', r);
      if (tombstone !== undefined) await updateLocal(this.s, tx, 'movement', tombstone);
      return snapshot;
    });
  }

  async restore(snapshot: DeletedMovementSnapshot): Promise<void> {
    await this.s.write(async (tx) => {
      const current = await loadAny(tx, 'movement', snapshot.movement.id);
      if (current === null) throw new NotFound('movement', snapshot.movement.id);
      const refunds: Movement[] = [];
      for (const rid of snapshot.unlinkedRefundIds) {
        const r = await loadAny(tx, 'movement', rid);
        if (r !== null) refunds.push(r);
      }
      // El movimiento restaurado va primero, y después se reenlazan los reembolsos.
      for (const m of undoDeleteMovement(snapshot, [current, ...refunds], this.s.clock.now())) {
        await updateLocal(this.s, tx, 'movement', m);
      }
    });
  }
}

async function getLive(q: SqlExecutor, id: MovementId): Promise<Movement | null> {
  const r = await q.get(`${selectSql(MOVEMENTS)} WHERE id = ? AND deleted_at IS NULL`, [id]);
  return r === null ? null : MOVEMENTS.fromRow(r);
}

async function liveRefundsOf(q: SqlExecutor, expenseId: MovementId): Promise<Movement[]> {
  const rows = await q.all(
    `${selectSql(MOVEMENTS)} WHERE refund_of_id = ? AND type = 'refund' AND deleted_at IS NULL
      ORDER BY ${CANONICAL_ORDER}`,
    [expenseId],
  );
  return rows.map(MOVEMENTS.fromRow);
}
