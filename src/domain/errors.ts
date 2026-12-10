/**
 * Errores tipados del dominio (ARCHITECTURE §3.2). La UI los traduce por `code`.
 * Las validaciones de formularios NO lanzan: devuelven resultados (ver validation/).
 */
export type DomainErrorCode =
  | 'AMOUNT_OVERFLOW'
  | 'CURRENCY_MISMATCH'
  | 'UNKNOWN_CURRENCY'
  | 'INVALID_ARGUMENT'
  | 'INVARIANT_VIOLATION';

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;

  constructor(message: string) {
    super(message);
    // Mantiene `instanceof` aunque el transpilador reescriba las clases.
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = new.target.name;
  }
}

/** Una suma o diferencia salió del rango de enteros seguros (D-02). */
export class AmountOverflow extends DomainError {
  readonly code = 'AMOUNT_OVERFLOW';
  constructor(message = 'Amount outside Number.MAX_SAFE_INTEGER') {
    super(message);
  }
}

/** Se intentó combinar dinero de monedas distintas (D-01, D-15). */
export class CurrencyMismatch extends DomainError {
  readonly code = 'CURRENCY_MISMATCH';
  constructor(message = 'Cannot combine amounts of different currencies') {
    super(message);
  }
}

/** La moneda no está en la tabla de monedas en uso (§2.2). */
export class UnknownCurrency extends DomainError {
  readonly code = 'UNKNOWN_CURRENCY';
  constructor(readonly currency: string) {
    super(`Unknown currency: ${currency}`);
  }
}

/** Argumento fuera del contrato de la función (error de programación). */
export class InvalidArgument extends DomainError {
  readonly code = 'INVALID_ARGUMENT';
}

/** Un dato viola una invariante que el llamador debía garantizar (p. ej. tombstone en un agregado). */
export class InvariantViolation extends DomainError {
  readonly code = 'INVARIANT_VIOLATION';
}

export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
