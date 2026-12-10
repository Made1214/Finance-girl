import type { CivilDate, UtcTimestamp } from './types';

/**
 * Reloj inyectado (P-02): el dominio nunca lee `Date.now()`. La UI implementa `today()`
 * con los métodos locales de Date (D-10); `now()` es `new Date().toISOString()`.
 */
export interface Clock {
  now(): UtcTimestamp;
  today(): CivilDate;
}

/** Generador de UUID v4 inyectado (§3.1); la implementación concreta vive fuera del dominio. */
export interface IdGenerator {
  uuid(): string;
}
