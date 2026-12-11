/**
 * Generador determinista de datos (ARCHITECTURE §3.3, B-11): misma semilla → mismos datos.
 * Produce cuentas en una o dos monedas, los 4 tipos de movimiento, reembolsos enlazados que nunca
 * superan lo pendiente (D-06), transferencias de la misma moneda (D-04) y una cuenta archivada.
 */
import {
  addMonths,
  asCivilDate,
  asUtcTimestamp,
  asYearMonth,
  daysInMonth,
  SEED_CATEGORIES,
  type AccountId,
  type CategoryId,
  type CurrencyCode,
  type InstitutionId,
  type MerchantId,
  type Movement,
  type MovementId,
  type StoreSnapshot,
} from '@/domain';
import { seededRandom, uuidFrom } from './runtime';
import {
  accountRow,
  institutionRow,
  merchantRow,
  movementRow,
  seedCategoryRows,
  XXX,
  YYY,
} from './scenarios';

export interface GenerateOptions {
  readonly seed?: number;
  /** Último mes con datos ('YYYY-MM'). */
  readonly endMonth?: string;
  readonly months?: number;
  readonly movementsPerMonth?: number;
  /** Añade una cuenta en YYY. */
  readonly multiCurrency?: boolean;
}

const MERCHANT_NAMES = [
  'Café Luna',
  'Super Norte',
  'Farmacia Sol',
  'Kiosco Mar',
  'Panadería Sol',
  'Librería Centro',
  'Gasolinera Ruta',
  'Cine Estrella',
];

