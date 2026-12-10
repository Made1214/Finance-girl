import { addMinor, isValidMovementAmount, type CurrencyCode } from '../money/money';
import type { DomainContext } from '../model/context';
import { isCivilDate } from '../model/dates';
import type { MovementDraft } from '../model/draft';
import { textLength } from '../model/names';
import type { Account, CivilDate, Movement, MovementId } from '../model/types';

export const NOTE_MAX_LENGTH = 500;

export interface ValidationContext extends DomainContext {
  /** O un acceso equivalente a los reembolsos de un gasto. Los tombstones se ignoran (D-21). */
  readonly movements: readonly Movement[];
  readonly today: CivilDate;
  /** Movimiento previo en una edición. */
  readonly editing: Movement | null;
  /** La UI confirmó que se volvió a capturar el monto. */
  readonly amountReentered: boolean;
  /** El usuario aceptó desenlazar reembolsos. */
  readonly confirmUnlinkRefunds: boolean;
}

/**
 * Códigos de §5.6. Extensiones (anotadas como desviación): NOTE_EMPTY, CATEGORY_NOT_FOUND y
 * MERCHANT_NOT_FOUND, para casos que la lista publicada no cubre (la BD los rechaza igual).
 */
export type ValidationCode =
  | 'AMOUNT_OUT_OF_RANGE'
  | 'INVALID_DATE'
  | 'NOTE_TOO_LONG'
  | 'NOTE_EMPTY'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_ARCHIVED'
  | 'COUNTER_ACCOUNT_REQUIRED'
  | 'COUNTER_ACCOUNT_NOT_ALLOWED'
  | 'SAME_ACCOUNT'
  | 'CURRENCY_MISMATCH'
  | 'CATEGORY_REQUIRED'
  | 'CATEGORY_NOT_ALLOWED'
  | 'CATEGORY_NOT_FOUND'
  | 'CATEGORY_KIND_MISMATCH'
  | 'CATEGORY_ARCHIVED'
  | 'MERCHANT_NOT_ALLOWED'
  | 'MERCHANT_NOT_FOUND'
  | 'REFUND_LINK_NOT_ALLOWED'
  | 'REFUND_TARGET_INVALID'
  | 'REFUND_BEFORE_ORIGINAL'
  | 'REFUND_EXCEEDS_REMAINING'
  | 'EXPENSE_BELOW_REFUNDED'
  | 'EXPENSE_AFTER_REFUND'
  | 'EXPENSE_HAS_REFUNDS'
  | 'AMOUNT_REQUIRED_ON_CURRENCY_CHANGE';

/** No bloquean (R-05, R-06). */
export type WarningCode = 'FUTURE_DATE' | 'BEFORE_OPENING_DATE';

export interface ValidationIssue {
  readonly code: ValidationCode;
  readonly field: keyof MovementDraft | null;
}

export type ValidationResult =
  | {
      readonly ok: true;
      readonly currency: CurrencyCode;
      readonly warnings: readonly WarningCode[];
    }
  | {
      readonly ok: false;
      readonly errors: readonly ValidationIssue[];
      readonly warnings: readonly WarningCode[];
    };

/** Reembolsos vivos enlazados a un gasto, excluyendo opcionalmente uno (el que se edita). */
export function linkedRefunds(
  movements: readonly Movement[],
  expenseId: MovementId,
  excludeId: MovementId | null = null,
): readonly Movement[] {
  return movements.filter(
    (m) =>
      m.deletedAt === null &&
      m.type === 'refund' &&
      m.refundOfId === expenseId &&
      m.id !== excludeId,
  );
}

/** Lo que aún se puede reembolsar de un gasto (D-06, INV-07); `excludeId` = reembolso en edición. */
export function refundableRemaining(
  expense: Movement,
  movements: readonly Movement[],
  excludeId: MovementId | null = null,
): number {
  const refunded = linkedRefunds(movements, expense.id, excludeId).reduce(
    (acc, r) => addMinor(acc, r.amountMinor),
    0,
  );
  return expense.amountMinor - refunded;
}

