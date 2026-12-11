/**
 * Lecturas con TanStack Query (ARCHITECTURE §5): claves por prefijo, `staleTime: Infinity` y
 * invalidación explícita tras cada escritura (ver write.ts). El filtro se usa en su forma
 * canónica (encodeFilterQuery) como clave de caché.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  aggregateBuckets,
  computeBalances,
  encodeFilterQuery,
  makeDomainContext,
  NO_FILTER,
  summarize,
  toBucket,
  type AmountBucket,
  type CivilDate,
  type DomainContext,
  type Movement,
  type MovementCursor,
  type MovementFilter,
  type MovementId,
  type Repositories,
} from '@/domain';
import { useDeps } from './deps';

export const queryKeys = {
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  merchants: ['merchants'] as const,
  institutions: ['institutions'] as const,
  setting: (key: string) => ['settings', key] as const,
  balances: (asOf: CivilDate) => ['balances', asOf] as const,
  buckets: (filter: MovementFilter) => ['buckets', encodeFilterQuery(filter)] as const,
  page: (filter: MovementFilter) => ['movements', 'page', encodeFilterQuery(filter)] as const,
  movement: (id: string) => ['movement', id] as const,
  refunds: (id: string) => ['refunds', id] as const,
};

/** Todos los comercios vivos: el puerto solo ofrece búsqueda por prefijo (prefijo vacío = todos). */
export const ALL_MERCHANTS_LIMIT = 100_000;

export function useAccounts() {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => repositories.accounts.list({ includeArchived: true }),
  });
}

export function useCategories() {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => repositories.categories.list({ includeArchived: true }),
  });
}

export function useMerchants() {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.merchants,
    queryFn: () => repositories.merchants.search('', ALL_MERCHANTS_LIMIT),
  });
}

export function useInstitutions() {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.institutions,
    queryFn: () => repositories.institutions.list(),
  });
}

export function useSetting(key: string) {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.setting(key),
    queryFn: () => repositories.settings.get(key),
  });
}

/**
 * Catálogos que necesitan filtros, cálculos y validación (DomainContext, §5.1), incluidas las
 * cuentas y categorías archivadas. undefined mientras carga.
 */
export function useDomainContext(): DomainContext | undefined {
  const accounts = useAccounts().data;
  const categories = useCategories().data;
  const merchants = useMerchants().data;
  return useMemo(
    () =>
      accounts === undefined || categories === undefined || merchants === undefined
        ? undefined
        : makeDomainContext({ accounts, categories, merchants }),
    [accounts, categories, merchants],
  );
}

/** Saldos por cuenta y combinado por moneda a una fecha (D-07, R-05). */
export function useBalances(asOf: CivilDate) {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.balances(asOf),
    queryFn: async () => {
      const [accounts, buckets] = await Promise.all([
        repositories.accounts.list({ includeArchived: true }),
        repositories.accounts.balanceBuckets(asOf),
      ]);
      return computeBalances(accounts, buckets, asOf);
    },
  });
}

/** Todas las páginas de un filtro (para búsquedas por texto y totales exactos de la lista). */
export async function loadAll(
  repositories: Repositories,
  filter: MovementFilter,
): Promise<readonly Movement[]> {
  const out: Movement[] = [];
  let cursor: MovementCursor | undefined;
  for (;;) {
    const page = await repositories.movements.page(filter, cursor, 500);
    out.push(...page.items);
    if (page.next === null) return out;
    cursor = page.next;
  }
}

/**
 * Buckets de un filtro (C-01). El puerto agrega sin texto; con texto, el total se calcula sobre
 * la lista filtrada con toBucket, que es exactamente lo que suma el historial (D-11).
 */
export async function bucketsFor(
  repositories: Repositories,
  filter: MovementFilter,
): Promise<readonly AmountBucket[]> {
  if (filter.text === null) return repositories.movements.buckets(filter);
  return aggregateBuckets((await loadAll(repositories, filter)).map(toBucket));
}

export function useBuckets(filter: MovementFilter, enabled = true) {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.buckets(filter),
    queryFn: () => bucketsFor(repositories, filter),
    enabled,
  });
}

/** Resumen por moneda del filtro (summarize, la misma función del panel y del historial). */
export function useSummary(filter: MovementFilter) {
  const q = useBuckets(filter);
  const summaries = useMemo(
    () => (q.data === undefined ? undefined : summarize(q.data, filter.accountIds)),
    [q.data, filter.accountIds],
  );
  return { ...q, summaries };
}

export const PAGE_SIZE = 50;

export function useMovementPages(filter: MovementFilter) {
  const { repositories } = useDeps();
  return useInfiniteQuery({
    queryKey: queryKeys.page(filter),
    queryFn: ({ pageParam }) =>
      repositories.movements.page(filter, pageParam ?? undefined, PAGE_SIZE),
    initialPageParam: null as MovementCursor | null,
    getNextPageParam: (last) => last.next,
  });
}

export function useMovement(id: MovementId | null) {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.movement(id ?? 'none'),
    queryFn: () => (id === null ? null : repositories.movements.getById(id)),
  });
}

export function useRefundsOf(id: MovementId | null) {
  const { repositories } = useDeps();
  return useQuery({
    queryKey: queryKeys.refunds(id ?? 'none'),
    queryFn: () => (id === null ? [] : repositories.movements.refundsOf(id)),
  });
}

/** ¿Hay algún movimiento vivo? (estado vacío del panel, aviso TX-18). */
export function useMovementCount() {
  return useBuckets(NO_FILTER);
}
