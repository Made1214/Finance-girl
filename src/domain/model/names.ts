/** trim + colapsa espacios en blanco Unicode → forma visible guardada (§3.4, D-13). */
export function cleanName(s: string): string {
  return s.trim().replace(/\s+/gu, ' ');
}

/**
 * cleanName → NFD → quita marcas diacríticas (\p{M}) → toLowerCase() → NFC (§3.4).
 * `toLowerCase()` sin locale: mismo resultado en cualquier dispositivo (evita la i turca).
 * Iguala ñ con n (pregunta abierta 3).
 */
export function normalizeName(s: string): string {
  return cleanName(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFC');
}

/** Longitud en caracteres (puntos de código), como `length()` de SQLite sobre TEXT. */
export function textLength(s: string): number {
  return Array.from(s).length;
}
