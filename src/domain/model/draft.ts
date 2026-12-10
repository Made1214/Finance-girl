import type { MinorUnits } from '../money/money';
import type {
  AccountId,
  CategoryId,
  CivilDate,
  MerchantId,
  MovementId,
  MovementType,
} from './types';

/** Lo que captura el formulario de movimiento (§5.6). */
export interface MovementDraft {
  readonly type: MovementType;
  readonly amountMinor: MinorUnits;
  readonly accountId: AccountId;
  readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly merchantId: MerchantId | null;
  readonly refundOfId: MovementId | null;
  readonly occurredOn: CivilDate;
  readonly note: string | null;
}

/** Nota limpia: trim; una cadena vacía pasa a null (la BD exige 1..500). */
export function cleanNote(note: string | null): string | null {
  if (note === null) return null;
  const t = note.trim();
  return t.length === 0 ? null : t;
}

/** Borrador a partir de un movimiento existente (edición). */
export function draftOf(m: {
  readonly type: MovementType;
  readonly amountMinor: MinorUnits;
  readonly accountId: AccountId;
  readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly merchantId: MerchantId | null;
  readonly refundOfId: MovementId | null;
  readonly occurredOn: CivilDate;
  readonly note: string | null;
}): MovementDraft {
  return {
    type: m.type,
    amountMinor: m.amountMinor,
    accountId: m.accountId,
    counterAccountId: m.counterAccountId,
    categoryId: m.categoryId,
    merchantId: m.merchantId,
    refundOfId: m.refundOfId,
    occurredOn: m.occurredOn,
    note: m.note,
  };
}
