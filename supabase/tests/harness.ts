/**
 * Postgres en memoria (PGlite) con un esquema `auth` mínimo que imita a Supabase, para probar
 * supabase/migrations sin Docker ni un proyecto real.
 *
 * - Roles `anon`, `authenticated` y `service_role` como en Supabase.
 * - `auth.users` y `auth.uid()`, que lee `request.jwt.claim.sub` igual que la función de Supabase.
 * - `asUser(id, fn)` ejecuta `fn` en una transacción con `set local role authenticated` y el `sub`
 *   del JWT; `asAnon(fn)` con el rol `anon`.
 */
import { PGlite, type PGliteInterface, type Transaction } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(__dirname, '..', 'migrations');

const AUTH_STUB = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text
  );
  create function auth.uid() returns uuid
  language sql stable
  as $$
    select nullif(
      coalesce(
        current_setting('request.jwt.claim.sub', true),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
      ),
      ''
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

export type Tx = Transaction;

export interface TestDb {
  readonly db: PGliteInterface;
  createUser(id: string, email?: string): Promise<void>;
  asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
  asAnon<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

let template: Promise<PGlite> | null = null;

/** Base con el esquema auth y todas las migraciones aplicadas, creada una vez por archivo. */
async function migratedTemplate(): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(AUTH_STUB);
  for (const f of migrationFiles()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'));
  }
  return db;
}

/** Libera la base plantilla (en afterAll). */
export async function closeTemplate(): Promise<void> {
  const t = template;
  template = null;
  if (t !== null) await (await t).close();
}

/** Base nueva y aislada: un clon de la plantilla (≈6 veces más rápido que crearla). */
export async function createTestDb(): Promise<TestDb> {
  template ??= migratedTemplate();
  const db = await (await template).clone();
  return {
    db,
    async createUser(id, email) {
      await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email ?? null]);
    },
    asUser(userId, fn) {
      return db.transaction(async (tx) => {
        await tx.exec('set local role authenticated');
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return fn(tx);
      });
    },
    asAnon(fn) {
      return db.transaction(async (tx) => {
        await tx.exec('set local role anon');
        return fn(tx);
      });
    },
    close: () => db.close(),
  };
}

/** Convierte a number los bigint/strings numéricos que PGlite devuelve para int8. */
export function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint' || typeof v === 'string') return Number(v);
  throw new Error(`Not a number: ${String(v)}`);
}
