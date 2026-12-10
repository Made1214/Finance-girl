import { InvalidArgument } from '../errors';
import type { CurrencyCode } from '../money/money';
import {
  linkedRefunds,
  validateMovement,
  type ValidationContext,
  type ValidationIssue,
  type WarningCode,
} from '../validation/movement';
import { cleanNote, type MovementDraft } from './draft';
import { nextVersionTimestamp } from './dates';
import { isUuidV4 } from './ids';
import type { Clock, IdGenerator } from './runtime';
import type { Movement, MovementId, Syncable, UtcTimestamp } from './types';

export interface MovementMeta {
  readonly id: MovementId;
  readonly createdAt: UtcTimestamp;
  readonly updatedAt: UtcTimestamp;
  readonly deletedAt: UtcTimestamp | null;
}

/**
 * Construye la unión discriminada desde un borrador ya validado. Los campos que no aplican al
 * tipo deben llegar en null (la UI los limpia, §6.6); si no, lanza InvalidArgument.
 */
export function buildMovement(
  draft: MovementDraft,
  currency: CurrencyCode,
  meta: MovementMeta,
): Movement {
  const base = {
    ...meta,
    amountMinor: draft.amountMinor,
    currency,
    accountId: draft.accountId,
    occurredOn: draft.occurredOn,
    note: draft.note,
  };
  const bad = (what: string): never => {
    throw new InvalidArgument(`${draft.type}: ${what}`);
  };
  switch (draft.type) {
    case 'income':
      if (draft.merchantId !== null || draft.counterAccountId !== null || draft.refundOfId !== null)
        bad('extra fields');
      return {
        ...base,
        type: 'income',
        categoryId: draft.categoryId,
        merchantId: null,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'expense':
      if (draft.categoryId === null) return bad('category required');
      if (draft.counterAccountId !== null || draft.refundOfId !== null) bad('extra fields');
      return {
        ...base,
        type: 'expense',
        categoryId: draft.categoryId,
        merchantId: draft.merchantId,
        counterAccountId: null,
        refundOfId: null,
      };
    case 'refund':
      if (draft.categoryId === null) return bad('category required');
      if (draft.counterAccountId !== null) bad('extra fields');
      return {
        ...base,
        type: 'refund',
        categoryId: draft.categoryId,
        merchantId: draft.merchantId,
        counterAccountId: null,
        refundOfId: draft.refundOfId,
      };
    case 'transfer':
      if (draft.counterAccountId === null) return bad('counter account required');
      if (draft.categoryId !== null || draft.merchantId !== null || draft.refundOfId !== null)
        bad('extra fields');
      return {
        ...base,
        type: 'transfer',
        categoryId: null,
        merchantId: null,
        counterAccountId: draft.counterAccountId,
        refundOfId: null,
      };
  }
}

export interface CommandDeps {
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export type CommandResult<T> =
  | ({ readonly ok: true; readonly warnings: readonly WarningCode[] } & T)
  | {
      readonly ok: false;
      readonly errors: readonly ValidationIssue[];
      readonly warnings: readonly WarningCode[];
    };

function newId(ids: IdGenerator): MovementId {
  const id = ids.uuid();
  if (!isUuidV4(id)) throw new InvalidArgument(`IdGenerator returned an invalid UUID v4: ${id}`);
  return id as MovementId;
}

/** Alta: limpia la nota, valida (§5.6) y construye con ID y marcas de tiempo inyectados. */
export function createMovement(
  draft: MovementDraft,
  ctx: Omit<ValidationContext, 'editing'>,
  deps: CommandDeps,
): CommandResult<{ readonly movement: Movement }> {
  const d = { ...draft, note: cleanNote(draft.note) };
  const v = validateMovement(d, { ...ctx, editing: null });
  if (!v.ok) return v;
  const now = deps.clock.now();
  return {
    ok: true,
    warnings: v.warnings,
    movement: buildMovement(d, v.currency, {
      id: newId(deps.ids),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }),
  };
}

/**
 * Edición (§6.6): valida el estado resultante completo y conserva id y createdAt. Si un gasto con
 * reembolsos cambia de tipo o de moneda y el usuario lo confirmó, devuelve los reembolsos desenlazados.
 */
export function editMovement(
  existing: Movement,
  draft: MovementDraft,
  ctx: Omit<ValidationContext, 'editing'>,
  deps: Pick<CommandDeps, 'clock'>,
): CommandResult<{ readonly movement: Movement; readonly unlinkedRefunds: readonly Movement[] }> {
  const d = { ...draft, note: cleanNote(draft.note) };
  const v = validateMovement(d, { ...ctx, editing: existing });
  if (!v.ok) return v;
  const now = deps.clock.now();
  const updatedAt = nextVersionTimestamp(existing.updatedAt, now);
  const movement = buildMovement(d, v.currency, {
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt,
    deletedAt: null,
  });
  const unlink =
    existing.type === 'expense' &&
    (movement.type !== 'expense' || movement.currency !== existing.currency);
  const unlinkedRefunds = unlink
    ? linkedRefunds(ctx.movements, existing.id).map((r) => unlinkRefund(r, now))
    : [];
  return { ok: true, warnings: v.warnings, movement, unlinkedRefunds };
}

function unlinkRefund(r: Movement, now: UtcTimestamp): Movement {
  if (r.type !== 'refund') return r;
  return { ...r, refundOfId: null, updatedAt: nextVersionTimestamp(r.updatedAt, now) };
}

/** Marca de borrado (C-03, D-21): `deletedAt` = ahora; `updatedAt` = nueva versión (nextVersionTimestamp). */
export function tombstone<T extends Syncable>(row: T, now: UtcTimestamp): T {
  return { ...row, deletedAt: now, updatedAt: nextVersionTimestamp(row.updatedAt, now) };
}

/** Datos para "Deshacer" un borrado (D-12, R-01). */
export interface DeletedMovementSnapshot {
  readonly movement: Movement;
  /** Reembolsos que estaban enlazados y se desenlazaron (§6.7). */
  readonly unlinkedRefundIds: readonly MovementId[];
}

/**
 * Borrado (§6.7, §12.1): tombstone del movimiento y, si es un gasto, desenlace de sus reembolsos
 * vivos en la misma transacción. Devuelve las filas cambiadas y la instantánea para deshacer.
 */
export function deleteMovement(
  target: Movement,
  movements: readonly Movement[],
  now: UtcTimestamp,
): { readonly changes: readonly Movement[]; readonly snapshot: DeletedMovementSnapshot } {
  const refunds = target.type === 'expense' ? linkedRefunds(movements, target.id) : [];
  return {
    changes: [tombstone(target, now), ...refunds.map((r) => unlinkRefund(r, now))],
    snapshot: { movement: target, unlinkedRefundIds: refunds.map((r) => r.id) },
  };
}

/**
 * Deshacer (R-01): restaura el estado de negocio anterior (deletedAt = null y los enlaces), con
 * `updatedAt` = ahora para que la restauración gane por LWW en la sincronización (§12).
 */
export function undoDeleteMovement(
  snapshot: DeletedMovementSnapshot,
  movements: readonly Movement[],
  now: UtcTimestamp,
): readonly Movement[] {
  const current = movements.find((m) => m.id === snapshot.movement.id);
  const restored: Movement = {
    ...snapshot.movement,
    deletedAt: null,
    updatedAt: nextVersionTimestamp(current?.updatedAt ?? snapshot.movement.updatedAt, now),
  };
  const relinked = movements
    .filter(
      (m) =>
        snapshot.unlinkedRefundIds.includes(m.id) && m.type === 'refund' && m.deletedAt === null,
    )
    .map(
      (m): Movement =>
        ({
          ...m,
          refundOfId: snapshot.movement.id,
          updatedAt: nextVersionTimestamp(m.updatedAt, now),
        }) as Movement,
    );
  return [restored, ...relinked];
}
