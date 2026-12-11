/**
 * Raíz de composición (ARCHITECTURE §2): el único lugar que elige implementaciones concretas.
 * En el teléfono usa SQLite (src/data) y, si hay configuración, Supabase (src/remote), ensamblados
 * en src/platform/device.ts. Con EXPO_PUBLIC_FIXTURE = ej01 | card | multi | empty | generated
 * (o en web) usa los datos de ejemplo en memoria de src/fixtures, para demos y capturas.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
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
import { Banner, Button, Screen } from '@/ui';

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

/** Escenario de demo pedido con EXPO_PUBLIC_FIXTURE, o null para usar la base real. */
export function fixtureFromEnv(
  value: string | undefined = process.env.EXPO_PUBLIC_FIXTURE,
): ScenarioName | 'generated' | null {
  const names: readonly string[] = [...Object.keys(SCENARIOS), 'generated'];
  return value !== undefined && names.includes(value)
    ? (value as ScenarioName | 'generated')
    : null;
}

export type AppBootstrap =
  | {
      readonly status: 'ready';
      readonly deps: AppDependencies;
      /** true: la base es de una versión más nueva de la app; se puede ver, no modificar. */
      readonly readOnly: boolean;
      readonly dispose: () => void;
    }
  | { readonly status: 'failed'; readonly error: unknown };

/**
 * Elección de implementaciones para la app (B-24): SQLite en el teléfono y, si la build trae
 * EXPO_PUBLIC_SUPABASE_*, cuenta opcional con sincronización. Con EXPO_PUBLIC_FIXTURE (o en web,
 * que solo se usa para revisar pantallas) usa los datos de ejemplo en memoria.
 */
export async function createAppDependencies(): Promise<AppBootstrap> {
  const fixture = fixtureFromEnv();
  if (fixture !== null || Platform.OS === 'web') {
    const { deps } = createFixtureDependencies({ scenario: fixture ?? 'ej01' });
    return { status: 'ready', deps, readOnly: false, dispose: () => undefined };
  }
  try {
    const { createDeviceRuntime } = await import('./platform/device');
    const localeTag = deviceLocaleTag();
    const runtime = await createDeviceRuntime({
      clock: systemClock,
      ids: cryptoIds,
      localeTag,
      region: regionOf(localeTag),
    });
    return {
      status: 'ready',
      deps: runtime.deps,
      readOnly: runtime.readOnly,
      dispose: runtime.dispose,
    };
  } catch (error) {
    return { status: 'failed', error };
  }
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
  /** Arranque alternativo (pruebas de los estados de carga, error y solo lectura). */
  readonly bootstrap?: () => Promise<AppBootstrap>;
}

type LoadState = { readonly status: 'loading' } | { readonly status: 'inherited' } | AppBootstrap;

/**
 * Proveedor raíz: dependencias + TanStack Query. Si ya hay un proveedor por encima (p. ej. el
 * envoltorio de una prueba), lo reutiliza sin crear otra base. Mientras abre la base muestra un
 * indicador; si falla, un mensaje con "Reintentar".
 */
export function AppProviders(props: AppProvidersProps) {
  const parent = useContext(DepsContext);
  const injected = props.deps;
  const [state, setState] = useState<LoadState>(() =>
    injected !== undefined
      ? { status: 'ready', deps: injected, readOnly: false, dispose: () => undefined }
      : parent !== null
        ? { status: 'inherited' }
        : { status: 'loading' },
  );
  const [attempt, setAttempt] = useState(0);
  const [client] = useState(() => props.queryClient ?? createQueryClient());
  const [bootstrap] = useState(() => props.bootstrap ?? createAppDependencies);
  const needsBoot = injected === undefined && parent === null;

  useEffect(() => {
    if (!needsBoot) return;
    let cancelled = false;
    let dispose: (() => void) | null = null;
    void bootstrap().then((result) => {
      if (cancelled) {
        if (result.status === 'ready') result.dispose();
        return;
      }
      if (result.status === 'ready') dispose = result.dispose;
      setState(result);
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [attempt, bootstrap, needsBoot]);

  switch (state.status) {
    case 'inherited':
      return props.children;
    case 'loading':
      return (
        <View style={styles.center} testID="app-boot-loading">
          <ActivityIndicator size="large" accessibilityLabel="Abriendo tus datos" />
        </View>
      );
    case 'failed':
      return (
        <Screen testID="app-boot-failed">
          <Banner
            tone="error"
            title="No se pudieron abrir tus datos"
            message="Cierra la app y vuelve a abrirla. Si sigue pasando, no desinstales la app: tus datos siguen en el teléfono."
          />
          <Button
            label="Reintentar"
            onPress={() => {
              setState({ status: 'loading' });
              setAttempt((n) => n + 1);
            }}
          />
        </Screen>
      );
    case 'ready':
      return (
        <DepsContext.Provider value={state.deps}>
          <QueryClientProvider client={client}>
            <SyncInvalidation sync={state.deps.sync} client={client}>
              {state.readOnly ? (
                <View style={styles.fill}>
                  {/* Base de una versión más nueva (ARCHITECTURE §4.3). */}
                  <Banner
                    tone="warning"
                    title="Actualiza la app"
                    message="Tus datos se guardaron con una versión más nueva de Finance Girl. Puedes verlos, pero para hacer cambios actualiza la app desde la tienda."
                    testID="app-read-only"
                  />
                  <View style={styles.fill}>{props.children}</View>
                </View>
              ) : (
                props.children
              )}
            </SyncInvalidation>
          </QueryClientProvider>
        </DepsContext.Provider>
      );
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
});
