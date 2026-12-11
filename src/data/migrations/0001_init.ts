/**
 * Migración 1: esquema v1 de DATA-MODEL §4, enmendado por §12.1 (deleted_at, updated_by,
 * sync_outbox, sync_state; triggers con guarda applying_remote) y por C-21 (sin UNIQUE de nombres).
 * PUBLICADA = INMUTABLE: cualquier cambio va en una migración nueva.
 */
import { InvalidArgument, isUuidV4, normalizeName, SEED_CATEGORIES } from '@/domain';

import type { Migration } from './types';

const TS_GLOB =
  "'[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'";
const ts = (col: string): string => `${col} GLOB ${TS_GLOB}`;
const ID = 'CHECK (length(id) = 36 AND id = lower(id))';
const SYNC_COLUMNS = `
  created_at  TEXT NOT NULL CHECK (${ts('created_at')}),
  updated_at  TEXT NOT NULL CHECK (${ts('updated_at')}),
  deleted_at  TEXT CHECK (${ts('deleted_at')}),
  updated_by  TEXT NOT NULL CHECK (length(updated_by) = 36 AND updated_by = lower(updated_by))`;

/** Los triggers de validación no abortan mientras se aplica un lote remoto (§12.1, §12.4). */
const LOCAL = '(SELECT applying_remote FROM sync_state WHERE singleton = 1) IS NOT 1';

/**
 * Versión de las categorías semilla: instante fijo y dispositivo fijo, iguales en todas las
 * instalaciones. Así una semilla recién instalada nunca gana por LWW a un renombrado hecho en
 * otro dispositivo (§3.6 decía "el instante de la migración"; ver informe del Frente A).
 */
export const SEED_TIMESTAMP = '2000-01-01T00:00:00.000Z';
export const SEED_DEVICE_ID = '00000000-0000-4000-8000-000000000000';

