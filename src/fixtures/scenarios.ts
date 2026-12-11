/**
 * Escenarios de datos de PRODUCT §6.0 (F-EJ01, F-TC, F-MM) y tabla de monedas de ejemplo (C-06).
 * Todos los IDs y marcas de tiempo son fijos: el mismo escenario produce siempre los mismos datos.
 */
import {
  asCivilDate,
  asUtcTimestamp,
  CURRENCIES,
  normalizeName,
  SEED_CATEGORIES,
  type Account,
  type AccountId,
  type AccountKind,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyTable,
  type Institution,
  type InstitutionId,
  type Merchant,
  type MerchantId,
  type MinorUnits,
  type Movement,
  type MovementId,
  type StoreSnapshot,
  type UtcTimestamp,
} from '@/domain';
import { fixtureId } from './runtime';

/** Monedas de ejemplo de la documentación: XXX (2 decimales) e YYY (0 decimales), C-06. */
export const XXX = 'XXX' as CurrencyCode;
export const YYY = 'YYY' as CurrencyCode;

/** Tabla de producción + XXX/YYY, solo para fixtures y pruebas. */
export const FIXTURE_CURRENCIES: CurrencyTable = new Map([
  ...CURRENCIES,
  [XXX, { exponent: 2, numeric: '999' }],
  [YYY, { exponent: 0, numeric: '000' }],
]);

/** Claves de ajustes que usan las pantallas (SettingsRepository). */
export const SETTING_KEYS = {
  onboardingCompleted: 'onboarding_completed',
  defaultCurrency: 'default_currency',
  lastAccountId: 'last_account_id',
  accountInvitePending: 'account_invite_pending',
  accountInviteDismissedAt: 'account_invite_dismissed_at',
} as const;

export interface Scenario {
  readonly name: string;
  readonly snapshot: StoreSnapshot;
  readonly settings: Readonly<Record<string, string>>;
  /** "Hoy" del escenario (PRODUCT §6.0). */
  readonly today: CivilDate;
}

const T0 = asUtcTimestamp('2026-12-01T09:00:00.000Z');

const ts = (s: string): UtcTimestamp => asUtcTimestamp(s);

/** Categorías iniciales v1 como filas vivas (DATA-MODEL §3.6). */
export function seedCategoryRows(at: UtcTimestamp = T0): readonly Category[] {
  return SEED_CATEGORIES.map((c) => ({
    id: c.id,
    kind: c.kind,
    name: c.name,
    normalizedName: normalizeName(c.name),
    sortOrder: c.sortOrder,
    archivedAt: null,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  }));
}

export function seedCategoryId(name: string): CategoryId {
  const c = SEED_CATEGORIES.find((s) => s.name === name);
  if (c === undefined) throw new Error(`Unknown seed category ${name}`);
  return c.id;
}

/** IDs fijos de los escenarios (para pruebas y enlaces profundos). */
export const IDS = {
  bancoA: fixtureId(101) as InstitutionId,
  principal: fixtureId(1) as AccountId,
  ahorros: fixtureId(2) as AccountId,
  tarjetaA: fixtureId(3) as AccountId,
  cuentaY: fixtureId(4) as AccountId,
  cafeLuna: fixtureId(201) as MerchantId,
  superNorte: fixtureId(202) as MerchantId,
  income: fixtureId(301) as MovementId,
  expense: fixtureId(302) as MovementId,
  transfer: fixtureId(303) as MovementId,
  cardExpense: fixtureId(304) as MovementId,
  cardPayment: fixtureId(305) as MovementId,
  refund: fixtureId(306) as MovementId,
  yyyExpense: fixtureId(307) as MovementId,
} as const;

export function institutionRow(id: InstitutionId, name: string, at = T0): Institution {
  return {
    id,
    name,
    normalizedName: normalizeName(name),
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  };
}

export function merchantRow(id: MerchantId, name: string, at = T0): Merchant {
  return {
    id,
    name,
    normalizedName: normalizeName(name),
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  };
}