export function generateDataset(options: GenerateOptions = {}): StoreSnapshot {
  const rand = seededRandom(options.seed ?? 1);
  const id = (): string => uuidFrom(rand);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
  const months = Math.max(1, options.months ?? 12);
  const end = asYearMonth(options.endMonth ?? '2026-12');
  const start = addMonths(end, -(months - 1));
  const opening = `${start}-01`;

  const bank = institutionRow(id() as InstitutionId, 'Banco Demo');
  const accounts = [
    accountRow({
      id: id() as AccountId,
      name: 'Nómina',
      kind: 'bank',
      currency: XXX,
      openingBalanceMinor: 250000,
      openingDate: opening,
      institutionId: bank.id,
    }),
    accountRow({
      id: id() as AccountId,
      name: 'Efectivo',
      kind: 'cash',
      currency: XXX,
      openingBalanceMinor: 5000,
      openingDate: opening,
    }),
    accountRow({
      id: id() as AccountId,
      name: 'Tarjeta Demo',
      kind: 'credit_card',
      currency: XXX,
      openingBalanceMinor: 0,
      openingDate: opening,
      institutionId: bank.id,
      creditLimitMinor: 300000,
    }),
    accountRow({
      id: id() as AccountId,
      name: 'Ahorro antiguo',
      kind: 'bank',
      currency: XXX,
      openingBalanceMinor: 10000,
      openingDate: opening,
      institutionId: bank.id,
      archivedAt: asUtcTimestamp(`${opening}T00:00:00.000Z`),
    }),
  ];
  if (options.multiCurrency === true) {
    accounts.push(
      accountRow({
        id: id() as AccountId,
        name: 'Caja YYY',
        kind: 'cash',
        currency: YYY,
        openingBalanceMinor: 20000,
        openingDate: opening,
      }),
    );
  }
  const merchants = MERCHANT_NAMES.map((n) => merchantRow(id() as MerchantId, n));
  const expenseCats = SEED_CATEGORIES.filter((c) => c.kind === 'expense').map((c) => c.id);
  const incomeCats = SEED_CATEGORIES.filter((c) => c.kind === 'income').map((c) => c.id);
  const active = accounts.filter((a) => a.archivedAt === null);
  const [payroll, cash, card] = accounts as [
    (typeof accounts)[0],
    (typeof accounts)[0],
    (typeof accounts)[0],
  ];

  const movements: Movement[] = [];
  const expenses: { id: MovementId; remaining: number; categoryId: CategoryId; on: string }[] = [];
  let seq = 0;
  const createdAt = (on: string): string => {
    seq += 1;
    const s = String(seq % 60).padStart(2, '0');
    const m = String(Math.floor(seq / 60) % 60).padStart(2, '0');
    return `${on}T10:${m}:${s}.000Z`;
  };

  for (let i = 0; i < months; i++) {
    const ym = addMonths(start, i);
    const [y, mo] = ym.split('-').map(Number) as [number, number];
    const dim = daysInMonth(y, mo);
    const day = (d: number): string => asCivilDate(`${ym}-${String(d).padStart(2, '0')}`);
    // Nómina mensual.
    movements.push(
      movementRow({
        id: id() as MovementId,
        type: 'income',
        amountMinor: 180000 + Math.floor(rand() * 20000),
        accountId: payroll.id,
        occurredOn: day(1),
        categoryId: incomeCats[0] ?? null,
        createdAt: createdAt(day(1)),
      }),
    );
    const n = options.movementsPerMonth ?? 30;
    for (let k = 0; k < n; k++) {
      const on = day(1 + Math.floor(rand() * dim));
      const r = rand();
      const currency: CurrencyCode = XXX;
      if (r < 0.75) {
        const account = pick([payroll, cash, card]);
        const categoryId = pick(expenseCats);
        const mid = id() as MovementId;
        const amountMinor = 500 + Math.floor(rand() * 15000);
        movements.push(
          movementRow({
            id: mid,
            type: 'expense',
            amountMinor,
            currency,
            accountId: account.id,
            occurredOn: on,
            categoryId,
            merchantId: rand() < 0.8 ? pick(merchants).id : null,
            createdAt: createdAt(on),
          }),
        );
        expenses.push({ id: mid, remaining: amountMinor, categoryId, on });
      } else if (r < 0.85) {
        movements.push(
          movementRow({
            id: id() as MovementId,
            type: 'income',
            amountMinor: 1000 + Math.floor(rand() * 30000),
            accountId: pick([payroll, cash]).id,
            occurredOn: on,
            categoryId: rand() < 0.7 ? pick(incomeCats) : null,
            createdAt: createdAt(on),
          }),
        );
      } else if (r < 0.95) {
        const from = pick(active.filter((a) => a.currency === XXX));
        const to = pick(active.filter((a) => a.currency === XXX && a.id !== from.id));
        movements.push(
          movementRow({
            id: id() as MovementId,
            type: 'transfer',
            amountMinor: 1000 + Math.floor(rand() * 40000),
            accountId: from.id,
            counterAccountId: to.id,
            occurredOn: on,
            createdAt: createdAt(on),
          }),
        );
      } else {
        const target = expenses.find((e) => e.remaining > 1 && e.on <= on);
        if (target === undefined) continue;
        const amountMinor = Math.max(1, Math.floor(target.remaining * rand() * 0.5));
        target.remaining -= amountMinor;
        movements.push(
          movementRow({
            id: id() as MovementId,
            type: 'refund',
            amountMinor,
            accountId: payroll.id,
            occurredOn: on,
            categoryId: target.categoryId,
            refundOfId: target.id,
            createdAt: createdAt(on),
          }),
        );
      }
    }
  }
  const yyy = accounts.find((a) => a.currency === YYY);
  if (yyy !== undefined) {
    movements.push(
      movementRow({
        id: id() as MovementId,
        type: 'expense',
        amountMinor: 1500,
        currency: YYY,
        accountId: yyy.id,
        occurredOn: `${end}-05`,
        categoryId: expenseCats[1] ?? (expenseCats[0] as CategoryId),
        createdAt: createdAt(`${end}-05`),
      }),
    );
  }

  return {
    institutions: [bank],
    accounts,
    categories: seedCategoryRows(),
    merchants,
    movements,
  };
}