export const SCHEMA_V1 = `
CREATE TABLE sync_state (
  singleton        INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
  device_id        TEXT    NOT NULL CHECK (length(device_id) = 36),
  user_id          TEXT,
  last_server_seq  INTEGER NOT NULL DEFAULT 0 CHECK (last_server_seq >= 0),
  applying_remote  INTEGER NOT NULL DEFAULT 0 CHECK (applying_remote IN (0, 1)),
  last_synced_at   TEXT CHECK (${ts('last_synced_at')})
) STRICT;

CREATE TABLE sync_outbox (
  entity     TEXT NOT NULL CHECK (entity IN ('institution', 'account', 'category', 'merchant', 'movement')),
  id         TEXT NOT NULL,
  queued_at  TEXT NOT NULL,
  PRIMARY KEY (entity, id)
) STRICT;

CREATE TABLE app_settings (
  key    TEXT NOT NULL PRIMARY KEY,
  value  TEXT NOT NULL
) STRICT;

CREATE TABLE institutions (
  id               TEXT NOT NULL PRIMARY KEY ${ID},
  name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  normalized_name  TEXT NOT NULL,
  ${SYNC_COLUMNS}
) STRICT;

CREATE TABLE accounts (
  id                     TEXT    NOT NULL PRIMARY KEY ${ID},
  name                   TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  kind                   TEXT    NOT NULL CHECK (kind IN ('cash', 'bank', 'credit_card')),
  currency               TEXT    NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  opening_balance_minor  INTEGER NOT NULL CHECK (opening_balance_minor BETWEEN -999999999999 AND 999999999999),
  opening_date           TEXT    NOT NULL CHECK (date(opening_date) IS opening_date),
  institution_id         TEXT    REFERENCES institutions(id) ON DELETE RESTRICT,
  credit_limit_minor     INTEGER CHECK (credit_limit_minor BETWEEN 1 AND 999999999999),
  archived_at            TEXT    CHECK (${ts('archived_at')}),
  ${SYNC_COLUMNS},
  CHECK (kind <> 'cash' OR institution_id IS NULL),
  CHECK (kind = 'credit_card' OR credit_limit_minor IS NULL)
) STRICT;

CREATE TABLE categories (
  id               TEXT    NOT NULL PRIMARY KEY ${ID},
  kind             TEXT    NOT NULL CHECK (kind IN ('expense', 'income')),
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40 AND name = trim(name)),
  normalized_name  TEXT    NOT NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  archived_at      TEXT    CHECK (${ts('archived_at')}),
  ${SYNC_COLUMNS}
) STRICT;

CREATE TABLE merchants (
  id               TEXT NOT NULL PRIMARY KEY ${ID},
  name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  normalized_name  TEXT NOT NULL,
  ${SYNC_COLUMNS}
) STRICT;

CREATE TABLE movements (
  id                  TEXT    NOT NULL PRIMARY KEY ${ID},
  type                TEXT    NOT NULL CHECK (type IN ('income', 'expense', 'refund', 'transfer')),
  amount_minor        INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999),
  currency            TEXT    NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  account_id          TEXT    NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  counter_account_id  TEXT    REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id         TEXT    REFERENCES categories(id) ON DELETE RESTRICT,
  merchant_id         TEXT    REFERENCES merchants(id) ON DELETE RESTRICT,
  refund_of_id        TEXT    REFERENCES movements(id) ON DELETE SET NULL,
  occurred_on         TEXT    NOT NULL CHECK (date(occurred_on) IS occurred_on),
  note                TEXT    CHECK (length(note) BETWEEN 1 AND 500),
  ${SYNC_COLUMNS},
  CHECK ((type = 'transfer') = (counter_account_id IS NOT NULL)),
  CHECK (counter_account_id IS NULL OR counter_account_id <> account_id),
  CHECK (type <> 'transfer' OR (category_id IS NULL AND merchant_id IS NULL)),
  CHECK (type NOT IN ('expense', 'refund') OR category_id IS NOT NULL),
  CHECK (type IN ('expense', 'refund') OR merchant_id IS NULL),
  CHECK (type = 'refund' OR refund_of_id IS NULL),
  CHECK (refund_of_id IS NULL OR refund_of_id <> id)
) STRICT;

CREATE INDEX idx_movements_occurred   ON movements (occurred_on, created_at, id);
CREATE INDEX idx_movements_account    ON movements (account_id, occurred_on) WHERE deleted_at IS NULL;
CREATE INDEX idx_movements_counter    ON movements (counter_account_id, occurred_on) WHERE counter_account_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_movements_category   ON movements (category_id, occurred_on) WHERE category_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_movements_merchant   ON movements (merchant_id, occurred_on) WHERE merchant_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_movements_refund_of  ON movements (refund_of_id) WHERE refund_of_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_accounts_institution ON accounts (institution_id) WHERE institution_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_merchants_normalized ON merchants (normalized_name) WHERE deleted_at IS NULL;

-- Defensa en profundidad (§4 + §12.1): solo escrituras locales y filas vivas.
CREATE TRIGGER trg_movements_currency_ins BEFORE INSERT ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND (
     NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.account_id)
  OR (NEW.counter_account_id IS NOT NULL AND NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.counter_account_id)))
BEGIN SELECT RAISE(ABORT, 'CURRENCY_MISMATCH'); END;

CREATE TRIGGER trg_movements_currency_upd BEFORE UPDATE OF currency, account_id, counter_account_id, deleted_at ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND (
     NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.account_id)
  OR (NEW.counter_account_id IS NOT NULL AND NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.counter_account_id)))
BEGIN SELECT RAISE(ABORT, 'CURRENCY_MISMATCH'); END;

CREATE TRIGGER trg_accounts_currency_locked BEFORE UPDATE OF currency ON accounts
WHEN ${LOCAL} AND NEW.currency IS NOT OLD.currency
  AND EXISTS (SELECT 1 FROM movements WHERE (account_id = OLD.id OR counter_account_id = OLD.id) AND deleted_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'CURRENCY_LOCKED'); END;

CREATE TRIGGER trg_accounts_tombstone BEFORE UPDATE OF deleted_at ON accounts
WHEN ${LOCAL} AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM movements WHERE (account_id = OLD.id OR counter_account_id = OLD.id) AND deleted_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'ACCOUNT_HAS_MOVEMENTS'); END;

CREATE TRIGGER trg_movements_category_kind_ins BEFORE INSERT ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND NEW.category_id IS NOT NULL
  AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT (CASE NEW.type WHEN 'income' THEN 'income' ELSE 'expense' END)
BEGIN SELECT RAISE(ABORT, 'CATEGORY_KIND_MISMATCH'); END;

CREATE TRIGGER trg_movements_category_kind_upd BEFORE UPDATE OF type, category_id, deleted_at ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND NEW.category_id IS NOT NULL
  AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT (CASE NEW.type WHEN 'income' THEN 'income' ELSE 'expense' END)
BEGIN SELECT RAISE(ABORT, 'CATEGORY_KIND_MISMATCH'); END;

CREATE TRIGGER trg_refund_target_ins BEFORE INSERT ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND NEW.refund_of_id IS NOT NULL AND (
     (SELECT type FROM movements WHERE id = NEW.refund_of_id AND deleted_at IS NULL) IS NOT 'expense'
  OR (SELECT currency FROM movements WHERE id = NEW.refund_of_id) IS NOT NEW.currency
  OR NEW.amount_minor > (SELECT amount_minor FROM movements WHERE id = NEW.refund_of_id)
       - (SELECT COALESCE(SUM(amount_minor), 0) FROM movements WHERE refund_of_id = NEW.refund_of_id AND deleted_at IS NULL))
BEGIN SELECT RAISE(ABORT, 'REFUND_INVALID'); END;

CREATE TRIGGER trg_refund_target_upd BEFORE UPDATE OF refund_of_id, amount_minor, currency, deleted_at ON movements
WHEN ${LOCAL} AND NEW.deleted_at IS NULL AND NEW.refund_of_id IS NOT NULL AND (
     (SELECT type FROM movements WHERE id = NEW.refund_of_id AND deleted_at IS NULL) IS NOT 'expense'
  OR (SELECT currency FROM movements WHERE id = NEW.refund_of_id) IS NOT NEW.currency
  OR NEW.amount_minor > (SELECT amount_minor FROM movements WHERE id = NEW.refund_of_id)
       - (SELECT COALESCE(SUM(amount_minor), 0) FROM movements WHERE refund_of_id = NEW.refund_of_id AND deleted_at IS NULL AND id <> NEW.id))
BEGIN SELECT RAISE(ABORT, 'REFUND_INVALID'); END;

CREATE TRIGGER trg_expense_refunded_upd BEFORE UPDATE OF type, amount_minor, currency, deleted_at ON movements
WHEN ${LOCAL} AND EXISTS (SELECT 1 FROM movements WHERE refund_of_id = OLD.id AND deleted_at IS NULL) AND (
     NEW.deleted_at IS NOT NULL
  OR NEW.type IS NOT 'expense'
  OR NEW.currency IS NOT OLD.currency
  OR NEW.amount_minor < (SELECT SUM(amount_minor) FROM movements WHERE refund_of_id = OLD.id AND deleted_at IS NULL))
BEGIN SELECT RAISE(ABORT, 'EXPENSE_HAS_REFUNDS'); END;
`;

export const migration0001: Migration = {
  version: 1,
  name: 'init',
  async up(tx, ctx) {
    await tx.exec(SCHEMA_V1);
    const deviceId = ctx.newUuid();
    if (!isUuidV4(deviceId)) throw new InvalidArgument(`Invalid device id: ${deviceId}`);
    await tx.run('INSERT INTO sync_state (singleton, device_id) VALUES (1, ?)', [deviceId]);
    for (const c of SEED_CATEGORIES) {
      await tx.run(
        `INSERT INTO categories
           (id, kind, name, normalized_name, sort_order, archived_at, created_at, updated_at, deleted_at, updated_by)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)`,
        [
          c.id,
          c.kind,
          c.name,
          normalizeName(c.name),
          c.sortOrder,
          SEED_TIMESTAMP,
          SEED_TIMESTAMP,
          SEED_DEVICE_ID,
        ],
      );
      // Se suben como cualquier fila: el servidor necesita las semillas referenciadas (§12.3 paso 4).
      await tx.run('INSERT INTO sync_outbox (entity, id, queued_at) VALUES (?, ?, ?)', [
        'category',
        c.id,
        ctx.now,
      ]);
    }
  },
};
