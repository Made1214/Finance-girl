/**
 * Dependencias que la raíz de composición (src/composition.ts) inyecta en las pantallas.
 * Las pantallas solo conocen puertos del dominio e interfaces de servicio, nunca src/data ni
 * src/remote (ARCHITECTURE §2.1).
 */
import { createContext, useContext } from 'react';
import type {
  Clock,
  CurrencyTable,
  IdGenerator,
  NumberLocale,
  Repositories,
  UnitOfWork,
} from '@/domain';
import type { AuthService, SyncService } from '@/features/account/services';
import type { DataMaintenance, ExportService } from '@/features/settings/services';

export interface AppDependencies {
  /** Lecturas fuera de transacción. Toda escritura pasa por `unitOfWork`. */
  readonly repositories: Repositories;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  /** Tabla de monedas en uso (producción: CURRENCIES; fixtures: + XXX/YYY, C-06). */
  readonly currencies: CurrencyTable;
  /** Separadores de la configuración regional del dispositivo (D-03, §8.1). */
  readonly numberLocale: NumberLocale;
  /** Región del dispositivo (p. ej. 'MX') para preseleccionar la moneda (CA-DAT-04-2). */
  readonly region: string | null;
  readonly auth: AuthService;
  readonly sync: SyncService;
  readonly exporter: ExportService;
  readonly maintenance: DataMaintenance;
}

export const DepsContext = createContext<AppDependencies | null>(null);

export function useDeps(): AppDependencies {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error('useDeps() requires <AppProviders> (src/composition.ts)');
  return deps;
}
