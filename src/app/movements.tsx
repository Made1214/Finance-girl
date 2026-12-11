/** Movimientos apilado (desde una cifra del panel, D-11): mismo filtro en la URL que la pestaña. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import type { MovementFilter } from '@/domain';
import { HistoryScreen } from '@/features/history/HistoryScreen';
import { useDeps } from '@/features/shared/deps';
import { filterFromParams, filterParams } from '@/features/shared/navigation';

export default function MovementsRoute() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { clock } = useDeps();
  const { filter, invalid } = filterFromParams(params, clock.today());
  const onChangeFilter = useCallback(
    (f: MovementFilter) => router.setParams(filterParams(f)),
    [router],
  );
  return <HistoryScreen filter={filter} onChangeFilter={onChangeFilter} invalidParams={invalid} />;
}
