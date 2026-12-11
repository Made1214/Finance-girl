/**
 * Capa remota (Supabase): cliente, autenticación y RemoteSyncPort, más el orquestador de
 * sincronización. Solo la importa src/composition.ts; la UI recibe los puertos ya construidos.
 */
export { bindToAppState } from './app-state';
export * from './auth';
export { createCloudServices, type CloudServices } from './cloud';
export { parseRemoteConfig, remoteConfigFromEnv, type RemoteConfig } from './config';
export { RemoteError, type RemoteErrorKind } from './errors';
export { SupabaseRemoteSync, type RpcClient } from './remote-sync';
export {
  SYNC_BATCH_SIZE,
  SYNC_DEBOUNCE_MS,
  SyncRunner,
  type SyncReport,
  type SyncRunnerOptions,
  type SyncStatus,
  type SyncTrigger,
  type Timers,
} from './sync-runner';
