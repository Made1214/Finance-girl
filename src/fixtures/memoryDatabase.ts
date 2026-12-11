/**
 * Base de datos en memoria que implementa los puertos de src/domain/ports (B-11) con la misma
 * semántica que la persistencia SQLite: tombstones (D-21, C-03), transacciones atómicas
 * (UnitOfWork), orden canónico y paginación por cursor (C-02), buckets agregados con
 * applyFilter/toBucket (C-01) y deshacer (R-01).
 */
import {
  accountHasMovements,
  aggregateBuckets,
  applyFilter,
  balanceBucketsOf,
  compareMovements,
  deleteMovement,
  InvalidArgument,
  linkedRefunds,
  makeDomainContext,
  nextVersionTimestamp,
  normalizeName,
  refundableRemaining,
  toBucket,
  tombstone,
  undoDeleteMovement,
  type Account,
  type AccountId,
  type AccountRepository,
  type Category,
  type CategoryId,
  type CategoryRepository,
  type Clock,
  type DomainContext,
  type Institution,
  type InstitutionId,
  type InstitutionRepository,
  type Merchant,
  type MerchantId,
  type MerchantRepository,
  type Movement,
  type MovementId,
  type MovementRepository,
  type Repositories,
  type SettingsRepository,
  type StoreSnapshot,
  type UnitOfWork,
} from '@/domain';

interface Tables {
  readonly institutions: Map<string, Institution>;
  readonly accounts: Map<string, Account>;
  readonly categories: Map<string, Category>;
  readonly merchants: Map<string, Merchant>;
  readonly movements: Map<string, Movement>;
  readonly settings: Map<string, string>;
}

function tablesFrom(snapshot: StoreSnapshot, settings: Readonly<Record<string, string>>): Tables {
  const byId = <T extends { readonly id: string }>(rows: readonly T[]) =>
    new Map(rows.map((r) => [r.id, r] as const));
  return {
    institutions: byId(snapshot.institutions),
    accounts: byId(snapshot.accounts),
    categories: byId(snapshot.categories),
    merchants: byId(snapshot.merchants),
    movements: byId(snapshot.movements),
    settings: new Map(Object.entries(settings)),
  };
}

function cloneTables(t: Tables): Tables {
  return {
    institutions: new Map(t.institutions),
    accounts: new Map(t.accounts),
    categories: new Map(t.categories),
    merchants: new Map(t.merchants),
    movements: new Map(t.movements),
    settings: new Map(t.settings),
  };
}

const live = <T extends { readonly deletedAt: unknown }>(rows: Iterable<T>): T[] =>
  [...rows].filter((r) => r.deletedAt === null);

const byName = (a: { normalizedName: string; id: string }, b: typeof a): number =>
  a.normalizedName < b.normalizedName
    ? -1
    : a.normalizedName > b.normalizedName
      ? 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;

function contextOf(t: Tables): DomainContext {
  return makeDomainContext({
    accounts: [...t.accounts.values()],
    categories: [...t.categories.values()],
    merchants: [...t.merchants.values()],
  });
}

function notFound(what: string, id: string): never {
  throw new InvalidArgument(`${what} not found: ${id}`);
}

