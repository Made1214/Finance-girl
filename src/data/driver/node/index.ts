/**
 * Adaptador better-sqlite3 (solo Node: pruebas y scripts). No lo importes desde la app: la
 * dependencia es de desarrollo y nativa de Node.
 */
import Database from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';

import type { PreMigrationBackup } from '../../migrations/types';
import { configureConnection, createSerializedDriver } from '../serialized';
import type { SqlConnection, SqlDriver, SqlParams, SqlRow } from '../types';

export interface NodeDatabase {
  readonly driver: SqlDriver;
  /** Ruta del archivo, o ':memory:'. */
  readonly filename: string;
  /** Copia en línea a `destPath` (API de respaldo de SQLite). */
  backupTo(destPath: string): Promise<void>;
}

function toConnection(db: Database.Database): SqlConnection {
  const args = (params?: SqlParams): unknown[] => (params === undefined ? [] : [...params]);
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, params) => {
      const r = db.prepare(sql).run(...args(params));
      return { changes: r.changes };
    },
    all: async <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      db.prepare(sql).all(...args(params)) as T[],
    get: async <T extends SqlRow = SqlRow>(sql: string, params?: SqlParams) =>
      (db.prepare(sql).get(...args(params)) as T | undefined) ?? null,
    close: async () => {
      db.close();
    },
  };
}

/** Abre (o crea) una base con los PRAGMAs de ARCHITECTURE §4.1. */
export async function openNodeDatabase(
  filename = ':memory:',
  options: { readonly readonly?: boolean } = {},
): Promise<NodeDatabase> {
  const db = new Database(filename, { readonly: options.readonly ?? false });
  const conn = toConnection(db);
  if (options.readonly !== true) await configureConnection(conn);
  else await conn.exec('PRAGMA foreign_keys = ON');
  const driver = createSerializedDriver(conn, 'better-sqlite3');
  return {
    driver,
    filename,
    backupTo: async (destPath) => {
      await db.backup(destPath);
    },
  };
}

/**
 * Respaldo previo a migrar (ARCHITECTURE §4.3) en Node: `dir/<base>.pre-v{N}.db`, conservando los
 * `keep` más recientes.
 */
export function nodePreMigrationBackup(
  database: NodeDatabase,
  dir: string,
  options: { readonly baseName?: string; readonly keep?: number } = {},
): PreMigrationBackup {
  const baseName = options.baseName ?? 'finance-girl';
  const keep = options.keep ?? 2;
  return {
    async backup({ toVersion }) {
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, `${baseName}.pre-v${toVersion}.db`);
      if (fs.existsSync(dest)) fs.rmSync(dest);
      await database.backupTo(dest);
      const pattern = new RegExp(
        `^${baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.pre-v(\\d+)\\.db$`,
      );
      const old = fs
        .readdirSync(dir)
        .map((f) => ({ f, m: pattern.exec(f) }))
        .filter((x): x is { f: string; m: RegExpExecArray } => x.m !== null)
        .sort((a, b) => Number(b.m[1]) - Number(a.m[1]))
        .slice(keep);
      for (const { f } of old) fs.rmSync(path.join(dir, f), { force: true });
      return dest;
    },
  };
}
