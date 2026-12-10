import { isCurrencyCode, type CurrencyCode } from '../money/money';
import { isCivilDate } from '../model/dates';
import { isUuidV4 } from '../model/ids';
import {
  MOVEMENT_TYPES,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type MerchantId,
  type MovementType,
} from '../model/types';
import {
  NO_FILTER,
  validateFilter,
  type FilterError,
  type MovementFilter,
  type TransferScope,
} from './filter';
import { normalizeFilter } from './normalize';

/** Versión del codec de parámetros de ruta (`v=1`). */
export const FILTER_CODEC_VERSION = '1';
/** Valor que representa null dentro de categorías/comercios ("sin categoría"/"sin comercio"). */
const NONE = 'none';

export type FilterParams = Readonly<Record<string, string>>;

/**
 * Serializa la forma canónica a parámetros de ruta versionados (`v=1&from=…&to=…&acc=…`).
 * Solo aparecen las dimensiones no nulas; las listas van separadas por comas.
 */
export function encodeFilter(f: MovementFilter): FilterParams {
  const n = normalizeFilter(f);
  const out: Record<string, string> = { v: FILTER_CODEC_VERSION };
  if (n.dateFrom !== null) out['from'] = n.dateFrom;
  if (n.dateTo !== null) out['to'] = n.dateTo;
  if (n.accountIds !== null) out['acc'] = n.accountIds.join(',');
  if (n.transferScope !== null) out['scope'] = n.transferScope;
  if (n.categoryIds !== null) out['cat'] = n.categoryIds.map((x) => x ?? NONE).join(',');
  if (n.merchantIds !== null) out['mer'] = n.merchantIds.map((x) => x ?? NONE).join(',');
  if (n.types !== null) out['type'] = n.types.join(',');
  if (n.currencies !== null) out['cur'] = n.currencies.join(',');
  if (n.text !== null) out['q'] = n.text;
  return out;
}

/** Cadena de consulta (`v=1&from=…`), con claves en orden fijo y valores con encodeURIComponent. */
export function encodeFilterQuery(f: MovementFilter): string {
  const params = encodeFilter(f);
  const order = ['v', 'from', 'to', 'acc', 'scope', 'cat', 'mer', 'type', 'cur', 'q'];
  return order
    .filter((k) => params[k] !== undefined)
    .map((k) => `${k}=${encodeURIComponent(params[k] ?? '')}`)
    .join('&');
}

export type DecodeFilterError = 'UNSUPPORTED_VERSION' | 'INVALID_PARAM' | FilterError;
export type DecodeFilterResult =
  | { readonly ok: true; readonly filter: MovementFilter }
  | { readonly ok: false; readonly error: DecodeFilterError; readonly param: string | null };

type RawParams = Readonly<Record<string, string | readonly string[] | undefined>>;

class ParamError {
  constructor(readonly param: string) {}
}

function single(raw: RawParams, key: string): string | null {
  const v = raw[key];
  if (v === undefined) return null;
  if (typeof v === 'string') return v;
  if (v.length !== 1) throw new ParamError(key);
  return v[0] ?? null;
}

function list<T>(
  raw: RawParams,
  key: string,
  parse: (s: string) => T | undefined,
): readonly T[] | null {
  const v = single(raw, key);
  if (v === null) return null;
  if (v.length === 0) throw new ParamError(key);
  return v.split(',').map((s) => {
    const parsed = parse(s);
    if (parsed === undefined) throw new ParamError(key);
    return parsed;
  });
}

const uuid = <T>(s: string): T | undefined => (isUuidV4(s) ? (s as T) : undefined);
const uuidOrNone = <T>(s: string): T | null | undefined => (s === NONE ? null : uuid<T>(s));

/**
 * Inverso de encodeFilter: valida cada parámetro y el filtro resultante (validateFilter).
 * Acepta el objeto de parámetros de Expo Router (string | string[]).
 */
export function decodeFilter(raw: RawParams): DecodeFilterResult {
  try {
    if (single(raw, 'v') !== FILTER_CODEC_VERSION)
      return { ok: false, error: 'UNSUPPORTED_VERSION', param: 'v' };
    const date = (key: string): CivilDate | null => {
      const v = single(raw, key);
      if (v === null) return null;
      if (!isCivilDate(v)) throw new ParamError(key);
      return v;
    };
    const scopeRaw = single(raw, 'scope');
    const scopes: readonly TransferScope[] = ['incoming', 'outgoing', 'internal'];
    if (scopeRaw !== null && !scopes.includes(scopeRaw as TransferScope))
      throw new ParamError('scope');
    const filter: MovementFilter = {
      ...NO_FILTER,
      dateFrom: date('from'),
      dateTo: date('to'),
      accountIds: list(raw, 'acc', (s) => uuid<AccountId>(s)),
      transferScope: scopeRaw as TransferScope | null,
      categoryIds: list(raw, 'cat', (s) => uuidOrNone<CategoryId>(s)),
      merchantIds: list(raw, 'mer', (s) => uuidOrNone<MerchantId>(s)),
      types: list(raw, 'type', (s) =>
        MOVEMENT_TYPES.includes(s as MovementType) ? (s as MovementType) : undefined,
      ),
      currencies: list(raw, 'cur', (s): CurrencyCode | undefined =>
        isCurrencyCode(s) ? s : undefined,
      ),
      text: single(raw, 'q'),
    };
    const errors = validateFilter(filter);
    const first = errors[0];
    if (first !== undefined) return { ok: false, error: first, param: null };
    return { ok: true, filter: normalizeFilter(filter) };
  } catch (e) {
    if (e instanceof ParamError) return { ok: false, error: 'INVALID_PARAM', param: e.param };
    throw e;
  }
}

/** Inverso de encodeFilterQuery. */
export function decodeFilterQuery(query: string): DecodeFilterResult {
  const raw: Record<string, string> = {};
  const q = query.startsWith('?') ? query.slice(1) : query;
  for (const pair of q.split('&')) {
    if (pair.length === 0) continue;
    const eq = pair.indexOf('=');
    const key = eq < 0 ? pair : pair.slice(0, eq);
    const value = eq < 0 ? '' : pair.slice(eq + 1);
    try {
      raw[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      return { ok: false, error: 'INVALID_PARAM', param: key };
    }
  }
  return decodeFilter(raw);
}
