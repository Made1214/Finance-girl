import { addMinor } from '../money/money';
import { compareCodeUnits } from '../money/rounding';
import type { StoreSnapshot } from '../model/store';
import type { Syncable } from '../model/types';

export type StoreEntity = 'institution' | 'account' | 'category' | 'merchant' | 'movement';

export type StoreViolationCode =
  /** Σ reembolsos vivos enlazados > monto del gasto (INV-07). */
  | 'REFUND_EXCEEDS_ORIGINAL'
  /** El original no es un gasto o tiene otra moneda (INV-06, R-03). */
  | 'REFUND_TARGET_INVALID'
  /** Moneda del movimiento ≠ moneda de su cuenta o de la cuenta destino (INV-03, D-04). */
  | 'CURRENCY_MISMATCH'
  /** Categoría de tipo incorrecto (INV-04). */
  | 'CATEGORY_KIND_MISMATCH'
  /** Movimiento creado después de archivar su categoría (§12.4). */
  | 'CATEGORY_ARCHIVED'
  /** Fila viva que referencia una fila marcada como borrada (§12.4). */
  | 'REFERENCE_DELETED'
  /** Fila viva que referencia un ID inexistente (FK rota tras fusionar). */
  | 'REFERENCE_MISSING'
  /** normalizedName repetido entre filas vivas (INV-13): dos dispositivos crearon el mismo nombre. */
  | 'DUPLICATE_NAME';

export interface StoreViolation {
  readonly code: StoreViolationCode;
  readonly entity: StoreEntity;
  readonly id: string;
  /** Campo implicado (p. ej. 'refundOfId'), o null. */
  readonly field: string | null;
  /** Otras filas implicadas (p. ej. los reembolsos que exceden, el duplicado). */
  readonly related: readonly string[];
}

function index<T extends Syncable & { readonly id: string }>(
  rows: readonly T[],
): ReadonlyMap<string, T> {
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * Revisión pura de las invariantes entre filas tras un pull (§12.4). Solo se revisan filas vivas.
 * Las violaciones se listan para "Revisar conflictos"; nunca se corrigen en silencio.
 * Resultado ordenado de forma determinista (entidad, id, código, campo).
 */
export function validateStore(snapshot: StoreSnapshot): readonly StoreViolation[] {
  const out: StoreViolation[] = [];
  const push = (
    code: StoreViolationCode,
    entity: StoreEntity,
    id: string,
    field: string | null,
    related: readonly string[] = [],
  ): void => {
    out.push({ code, entity, id, field, related });
  };
  const institutions = index(snapshot.institutions);
  const accounts = index(snapshot.accounts);
  const categories = index(snapshot.categories);
  const merchants = index(snapshot.merchants);
  const movements = index(snapshot.movements);

  const ref = <T extends Syncable>(
    map: ReadonlyMap<string, T>,
    target: string | null,
    entity: StoreEntity,
    id: string,
    field: string,
  ): T | undefined => {
    if (target === null) return undefined;
    const row = map.get(target);
    if (row === undefined) push('REFERENCE_MISSING', entity, id, field, [target]);
    else if (row.deletedAt !== null) push('REFERENCE_DELETED', entity, id, field, [target]);
    return row;
  };

  for (const a of snapshot.accounts) {
    if (a.deletedAt !== null) continue;
    ref(institutions, a.institutionId, 'account', a.id, 'institutionId');
  }

  const refundedBy = new Map<string, string[]>();
  for (const m of snapshot.movements) {
    if (m.deletedAt !== null) continue;
    const account = ref(accounts, m.accountId, 'movement', m.id, 'accountId');
    if (account !== undefined && account.currency !== m.currency)
      push('CURRENCY_MISMATCH', 'movement', m.id, 'accountId', [account.id]);
    const counter = ref(accounts, m.counterAccountId, 'movement', m.id, 'counterAccountId');
    if (counter !== undefined && counter.currency !== m.currency) {
      push('CURRENCY_MISMATCH', 'movement', m.id, 'counterAccountId', [counter.id]);
    }
    const category = ref(categories, m.categoryId, 'movement', m.id, 'categoryId');
    if (category !== undefined) {
      const expected = m.type === 'income' ? 'income' : 'expense';
      if (category.kind !== expected)
        push('CATEGORY_KIND_MISMATCH', 'movement', m.id, 'categoryId', [category.id]);
      if (category.archivedAt !== null && m.createdAt > category.archivedAt) {
        push('CATEGORY_ARCHIVED', 'movement', m.id, 'categoryId', [category.id]);
      }
    }
    ref(merchants, m.merchantId, 'movement', m.id, 'merchantId');
    const target = ref(movements, m.refundOfId, 'movement', m.id, 'refundOfId');
    if (target !== undefined && target.deletedAt === null) {
      if (target.type !== 'expense' || target.currency !== m.currency) {
        push('REFUND_TARGET_INVALID', 'movement', m.id, 'refundOfId', [target.id]);
      } else {
        refundedBy.set(target.id, [...(refundedBy.get(target.id) ?? []), m.id]);
      }
    }
  }

  for (const [expenseId, refundIds] of refundedBy) {
    const expense = movements.get(expenseId);
    if (expense === undefined) continue;
    const total = refundIds.reduce(
      (acc, id) => addMinor(acc, movements.get(id)?.amountMinor ?? 0),
      0,
    );
    if (total > expense.amountMinor) {
      push(
        'REFUND_EXCEEDS_ORIGINAL',
        'movement',
        expenseId,
        'amountMinor',
        [...refundIds].sort(compareCodeUnits),
      );
    }
  }

  function duplicates<
    T extends Syncable & { readonly id: string; readonly normalizedName: string },
  >(entity: StoreEntity, rows: readonly T[], scope: (r: T) => string): void {
    const groups = new Map<string, string[]>();
    for (const r of rows) {
      if (r.deletedAt !== null) continue;
      const key = `${scope(r)}|${r.normalizedName}`;
      groups.set(key, [...(groups.get(key) ?? []), r.id]);
    }
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      const sorted = [...ids].sort(compareCodeUnits);
      for (const id of sorted)
        push(
          'DUPLICATE_NAME',
          entity,
          id,
          'normalizedName',
          sorted.filter((x) => x !== id),
        );
    }
  }
  duplicates('institution', snapshot.institutions, () => '');
  duplicates('merchant', snapshot.merchants, () => '');
  duplicates('category', snapshot.categories, (c) => c.kind);

  const order: readonly StoreEntity[] = [
    'institution',
    'account',
    'category',
    'merchant',
    'movement',
  ];
  return out.sort(
    (a, b) =>
      order.indexOf(a.entity) - order.indexOf(b.entity) ||
      compareCodeUnits(a.id, b.id) ||
      compareCodeUnits(a.code, b.code) ||
      compareCodeUnits(a.field ?? '', b.field ?? ''),
  );
}
