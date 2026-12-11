/**
 * Puerto de autenticación (DAT-05, DAT-07, B-36). La UI lo recibe desde src/composition.ts y no
 * conoce Supabase. Los errores se lanzan como AuthFailure con un código estable; los textos en
 * español los decide la UI.
 */

export type AuthMethod = 'email' | 'apple' | 'google';

export interface AuthUser {
  readonly id: string;
  readonly email: string | null;
  /** Proveedor con el que se creó la cuenta ('email', 'apple', 'google'…), si se conoce. */
  readonly provider: string | null;
}

export type AuthErrorCode =
  /** Correo con formato inválido. */
  | 'invalid_email'
  /** Código incorrecto o caducado (Supabase no distingue ambos casos). */
  | 'invalid_code'
  /** Correo o contraseña incorrectos, o la cuenta aún no tiene contraseña (D-22). */
  | 'invalid_credentials'
  /** La contraseña no cumple el mínimo (PASSWORD_MIN_LENGTH) o el servidor la rechaza. */
  | 'weak_password'
  /** La contraseña nueva es igual a la actual. */
  | 'same_password'
  /** Demasiados intentos o envíos; hay que esperar. */
  | 'rate_limited'
  /** La usuaria canceló el diálogo del proveedor. */
  | 'cancelled'
  /** El método no está disponible en este dispositivo (Apple fuera de iOS). */
  | 'not_available'
  /** El método no está configurado en esta versión (Google, ver TODO en supabase-auth.ts). */
  | 'not_configured'
  /** No hay sesión para la operación pedida. */
  | 'not_signed_in'
  /** Sin conexión. */
  | 'network'
  | 'unknown';

export class AuthFailure extends Error {
  override readonly name = 'AuthFailure';
  constructor(
    readonly code: AuthErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}

export interface AuthService {
  /** Usuario de la sesión guardada en el dispositivo; no necesita conexión (CA-DAT-05-5). */
  currentUser(): Promise<AuthUser | null>;
  /** Envía un código de 6 dígitos al correo; crea la cuenta si no existe (CA-DAT-05-2). */
  sendEmailCode(email: string): Promise<void>;
  /** Verifica el código; con error, la sesión y los datos locales no cambian (CA-DAT-05-3). */
  verifyEmailCode(email: string, code: string): Promise<AuthUser>;
  /**
   * Inicia sesión con correo y contraseña (D-22). No crea cuentas: las cuentas nacen con el código
   * por correo. Cuenta inexistente, sin contraseña o contraseña incorrecta → invalid_credentials.
   */
  signInWithPassword(email: string, password: string): Promise<AuthUser>;
  /** Crea o cambia la contraseña de la cuenta con sesión iniciada (D-22, CA-DAT-05-8). */
  setPassword(password: string): Promise<void>;
  /** Solo iOS (CA-DAT-05-1). */
  isAppleAvailable(): Promise<boolean>;
  signInWithApple(): Promise<AuthUser>;
  isGoogleAvailable(): Promise<boolean>;
  signInWithGoogle(): Promise<AuthUser>;
  /** Cierra la sesión solo en este dispositivo; los datos siguen en la nube (CA-DAT-07-1). */
  signOut(): Promise<void>;
  /** Borra la cuenta y todos sus datos del servidor y cierra la sesión local (CA-DAT-07-3). */
  deleteAccount(): Promise<void>;
  /** Avisa de cada cambio de sesión (inicio, cierre, refresco). Devuelve la baja. */
  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeEmail(email));
}

/**
 * Código OTP de correo: 6 dígitos según supabase/config.toml (otp_length = 6, CA-DAT-05-2). Se
 * aceptan hasta 8 por si el proyecto alojado conserva la longitud por defecto de Supabase.
 */
export function normalizeOtp(code: string): string {
  return code.replace(/\s+/g, '');
}

export function isValidOtp(code: string): boolean {
  return /^\d{6,8}$/.test(normalizeOtp(code));
}

/**
 * Contraseña (D-22): entre 8 y 72 caracteres. 72 es el máximo que bcrypt (Supabase Auth) tiene en
 * cuenta; más largo se ignoraría en silencio. Debe coincidir con minimum_password_length del servidor.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}