/** Repositorios sobre un conjunto de tablas (las confirmadas o el borrador de una transacción). */
export function createMemoryRepositories(tables: () => Tables, clock: Clock): Repositories {
  const allMovements = (): Movement[] => [...tables().movements.values()];

  const movements: MovementRepository = {
    async page(filter, cursor, limit = 50) {
      const sorted = applyFilter(allMovements(), filter, contextOf(tables()));
      const after =
        cursor === undefined ? sorted : sorted.filter((m) => compareMovements(m, cursor) > 0);
      const items = after.slice(0, Math.max(1, limit));
      const last = items[items.length - 1];
      const next =
        after.length > items.length && last !== undefined
          ? { occurredOn: last.occurredOn, createdAt: last.createdAt, id: last.id }
          : null;
      return { items, next };
    },
    async buckets(filter) {
      return aggregateBuckets(
        applyFilter(allMovements(), filter, contextOf(tables())).map(toBucket),
      );
    },
    async getById(id) {
      const m = tables().movements.get(id);
      return m !== undefined && m.deletedAt === null ? m : null;
    },
    async refundsOf(expenseId) {
      return [...linkedRefunds(allMovements(), expenseId)].sort(compareMovements);
    },
    async refundableRemaining(expenseId) {
      const expense = tables().movements.get(expenseId);
      if (expense === undefined || expense.deletedAt !== null || expense.type !== 'expense')
        return notFound('expense', expenseId);
      return refundableRemaining(expense, allMovements());
    },
    async insert(m) {
      if (tables().movements.has(m.id)) throw new InvalidArgument(`Duplicate movement ${m.id}`);
      tables().movements.set(m.id, m);
    },
    async update(m) {
      if (!tables().movements.has(m.id)) notFound('movement', m.id);
      tables().movements.set(m.id, m);
    },
    async delete(id) {
      const target = tables().movements.get(id);
      if (target === undefined || target.deletedAt !== null) return notFound('movement', id);
      const { changes, snapshot } = deleteMovement(target, allMovements(), clock.now());
      for (const c of changes) tables().movements.set(c.id, c);
      return snapshot;
    },
    async restore(s) {
      for (const r of undoDeleteMovement(s, allMovements(), clock.now()))
        tables().movements.set(r.id, r);
    },
  };

  const accounts: AccountRepository = {
    async list(opts) {
      return live(tables().accounts.values())
        .filter((a) => opts?.includeArchived === true || a.archivedAt === null)
        .sort((a, b) =>
          byName(
            { ...a, normalizedName: normalizeName(a.name) },
            { ...b, normalizedName: normalizeName(b.name) },
          ),
        );
    },
    async getById(id) {
      const a = tables().accounts.get(id);
      return a !== undefined && a.deletedAt === null ? a : null;
    },
    async insert(a) {
      if (tables().accounts.has(a.id)) throw new InvalidArgument(`Duplicate account ${a.id}`);
      tables().accounts.set(a.id, a);
    },
    async update(a) {
      if (!tables().accounts.has(a.id)) notFound('account', a.id);
      tables().accounts.set(a.id, a);
    },
    async setArchived(id, archived) {
      const a = tables().accounts.get(id);
      if (a === undefined || a.deletedAt !== null) return notFound('account', id);
      const now = clock.now();
      tables().accounts.set(id, {
        ...a,
        archivedAt: archived ? now : null,
        updatedAt: nextVersionTimestamp(a.updatedAt, now),
      });
    },
    async delete(id) {
      const a = tables().accounts.get(id);
      if (a === undefined || a.deletedAt !== null) return notFound('account', id);
      if (accountHasMovements(id, allMovements()))
        throw new InvalidArgument(`Account ${id} has movements`);
      tables().accounts.set(id, tombstone(a, clock.now()));
    },
    async balanceBuckets(asOf) {
      return balanceBucketsOf(allMovements(), asOf);
    },
  };

  const categories: CategoryRepository = {
    async list(opts) {
      return live(tables().categories.values())
        .filter((c) => opts?.kind === undefined || c.kind === opts.kind)
        .filter((c) => opts?.includeArchived === true || c.archivedAt === null)
        .sort((a, b) => a.sortOrder - b.sortOrder || byName(a, b));
    },
    async getById(id: CategoryId) {
      const c = tables().categories.get(id);
      return c !== undefined && c.deletedAt === null ? c : null;
    },
    async insert(c) {
      if (tables().categories.has(c.id)) throw new InvalidArgument(`Duplicate category ${c.id}`);
      tables().categories.set(c.id, c);
    },
    async update(c) {
      if (!tables().categories.has(c.id)) notFound('category', c.id);
      tables().categories.set(c.id, c);
    },
    async setArchived(id, archived) {
      const c = tables().categories.get(id);
      if (c === undefined || c.deletedAt !== null) return notFound('category', id);
      const now = clock.now();
      tables().categories.set(id, {
        ...c,
        archivedAt: archived ? now : null,
        updatedAt: nextVersionTimestamp(c.updatedAt, now),
      });
    },
  };

  /** Usos (gastos y reembolsos vivos) por comercio: ordena el autocompletado (CA-MOV-08-1). */
  const usage = (): Map<string, number> => {
    const out = new Map<string, number>();
    for (const m of allMovements()) {
      if (m.deletedAt !== null || m.merchantId === null) continue;
      out.set(m.merchantId, (out.get(m.merchantId) ?? 0) + 1);
    }
    return out;
  };

  const merchants: MerchantRepository = {
    async search(prefix, limit = 10) {
      const needle = normalizeName(prefix);
      const uses = usage();
      return live(tables().merchants.values())
        .filter((m) => m.normalizedName.startsWith(needle))
        .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || byName(a, b))
        .slice(0, Math.max(0, limit));
    },
    async getById(id: MerchantId) {
      const m = tables().merchants.get(id);
      return m !== undefined && m.deletedAt === null ? m : null;
    },
    async findByNormalizedName(normalizedName) {
      return (
        live(tables().merchants.values()).find((m) => m.normalizedName === normalizedName) ?? null
      );
    },
    async insert(m) {
      if (tables().merchants.has(m.id)) throw new InvalidArgument(`Duplicate merchant ${m.id}`);
      tables().merchants.set(m.id, m);
    },
    async update(m) {
      if (!tables().merchants.has(m.id)) notFound('merchant', m.id);
      tables().merchants.set(m.id, m);
    },
    async merge(from, into) {
      const source = tables().merchants.get(from);
      const target = tables().merchants.get(into);
      if (source === undefined || source.deletedAt !== null) return notFound('merchant', from);
      if (target === undefined || target.deletedAt !== null) return notFound('merchant', into);
      if (from === into) throw new InvalidArgument('Cannot merge a merchant into itself');
      const now = clock.now();
      for (const m of allMovements()) {
        if (m.deletedAt !== null || m.merchantId !== from) continue;
        tables().movements.set(m.id, {
          ...m,
          merchantId: into,
          updatedAt: nextVersionTimestamp(m.updatedAt, now),
        } as Movement);
      }
      tables().merchants.set(from, tombstone(source, now));
    },
  };

  const institutions: InstitutionRepository = {
    async list() {
      return live(tables().institutions.values()).sort(byName);
    },
    async getById(id: InstitutionId) {
      const i = tables().institutions.get(id);
      return i !== undefined && i.deletedAt === null ? i : null;
    },
    async insert(i) {
      if (tables().institutions.has(i.id))
        throw new InvalidArgument(`Duplicate institution ${i.id}`);
      tables().institutions.set(i.id, i);
    },
    async update(i) {
      if (!tables().institutions.has(i.id)) notFound('institution', i.id);
      tables().institutions.set(i.id, i);
    },
    async delete(id) {
      const i = tables().institutions.get(id);
      if (i === undefined || i.deletedAt !== null) return notFound('institution', id);
      const now = clock.now();
      for (const a of tables().accounts.values()) {
        if (a.institutionId !== id) continue;
        tables().accounts.set(a.id, {
          ...a,
          institutionId: null,
          updatedAt: nextVersionTimestamp(a.updatedAt, now),
        });
      }
      tables().institutions.set(id, tombstone(i, now));
    },
  };

  const settings: SettingsRepository = {
    async get(key) {
      return tables().settings.get(key) ?? null;
    },
    async set(key, value) {
      tables().settings.set(key, value);
    },
  };

  return { movements, accounts, categories, merchants, institutions, settings };
}

