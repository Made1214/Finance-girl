/** Textos de UX compartidos (PRODUCT §8.2). Español neutro, segunda persona. */
import type { AccountKind, MovementType } from '@/domain';

export const TYPE_LABEL: Readonly<Record<MovementType, string>> = {
  income: 'Ingreso',
  expense: 'Gasto',
  refund: 'Reembolso',
  transfer: 'Transferencia',
};

export const TYPE_LABEL_PLURAL: Readonly<Record<MovementType, string>> = {
  income: 'Ingresos',
  expense: 'Gastos',
  refund: 'Reembolsos',
  transfer: 'Transferencias',
};

const FEMININE: readonly MovementType[] = ['transfer'];

/** TX-01: "Gasto guardado", "Transferencia guardada"… */
export function savedMessage(type: MovementType): string {
  return `${TYPE_LABEL[type]} ${FEMININE.includes(type) ? 'guardada' : 'guardado'}`;
}

/** TX-05: "Gasto eliminado", "Transferencia eliminada"… */
export function deletedMessage(type: MovementType): string {
  return `${TYPE_LABEL[type]} ${FEMININE.includes(type) ? 'eliminada' : 'eliminado'}`;
}

export const ACCOUNT_KIND_LABEL: Readonly<Record<AccountKind, string>> = {
  cash: 'Efectivo',
  bank: 'Banco',
  credit_card: 'Tarjeta de crédito',
};

export const TX = {
  TX02: 'Pagar la tarjeta no es un gasto: tus compras ya se contaron cuando las hiciste.',
  TX03: 'Un reembolso reduce tus gastos del período en que lo recibes. No es un ingreso.',
  TX10: 'Los reembolsos superan a los gastos en este período.',
  TX11_SIGNED_IN:
    'Tus datos están respaldados en tu cuenta. Al cambiar de teléfono, instala Finance Girl e inicia sesión.',
  TX11_LOCAL:
    'Tus datos viven solo en este teléfono. Crea una cuenta para no perderlos al cambiar de teléfono, o exporta un CSV de vez en cuando.',
  TX12: 'Guarda este archivo en un lugar seguro: contiene tu información financiera.',
  TX17: 'Fecha futura',
  TX18: 'Tus datos solo están en este teléfono. Crea una cuenta para no perderlos si lo cambias o lo pierdes.',
  TX19: 'Con una cuenta, tus datos se guardan de forma segura y aparecen al iniciar sesión en otro teléfono, sea Android o iPhone. Sin cuenta, la app funciona igual, pero solo en este teléfono.',
  NET_FLOW_HELP: 'Ingresos menos gastos del período; no incluye transferencias.',
  TRANSFERS_NOTE: 'Las transferencias no cuentan como ingresos ni gastos.',
  V15: 'No se pudo calcular esta cifra porque supera el límite admitido.',
  V17: 'No se pudo guardar. Inténtalo de nuevo.',
} as const;

/** TX-07 / TX-08: confirmación de archivar. */
export function archiveMessage(account: string, balanceText: string | null): string {
  return balanceText === null
    ? `¿Archivar ${account}? Su historial seguirá visible y podrás desarchivarla.`
    : `${account} tiene un saldo de ${balanceText}. Si la archivas, no podrás usarla en nuevos movimientos, pero su saldo seguirá contando en tu total y su historial seguirá visible. Puedes desarchivarla cuando quieras.`;
}

/** TX-16 */
export function archivedNote(amountText: string): string {
  return `Incluye ${amountText} en cuentas archivadas`;
}

/** TX-15 */
export function beforeOpeningMessage(account: string, date: string): string {
  return `Esta fecha es anterior a la apertura de ${account} (${date}). El saldo inicial cuenta desde la apertura; este movimiento se sumará igualmente.`;
}

/** "1 compra" / "3 compras" */
export function purchases(n: number): string {
  return `${n} ${n === 1 ? 'compra' : 'compras'}`;
}