/** Devuelve TODOS los errores, no solo el primero (§5.6, §6.6). */
export function validateMovement(draft: MovementDraft, ctx: ValidationContext): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: WarningCode[] = [];
  const err = (code: ValidationCode, field: keyof MovementDraft | null): void => {
    errors.push({ code, field });
  };
  const editing = ctx.editing;
  const liveAccount = (id: Movement['accountId']): Account | undefined => {
    const a = ctx.accountsById.get(id);
    return a !== undefined && a.deletedAt === null ? a : undefined;
  };

  // Monto (INV-01).
  if (!isValidMovementAmount(draft.amountMinor)) err('AMOUNT_OUT_OF_RANGE', 'amountMinor');

  // Fecha (D-10) y avisos R-05/R-06.
  const dateOk = isCivilDate(draft.occurredOn);
  if (!dateOk) err('INVALID_DATE', 'occurredOn');
  else if (draft.occurredOn > ctx.today) warnings.push('FUTURE_DATE');

  // Nota (1..500 o null).
  if (draft.note !== null) {
    const len = textLength(draft.note);
    if (len === 0) err('NOTE_EMPTY', 'note');
    else if (len > NOTE_MAX_LENGTH) err('NOTE_TOO_LONG', 'note');
  }

  // Cuenta de origen.
  const account = liveAccount(draft.accountId);
  if (account === undefined) err('ACCOUNT_NOT_FOUND', 'accountId');
  else if (
    account.archivedAt !== null &&
    !(editing !== null && editing.accountId === draft.accountId)
  ) {
    // D-09: en una edición se permite si esa cuenta no cambia.
    err('ACCOUNT_ARCHIVED', 'accountId');
  }
  const currency = account?.currency ?? null;

  // Transferencia / cuenta destino.
  let counter: Account | undefined;
  if (draft.type === 'transfer') {
    if (draft.counterAccountId === null) err('COUNTER_ACCOUNT_REQUIRED', 'counterAccountId');
    else if (draft.counterAccountId === draft.accountId) err('SAME_ACCOUNT', 'counterAccountId');
    else {
      counter = liveAccount(draft.counterAccountId);
      if (counter === undefined) err('ACCOUNT_NOT_FOUND', 'counterAccountId');
      else {
        if (
          counter.archivedAt !== null &&
          !(editing !== null && editing.counterAccountId === draft.counterAccountId)
        ) {
          err('ACCOUNT_ARCHIVED', 'counterAccountId');
        }
        if (currency !== null && counter.currency !== currency)
          err('CURRENCY_MISMATCH', 'counterAccountId');
      }
    }
    if (draft.categoryId !== null) err('CATEGORY_NOT_ALLOWED', 'categoryId');
    if (draft.merchantId !== null) err('MERCHANT_NOT_ALLOWED', 'merchantId');
  } else if (draft.counterAccountId !== null) {
    err('COUNTER_ACCOUNT_NOT_ALLOWED', 'counterAccountId');
  }

  // R-06: aviso si la fecha es anterior a la apertura de origen o destino (INV-08).
  if (
    dateOk &&
    [account, counter].some((a) => a !== undefined && draft.occurredOn < a.openingDate)
  ) {
    warnings.push('BEFORE_OPENING_DATE');
  }

  // Categoría (D-13, INV-04, R-02).
  if (draft.type !== 'transfer') {
    const requiredKind = draft.type === 'income' ? 'income' : 'expense';
    if (draft.categoryId === null) {
      if (draft.type !== 'income') err('CATEGORY_REQUIRED', 'categoryId');
    } else {
      const category = ctx.categoriesById.get(draft.categoryId);
      if (category === undefined || category.deletedAt !== null)
        err('CATEGORY_NOT_FOUND', 'categoryId');
      else {
        if (category.kind !== requiredKind) err('CATEGORY_KIND_MISMATCH', 'categoryId');
        // Solo aplica a una categoría nueva o cambiada (§5.6, EJ-13).
        if (
          category.archivedAt !== null &&
          !(editing !== null && editing.categoryId === draft.categoryId)
        ) {
          err('CATEGORY_ARCHIVED', 'categoryId');
        }
      }
    }
  }

  // Comercio (INV-05).
  if (draft.type === 'income' && draft.merchantId !== null)
    err('MERCHANT_NOT_ALLOWED', 'merchantId');
  if ((draft.type === 'expense' || draft.type === 'refund') && draft.merchantId !== null) {
    const merchant = ctx.merchantsById.get(draft.merchantId);
    if (merchant === undefined || merchant.deletedAt !== null)
      err('MERCHANT_NOT_FOUND', 'merchantId');
  }

  // Reembolso enlazado (D-06, INV-06, INV-07, R-03).
  if (draft.refundOfId !== null) {
    if (draft.type !== 'refund') err('REFUND_LINK_NOT_ALLOWED', 'refundOfId');
    else {
      const target = ctx.movements.find((m) => m.id === draft.refundOfId && m.deletedAt === null);
      const selfLink = editing !== null && draft.refundOfId === editing.id;
      if (
        target === undefined ||
        selfLink ||
        target.type !== 'expense' ||
        (currency !== null && target.currency !== currency)
      ) {
        err('REFUND_TARGET_INVALID', 'refundOfId');
      } else {
        if (dateOk && draft.occurredOn < target.occurredOn)
          err('REFUND_BEFORE_ORIGINAL', 'occurredOn');
        const remaining = refundableRemaining(target, ctx.movements, editing?.id ?? null);
        if (isValidMovementAmount(draft.amountMinor) && draft.amountMinor > remaining) {
          err('REFUND_EXCEEDS_REMAINING', 'amountMinor');
        }
      }
    }
  }

  if (editing !== null) {
    // Cuenta con otra moneda: el entero cambia de significado (§6.6, EJ-20).
    const currencyChanged = currency !== null && currency !== editing.currency;
    if (currencyChanged && !ctx.amountReentered)
      err('AMOUNT_REQUIRED_ON_CURRENCY_CHANGE', 'amountMinor');

    // Gasto con reembolsos enlazados (§6.6).
    if (editing.type === 'expense') {
      const refunds = linkedRefunds(ctx.movements, editing.id);
      if (refunds.length > 0) {
        if (draft.type !== 'expense' || currencyChanged) {
          if (!ctx.confirmUnlinkRefunds)
            err('EXPENSE_HAS_REFUNDS', draft.type !== 'expense' ? 'type' : 'accountId');
        } else {
          const refunded = refunds.reduce((acc, r) => addMinor(acc, r.amountMinor), 0);
          if (isValidMovementAmount(draft.amountMinor) && draft.amountMinor < refunded) {
            err('EXPENSE_BELOW_REFUNDED', 'amountMinor');
          }
          if (dateOk && refunds.some((r) => draft.occurredOn > r.occurredOn))
            err('EXPENSE_AFTER_REFUND', 'occurredOn');
        }
      }
    }
  }

  if (errors.length > 0 || currency === null) {
    return { ok: false, errors, warnings };
  }
  return { ok: true, currency, warnings };
}