export function accountRow(input: {
  readonly id: AccountId;
  readonly name: string;
  readonly kind: AccountKind;
  readonly currency: CurrencyCode;
  readonly openingBalanceMinor: MinorUnits;
  readonly openingDate: string;
  readonly institutionId?: InstitutionId | null;
  readonly creditLimitMinor?: MinorUnits | null;
  readonly archivedAt?: UtcTimestamp | null;
  readonly at?: UtcTimestamp;
}): Account {
  const at = input.at ?? T0;
  return {
    id: input.id,
    name: input.name,
    kind: input.kind,
    currency: input.currency,
    openingBalanceMinor: input.openingBalanceMinor,
    openingDate: asCivilDate(input.openingDate),
    institutionId: input.kind === 'cash' ? null : (input.institutionId ?? null),
    creditLimitMinor: input.kind === 'credit_card' ? (input.creditLimitMinor ?? null) : null,
    archivedAt: input.archivedAt ?? null,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  };
}

type MovementInput = {
  readonly id: MovementId;
  readonly amountMinor: MinorUnits;
  readonly currency?: CurrencyCode;
  readonly accountId: AccountId;
  readonly occurredOn: string;
  readonly note?: string | null;
  readonly createdAt?: string;
} & (
  | { readonly type: 'income'; readonly categoryId: CategoryId | null }
  | {
      readonly type: 'expense';
      readonly categoryId: CategoryId;
      readonly merchantId?: MerchantId | null;
    }
  | {
      readonly type: 'refund';
      readonly categoryId: CategoryId;
      readonly merchantId?: MerchantId | null;
      readonly refundOfId?: MovementId | null;
    }
  | { readonly type: 'transfer'; readonly counterAccountId: AccountId }
);

