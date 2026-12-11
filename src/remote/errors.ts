/**
 * Errores del servidor clasificados para el motor de sincronización:
 * - network: sin conexión o el servidor no respondió (se reintenta solo; estado "offline");
 * - auth: sin sesión, sesión caducada o sin permiso (hay que volver a iniciar sesión);
 * - rejected: el servidor rechazó los datos (fila inválida; un error de programación);
 * - server: cualquier otro fallo del servidor (se reintenta).
 */
export type RemoteErrorKind = 'network' | 'auth' | 'rejected' | 'server';

export class RemoteError extends Error {
  override readonly name = 'RemoteError';
  constructor(
    readonly kind: RemoteErrorKind,
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

/** Forma mínima de los errores de PostgREST/supabase-js. */
export interface RpcErrorLike {
  readonly message: string;
  readonly code?: string | null;
}

const AUTH_CODES = new Set(['42501', 'PGRST301', 'PGRST302', 'PGRST303', '28000', '28P01']);

/**
 * `status` es el estado HTTP de la respuesta; supabase-js usa 0 cuando la petición no llegó
 * (fetch falló).
 */
export function classifyRpcError(error: RpcErrorLike, status: number | undefined): RemoteError {
  const code = error.code ?? null;
  if (
    status === 0 ||
    /network request failed|failed to fetch|fetcherror|timeout/i.test(error.message)
  )
    return new RemoteError('network', error.message, code);
  if (status === 401 || status === 403 || (code !== null && AUTH_CODES.has(code)))
    return new RemoteError('auth', error.message, code);
  if (code === '22023' || code === '23514' || code === '22007' || code === '22008')
    return new RemoteError('rejected', error.message, code);
  return new RemoteError('server', error.message, code);
}

/** Excepciones lanzadas fuera de la respuesta (p. ej. fetch rechazado). */
export function toRemoteError(e: unknown): RemoteError {
  if (e instanceof RemoteError) return e;
  const message = e instanceof Error ? e.message : String(e);
  if (e instanceof TypeError || /network|fetch|timeout|abort/i.test(message))
    return new RemoteError('network', message);
  return new RemoteError('server', message);
}
