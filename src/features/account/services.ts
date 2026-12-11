/**
 * Interfaz mínima de cuenta y sincronización que consumen las pantallas (DAT-05..DAT-07, D-21).
 * El Frente B la implementa en src/remote/ (Supabase Auth + motor de sincronización); aquí solo
 * se fija el contrato. Las pantallas nunca importan src/remote: reciben esto por composición.
 */
import type { UtcTimestamp } from '@/domain';

/** Límites de la contraseña (D-22); iguales a los de src/remote/auth.ts y del servidor. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export type AuthProvider = 'email' | 'apple' | 'google';

export interface AuthSession {
  readonly userId: string;
  /** Correo de la cuenta (Apple puede ocultarlo: null). */
  readonly email: string | null;
  readonly provider: AuthProvider;
}

export type AuthErrorCode =
  | 'INVALID_EMAIL'
  | 'INVALID_CODE'
  | 'CODE_EXPIRED'
  /** Correo o contraseña incorrectos, o la cuenta aún no tiene contraseña (D-22). */
  | 'INVALID_CREDENTIALS'
  /** La contraseña no cumple el mínimo (PASSWORD_MIN_LENGTH) o el servidor la rechaza. */
  | 'WEAK_PASSWORD'
  /** La contraseña nueva es igual a la actual. */
  | 'SAME_PASSWORD'
  /** Demasiados intentos o envíos seguidos. */
  | 'RATE_LIMITED'
  | 'CANCELLED'
  | 'NETWORK'
  | 'UNAVAILABLE'
  | 'UNKNOWN';

export type AuthResult =
  | { readonly ok: true; readonly session: AuthSession }
  | { readonly ok: false; readonly error: AuthErrorCode };

export type AuthAck = { readonly ok: true } | { readonly ok: false; readonly error: AuthErrorCode };

export interface AuthService {
  /** Sesión actual, síncrona (se restaura de expo-secure-store al arrancar, CA-DAT-05-5). */
  getSession(): AuthSession | null;
  /** Notifica cambios de sesión; devuelve la función para cancelar la suscripción. */
  subscribe(listener: () => void): () => void;
  /** Envía un código de 6 dígitos al correo (OTP). */
  sendEmailCode(email: string): Promise<AuthAck>;
  verifyEmailCode(email: string, code: string): Promise<AuthResult>;
  /** Correo y contraseña (D-22). No crea cuentas: las cuentas nacen con el código. */
  signInWithPassword(email: string, password: string): Promise<AuthResult>;
  /** Crea o cambia la contraseña de la cuenta con sesión iniciada (CA-DAT-05-8). */
  setPassword(password: string): Promise<AuthAck>;
  /** Solo iOS (CA-DAT-05-1). */
  signInWithApple(): Promise<AuthResult>;
  signInWithGoogle(): Promise<AuthResult>;
  /** Cierra la sesión remota. Qué hacer con los datos locales lo decide la pantalla (DAT-07). */
  signOut(): Promise<void>;
  /** Borra la cuenta y sus datos del servidor (CA-DAT-07-3). Cierra la sesión si tiene éxito. */
  deleteAccount(): Promise<AuthAck>;
}

/**
 * - `local-only`: sin sesión, los datos solo están en el teléfono.
 * - `idle`: con sesión y sin trabajo en curso (puede haber cambios pendientes).
 * - `syncing`: subiendo o bajando cambios.
 * - `offline`: sin conexión; los cambios se suben al volver (CA-DAT-06-3).
 * - `error`: el último intento falló (se reintenta solo).
 */
export type SyncPhase = 'local-only' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  readonly phase: SyncPhase;
  /** Filas en sync_outbox (TX-20, "Pendiente de sincronizar (n)"). */
  readonly pendingChanges: number;
  readonly lastSyncedAt: UtcTimestamp | null;
  /** Violaciones de validateStore tras un pull ("Revisar conflictos (n)", CA-DAT-06-6). */
  readonly conflicts: number;
}

export interface SyncService {
  getStatus(): SyncStatus;
  subscribe(listener: () => void): () => void;
  /** "Sincronizar ahora" (CA-DAT-06-2). Al terminar, la composición invalida las consultas. */
  syncNow(): Promise<SyncStatus>;
}
