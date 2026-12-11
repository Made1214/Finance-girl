/**
 * Único traductor de MovementFilter a SQL (ARCHITECTURE §3.3, C-01, C-07). Misma semántica que
 * `matchesFilter` del dominio (DATA-MODEL §5.2), salvo el texto: `normalizeName` necesita Unicode,
 * así que el texto no se compila (§5.3) y el llamador aplica `matchesFilter` sobre las filas.
 */
import type { MovementFilter } from '@/domain';

import type { SqlValue } from '../driver/types';

export interface CompiledFilter {
  /** Condición booleana (sin la palabra WHERE). Incluye siempre `deleted_at IS NULL` (D-21). */
  readonly where: string;
  readonly params: readonly SqlValue[];
  /** true si el filtro tiene texto y hay que terminar de filtrar en el dominio. */
  readonly needsTextFilter: boolean;
}

/** `col IN (?, ?, …)`; una lista vacía no coincide con nada (como `[].includes`). */
function inList(col: string, values: readonly SqlValue[], params: SqlValue[]): string {
  if (values.length === 0) return '0';
  params.push(...values);
  return `${col} IN (${values.map(() => '?').join(', ')})`;
}

/** Valores con `null` = "sin …": `col IN (…) OR col IS NULL`. */
function inNullableList(
  col: string,
  values: readonly (string | null)[],
  params: SqlValue[],
): string {
  const nonNull = values.filter((v): v is string => v !== null);
  const parts: string[] = [];
  if (nonNull.length > 0) parts.push(inList(col, nonNull, params));
  if (values.includes(null)) parts.push(`${col} IS NULL`);
  return parts.length === 0 ? '0' : `(${parts.join(' OR ')})`;
}

export function compileFilter(f: MovementFilter, alias = 'm'): CompiledFilter {
  const c = (col: string): string => (alias === '' ? col : `${alias}.${col}`);
  const params: SqlValue[] = [];
  const where: string[] = [`${c('deleted_at')} IS NULL`];

  if (f.dateFrom !== null) {
    where.push(`${c('occurred_on')} >= ?`);
    params.push(f.dateFrom);
  }
  if (f.dateTo !== null) {
    where.push(`${c('occurred_on')} <= ?`);
    params.push(f.dateTo);
  }
  if (f.types !== null) where.push(inList(c('type'), f.types, params));
  if (f.currencies !== null) where.push(inList(c('currency'), f.currencies, params));
  if (f.accountIds !== null) {
    const src = inList(c('account_id'), f.accountIds, params);
    const dst = inList(c('counter_account_id'), f.accountIds, params);
    where.push(`(${src} OR (${c('counter_account_id')} IS NOT NULL AND ${dst}))`);
  }
  if (f.transferScope !== null) {
    // transferScopeOf: solo transferencias; S vacío si no hay cuentas.
    const s = f.accountIds ?? [];
    const src = inList(c('account_id'), s, params);
    const dst = inList(c('counter_account_id'), s, params);
    const scope = {
      internal: `(${src}) AND (${dst})`,
      incoming: `NOT (${src}) AND (${dst})`,
      outgoing: `(${src}) AND NOT (${dst})`,
    }[f.transferScope];
    where.push(`(${c('type')} = 'transfer' AND ${scope})`);
  }
  if (f.categoryIds !== null) {
    // Las transferencias nunca coinciden; null = ingreso sin categoría.
    where.push(
      `(${c('type')} <> 'transfer' AND ${inNullableList(c('category_id'), f.categoryIds, params)})`,
    );
  }
  if (f.merchantIds !== null) {
    // Ingresos y transferencias nunca coinciden; null = gasto o reembolso sin comercio.
    where.push(
      `(${c('type')} IN ('expense', 'refund') AND ${inNullableList(c('merchant_id'), f.merchantIds, params)})`,
    );
  }

  return { where: where.join(' AND '), params, needsTextFilter: f.text !== null };
}

/** Orden canónico (D-10 ampliada, C-02). */
export const CANONICAL_ORDER = 'occurred_on DESC, created_at DESC, id DESC';
