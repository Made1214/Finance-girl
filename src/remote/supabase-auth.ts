/**
 * AuthService sobre Supabase Auth (B-36): código por correo (OTP), contraseña opcional (D-22),
 * Sign in with Apple con token de identidad y nonce, cierre de sesión local y eliminación de
 * cuenta por RPC.
 */
import {
  AuthFailure,
  isValidEmail,
  isValidOtp,
  isValidPassword,
  normalizeEmail,
  normalizeOtp,
  type AuthErrorCode,
  type AuthService,
  type AuthUser,
} from './auth';
import type { RemoteError } from './errors';

interface AuthErrorLike {
  readonly message: string;
  readonly code?: string;
  readonly status?: number;
  readonly name?: string;
}
interface SupabaseUserLike {
  readonly id: string;
  readonly email?: string;
  readonly app_metadata?: { readonly provider?: string };
}
interface SessionLike {
  readonly user: SupabaseUserLike;
}

/** Subconjunto de `supabase.auth` que se usa (estructural, para poder probarlo con un falso). */
export interface AuthClientLike {
  signInWithOtp(credentials: {
    email: string;
    options?: { shouldCreateUser?: boolean };
  }): Promise<{ error: AuthErrorLike | null }>;
  verifyOtp(params: {
    email: string;
    token: string;
    type: 'email';
  }): Promise<{ data: { user: SupabaseUserLike | null }; error: AuthErrorLike | null }>;
  signInWithPassword(credentials: {
    email: string;
    password: string;
  }): Promise<{ data: { user: SupabaseUserLike | null }; error: AuthErrorLike | null }>;
  signInWithIdToken(credentials: {
    provider: 'apple';
    token: string;
    nonce?: string;
  }): Promise<{ data: { user: SupabaseUserLike | null }; error: AuthErrorLike | null }>;
  updateUser(
    attributes: { data: Record<string, string> } | { password: string },
  ): Promise<{ error: AuthErrorLike | null }>;
  signOut(options?: { scope?: 'global' | 'local' | 'others' }): Promise<{
    error: AuthErrorLike | null;
  }>;
  getSession(): Promise<{ data: { session: SessionLike | null } }>;
  onAuthStateChange(callback: (event: string, session: SessionLike | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
}

export interface AppleCredential {
  readonly identityToken: string | null;
  readonly givenName: string | null;
  readonly familyName: string | null;
}

/** Diálogo nativo de Apple (apple.ts). Lanza AuthFailure('cancelled') si la usuaria cancela. */
export interface AppleSignInPort {
  isAvailable(): Promise<boolean>;
  signIn(hashedNonce: string): Promise<AppleCredential>;
}

/** Nonce aleatorio: el SHA-256 va a Apple y el valor original a Supabase, que lo comprueba. */
export interface NonceSource {
  create(): Promise<{ readonly raw: string; readonly hashed: string }>;
}

export interface SupabaseAuthDeps {
  readonly auth: AuthClientLike;
  /** RPC delete_my_account (SupabaseRemoteSync.deleteMyAccount). */
  readonly deleteMyAccount: () => Promise<void>;
  readonly apple: AppleSignInPort;
  readonly nonce: NonceSource;
  /** Para diferir los avisos de sesión fuera del lock de supabase-js; por defecto setTimeout. */
  readonly defer?: (fn: () => void) => void;
}

function toUser(u: SupabaseUserLike | null | undefined): AuthUser | null {
  if (u === null || u === undefined) return null;
  return { id: u.id, email: u.email ?? null, provider: u.app_metadata?.provider ?? null };
}

/** Traduce los errores de Supabase Auth a códigos estables. */
export function authErrorCode(error: AuthErrorLike): AuthErrorCode {
  const code = error.code ?? '';
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network';
  if (/network request failed|failed to fetch/i.test(error.message)) return 'network';
  if (code === 'weak_password') return 'weak_password';
  if (code === 'same_password') return 'same_password';
  if (code === 'otp_expired' || code === 'invalid_credentials' || code === 'bad_jwt')
    return 'invalid_code';
  if (code.startsWith('over_') || error.status === 429) return 'rate_limited';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'invalid_email';
  if (code === 'session_not_found' || error.name === 'AuthSessionMissingError')
    return 'not_signed_in';
  return 'unknown';
}

function fail(error: AuthErrorLike): never {
  throw new AuthFailure(authErrorCode(error), error.message);
}

export class SupabaseAuthService implements AuthService {
  private readonly defer: (fn: () => void) => void;

  constructor(private readonly deps: SupabaseAuthDeps) {
    this.defer = deps.defer ?? ((fn) => void setTimeout(fn, 0));
  }

  async currentUser(): Promise<AuthUser | null> {
    const { data } = await this.deps.auth.getSession();
    return toUser(data.session?.user);
  }

  async sendEmailCode(email: string): Promise<void> {
    if (!isValidEmail(email)) throw new AuthFailure('invalid_email');
    const { error } = await this.deps.auth.signInWithOtp({
      email: normalizeEmail(email),
      options: { shouldCreateUser: true },
    });
    if (error !== null) fail(error);
  }

  async verifyEmailCode(email: string, code: string): Promise<AuthUser> {
    if (!isValidEmail(email)) throw new AuthFailure('invalid_email');
    if (!isValidOtp(code)) throw new AuthFailure('invalid_code');
    const { data, error } = await this.deps.auth.verifyOtp({
      email: normalizeEmail(email),
      token: normalizeOtp(code),
      type: 'email',
    });
    if (error !== null) fail(error);
    const user = toUser(data.user);
    if (user === null) throw new AuthFailure('unknown', 'verifyOtp returned no user');
    return user;
  }

  async signInWithPassword(email: string, password: string): Promise<AuthUser> {
    if (!isValidEmail(email)) throw new AuthFailure('invalid_email');
    // Una contraseña fuera de los límites no puede ser la de la cuenta: mismo error que una
    // incorrecta, sin pista de si la cuenta existe.
    if (!isValidPassword(password)) throw new AuthFailure('invalid_credentials');
    const { data, error } = await this.deps.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });
    if (error !== null) {
      const code = authErrorCode(error);
      // invalid_credentials (contraseña o cuenta) y email_not_confirmed se presentan igual.
      if (code === 'invalid_code' || error.code === 'email_not_confirmed')
        throw new AuthFailure('invalid_credentials', error.message);
      throw new AuthFailure(code, error.message);
    }
    const user = toUser(data.user);
    if (user === null) throw new AuthFailure('unknown', 'signInWithPassword returned no user');
    return user;
  }

