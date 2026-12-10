import { CURRENCIES, isSelectableCurrency, type CurrencyTable } from '../money/currencies';
import {
  isValidMovementAmount,
  isValidOpeningBalance,
  type CurrencyCode,
  type MinorUnits,
  type Money,
} from '../money/money';
import { isCivilDate } from '../model/dates';
import { textLength } from '../model/names';
import type { Account, AccountKind, CivilDate, InstitutionId, Movement } from '../model/types';
import { balanceOf } from '../calc/balance';

export type ArchiveWarning = 'NONZERO_BALANCE';

/**
 * Archivar (D-09, §6.4): no bloquea; avisa NONZERO_BALANCE si el saldo a `today` ≠ 0.
 * La marca `archivedAt` la pone el caso de uso con el reloj inyectado.
 */
export function archiveAccount(
  account: Account,
  movements: readonly Movement[],
  today: CivilDate,
): { readonly warnings: readonly ArchiveWarning[]; readonly balance: Money } {
  const balance = balanceOf(account, movements, today);
  return { warnings: balance.amountMinor !== 0 ? ['NONZERO_BALANCE'] : [], balance };
}

/** Movimientos vivos donde la cuenta es origen o destino. */
export function accountHasMovements(
  accountId: Account['id'],
  movements: readonly Movement[],
): boolean {
  return movements.some(
    (m) => m.deletedAt === null && (m.accountId === accountId || m.counterAccountId === accountId),
  );
}

/** INV-10, D-09: no se elimina una cuenta con movimientos (como origen o destino). */
export function canDeleteAccount(
  account: Account,
  movements: readonly Movement[],
): { readonly ok: true } | { readonly ok: false; readonly error: 'ACCOUNT_HAS_MOVEMENTS' } {
  return accountHasMovements(account.id, movements)
    ? { ok: false, error: 'ACCOUNT_HAS_MOVEMENTS' }
    : { ok: true };
}

export interface AccountDraft {
  readonly name: string;
  readonly kind: AccountKind;
  readonly currency: CurrencyCode;
  readonly openingBalanceMinor: MinorUnits;
  readonly openingDate: CivilDate;
  readonly institutionId: InstitutionId | null;
  readonly creditLimitMinor: MinorUnits | null;
}

export type AccountValidationCode =
  | 'NAME_EMPTY'
  | 'NAME_TOO_LONG'
  | 'CURRENCY_NOT_SELECTABLE'
  | 'CURRENCY_LOCKED'
  | 'OPENING_BALANCE_OUT_OF_RANGE'
  | 'INVALID_DATE'
  | 'INSTITUTION_NOT_ALLOWED'
  | 'CREDIT_LIMIT_NOT_ALLOWED'
  | 'CREDIT_LIMIT_OUT_OF_RANGE';

export const ACCOUNT_NAME_MAX_LENGTH = 60;

/**
 * Reglas de cuenta (D-02, D-14, D-15, INV-09, INV-11). Aviso BEFORE_OPENING_DATE si la apertura
 * queda después de algún movimiento de la cuenta (§6.6, R-06).
 */
export function validateAccount(
  draft: AccountDraft,
  ctx: {
    readonly movements: readonly Movement[];
    readonly editing: Account | null;
    readonly table?: CurrencyTable;
  },
): {
  readonly errors: readonly AccountValidationCode[];
  readonly warnings: readonly 'BEFORE_OPENING_DATE'[];
} {
  const errors: AccountValidationCode[] = [];
  const len = textLength(draft.name);
  if (len === 0 || draft.name.trim().length === 0) errors.push('NAME_EMPTY');
  else if (len > ACCOUNT_NAME_MAX_LENGTH) errors.push('NAME_TOO_LONG');
  if (!isSelectableCurrency(draft.currency, ctx.table ?? CURRENCIES))
    errors.push('CURRENCY_NOT_SELECTABLE');
  const editing = ctx.editing;
  if (
    editing !== null &&
    editing.currency !== draft.currency &&
    accountHasMovements(editing.id, ctx.movements)
  ) {
    errors.push('CURRENCY_LOCKED');
  }
  if (!isValidOpeningBalance(draft.openingBalanceMinor))
    errors.push('OPENING_BALANCE_OUT_OF_RANGE');
  const dateOk = isCivilDate(draft.openingDate);
  if (!dateOk) errors.push('INVALID_DATE');
  if (draft.kind === 'cash' && draft.institutionId !== null) errors.push('INSTITUTION_NOT_ALLOWED');
  if (draft.kind !== 'credit_card' && draft.creditLimitMinor !== null)
    errors.push('CREDIT_LIMIT_NOT_ALLOWED');
  if (
    draft.kind === 'credit_card' &&
    draft.creditLimitMinor !== null &&
    !isValidMovementAmount(draft.creditLimitMinor)
  ) {
    errors.push('CREDIT_LIMIT_OUT_OF_RANGE');
  }
  const before =
    dateOk &&
    editing !== null &&
    ctx.movements.some(
      (m) =>
        m.deletedAt === null &&
        (m.accountId === editing.id || m.counterAccountId === editing.id) &&
        m.occurredOn < draft.openingDate,
    );
  return { errors, warnings: before ? ['BEFORE_OPENING_DATE'] : [] };
}
