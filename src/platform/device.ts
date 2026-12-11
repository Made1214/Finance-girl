/**
 * Dependencias reales del teléfono (B-24): base SQLite local (src/data) y, si la build trae
 * configuración de Supabase, cuenta opcional + sincronización (src/remote, D-21, ADR 0002).
 * src/composition.ts lo carga con import() para que las pruebas de pantallas no arrastren
 * módulos nativos.
 */
import { CURRENCIES, numberLocaleFromIntl, type Clock, type IdGenerator } from '@/domain';
import { wipeAllLocalData, type SqliteDataLayer } from '@/data';
import { openAppDatabase } from '@/data/driver/expo';
import type { AuthService, SyncService } from '@/features/account/services';
import type { AppDependencies } from '@/features/shared/deps';
import { bindToAppState, createCloudServices, SyncRunner } from '@/remote';

import {
  CloudAuthService,
  CloudSyncService,
  LocalOnlyAuthService,
  LocalOnlySyncService,
  notifyingUnitOfWork,
} from './cloud-adapters';
import { FileExportService } from './export-service';
import { expoShareTarget } from './expo-files';

export interface DeviceRuntime {
  readonly deps: AppDependencies;
  /** La base es de una versión más nueva de la app: solo lectura ("Actualiza la app"). */
  readonly readOnly: boolean;
  /** true si la build tiene Supabase configurado (se puede crear cuenta). */
  readonly cloud: boolean;
  dispose(): void;
}

export async function createDeviceRuntime(env: {
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly localeTag: string;
  readonly region: string | null;
}): Promise<DeviceRuntime> {
  const { clock, ids } = env;
  const db = await openAppDatabase({ clock, ids });
  const data: SqliteDataLayer = db.data;
  const readOnly = db.status === 'read_only_newer_schema';
  // Con una base de una versión futura no se sincroniza: aplicar cambios remotos escribiría.
  const cloud = readOnly ? null : createCloudServices();

  let auth: AuthService;
  let sync: SyncService;
  let unitOfWork = data.unitOfWork;
  const disposers: (() => void)[] = [];

  if (cloud === null) {
    auth = new LocalOnlyAuthService();
    sync = new LocalOnlySyncService();
  } else {
    const runner = new SyncRunner({
      local: data.sync.store,
      outbox: data.sync.outbox,
      state: data.sync.state,
      remote: cloud.remoteSync,
      clock,
    });
    const state = await data.sync.state.get();
    const cloudSync = new CloudSyncService(runner, state.lastSyncedAt);
    const cloudAuth = new CloudAuthService(
      cloud.auth,
      runner,
      async () => (await data.sync.state.get()).userId,
    );
    await cloudAuth.restore();
    unitOfWork = notifyingUnitOfWork(data.unitOfWork, () => runner.notifyLocalWrite());
    disposers.push(
      bindToAppState(cloud.client.auth, runner),
      () => runner.stop(),
      () => cloudAuth.dispose(),
      () => cloudSync.dispose(),
    );
    auth = cloudAuth;
    sync = cloudSync;
  }

  const deps: AppDependencies = {
    repositories: data.repositories,
    unitOfWork,
    clock,
    ids,
    currencies: CURRENCIES,
    numberLocale: numberLocaleFromIntl(env.localeTag),
    region: env.region,
    auth,
    sync,
    exporter: new FileExportService({
      snapshot: () => data.sync.store.snapshot(),
      clock,
      currencies: CURRENCIES,
      share: expoShareTarget,
    }),
    maintenance: {
      // Borrado solo de este teléfono (C-26): si hay sesión se cierra antes, para que la copia de
      // la cuenta no vuelva a descargarse al reabrir. Sin conexión, cerrar sesión falla y no se
      // borra nada (la pantalla muestra el error).
      wipeAllLocalData: async () => {
        if (auth.getSession() !== null) await auth.signOut();
        await wipeAllLocalData(data.driver, clock);
      },
    },
  };

  return {
    deps,
    readOnly,
    cloud: cloud !== null,
    dispose: () => {
      for (const d of disposers.reverse()) d();
    },
  };
}
