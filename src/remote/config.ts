/**
 * Configuración del modo nube (D-21). Solo se usan valores públicos: la URL del proyecto y la
 * clave anon/publishable, que se compilan en la app. Ninguna clave secreta vive en el cliente.
 * Si falta alguna variable, el modo nube queda desactivado y la app funciona solo en local.
 */
export interface RemoteConfig {
  readonly url: string;
  readonly anonKey: string;
}

export interface RemoteEnv {
  readonly url: string | undefined;
  readonly anonKey: string | undefined;
}

/** Valida los valores; devuelve null (modo local) si faltan o no tienen forma válida. */
export function parseRemoteConfig(env: RemoteEnv): RemoteConfig | null {
  const url = env.url?.trim() ?? '';
  const anonKey = env.anonKey?.trim() ?? '';
  if (url === '' || anonKey === '') return null;
  if (!/^https?:\/\/[^\s/]+(:\d+)?\/?$/.test(url)) return null;
  return { url: url.replace(/\/$/, ''), anonKey };
}

/**
 * Lee EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY. Expo solo inserta en el bundle
 * los accesos estáticos `process.env.EXPO_PUBLIC_*`, por eso no se leen de forma dinámica.
 */
export function remoteConfigFromEnv(): RemoteConfig | null {
  return parseRemoteConfig({
    url: process.env.EXPO_PUBLIC_SUPABASE_URL,
    anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  });
}
