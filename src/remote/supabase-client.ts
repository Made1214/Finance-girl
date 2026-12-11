/**
 * Cliente de Supabase para la app (React Native/Expo). La sesión se guarda en expo-secure-store
 * (troceada, ver secure-storage.ts); no hay detección de sesión en URL porque no hay navegador.
 * El refresco del token se activa y pausa con AppState (app-state.ts), como recomienda supabase-js
 * para entornos que no son navegador.
 */
// supabase-js usa URL y URLSearchParams completos; la implementación de React Native es parcial.
import 'react-native-url-polyfill/auto';
import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';

import type { RemoteConfig } from './config';
import type { RpcClient } from './remote-sync';
import type { SessionStorage } from './secure-storage';

/** Clave del llavero donde vive la sesión. */
export const AUTH_STORAGE_KEY = 'finance-girl.auth';

export function createSupabaseClient(
  config: RemoteConfig,
  storage: SessionStorage,
): SupabaseClient {
  return createClient(config.url, config.anonKey, {
    auth: {
      storage,
      storageKey: AUTH_STORAGE_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
  });
}

/** Adapta el cliente al puerto mínimo que usan SupabaseRemoteSync y la eliminación de cuenta. */
export function rpcClientOf(client: SupabaseClient): RpcClient {
  return {
    rpc: async (fn, args) => {
      const res = await client.rpc(fn, args);
      return { data: res.data, error: res.error, status: res.status };
    },
  };
}
