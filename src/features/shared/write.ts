/**
 * Escrituras (ARCHITECTURE §5): toda escritura corre en una UnitOfWork y, DESPUÉS de confirmarse,
 * invalida por prefijo las consultas afectadas (invalidateFor). Así el panel, el historial y los
 * saldos se recalculan sin reiniciar la app (D-12).
 */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Repositories } from '@/domain';
import { useDeps } from './deps';

export type ChangedEntity =
  'movement' | 'account' | 'category' | 'merchant' | 'institution' | 'settings' | 'all';

const PREFIXES: Readonly<Record<Exclude<ChangedEntity, 'all'>, readonly string[]>> = {
  movement: [
    'movements',
    'movement',
    'refunds',
    'buckets',
    'balances',
    'merchants',
    'merchantStats',
    'export',
  ],
  account: ['accounts', 'balances', 'buckets', 'movements', 'movement', 'export'],
  category: ['categories', 'buckets', 'movements'],
  merchant: ['merchants', 'merchantStats', 'buckets', 'movements', 'movement'],
  institution: ['institutions', 'accounts'],
  settings: ['settings'],
};

export async function invalidateFor(
  client: QueryClient,
  changes: readonly ChangedEntity[],
): Promise<void> {
  if (changes.includes('all')) {
    await client.invalidateQueries({ refetchType: 'all' });
    return;
  }
  const prefixes = new Set(changes.flatMap((c) => PREFIXES[c as Exclude<ChangedEntity, 'all'>]));
  await Promise.all(
    [...prefixes].map((p) => client.invalidateQueries({ queryKey: [p], refetchType: 'all' })),
  );
}

export type Write = <T>(
  changes: readonly ChangedEntity[],
  work: (repos: Repositories) => Promise<T>,
) => Promise<T>;

/**
 * Ejecuta `work` en una transacción e invalida tras el COMMIT; si falla, no invalida nada.
 * `refetchType: 'all'` recarga también las consultas inactivas (pantallas desmontadas): con
 * staleTime Infinity y sin refetch al montar, es lo que evita mostrar datos viejos al volver.
 */
export function useWrite(): Write {
  const { unitOfWork } = useDeps();
  const client = useQueryClient();
  return useCallback<Write>(
    async (changes, work) => {
      const result = await unitOfWork.run(work);
      await invalidateFor(client, changes);
      return result;
    },
    [unitOfWork, client],
  );
}
