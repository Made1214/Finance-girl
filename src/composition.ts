/**
 * Raíz de composición (ARCHITECTURE §2): el único lugar que elige implementaciones concretas.
 * Por ahora usa los repositorios en memoria de src/fixtures (B-11); al integrar (B-24) se
 * sustituyen por SQLite (src/data) y Supabase (src/remote) cambiando solo este archivo.
 *
 * Escenario de la demo: variable EXPO_PUBLIC_FIXTURE = ej01 (por defecto) | card | multi |
 * empty (instalación nueva, con onboarding) | generated (datos sintéticos de 12 meses).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  asCivilDate,
  asUtcTimestamp,
  numberLocaleFromIntl,
  type Clock,
  type CurrencyTable,
  type IdGenerator,
} from '@/domain';
import { FakeAuthService, FakeSyncService } from '@/features/account/fakes';
import type { AuthService, SyncService } from '@/features/account/services';
import { PreviewExportService } from '@/features/settings/fakeExport';
import type { ExportService } from '@/features/settings/services';
import { DepsContext, type AppDependencies } from '@/features/shared/deps';
import {
  emptyScenario,
  FIXTURE_CURRENCIES,
  generateDataset,
  MemoryDatabase,
  SCENARIOS,
  scenarioEj01,
  SETTING_KEYS,
  type Scenario,
  type ScenarioName,
} from '@/fixtures';

/** Reloj del sistema (D-10): `today()` con los métodos locales de Date, `now()` en UTC ISO. */
export const systemClock: Clock = {
  now: () => asUtcTimestamp(new Date().toISOString()),
  today: () => {
    const d = new Date();
    const pad = (n: number): string => String(n).padStart(2, '0');
    return asCivilDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  },
};

/** UUID v4 con expo-crypto, en minúsculas (el dominio exige minúsculas, §3.1). */
export const cryptoIds: IdGenerator = { uuid: () => Crypto.randomUUID().toLowerCase() };

/** Etiqueta BCP 47 de la configuración regional del dispositivo (sin expo-localization). */
export function deviceLocaleTag(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'es';
  } catch {
    return 'es';
  }
}

/** Región ISO 3166 de una etiqueta ("es-MX" → "MX"), o null. */
export function regionOf(tag: string): string | null {
  const sub = tag.split(/[-_]/).find((s, i) => i > 0 && /^[A-Za-z]{2}$/.test(s));
  return sub === undefined ? null : sub.toUpperCase();
}

/** Configuración obligatoria de ARCHITECTURE §5 (sin red, sin reintentos, sin refetch al enfocar). */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        staleTime: Infinity,
        gcTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: { networkMode: 'always', retry: false },
    },
  });
}

export interface FixtureOptions {
  readonly scenario?: ScenarioName | 'generated' | Scenario;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  readonly localeTag?: string;
  readonly currencies?: CurrencyTable;
  readonly auth?: AuthService;
  readonly sync?: SyncService;
  readonly exporter?: ExportService;
}

function resolveScenario(s: FixtureOptions['scenario']): Scenario {
  if (s === undefined) return scenarioEj01();
  if (typeof s !== 'string') return s;
  if (s === 'generated') {
    return {
      ...scenarioEj01(),
      name: 'generated',
      snapshot: generateDataset({ seed: 7, endMonth: '2026-12', months: 12, multiCurrency: true }),
    };
  }
  return SCENARIOS[s]();
}

/** Dependencias sobre la base en memoria. Devuelve también la base para inspección en pruebas. */
export function createFixtureDependencies(options: FixtureOptions = {}): {
  readonly deps: AppDependencies;
  readonly db: MemoryDatabase;
} {
  const clock = options.clock ?? systemClock;
  const scenario = resolveScenario(options.scenario);
  const db = new MemoryDatabase({
    clock,
    snapshot: scenario.snapshot,
    settings: scenario.settings,
  });
  const auth = options.auth ?? new FakeAuthService();
  const sync =
    options.sync ??
    new FakeSyncService({
      auth,
      clock,
      // Demo de DAT-06: si el teléfono está vacío, "restaura" F-EJ01 como si viniera de la nube.
      onSync: async () => {
        const accounts = await db.repositories.accounts.list({ includeArchived: true });
        if (accounts.length > 0) return;
        const cloud = scenarioEj01();
        await db.replaceAll(cloud.snapshot, {
          ...db.settingsSnapshot(),
          [SETTING_KEYS.defaultCurrency]: cloud.settings[SETTING_KEYS.defaultCurrency] ?? '',
        });
      },
    });
  const localeTag = options.localeTag ?? deviceLocaleTag();
  const deps: AppDependencies = {
    repositories: db.repositories,
    unitOfWork: db.unitOfWork,
    clock,
    ids: options.ids ?? cryptoIds,
    currencies: options.currencies ?? FIXTURE_CURRENCIES,
    numberLocale: numberLocaleFromIntl(localeTag),
    region: regionOf(localeTag),
    auth,
    sync,
    exporter: options.exporter ?? new PreviewExportService(db.repositories, clock),
    maintenance: {
      wipeAllLocalData: () => db.replaceAll(emptyScenario().snapshot, {}),
    },
  };
  return { deps, db };
}

/** Elección de implementaciones para la app. B-24: aquí se conectan SQLite y Supabase. */
export function createAppDependencies(): AppDependencies {
  const env = process.env.EXPO_PUBLIC_FIXTURE;
  const names: readonly string[] = [...Object.keys(SCENARIOS), 'generated'];
  const scenario = env !== undefined && names.includes(env) ? (env as ScenarioName) : 'ej01';
  return createFixtureDependencies({ scenario }).deps;
}

/** Al terminar una sincronización, invalida todas las consultas (ARCHITECTURE §10.1). */
function SyncInvalidation(props: { sync: SyncService; client: QueryClient; children?: ReactNode }) {
  const { sync, client } = props;
  useEffect(() => {
    let previous = sync.getStatus().phase;
    return sync.subscribe(() => {
      const phase = sync.getStatus().phase;
      if (previous === 'syncing' && phase !== 'syncing')
        void client.invalidateQueries({ refetchType: 'all' });
      previous = phase;
    });
  }, [sync, client]);
  return props.children;
}

export interface AppProvidersProps {
  readonly children: ReactNode;
  /** Inyección explícita (pruebas). Sin ella, se crean las dependencias de la app. */
  readonly deps?: AppDependencies;
  readonly queryClient?: QueryClient;
}

/**
 * Proveedor raíz: dependencias + TanStack Query. Si ya hay un proveedor por encima (p. ej. el
 * envoltorio de una prueba), lo reutiliza sin crear otra base.
 */
export function AppProviders(props: AppProvidersProps) {
  const parent = useContext(DepsContext);
  const [deps] = useState<AppDependencies | null>(() =>
    parent !== null && props.deps === undefined ? null : (props.deps ?? createAppDependencies()),
  );
  const [client] = useState(() => props.queryClient ?? createQueryClient());
  if (deps === null) return props.children;
  return createElement(
    DepsContext.Provider,
    { value: deps },
    createElement(
      QueryClientProvider,
      { client },
      createElement(SyncInvalidation, { sync: deps.sync, client }, props.children),
    ),
  );
}
