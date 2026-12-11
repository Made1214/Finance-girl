import { InvalidArgument, type SyncEntity } from '@/domain';

/**
 * La fila pedida no existe (o está marcada como borrada cuando se exige viva). Extiende
 * InvalidArgument, igual que los repositorios en memoria de src/fixtures, para que la UI trate
 * ambos adaptadores igual.
 */
export class NotFound extends InvalidArgument {
  constructor(
    readonly entity: SyncEntity,
    readonly id: string,
  ) {
    super(`${entity} not found: ${id}`);
  }
}

/** D-09, INV-10: una cuenta con movimientos vivos no se elimina (se archiva). */
export class AccountHasMovements extends InvalidArgument {
  readonly reason = 'ACCOUNT_HAS_MOVEMENTS';
  constructor(readonly accountId: string) {
    super(`Account ${accountId} has movements`);
  }
}

/** Código de RAISE(ABORT, …) de un trigger de defensa (§4), si el error viene de uno. */
export type TriggerCode =
  | 'CURRENCY_MISMATCH'
  | 'CURRENCY_LOCKED'
  | 'ACCOUNT_HAS_MOVEMENTS'
  | 'CATEGORY_KIND_MISMATCH'
  | 'REFUND_INVALID'
  | 'EXPENSE_HAS_REFUNDS';

const TRIGGER_CODES: readonly TriggerCode[] = [
  'CURRENCY_MISMATCH',
  'CURRENCY_LOCKED',
  'ACCOUNT_HAS_MOVEMENTS',
  'CATEGORY_KIND_MISMATCH',
  'REFUND_INVALID',
  'EXPENSE_HAS_REFUNDS',
];

export function triggerCodeOf(e: unknown): TriggerCode | null {
  const message = e instanceof Error ? e.message : String(e);
  return TRIGGER_CODES.find((c) => message.includes(c)) ?? null;
}