export function movementRow(input: MovementInput): Movement {
  const at = ts(input.createdAt ?? `${input.occurredOn}T12:00:00.000Z`);
  const base = {
    id: input.id,
    amountMinor: input.amountMinor,
    currency: input.currency ?? XXX,
    accountId: input.accountId,
    occurredOn: asCivilDate(input.occurredOn),
    note: input.note ?? null,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  };
  switch (input.type) {
    case 'income':
      return {
        ...base,
        type: 'income',
        categoryId: input.categoryId,
        merchantId: null,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'expense':
      return {
        ...base,
        type: 'expense',
        categoryId: input.categoryId,
        merchantId: input.merchantId ?? null,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'refund':
      return {
        ...base,
        type: 'refund',
        categoryId: input.categoryId,
        merchantId: input.merchantId ?? null,
        counterAccountId: null,
        refundOfId: input.refundOfId ?? null,
      };
    case 'transfer':
      return {
        ...base,
        type: 'transfer',
        categoryId: null,
        merchantId: null,
        counterAccountId: input.counterAccountId,
        refundOfId: null,
      };
  }
}

const COMPLETED = {
  [SETTING_KEYS.onboardingCompleted]: '1',
  [SETTING_KEYS.defaultCurrency]: XXX,
};

/** Instalación nueva: solo categorías iniciales; se muestra el onboarding (DAT-04). */
export function emptyScenario(today = '2026-12-10'): Scenario {
  return {
    name: 'empty',
    today: asCivilDate(today),
    settings: {},
    snapshot: {
      institutions: [],
      accounts: [],
      categories: seedCategoryRows(),
      merchants: [],
      movements: [],
    },
  };
}

/**
 * F-EJ01 (EJ-01, D-08): Principal 1.000,00 y Ahorros 0,00 en "Banco A", apertura 2026-12-01;
 * ingreso 500,00 (Salario), gasto 120,00 (Comida, "Café Luna") y transferencia 200,00 → Ahorros.
 * Resultado: Principal 1.180,00, Ahorros 200,00, combinado 1.380,00, flujo neto 380,00.
 */
export function scenarioEj01(): Scenario {
  return {
    name: 'ej01',
    today: asCivilDate('2026-12-10'),
    settings: { ...COMPLETED, [SETTING_KEYS.lastAccountId]: IDS.principal },
    snapshot: {
      institutions: [institutionRow(IDS.bancoA, 'Banco A')],
      accounts: [
        accountRow({
          id: IDS.principal,
          name: 'Principal',
          kind: 'bank',
          currency: XXX,
          openingBalanceMinor: 100000,
          openingDate: '2026-12-01',
          institutionId: IDS.bancoA,
        }),
        accountRow({
          id: IDS.ahorros,
          name: 'Ahorros',
          kind: 'bank',
          currency: XXX,
          openingBalanceMinor: 0,
          openingDate: '2026-12-01',
          institutionId: IDS.bancoA,
        }),
      ],
      categories: seedCategoryRows(),
      merchants: [merchantRow(IDS.cafeLuna, 'Café Luna')],
      movements: [
        movementRow({
          id: IDS.income,
          type: 'income',
          amountMinor: 50000,
          accountId: IDS.principal,
          occurredOn: '2026-12-02',
          categoryId: seedCategoryId('Salario'),
        }),
        movementRow({
          id: IDS.expense,
          type: 'expense',
          amountMinor: 12000,
          accountId: IDS.principal,
          occurredOn: '2026-12-03',
          categoryId: seedCategoryId('Comida'),
          merchantId: IDS.cafeLuna,
        }),
        movementRow({
          id: IDS.transfer,
          type: 'transfer',
          amountMinor: 20000,
          accountId: IDS.principal,
          counterAccountId: IDS.ahorros,
          occurredOn: '2026-12-04',
        }),
      ],
    },
  };
}

/**
 * F-TC ampliado: F-EJ01 + "Tarjeta A" (Banco A, deuda inicial 300,00, límite 2.000,00), una compra
 * de 250,00 en la tarjeta (Comida, "Super Norte"), un pago de tarjeta de 550,00 desde Principal y
 * un reembolso enlazado de 20,00 al gasto de "Café Luna" (D-05, D-06).
 * Resultado en diciembre: Gastos 350,00 (brutos 370,00 · reembolsos 20,00), flujo neto 150,00;
 * Principal 650,00, Ahorros 200,00, Tarjeta A 0,00, combinado 850,00.
 */
export function scenarioCardAndRefunds(): Scenario {
  const ej = scenarioEj01();
  return {
    ...ej,
    name: 'card',
    snapshot: {
      ...ej.snapshot,
      accounts: [
        ...ej.snapshot.accounts,
        accountRow({
          id: IDS.tarjetaA,
          name: 'Tarjeta A',
          kind: 'credit_card',
          currency: XXX,
          openingBalanceMinor: -30000,
          openingDate: '2026-12-01',
          institutionId: IDS.bancoA,
          creditLimitMinor: 200000,
        }),
      ],
      merchants: [...ej.snapshot.merchants, merchantRow(IDS.superNorte, 'Super Norte')],
      movements: [
        ...ej.snapshot.movements,
        movementRow({
          id: IDS.cardExpense,
          type: 'expense',
          amountMinor: 25000,
          accountId: IDS.tarjetaA,
          occurredOn: '2026-12-06',
          categoryId: seedCategoryId('Comida'),
          merchantId: IDS.superNorte,
        }),
        movementRow({
          id: IDS.cardPayment,
          type: 'transfer',
          amountMinor: 55000,
          accountId: IDS.principal,
          counterAccountId: IDS.tarjetaA,
          occurredOn: '2026-12-07',
          note: 'Pago de tarjeta',
        }),
        movementRow({
          id: IDS.refund,
          type: 'refund',
          amountMinor: 2000,
          accountId: IDS.principal,
          occurredOn: '2026-12-08',
          categoryId: seedCategoryId('Comida'),
          merchantId: IDS.cafeLuna,
          refundOfId: IDS.expense,
        }),
      ],
    },
  };
}

/** F-MM: F-EJ01 + "Cuenta Y" (efectivo, YYY, 5.000) y un gasto de 1.500 YYY (CA-PAN-01-4). */
export function scenarioMultiCurrency(): Scenario {
  const ej = scenarioEj01();
  return {
    ...ej,
    name: 'multi',
    snapshot: {
      ...ej.snapshot,
      accounts: [
        ...ej.snapshot.accounts,
        accountRow({
          id: IDS.cuentaY,
          name: 'Cuenta Y',
          kind: 'cash',
          currency: YYY,
          openingBalanceMinor: 5000,
          openingDate: '2026-12-01',
        }),
      ],
      movements: [
        ...ej.snapshot.movements,
        movementRow({
          id: IDS.yyyExpense,
          type: 'expense',
          amountMinor: 1500,
          currency: YYY,
          accountId: IDS.cuentaY,
          occurredOn: '2026-12-05',
          categoryId: seedCategoryId('Supermercado'),
        }),
      ],
    },
  };
}

export const SCENARIOS = {
  empty: emptyScenario,
  ej01: scenarioEj01,
  card: scenarioCardAndRefunds,
  multi: scenarioMultiCurrency,
} as const;

export type ScenarioName = keyof typeof SCENARIOS;
