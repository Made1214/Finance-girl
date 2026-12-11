/** Repositorios de cuentas, categorías, comercios, instituciones y ajustes (ARCHITECTURE §3.2). */
import {
  AmountOverflow,
  InvalidArgument,
  normalizeName,
  tombstone,
  type Account,
  type AccountBalanceBucket,
  type AccountId,
  type AccountRepository,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CategoryRepository,
  type CivilDate,
  type Institution,
  type InstitutionId,
  type InstitutionRepository,
  type Merchant,
  type MerchantId,
  type MerchantRepository,
  type Movement,
  type SettingsRepository,
} from '@/domain';

import type { SqlValue } from '../driver/types';
import { AccountHasMovements, NotFound } from '../errors';
import { ACCOUNTS, CATEGORIES, INSTITUTIONS, MERCHANTS, MOVEMENTS, selectSql } from '../sql/rows';
import { insertLocal, loadAny, updateLocal, type Session } from './session';

const MAX_SAFE = Number.MAX_SAFE_INTEGER;

/** Nombre normalizado y después id, por unidades de código (igual que src/fixtures). */
function byName(
  a: { readonly normalizedName: string; readonly id: string },
  b: { readonly normalizedName: string; readonly id: string },
): number {
  if (a.normalizedName !== b.normalizedName) return a.normalizedName < b.normalizedName ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export class SqliteAccountRepository implements AccountRepository {
  constructor(private readonly s: Session) {}

  async list(opts?: { readonly includeArchived?: boolean }): Promise<readonly Account[]> {
    const archived = opts?.includeArchived === true ? '' : ' AND archived_at IS NULL';
    const rows = await this.s.q.all(`${selectSql(ACCOUNTS)} WHERE deleted_at IS NULL${archived}`);
    // Mismo orden que src/fixtures: nombre normalizado (Unicode, en JS) y después id.
    return rows
      .map(ACCOUNTS.fromRow)
      .map((a) => ({ a, key: normalizeName(a.name) }))
      .sort((x, y) =>
        byName({ normalizedName: x.key, id: x.a.id }, { normalizedName: y.key, id: y.a.id }),
      )
      .map(({ a }) => a);
  }

  async getById(id: AccountId): Promise<Account | null> {
    const r = await this.s.q.get(`${selectSql(ACCOUNTS)} WHERE id = ? AND deleted_at IS NULL`, [
      id,
    ]);
    return r === null ? null : ACCOUNTS.fromRow(r);
  }

  async insert(a: Account): Promise<void> {
    await this.s.write((tx) => insertLocal(this.s, tx, 'account', a));
  }

  async update(a: Account): Promise<void> {
    await this.s.write(async (tx) => {
      await updateLocal(this.s, tx, 'account', a);
    });
  }

  async setArchived(id: AccountId, archived: boolean): Promise<void> {
    await this.s.write(async (tx) => {
      const a = await loadAny(tx, 'account', id);
      if (a === null || a.deletedAt !== null) throw new NotFound('account', id);
      if ((a.archivedAt !== null) === archived) return;
      const now = this.s.clock.now();
      await updateLocal(this.s, tx, 'account', {
        ...a,
        archivedAt: archived ? now : null,
        updatedAt: now,
      });
    });
  }

  async delete(id: AccountId): Promise<void> {
    await this.s.write(async (tx) => {
      const a = await loadAny(tx, 'account', id);
      if (a === null || a.deletedAt !== null) throw new NotFound('account', id);
      const used = await tx.get(
        `SELECT 1 AS used FROM movements
          WHERE (account_id = ? OR counter_account_id = ?) AND deleted_at IS NULL LIMIT 1`,
        [id, id],
      );
      if (used !== null) throw new AccountHasMovements(id);
      await updateLocal(this.s, tx, 'account', tombstone(a, this.s.clock.now()));
    });
  }

  /** D-07: efectos por cuenta con UNION ALL de origen y destino (ARCHITECTURE §3.3). */
  async balanceBuckets(asOf: CivilDate): Promise<readonly AccountBalanceBucket[]> {
    const rows = await this.s.q.all<{ account_id: string; effect: number; overflow: number }>(
      `SELECT account_id, SUM(effect) AS effect,
              (SUM(effect) > ${MAX_SAFE} OR SUM(effect) < -${MAX_SAFE}) AS overflow
         FROM (
           SELECT account_id,
                  CASE WHEN type IN ('expense', 'transfer') THEN -amount_minor ELSE amount_minor END AS effect
             FROM movements WHERE deleted_at IS NULL AND occurred_on <= ?
           UNION ALL
           SELECT counter_account_id AS account_id, amount_minor AS effect
             FROM movements
            WHERE deleted_at IS NULL AND occurred_on <= ? AND counter_account_id IS NOT NULL
         )
        GROUP BY account_id ORDER BY account_id`,
      [asOf, asOf],
    );
    return rows.map((r) => {
      if (r.overflow === 1 || !Number.isSafeInteger(r.effect)) throw new AmountOverflow();
      return { accountId: r.account_id as AccountId, effectMinor: r.effect === 0 ? 0 : r.effect };
    });
  }
}

export class SqliteCategoryRepository implements CategoryRepository {
  constructor(private readonly s: Session) {}

  async list(opts?: {
    readonly kind?: CategoryKind;
    readonly includeArchived?: boolean;
  }): Promise<readonly Category[]> {
    const where = ['deleted_at IS NULL'];
    const params: SqlValue[] = [];
    if (opts?.kind !== undefined) {
      where.push('kind = ?');
      params.push(opts.kind);
    }
    if (opts?.includeArchived !== true) where.push('archived_at IS NULL');
    const rows = await this.s.q.all(
      `${selectSql(CATEGORIES)} WHERE ${where.join(' AND ')}`,
      params,
    );
    return rows.map(CATEGORIES.fromRow).sort((a, b) => a.sortOrder - b.sortOrder || byName(a, b));
  }

  async getById(id: CategoryId): Promise<Category | null> {
    const r = await this.s.q.get(`${selectSql(CATEGORIES)} WHERE id = ? AND deleted_at IS NULL`, [
      id,
    ]);
    return r === null ? null : CATEGORIES.fromRow(r);
  }

  async insert(c: Category): Promise<void> {
    await this.s.write((tx) => insertLocal(this.s, tx, 'category', c));
  }

  async update(c: Category): Promise<void> {
    await this.s.write(async (tx) => {
      await updateLocal(this.s, tx, 'category', c);
    });
  }

  async setArchived(id: CategoryId, archived: boolean): Promise<void> {
    await this.s.write(async (tx) => {
      const c = await loadAny(tx, 'category', id);
      if (c === null || c.deletedAt !== null) throw new NotFound('category', id);
      if ((c.archivedAt !== null) === archived) return;
      const now = this.s.clock.now();
      await updateLocal(this.s, tx, 'category', {
        ...c,
        archivedAt: archived ? now : null,
        updatedAt: now,
      });
    });
  }
}

export class SqliteMerchantRepository implements MerchantRepository {
  constructor(private readonly s: Session) {}

  /** Más usados primero (gastos y reembolsos vivos, CA-MOV-08-1), luego por nombre. */
  async search(prefix: string, limit = 10): Promise<readonly Merchant[]> {
    const p = normalizeName(prefix);
    // substr en vez de LIKE: sin comodines ni plegado de mayúsculas ASCII de SQLite.
    const rows = await this.s.q.all(
      `SELECT mc.*,
         (SELECT COUNT(*) FROM movements m WHERE m.merchant_id = mc.id AND m.deleted_at IS NULL) AS uses
        FROM merchants mc
        WHERE mc.deleted_at IS NULL AND substr(mc.normalized_name, 1, ?) = ?
        ORDER BY uses DESC, mc.normalized_name, mc.id LIMIT ?`,
      [p.length, p, Math.max(0, limit)],
    );
    return rows.map(MERCHANTS.fromRow);
  }

  async getById(id: MerchantId): Promise<Merchant | null> {
    const r = await this.s.q.get(`${selectSql(MERCHANTS)} WHERE id = ? AND deleted_at IS NULL`, [
      id,
    ]);
    return r === null ? null : MERCHANTS.fromRow(r);
  }

  async findByNormalizedName(normalizedName: string): Promise<Merchant | null> {
    const r = await this.s.q.get(
      `${selectSql(MERCHANTS)} WHERE normalized_name = ? AND deleted_at IS NULL
        ORDER BY created_at, id LIMIT 1`,
      [normalizedName],
    );
    return r === null ? null : MERCHANTS.fromRow(r);
  }

  async insert(m: Merchant): Promise<void> {
    await this.s.write((tx) => insertLocal(this.s, tx, 'merchant', m));
  }

  async update(m: Merchant): Promise<void> {
    await this.s.write(async (tx) => {
      await updateLocal(this.s, tx, 'merchant', m);
    });
  }

  /** MOV-08 (§4 notas): mueve los movimientos vivos y marca `from` como borrado. */
  async merge(from: MerchantId, into: MerchantId): Promise<void> {
    if (from === into) throw new InvalidArgument('Cannot merge a merchant into itself');
    await this.s.write(async (tx) => {
      const source = await loadAny(tx, 'merchant', from);
      const target = await loadAny(tx, 'merchant', into);
      if (source === null || source.deletedAt !== null) throw new NotFound('merchant', from);
      if (target === null || target.deletedAt !== null) throw new NotFound('merchant', into);
      const now = this.s.clock.now();
      const rows = await tx.all(
        `${selectSql(MOVEMENTS)} WHERE merchant_id = ? AND deleted_at IS NULL`,
        [from],
      );
      for (const m of rows.map(MOVEMENTS.fromRow)) {
        await updateLocal(this.s, tx, 'movement', {
          ...m,
          merchantId: into,
          updatedAt: now,
        } as Movement);
      }
      await updateLocal(this.s, tx, 'merchant', tombstone(source, now));
    });
  }
}

export class SqliteInstitutionRepository implements InstitutionRepository {
  constructor(private readonly s: Session) {}

  async list(): Promise<readonly Institution[]> {
    const rows = await this.s.q.all(`${selectSql(INSTITUTIONS)} WHERE deleted_at IS NULL`);
    return rows.map(INSTITUTIONS.fromRow).sort(byName);
  }

  async getById(id: InstitutionId): Promise<Institution | null> {
    const r = await this.s.q.get(`${selectSql(INSTITUTIONS)} WHERE id = ? AND deleted_at IS NULL`, [
      id,
    ]);
    return r === null ? null : INSTITUTIONS.fromRow(r);
  }

  async insert(i: Institution): Promise<void> {
    await this.s.write((tx) => insertLocal(this.s, tx, 'institution', i));
  }

  async update(i: Institution): Promise<void> {
    await this.s.write(async (tx) => {
      await updateLocal(this.s, tx, 'institution', i);
    });
  }

  /** §6.4: desasocia sus cuentas (vivas) en la misma transacción y marca la institución. */
  async delete(id: InstitutionId): Promise<void> {
    await this.s.write(async (tx) => {
      const inst = await loadAny(tx, 'institution', id);
      if (inst === null || inst.deletedAt !== null) throw new NotFound('institution', id);
      const now = this.s.clock.now();
      const rows = await tx.all(
        `${selectSql(ACCOUNTS)} WHERE institution_id = ? AND deleted_at IS NULL`,
        [id],
      );
      for (const a of rows.map(ACCOUNTS.fromRow)) {
        await updateLocal(this.s, tx, 'account', { ...a, institutionId: null, updatedAt: now });
      }
      await updateLocal(this.s, tx, 'institution', tombstone(inst, now));
    });
  }
}

/** Ajustes locales (moneda por defecto, onboarding): tabla `app_settings`, no se sincroniza. */
export class SqliteSettingsRepository implements SettingsRepository {
  constructor(private readonly s: Session) {}

  async get(key: string): Promise<string | null> {
    const r = await this.s.q.get<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      [key],
    );
    return r?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.s.write(async (tx) => {
      await tx.run(
        'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        [key, value],
      );
    });
  }
}
