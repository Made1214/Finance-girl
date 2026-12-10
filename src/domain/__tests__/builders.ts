/** Builders deterministas para las pruebas del dominio (DATA-MODEL §7.1). */
import {
  CURRENCIES,
  NO_FILTER,
  makeDomainContext,
  type Account,
  type AccountId,
  type AccountKind,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type CurrencyCode,
  type CurrencyTable,
  type DomainContext,
  type Merchant,
  type MerchantId,
  type Money,
  type Movement,
  type MovementDraft,
  type MovementFilter,
  type MovementId,
  type MovementType,
  type NumberLocale,
  type UtcTimestamp,
  type ValidationContext,
  normalizeName,
} from '../index';

export const XXX = 'XXX' as CurrencyCode;
export const YYY = 'YYY' as CurrencyCode;
export const JPY = 'JPY' as CurrencyCode;
export const KWD = 'KWD' as CurrencyCode;

/** Tabla de prueba (C-06): producción + XXX (exponente 2) + YYY (exponente 0). */
export const TEST_CURRENCIES: CurrencyTable = new Map([
  ...CURRENCIES,
  [XXX, { exponent: 2, numeric: '999' }],
  [YYY, { exponent: 0, numeric: '000' }],
]);

export const ES: NumberLocale = { decimal: ',', group: '.' };
export const EN_US: NumberLocale = { decimal: '.', group: ',' };

export const d = (s: string): CivilDate => s as CivilDate;
export const ts = (s: string): UtcTimestamp => s as UtcTimestamp;
export const money = (amountMinor: number, currency: CurrencyCode = XXX): Money => ({
  amountMinor,
  currency,
});

/** UUID v4 válido y determinista a partir de un número. */
export function testUuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export const NOV: MovementFilter = {
  ...NO_FILTER,
  dateFrom: d('2026-11-01'),
  dateTo: d('2026-11-30'),
};
export const OCT: MovementFilter = {
  ...NO_FILTER,
  dateFrom: d('2026-10-01'),
  dateTo: d('2026-10-31'),
};
export const DEC: MovementFilter = {
  ...NO_FILTER,
  dateFrom: d('2026-12-01'),
  dateTo: d('2026-12-31'),
};

/** Tupla de resumen de §7: {income, grossExpense, refunds, netExpense, netFlow}. */
export type Tuple5 = readonly [number, number, number, number, number];
export function tuple(
  s:
    | { income: number; grossExpense: number; refunds: number; netExpense: number; netFlow: number }
    | undefined,
): Tuple5 | undefined {
  return s === undefined
    ? undefined
    : [s.income, s.grossExpense, s.refunds, s.netExpense, s.netFlow];
}

interface MovementOpts {
  readonly category?: string | null;
  readonly merchant?: string | null;
  readonly refundOf?: Movement | null;
  readonly note?: string | null;
  readonly createdAt?: string;
  readonly id?: string;
}

/**
 * Mundo de prueba mutable: cuentas, catálogos y movimientos con IDs y createdAt crecientes.
 * Las categorías y comercios se crean al vuelo por nombre.
 */
export class World {
  accounts: Account[] = [];
  categories: Category[] = [];
  merchants: Merchant[] = [];
  movements: Movement[] = [];
  private seq = 0;
  private clockMs = Date.parse('2026-01-01T00:00:00.000Z');

  nextId(): string {
    this.seq += 1;
    return testUuid(this.seq);
  }

  /** Instante UTC creciente (1 s por llamada). */
  tick(): UtcTimestamp {
    this.clockMs += 1000;
    return new Date(this.clockMs).toISOString() as UtcTimestamp;
  }

