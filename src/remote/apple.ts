/**
 * Adaptadores nativos para Sign in with Apple (expo-apple-authentication) y el nonce (expo-crypto).
 * Requiere el config plugin "expo-apple-authentication" e `ios.usesAppleSignIn: true` en app.json,
 * y un build de desarrollo; en Android `isAvailable()` devuelve false.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

import { AuthFailure } from './auth';
import type { AppleSignInPort, NonceSource } from './supabase-auth';

export const expoAppleSignIn: AppleSignInPort = {
  isAvailable: () => AppleAuthentication.isAvailableAsync().catch(() => false),

  async signIn(hashedNonce) {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
      return {
        identityToken: credential.identityToken,
        givenName: credential.fullName?.givenName ?? null,
        familyName: credential.fullName?.familyName ?? null,
      };
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED')
        throw new AuthFailure('cancelled');
      throw new AuthFailure('unknown', e instanceof Error ? e.message : String(e));
    }
  },
};

export const expoNonceSource: NonceSource = {
  async create() {
    const raw = Crypto.randomUUID();
    const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw, {
      encoding: Crypto.CryptoEncoding.HEX,
    });
    return { raw, hashed };
  },
};
