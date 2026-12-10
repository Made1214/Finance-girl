import type { CurrencyCode, MinorUnits } from '../money/money';

/** Tipo marcado (branded) para que un string cualquiera no pase por un ID o una fecha. */
export type Brand<T, B extends string> = T & { readonly __brand: B };

/** 'YYYY-MM-DD', fecha válida del calendario gregoriano (D-10). */
export type CivilDate = Brand<string, 'CivilDate'>;
/** 'YYYY-MM' */
export type YearMonth = Brand<string, 'YearMonth'>;
/** 'YYYY-MM-DDTHH:mm:ss.sssZ' (Date#toISOString). */
export type UtcTimestamp = Brand<string, 'UtcTimestamp'>;

/** UUID v4 en minúsculas (§3.1). */
export type InstitutionId = Brand<string, 'InstitutionId'>;
export type AccountId = Brand<string, 'AccountId'>;
export type CategoryId = Brand<string, 'CategoryId'>;
export type MerchantId = Brand<string, 'MerchantId'>;
export type MovementId = Brand<string, 'MovementId'>;
/** UUID del dispositivo; desempate de LWW (§12.1). */
export type DeviceId = Brand<string, 'DeviceId'>;

export interface Audited {
  readonly createdAt: UtcTimestamp;
  readonly updatedAt: UtcTimestamp;
}

/**
 * Toda entidad sincronizable lleva tombstone (D-21, C-03, §12.1): borrar marca `deletedAt`.
 * Ningún cálculo cuenta una fila con `deletedAt ≠ null`.
 */
export interface Syncable extends Audited {
  readonly deletedAt: UtcTimestamp | null;
}

export interface Institution extends Syncable {
  readonly id: InstitutionId;
  /** 1..60, limpio (cleanName). */
  readonly name: string;
  /** normalizeName(name); único. */
  readonly normalizedName: string;
}

export type AccountKind = 'cash' | 'bank' | 'credit_card';
export interface Account extends Syncable {
  readonly id: AccountId;
  /** 1..60 */
  readonly name: string;
  readonly kind: AccountKind;
  /** Inmutable si la cuenta tiene movimientos (D-15). */
  readonly currency: CurrencyCode;
  /** |x| ≤ 999_999_999_999; en credit_card, negativo = deuda (D-05). */
  readonly openingBalanceMinor: MinorUnits;
  /** El saldo inicial cuenta desde este día, inclusive (R-06). */
  readonly openingDate: CivilDate;
  /** Siempre null si kind = 'cash' (D-14). */
  readonly institutionId: InstitutionId | null;
  /** Solo credit_card; informativo (D-05). */
  readonly creditLimitMinor: MinorUnits | null;
  /** D-09 */
  readonly archivedAt: UtcTimestamp | null;
}

export type CategoryKind = 'expense' | 'income';
export interface Category extends Syncable {
  readonly id: CategoryId;
  readonly kind: CategoryKind;
  /** 1..40 */
  readonly name: string;
  /** Único por kind. */
  readonly normalizedName: string;
  /** Entero, orden en los selectores. */
  readonly sortOrder: number;
  readonly archivedAt: UtcTimestamp | null;
}

export interface Merchant extends Syncable {
  readonly id: MerchantId;
  /** 1..60, forma visible. */
  readonly name: string;
  /** Único. */
  readonly normalizedName: string;
}

export type MovementType = 'income' | 'expense' | 'refund' | 'transfer';
export const MOVEMENT_TYPES: readonly MovementType[] = ['income', 'expense', 'refund', 'transfer'];

export interface MovementBase extends Syncable {
  readonly id: MovementId;
  /** 1..999_999_999_999, siempre positivo (D-04). */
  readonly amountMinor: MinorUnits;
  /** Copia de la moneda de accountId (y de counterAccountId) (C-08). */
  readonly currency: CurrencyCode;
  /** transfer: cuenta ORIGEN. */
  readonly accountId: AccountId;
  /** D-10 */
  readonly occurredOn: CivilDate;
  /** 1..500 o null. */
  readonly note: string | null;
}

export type IncomeMovement = MovementBase & {
  readonly type: 'income';
  readonly categoryId: CategoryId | null;
  readonly merchantId: null;
  readonly counterAccountId: null;
  readonly refundOfId: null;
};
export type ExpenseMovement = MovementBase & {
  readonly type: 'expense';
  readonly categoryId: CategoryId;
  readonly merchantId: MerchantId | null;
  readonly counterAccountId: null;
  readonly refundOfId: null;
};
export type RefundMovement = MovementBase & {
  readonly type: 'refund';
  readonly categoryId: CategoryId;
  readonly merchantId: MerchantId | null;
  readonly counterAccountId: null;
  readonly refundOfId: MovementId | null;
};
export type TransferMovement = MovementBase & {
  readonly type: 'transfer';
  readonly categoryId: null;
  readonly merchantId: null;
  readonly counterAccountId: AccountId;
  readonly refundOfId: null;
};
export type Movement = IncomeMovement | ExpenseMovement | RefundMovement | TransferMovement;

/** Entidades del dominio (§3.2). */
export type Entity = Institution | Account | Category | Merchant | Movement;

/** Fila viva: no marcada como borrada (D-21). */
export function isLive<T extends Syncable>(row: T): boolean {
  return row.deletedAt === null;
}