  account(
    name: string,
    opts: {
      kind?: AccountKind;
      currency?: CurrencyCode;
      opening?: number;
      openingDate?: string;
      creditLimit?: number | null;
      archivedAt?: string | null;
    } = {},
  ): Account {
    const now = this.tick();
    const a: Account = {
      id: this.nextId() as AccountId,
      name,
      kind: opts.kind ?? 'bank',
      currency: opts.currency ?? XXX,
      openingBalanceMinor: opts.opening ?? 0,
      openingDate: d(opts.openingDate ?? '2026-11-01'),
      institutionId: null,
      creditLimitMinor: opts.creditLimit ?? null,
      archivedAt:
        opts.archivedAt === undefined || opts.archivedAt === null ? null : ts(opts.archivedAt),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.accounts.push(a);
    return a;
  }

  category(name: string, kind: CategoryKind = 'expense'): Category {
    const found = this.categories.find((c) => c.name === name && c.kind === kind);
    if (found !== undefined) return found;
    const now = this.tick();
    const c: Category = {
      id: this.nextId() as CategoryId,
      kind,
      name,
      normalizedName: normalizeName(name),
      sortOrder: this.categories.length * 10,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.categories.push(c);
    return c;
  }

  merchant(name: string): Merchant {
    const found = this.merchants.find((m) => m.name === name);
    if (found !== undefined) return found;
    const now = this.tick();
    const m: Merchant = {
      id: this.nextId() as MerchantId,
      name,
      normalizedName: normalizeName(name),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.merchants.push(m);
    return m;
  }

  private base(account: Account, amountMinor: number, occurredOn: string, opts: MovementOpts) {
    const createdAt = opts.createdAt !== undefined ? ts(opts.createdAt) : this.tick();
    return {
      id: (opts.id ?? this.nextId()) as MovementId,
      amountMinor,
      currency: account.currency,
      accountId: account.id,
      occurredOn: d(occurredOn),
      note: opts.note ?? null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
  }

  private add<M extends Movement>(m: M): M {
    this.movements.push(m);
    return m;
  }

  income(
    account: Account,
    amountMinor: number,
    occurredOn: string,
    opts: MovementOpts = {},
  ): Movement {
    const cat =
      opts.category === undefined || opts.category === null
        ? null
        : this.category(opts.category, 'income').id;
    return this.add({
      ...this.base(account, amountMinor, occurredOn, opts),
      type: 'income',
      categoryId: cat,
      merchantId: null,
      counterAccountId: null,
      refundOfId: null,
    });
  }

  expense(
    account: Account,
    amountMinor: number,
    occurredOn: string,
    opts: MovementOpts = {},
  ): Movement {
    return this.add({
      ...this.base(account, amountMinor, occurredOn, opts),
      type: 'expense',
      categoryId: this.category(opts.category ?? 'Otros').id,
      merchantId:
        opts.merchant === undefined || opts.merchant === null
          ? null
          : this.merchant(opts.merchant).id,
      counterAccountId: null,
      refundOfId: null,
    });
  }

  /** Reembolso; si se enlaza, hereda categoría y comercio del original salvo que se indiquen (D-06). */
  refund(
    account: Account,
    amountMinor: number,
    occurredOn: string,
    opts: MovementOpts = {},
  ): Movement {
    const of = opts.refundOf ?? null;
    const categoryId =
      opts.category !== undefined && opts.category !== null
        ? this.category(opts.category).id
        : (of?.categoryId ?? this.category('Otros').id);
    const merchantId =
      opts.merchant !== undefined
        ? opts.merchant === null
          ? null
          : this.merchant(opts.merchant).id
        : (of?.merchantId ?? null);
    return this.add({
      ...this.base(account, amountMinor, occurredOn, opts),
      type: 'refund',
      categoryId: categoryId as CategoryId,
      merchantId,
      counterAccountId: null,
      refundOfId: of?.id ?? null,
    });
  }

  transfer(
    from: Account,
    to: Account,
    amountMinor: number,
    occurredOn: string,
    opts: MovementOpts = {},
  ): Movement {
    return this.add({
      ...this.base(from, amountMinor, occurredOn, opts),
      type: 'transfer',
      categoryId: null,
      merchantId: null,
      counterAccountId: to.id,
      refundOfId: null,
    });
  }

  /** Reemplaza filas por id (edición, tombstone, desenlace). */
  replace(...rows: readonly Movement[]): void {
    for (const r of rows) this.movements = this.movements.map((m) => (m.id === r.id ? r : m));
  }

  replaceAccount(a: Account): void {
    this.accounts = this.accounts.map((x) => (x.id === a.id ? a : x));
  }

  ctx(): DomainContext {
    return makeDomainContext({
      accounts: this.accounts,
      categories: this.categories,
      merchants: this.merchants,
    });
  }

  vctx(
    today: string,
    over: Partial<Omit<ValidationContext, keyof DomainContext | 'movements' | 'today'>> = {},
  ): ValidationContext {
    return {
      ...this.ctx(),
      movements: this.movements,
      today: d(today),
      editing: null,
      amountReentered: false,
      confirmUnlinkRefunds: false,
      ...over,
    };
  }

  account$(name: string): Account {
    const a = this.accounts.find((x) => x.name === name);
    if (a === undefined) throw new Error(`no account ${name}`);
    return a;
  }

  get(id: MovementId): Movement {
    const m = this.movements.find((x) => x.id === id);
    if (m === undefined) throw new Error(`no movement ${id}`);
    return m;
  }
}

/** Borrador de movimiento con valores por defecto nulos. */
export function draft(
  type: MovementType,
  amountMinor: number,
  accountId: AccountId,
  occurredOn: string,
  extra: Partial<Omit<MovementDraft, 'type' | 'amountMinor' | 'accountId' | 'occurredOn'>> = {},
): MovementDraft {
  return {
    type,
    amountMinor,
    accountId,
    occurredOn: d(occurredOn),
    counterAccountId: null,
    categoryId: null,
    merchantId: null,
    refundOfId: null,
    note: null,
    ...extra,
  };
}

/** Códigos de error de un resultado de validación ([] si ok). */
export function codes(r: { ok: boolean; errors?: readonly { code: string }[] }): readonly string[] {
  return r.ok ? [] : (r.errors ?? []).map((e) => e.code);
}

export const fixedClock = (now: string, today: string) => ({
  now: () => ts(now),
  today: () => d(today),
});

/** IdGenerator determinista para pruebas. */
export function counterIds(start = 1_000_000) {
  let n = start;
  return { uuid: () => testUuid(n++) };
}