  async setPassword(password: string): Promise<void> {
    if (!isValidPassword(password)) throw new AuthFailure('weak_password');
    if ((await this.currentUser()) === null) throw new AuthFailure('not_signed_in');
    const { error } = await this.deps.auth.updateUser({ password });
    if (error !== null) fail(error);
  }

  isAppleAvailable(): Promise<boolean> {
    return this.deps.apple.isAvailable();
  }

  async signInWithApple(): Promise<AuthUser> {
    if (!(await this.deps.apple.isAvailable())) throw new AuthFailure('not_available');
    const { raw, hashed } = await this.deps.nonce.create();
    const credential = await this.deps.apple.signIn(hashed);
    if (credential.identityToken === null)
      throw new AuthFailure('unknown', 'Apple returned no identity token');
    const { data, error } = await this.deps.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: raw,
    });
    if (error !== null) fail(error);
    const user = toUser(data.user);
    if (user === null) throw new AuthFailure('unknown', 'signInWithIdToken returned no user');
    // Apple solo entrega el nombre en el primer inicio de sesión y no va en el token: se guarda
    // en los metadatos. Si falla, la sesión sigue siendo válida.
    const fullName = [credential.givenName, credential.familyName]
      .filter((p): p is string => p !== null && p.trim() !== '')
      .join(' ');
    if (fullName !== '') {
      await this.deps.auth.updateUser({
        data: {
          full_name: fullName,
          given_name: credential.givenName ?? '',
          family_name: credential.familyName ?? '',
        },
      });
    }
    return user;
  }

  /**
   * TODO(B-36, Google): elegir e implementar uno de estos flujos; ambos terminan en una sesión
   * de Supabase y no cambian este puerto.
   *  a) Nativo: `@react-native-google-signin/google-signin` (requiere instalarlo, su config plugin,
   *     un build de desarrollo y los client ID de iOS/Android/Web en Google Cloud) → `idToken` →
   *     `supabase.auth.signInWithIdToken({ provider: 'google', token: idToken })`.
   *  b) Navegador: `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo,
   *     skipBrowserRedirect: true } })` + `expo-web-browser` `openAuthSessionAsync` con el esquema
   *     `financegirl://` y `exchangeCodeForSession` (flowType 'pkce'); requiere añadir la URL de
   *     redirección en Supabase (auth.additional_redirect_urls) y el proveedor Google configurado.
   * Hasta entonces el botón puede mostrarse, pero esta llamada devuelve `not_configured`.
   */
  async isGoogleAvailable(): Promise<boolean> {
    return false;
  }

  async signInWithGoogle(): Promise<AuthUser> {
    throw new AuthFailure('not_configured', 'Google sign-in is not configured yet');
  }

  async signOut(): Promise<void> {
    // scope 'local': cierra solo este dispositivo; los demás siguen con su sesión.
    const { error } = await this.deps.auth.signOut({ scope: 'local' });
    if (error !== null && authErrorCode(error) !== 'not_signed_in') fail(error);
  }

  async deleteAccount(): Promise<void> {
    const user = await this.currentUser();
    if (user === null) throw new AuthFailure('not_signed_in');
    try {
      await this.deps.deleteMyAccount();
    } catch (e) {
      const kind = (e as RemoteError).kind;
      throw new AuthFailure(
        kind === 'network' ? 'network' : kind === 'auth' ? 'not_signed_in' : 'unknown',
        e instanceof Error ? e.message : String(e),
      );
    }
    // El usuario ya no existe en el servidor: basta con olvidar la sesión local.
    await this.deps.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }

  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
    const { data } = this.deps.auth.onAuthStateChange((_event, session) => {
      // supabase-js recomienda no llamar al cliente dentro del callback: se difiere.
      const user = toUser(session?.user);
      this.defer(() => listener(user));
    });
    return () => data.subscription.unsubscribe();
  }
}
