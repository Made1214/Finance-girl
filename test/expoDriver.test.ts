/**
 * Cableado del adaptador expo-sqlite sin dispositivo: `expo-sqlite` se sustituye por un doble
 * mínimo sobre better-sqlite3 con la misma forma de API async (v58). Comprueba PRAGMAs, migración,
 * respaldo previo con `backupDatabaseAsync` y el modo solo lectura ante una base más nueva.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { migrate } from '@/data';
import {
  backupDirectory,
  expoPreMigrationBackup,
  openAppDatabase,
  openExpoDatabase,
} from '@/data/driver/expo';
import { openNodeDatabase } from '@/data/driver/node';

import { counterIds, TestClock } from './helpers';

const mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-expo-'));

const mockCacheDir = path.join(mockDir, 'Caches with space');

jest.mock('expo-file-system', () => ({
  Paths: {
    get cache() {
      return { uri: `file://${encodeURI(mockCacheDir)}/` };
    },
  },
}));

jest.mock('expo-sqlite', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nodePath = require('node:path');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nodeFs = require('node:fs');
  const open = (name: string, _opts: unknown, dir?: string) => {
    const directory = dir ?? mockDir;
    nodeFs.mkdirSync(directory, { recursive: true });
    const raw = new Database(nodePath.join(directory, name));
    return {
      raw,
      execAsync: async (sql: string) => void raw.exec(sql),
      runAsync: async (sql: string, params: unknown[]) => ({
        changes: raw.prepare(sql).run(...params).changes,
        lastInsertRowId: 0,
      }),
      getAllAsync: async (sql: string, params: unknown[]) => raw.prepare(sql).all(...params),
      getFirstAsync: async (sql: string, params: unknown[]) =>
        raw.prepare(sql).get(...params) ?? null,
      closeAsync: async () => void raw.close(),
    };
  };
  return {
    get defaultDatabaseDirectory() {
      return mockDir;
    },
    openDatabaseAsync: async (name: string, opts: unknown, dir?: string) => open(name, opts, dir),
    deleteDatabaseAsync: async (name: string, dir?: string) => {
      const file = nodePath.join(dir ?? mockDir, name);
      if (!nodeFs.existsSync(file)) throw new Error('not found');
      nodeFs.rmSync(file);
    },
    backupDatabaseAsync: async (o: {
      sourceDatabase: { raw: { backup(p: string): Promise<unknown> } };
      destDatabase: { raw: { name: string; close(): void } };
    }) => {
      o.destDatabase.raw.close();
      await o.sourceDatabase.raw.backup(o.destDatabase.raw.name);
    },
  };
});

afterAll(() => fs.rmSync(mockDir, { recursive: true, force: true }));

describe('adaptador expo-sqlite (doble en Node)', () => {
  it('abre con los PRAGMAs, migra a v1 y crea la capa de datos', async () => {
    const app = await openAppDatabase({ clock: new TestClock(), ids: counterIds() });
    expect(app.status).toBe('ready');
    expect(app.migration).toMatchObject({ status: 'migrated', version: 1 });
    expect(await app.data.driver.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 });
    expect(await app.data.driver.get('PRAGMA journal_mode')).toEqual({ journal_mode: 'wal' });
    expect((await app.data.repositories.categories.list()).length).toBe(18);
    await app.data.driver.close();
  });

  it('abre en solo lectura una base de una versión más nueva de la app', async () => {
    const db = await openExpoDatabase();
    await db.driver.exec('PRAGMA user_version = 7');
    await db.driver.close();
    const app = await openAppDatabase({ clock: new TestClock(), ids: counterIds() });
    expect(app.status).toBe('read_only_newer_schema');
    expect(app.migration).toEqual({ status: 'too_new', fromVersion: 7, version: 7 });
    await expect(app.data.repositories.settings.set('k', 'v')).rejects.toThrow(/readonly/i);
    await app.data.driver.close();
  });

  it('respaldo previo con backupDatabaseAsync en backups/, conservando los 2 más recientes', async () => {
    const db = await openExpoDatabase('other.db');
    await migrate(db.driver, { clock: new TestClock(), ids: counterIds() });
    await db.driver.run("INSERT INTO app_settings (key, value) VALUES ('k', 'v')");
    const backup = expoPreMigrationBackup(db);
    for (const v of [2, 3, 4]) {
      expect(await backup.backup({ fromVersion: v - 1, toVersion: v })).toBe(
        `${mockCacheDir}/finance-girl-migration-backups/finance-girl.pre-v${v}.db`,
      );
    }
    expect(backupDirectory()).toBe(`${mockCacheDir}/finance-girl-migration-backups`);
    expect(
      fs
        .readdirSync(backupDirectory())
        .filter((f) => f.endsWith('.db'))
        .sort(),
    ).toEqual(['finance-girl.pre-v3.db', 'finance-girl.pre-v4.db']);
    const copy = await openNodeDatabase(
      `${mockCacheDir}/finance-girl-migration-backups/finance-girl.pre-v4.db`,
    );
    expect(await copy.driver.get('SELECT value FROM app_settings')).toEqual({ value: 'v' });
    await copy.driver.close();
    await db.driver.close();
  });
});
