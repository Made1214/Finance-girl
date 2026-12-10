import type { CurrencyCode } from '../money/money';
import type { DomainContext } from '../model/context';
import { isCivilDate, periodRange, type Period } from '../model/dates';
import { normalizeName } from '../model/names';
import type {
  AccountId,
  CategoryId,
  CivilDate,
  MerchantId,
  Movement,
  MovementType,
} from '../model/types';

export type TransferScope = 'incoming' | 'outgoing' | 'internal';

/** Contrato canónico de filtro (DATA-MODEL §5.2, C-07). Dimensiones con Y; valores con O. */
export interface MovementFilter {
  /** Inclusivo; null = sin límite inferior. */
  readonly dateFrom: CivilDate | null;
  /** Inclusivo; null = sin límite superior. */
  readonly dateTo: CivilDate | null;
  /** Conjunto S: una transferencia coincide si cualquiera de sus lados está en S. */
  readonly accountIds: readonly AccountId[] | null;
  /** Requiere accountIds y types = ['transfer']. */
  readonly transferScope: TransferScope | null;
  /** null dentro de la lista = "sin categoría". */
  readonly categoryIds: readonly (CategoryId | null)[] | null;
  /** null dentro de la lista = "sin comercio". */
  readonly merchantIds: readonly (MerchantId | null)[] | null;
  readonly types: readonly MovementType[] | null;
  readonly currencies: readonly CurrencyCode[] | null;
  readonly text: string | null;
}

export const NO_FILTER: MovementFilter = Object.freeze({
  dateFrom: null,
  dateTo: null,
  accountIds: null,
  transferScope: null,
  categoryIds: null,
  merchantIds: null,
  types: null,
  currencies: null,
  text: null,
});

export function withPeriod(f: MovementFilter, p: Period): MovementFilter {
  const { from, to } = periodRange(p);
  return { ...f, dateFrom: from, dateTo: to };
}

/** Lado(s) de una transferencia dentro de S (§5.2). null si no es transferencia. */
export function transferScopeOf(
  m: Movement,
  accountIds: readonly AccountId[],
): TransferScope | null {
  if (m.type !== 'transfer') return null;
  const src = accountIds.includes(m.accountId);
  const dst = accountIds.includes(m.counterAccountId);
  if (src && dst) return 'internal';
  if (dst) return 'incoming';
  if (src) return 'outgoing';
  return null;
}

function matchesText(m: Movement, needle: string, ctx: DomainContext): boolean {
  if (m.note !== null && normalizeName(m.note).includes(needle)) return true;
  if (m.merchantId !== null) {
    const merchant = ctx.merchantsById.get(m.merchantId);
    if (merchant !== undefined && merchant.normalizedName.includes(needle)) return true;
  }
  if (m.categoryId !== null) {
    const category = ctx.categoriesById.get(m.categoryId);
    if (category !== undefined && category.normalizedName.includes(needle)) return true;
  }
  return false;
}

/** Tabla de coincidencia de §5.2. Una fila marcada como borrada nunca coincide (D-21). */
export function matchesFilter(m: Movement, f: MovementFilter, ctx: DomainContext): boolean {
  if (m.deletedAt !== null) return false;
  if (f.dateFrom !== null && m.occurredOn < f.dateFrom) return false;
  if (f.dateTo !== null && m.occurredOn > f.dateTo) return false;
  if (f.types !== null && !f.types.includes(m.type)) return false;
  if (f.currencies !== null && !f.currencies.includes(m.currency)) return false;
  if (f.accountIds !== null) {
    const inS =
      f.accountIds.includes(m.accountId) ||
      (m.counterAccountId !== null && f.accountIds.includes(m.counterAccountId));
    if (!inS) return false;
  }
  if (f.transferScope !== null) {
    if (transferScopeOf(m, f.accountIds ?? []) !== f.transferScope) return false;
  }
  if (f.categoryIds !== null) {
    // Las transferencias nunca coinciden; null solo coincide con un ingreso sin categoría.
    if (m.type === 'transfer' || !f.categoryIds.includes(m.categoryId)) return false;
  }
  if (f.merchantIds !== null) {
    // Ingresos y transferencias nunca coinciden; null = gasto o reembolso sin comercio.
    if (m.type === 'income' || m.type === 'transfer' || !f.merchantIds.includes(m.merchantId))
      return false;
  }
  if (f.text !== null) {
    const needle = normalizeName(f.text);
    if (needle.length > 0 && !matchesText(m, needle, ctx)) return false;
  }
  return true;
}

/** Orden canónico (D-10 ampliada, C-02): occurredOn DESC, createdAt DESC, id DESC. */
export function compareMovements(
  a: Pick<Movement, 'occurredOn' | 'createdAt' | 'id'>,
  b: Pick<Movement, 'occurredOn' | 'createdAt' | 'id'>,
): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn > b.occurredOn ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? -1 : 1;
  if (a.id !== b.id) return a.id > b.id ? -1 : 1;
  return 0;
}

export function applyFilter(
  ms: readonly Movement[],
  f: MovementFilter,
  ctx: DomainContext,
): readonly Movement[] {
  return ms.filter((m) => matchesFilter(m, f, ctx)).sort(compareMovements);
}

export type FilterError =
  | 'EMPTY_LIST'
  | 'INVALID_DATE'
  | 'DATE_RANGE_INVERTED'
  | 'TRANSFER_SCOPE_REQUIRES_ACCOUNTS'
  | 'TRANSFER_SCOPE_REQUIRES_TRANSFER_TYPE';

/**
 * Un filtro de usuario válido (§5.2): sin listas vacías (no devolverían nada en silencio),
 * fechas válidas y ordenadas, y transferScope solo con cuentas y types = ['transfer'].
 */
export function validateFilter(f: MovementFilter): readonly FilterError[] {
  const errors: FilterError[] = [];
  const lists = [f.accountIds, f.categoryIds, f.merchantIds, f.types, f.currencies];
  if (lists.some((l) => l !== null && l.length === 0)) errors.push('EMPTY_LIST');
  const dateOk = (d: string | null): boolean => d === null || isCivilDate(d);
  if (!dateOk(f.dateFrom) || !dateOk(f.dateTo)) errors.push('INVALID_DATE');
  else if (f.dateFrom !== null && f.dateTo !== null && f.dateFrom > f.dateTo)
    errors.push('DATE_RANGE_INVERTED');
  if (f.transferScope !== null) {
    if (f.accountIds === null) errors.push('TRANSFER_SCOPE_REQUIRES_ACCOUNTS');
    if (f.types === null || f.types.length !== 1 || f.types[0] !== 'transfer') {
      errors.push('TRANSFER_SCOPE_REQUIRES_TRANSFER_TYPE');
    }
  }
  return errors;
}
