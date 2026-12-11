/**
 * Almacenamiento de la sesión de Supabase en el llavero del sistema (expo-secure-store), fuera del
 * respaldo del SO (ARCHITECTURE §10.1). Algunas versiones de iOS rechazan valores de más de
 * ~2048 bytes y la sesión (JWT + refresh token + usuario) suele superarlos, así que el valor se
 * guarda troceado: `key` contiene "chunks:N" y los trozos van en `key.0` … `key.N-1`.
 */

/** Subconjunto de expo-secure-store que se usa (inyectable para pruebas). */
export interface SecureKeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** Interfaz de almacenamiento que espera supabase-js (`auth.storage`). */
export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** 600 unidades UTF-16 ≤ 1800 bytes en UTF-8: por debajo del límite histórico de 2048. */
export const CHUNK_SIZE = 600;
const META_PREFIX = 'chunks:';

/** SecureStore solo admite claves con letras, dígitos, '.', '-' y '_'. */
export function safeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

/** Trocea sin partir un par sustituto (un emoji en el nombre de la usuaria, p. ej.). */
export function splitChunks(value: string, size: number = CHUNK_SIZE): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < value.length) {
    let end = Math.min(i + size, value.length);
    const last = value.charCodeAt(end - 1);
    if (end < value.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
    out.push(value.slice(i, end));
    i = end;
  }
  return out;
}

function chunkCount(meta: string | null): number | null {
  if (meta === null || !meta.startsWith(META_PREFIX)) return null;
  const n = Number(meta.slice(META_PREFIX.length));
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function createChunkedSecureStorage(
  store: SecureKeyValueStore,
  chunkSize: number = CHUNK_SIZE,
): SessionStorage {
  const chunkKey = (key: string, i: number) => `${safeKey(key)}.${i}`;

  async function removeChunks(key: string, from: number, to: number): Promise<void> {
    for (let i = from; i < to; i++) await store.deleteItemAsync(chunkKey(key, i));
  }

  return {
    async getItem(key) {
      const meta = await store.getItemAsync(safeKey(key));
      const n = chunkCount(meta);
      if (n === null) return meta;
      const parts: string[] = [];
      for (let i = 0; i < n; i++) {
        const part = await store.getItemAsync(chunkKey(key, i));
        if (part === null) return null; // escritura incompleta: mejor sin sesión que corrupta
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key, value) {
      const previous = chunkCount(await store.getItemAsync(safeKey(key))) ?? 0;
      const parts = splitChunks(value, chunkSize);
      for (let i = 0; i < parts.length; i++) await store.setItemAsync(chunkKey(key, i), parts[i]!);
      await store.setItemAsync(safeKey(key), `${META_PREFIX}${parts.length}`);
      await removeChunks(key, parts.length, previous);
    },

    async removeItem(key) {
      const n = chunkCount(await store.getItemAsync(safeKey(key))) ?? 0;
      await store.deleteItemAsync(safeKey(key));
      await removeChunks(key, 0, n);
    },
  };
}
