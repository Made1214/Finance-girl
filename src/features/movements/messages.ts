/** Mensajes de validación del formulario de movimiento (PRODUCT §5.4, V-01..V-18). */
import {
  currencyExponent,
  MAX_AMOUNT_MINOR,
  type CurrencyCode,
  type ParseAmountError,
  type ValidationCode,
} from '@/domain';
import type { Formatter } from '@/features/shared/format';

/** V-01, V-02, V-03, V-16 */
export function amountErrorMessage(
  error: ParseAmountError | 'ZERO',
  currency: CurrencyCode,
  fmt: Formatter,
): string {
  switch (error) {
    case 'EMPTY':
    case 'ZERO':
      return 'Escribe un monto mayor que 0.';
    case 'TOO_MANY_DECIMALS': {
      const e = currencyExponent(currency, fmt.table);
      return e === 0
        ? `${currency} no admite decimales.`
        : `${currency} admite como máximo ${e} decimales.`;
    }
    case 'AMOUNT_OUT_OF_RANGE':
      return `El monto máximo es ${fmt.money(MAX_AMOUNT_MINOR, currency)}.`;
    case 'INVALID_FORMAT':
      return 'Revisa el formato del monto.';
  }
}

export interface MessageContext {
  readonly currency: CurrencyCode | null;
  readonly fmt: Formatter;
  /** Pendiente de reembolsar del gasto original (V-08). */
  readonly remaining: number | null;
  /** Total ya reembolsado del gasto en edición (V-10). */
  readonly refunded: number | null;
}

export function validationMessage(code: ValidationCode, m: MessageContext): string {
  const cur = m.currency;
  const money = (v: number | null): string =>
    v === null || cur === null ? '' : m.fmt.money(v, cur);
  switch (code) {
    case 'AMOUNT_OUT_OF_RANGE':
      return 'Escribe un monto mayor que 0.';
    case 'INVALID_DATE':
      return 'Escribe una fecha válida (AAAA-MM-DD).';
    case 'NOTE_TOO_LONG':
      return 'La nota es demasiado larga.';
    case 'NOTE_EMPTY':
      return 'La nota no puede estar vacía.';
    case 'ACCOUNT_NOT_FOUND':
      return 'Elige una cuenta.';
    case 'ACCOUNT_ARCHIVED':
      return 'Esa cuenta está archivada. Elige una cuenta activa.';
    case 'COUNTER_ACCOUNT_REQUIRED':
      return 'Elige la cuenta de destino.';
    case 'COUNTER_ACCOUNT_NOT_ALLOWED':
      return 'Solo las transferencias tienen cuenta de destino.';
    case 'SAME_ACCOUNT':
      return 'El origen y el destino deben ser cuentas distintas.';
    case 'CURRENCY_MISMATCH':
      return `Solo puedes transferir entre cuentas de la misma moneda${cur === null ? '' : ` (${cur})`}. Las transferencias entre monedas llegarán en una versión posterior.`;
    case 'CATEGORY_REQUIRED':
      return 'Elige una categoría.';
    case 'CATEGORY_NOT_ALLOWED':
      return 'Las transferencias no llevan categoría.';
    case 'CATEGORY_NOT_FOUND':
    case 'CATEGORY_KIND_MISMATCH':
      return 'Elige una categoría de la lista.';
    case 'CATEGORY_ARCHIVED':
      return 'Esa categoría está archivada. Elige otra.';
    case 'MERCHANT_NOT_ALLOWED':
      return 'Este tipo de movimiento no lleva comercio.';
    case 'MERCHANT_NOT_FOUND':
      return 'No encontramos ese comercio. Escríbelo de nuevo.';
    case 'REFUND_LINK_NOT_ALLOWED':
    case 'REFUND_TARGET_INVALID':
      return `El reembolso debe entrar en una cuenta en ${cur ?? 'la moneda del gasto'}.`;
    case 'REFUND_BEFORE_ORIGINAL':
      return 'El reembolso no puede ser anterior al gasto original.';
    case 'REFUND_EXCEEDS_REMAINING':
      return `Este gasto tiene ${money(m.remaining)} pendientes de reembolsar.`;
    case 'EXPENSE_BELOW_REFUNDED':
      return `El monto no puede ser menor que lo ya reembolsado (${money(m.refunded)}).`;
    case 'EXPENSE_AFTER_REFUND':
      return 'El gasto no puede ser posterior a sus reembolsos.';
    case 'EXPENSE_HAS_REFUNDS':
      return 'Este gasto tiene reembolsos enlazados.';
    case 'AMOUNT_REQUIRED_ON_CURRENCY_CHANGE':
      return 'La nueva cuenta usa otra moneda: vuelve a escribir el monto.';
  }
}
