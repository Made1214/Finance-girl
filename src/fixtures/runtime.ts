/**
 * Reloj e IDs deterministas para fixtures y pruebas (P-02). Solo dependen del dominio.
 */
import {
  asCivilDate,
  asUtcTimestamp,
  type CivilDate,
  type Clock,
  type IdGenerator,
  type UtcTimestamp,
} from '@/domain';

/** Generador pseudoaleatorio mulberry32: misma semilla → misma secuencia en cualquier motor. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UUID v4 válido construido a partir de un generador de números en [0, 1). */
export function uuidFrom(rand: () => number): string {
  const hex = (n: number): string =>
    Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');
  const variant = '89ab'[Math.floor(rand() * 4)] ?? '8';
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

/** UUID v4 fijo y legible para escenarios: `fixtureId(7)` → `00000000-0000-4000-8000-000000000007`. */
export function fixtureId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** IdGenerator determinista (semilla) para pruebas y datos generados. */
export function seededIdGenerator(seed = 1): IdGenerator {
  const rand = seededRandom(seed);
  return { uuid: () => uuidFrom(rand) };
}

/**
 * Reloj fijo y ajustable: `today()` devuelve la fecha civil configurada y `now()` avanza 1 ms por
 * llamada para que `createdAt`/`updatedAt` sean únicos y crecientes (orden canónico, LWW).
 */
export class FixedClock implements Clock {
  private ms: number;
  private civil: CivilDate;

  constructor(today: string, time = '12:00:00.000') {
    this.civil = asCivilDate(today);
    this.ms = Date.parse(`${today}T${time}Z`);
  }

  today(): CivilDate {
    return this.civil;
  }

  now(): UtcTimestamp {
    const value = asUtcTimestamp(new Date(this.ms).toISOString());
    this.ms += 1;
    return value;
  }

  /** Mueve el reloj a otra fecha civil (p. ej. CA-CTA-05-6 con el reloj en 2026-12-20). */
  setToday(today: string, time = '12:00:00.000'): void {
    this.civil = asCivilDate(today);
    this.ms = Math.max(this.ms, Date.parse(`${today}T${time}Z`));
  }
}