export interface MemoryDatabaseOptions {
  readonly clock: Clock;
  readonly snapshot: StoreSnapshot;
  readonly settings?: Readonly<Record<string, string>>;
}

/**
 * Base en memoria con transacciones: `unitOfWork.run` trabaja sobre una copia y solo la
 * confirma si el trabajo termina sin error (atomicidad, CA-DAT-01-4). Las transacciones se
 * serializan, como en SQLite con una sola conexión de escritura.
 */
export class MemoryDatabase {
  private committed: Tables;
  private queue: Promise<unknown> = Promise.resolve();
  private pendingFailure: Error | null = null;
  private readonly clock: Clock;

  /** Lecturas (y escrituras sueltas en autocommit) sobre el estado confirmado. */
  readonly repositories: Repositories;
  readonly unitOfWork: UnitOfWork;

  constructor(options: MemoryDatabaseOptions) {
    this.clock = options.clock;
    this.committed = tablesFrom(options.snapshot, options.settings ?? {});
    this.repositories = createMemoryRepositories(() => this.committed, this.clock);
    this.unitOfWork = { run: (work) => this.transaction(work) };
  }

  private transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const draft = cloneTables(this.committed);
      const result = await work(createMemoryRepositories(() => draft, this.clock));
      const failure = this.pendingFailure;
      if (failure !== null) {
        this.pendingFailure = null;
        throw failure;
      }
      this.committed = draft;
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Simula un fallo de escritura en la próxima transacción (V-17, CA-DAT-01-4). */
  failNextTransaction(error: Error = new Error('Simulated write failure')): void {
    this.pendingFailure = error;
  }

  /** Estado completo, incluidas las filas marcadas como borradas (§12). */
  snapshot(): StoreSnapshot {
    const t = this.committed;
    return {
      institutions: [...t.institutions.values()],
      accounts: [...t.accounts.values()],
      categories: [...t.categories.values()],
      merchants: [...t.merchants.values()],
      movements: [...t.movements.values()],
    };
  }

  settingsSnapshot(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.committed.settings);
  }

  /** Reemplaza todo el contenido (borrado total, restauración desde la nube en la demo). */
  async replaceAll(
    snapshot: StoreSnapshot,
    settings: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    await this.unitOfWork.run(async () => undefined);
    this.committed = tablesFrom(snapshot, settings);
  }

  /** Movimientos vivos (para inspección en pruebas). */
  liveMovements(): readonly Movement[] {
    return live(this.committed.movements.values()).sort(compareMovements);
  }

  liveAccount(id: AccountId): Account | null {
    const a = this.committed.accounts.get(id);
    return a !== undefined && a.deletedAt === null ? a : null;
  }

  movement(id: MovementId): Movement | null {
    return this.committed.movements.get(id) ?? null;
  }
}
