import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { SEED_CATEGORIES } from '@/domain';
import {
  integrityProblems,
  LATEST_SCHEMA_VERSION,
  migrate,
  MIGRATIONS,
  readUserVersion,
  SEED_DEVICE_ID,
  SEED_TIMESTAMP,
  type Migration,
} from '@/data';
import { nodePreMigrationBackup, openNodeDatabase } from '@/data/driver/node';

import { counterIds, merchant, openTestDb, TestClock, uuid } from './helpers';

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-data-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function tableNames(t: Awaited<ReturnType<typeof openNodeDatabase>>): Promise<string[]> {
  const rows = await t.driver.all<{ name: string }>(
    "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
  );
  return rows.map((r) => r.name);
}

describe('migraciones (B-09, ARCHITECTURE §4.3)', () => {
  it('migra una base vacía a v1 con esquema, semillas, sync_state y cola', async () => {
    const db = await openNodeDatabase();
    const outcome = await migrate(db.driver, { clock: new TestClock(), ids: counterIds() });
    expect(outcome).toEqual({ status: 'migrated', fromVersion: 0, version: 1, backupPath: null });
    expect(await readUserVersion(db.driver)).toBe(LATEST_SCHEMA_VERSION);
    expect(await tableNames(db)).toEqual([
      'accounts',
      'app_settings',
      'categories',
      'institutions',
      'merchants',
      'movements',
      'sync_outbox',
      'sync_state',
    ]);
    const cats = await db.driver.all<{
      id: string;
      kind: string;
      name: string;
      normalized_name: string;
      sort_order: number;
      updated_at: string;
      updated_by: string;
    }>('SELECT * FROM categories ORDER BY kind, sort_order');
    expect(cats).toHaveLength(18);
    for (const s of SEED_CATEGORIES) {
      const row = cats.find((c) => c.id === s.id);
      expect(row).toMatchObject({ kind: s.kind, name: s.name, sort_order: s.sortOrder });
      expect(row?.updated_at).toBe(SEED_TIMESTAMP);
      expect(row?.updated_by).toBe(SEED_DEVICE_ID);
    }
    expect(cats.find((c) => c.name === 'Educación')?.normalized_name).toBe('educacion');
    const state = await db.driver.get('SELECT * FROM sync_state');
    expect(state).toEqual({
      singleton: 1,
      device_id: uuid(1, 'dddddddd'),
      user_id: null,
      last_server_seq: 0,
      applying_remote: 0,
      last_synced_at: null,
    });
    const outbox = await db.driver.all<{ entity: string }>('SELECT entity FROM sync_outbox');
    expect(outbox).toHaveLength(18);
    expect(await integrityProblems(db.driver)).toEqual([]);
  });

  it('aplica los PRAGMAs de §4.1 en una base de archivo', async () => {
    const db = await openNodeDatabase(path.join(tmp, 'app.db'));
    expect(await db.driver.get('PRAGMA journal_mode')).toEqual({ journal_mode: 'wal' });
    expect(await db.driver.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 });
    expect(await db.driver.get('PRAGMA synchronous')).toEqual({ synchronous: 2 }); // FULL
    await db.driver.close();
  });

  it('es idempotente: una base al día no se toca', async () => {
    const t = await openTestDb();
    const again = await migrate(t.db.driver, { clock: t.clock, ids: counterIds() });
    expect(again).toEqual({ status: 'up_to_date', fromVersion: 1, version: 1, backupPath: null });
    expect(await t.db.driver.get('SELECT COUNT(*) AS n FROM categories')).toEqual({ n: 18 });
  });

  it('no toca una base más nueva que la app (abrir en solo lectura)', async () => {
    const db = await openNodeDatabase();
    await db.driver.exec('PRAGMA user_version = 99');
    const outcome = await migrate(db.driver, { clock: new TestClock(), ids: counterIds() });
    expect(outcome).toEqual({ status: 'too_new', fromVersion: 99, version: 99 });
    expect(await tableNames(db)).toEqual([]);
    await db.driver.exec('PRAGMA query_only = ON');
    await expect(db.driver.exec('CREATE TABLE x (a INTEGER)')).rejects.toThrow(/readonly/i);
  });

  it('respalda antes de migrar una base con datos y conserva los 2 más recientes', async () => {
    const file = path.join(tmp, 'finance-girl.db');
    const t = await openTestDb({ filename: file });
    await t.data.repositories.merchants.insert(merchant('Tienda A'));
    const backups = path.join(tmp, 'backups');
    const noop = (version: number): Migration => ({
      version,
      name: `noop${version}`,
      up: async (tx) => {
        await tx.exec(`CREATE TABLE t${version} (a INTEGER) STRICT`);
      },
    });
    const backup = nodePreMigrationBackup(t.db, backups);
    for (const v of [2, 3, 4]) {
      const list = [...MIGRATIONS, ...[2, 3, 4].filter((x) => x <= v).map(noop)];
      const out = await migrate(t.db.driver, {
        clock: t.clock,
        ids: counterIds(),
        backup,
        migrations: list,
      });
      expect(out).toMatchObject({ status: 'migrated', fromVersion: v - 1, version: v });
      expect(out.status === 'migrated' && out.backupPath).toBe(
        path.join(backups, `finance-girl.pre-v${v}.db`),
      );
    }
    expect(fs.readdirSync(backups).sort()).toEqual([
      'finance-girl.pre-v3.db',
      'finance-girl.pre-v4.db',
    ]);
    // El respaldo previo a v4 está en v3 y conserva los datos.
    const copy = await openNodeDatabase(path.join(backups, 'finance-girl.pre-v4.db'));
    expect(await readUserVersion(copy.driver)).toBe(3);
    expect(await copy.driver.get('SELECT name FROM merchants')).toEqual({ name: 'Tienda A' });
    await copy.driver.close();
    await t.db.driver.close();
  });

  it('una migración que falla se revierte entera (user_version y DDL)', async () => {
    const t = await openTestDb();
    const broken: Migration = {
      version: 2,
      name: 'broken',
      up: async (tx) => {
        await tx.exec('CREATE TABLE half_done (a INTEGER) STRICT');
        throw new Error('boom');
      },
    };
    await expect(
      migrate(t.db.driver, {
        clock: t.clock,
        ids: counterIds(),
        migrations: [...MIGRATIONS, broken],
      }),
    ).rejects.toThrow('boom');
    expect(await readUserVersion(t.db.driver)).toBe(1);
    expect(
      await t.db.driver.get("SELECT name FROM sqlite_schema WHERE name = 'half_done'"),
    ).toBeNull();
  });

  it('una migración con foreignKeysOff verifica foreign_key_check antes de confirmar', async () => {
    const t = await openTestDb();
    const dangling: Migration = {
      version: 2,
      name: 'dangling',
      foreignKeysOff: true,
      up: async (tx) => {
        await tx.run(
          `INSERT INTO accounts (id, name, kind, currency, opening_balance_minor, opening_date,
             institution_id, created_at, updated_at, updated_by)
           VALUES (?, 'A', 'bank', 'XXX', 0, '2026-01-01', ?, ?, ?, ?)`,
          [uuid(1), uuid(2), '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', uuid(3)],
        );
      },
    };
    await expect(
      migrate(t.db.driver, {
        clock: t.clock,
        ids: counterIds(),
        migrations: [...MIGRATIONS, dangling],
      }),
    ).rejects.toThrow(/FK/);
    expect(await readUserVersion(t.db.driver)).toBe(1);
    expect(await t.db.driver.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 });
  });

  it('no hay UNIQUE de nombres (C-21): dos comercios con el mismo nombre normalizado', async () => {
    const t = await openTestDb();
    await t.data.repositories.merchants.insert(merchant('Café'));
    await t.data.repositories.merchants.insert(merchant('cafe'));
    const n = await t.db.driver.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM merchants WHERE normalized_name = 'cafe'",
    );
    expect(n?.n).toBe(2);
    const uniques = await t.db.driver.all(
      "SELECT name FROM sqlite_schema WHERE type = 'index' AND sql LIKE '%UNIQUE%'",
    );
    expect(uniques).toEqual([]);
  });
});
