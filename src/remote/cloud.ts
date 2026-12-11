/**
 * Ensambla los servicios de nube a partir de la configuración EXPO_PUBLIC_*. Devuelve null si no
 * hay configuración: la app funciona solo en local (D-21, cuenta opcional).
 * src/composition.ts crea aquí el cliente y el SyncRunner con los repositorios de src/data.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

import { expoAppleSignIn, expoNonceSource } from './apple';
import type { AuthService } from './auth';
import { remoteConfigFromEnv, type RemoteConfig } from './config';
import { SupabaseRemoteSync } from './remote-sync';
import { createChunkedSecureStorage, type SecureKeyValueStore } from './secure-storage';
import { SupabaseAuthService } from './supabase-auth';
import { createSupabaseClient, rpcClientOf } from './supabase-client';

/**
 * Llavero solo de este dispositivo (C-25): la sesión no viaja en los respaldos del SO ni se
 * restaura en otro teléfono, donde se vuelve a iniciar sesión. Disponible tras el primer
 * desbloqueo, para poder refrescar el token al volver a primer plano.
 */
const KEYCHAIN: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const expoSecureStore: SecureKeyValueStore = {
  getItemAsync: (key) => SecureStore.getItemAsync(key, KEYCHAIN),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, KEYCHAIN),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, KEYCHAIN),
};

export interface CloudServices {
  readonly config: RemoteConfig;
  readonly client: SupabaseClient;
  readonly auth: AuthService;
  readonly remoteSync: SupabaseRemoteSync;
}

export function createCloudServices(
  config: RemoteConfig | null = remoteConfigFromEnv(),
): CloudServices | null {
  if (config === null) return null;
  const storage = createChunkedSecureStorage(expoSecureStore);
  const client = createSupabaseClient(config, storage);
  const remoteSync = new SupabaseRemoteSync(rpcClientOf(client));
  const auth = new SupabaseAuthService({
    auth: client.auth,
    deleteMyAccount: () => remoteSync.deleteMyAccount(),
    apple: expoAppleSignIn,
    nonce: expoNonceSource,
  });
  return { config, client, auth, remoteSync };
}
