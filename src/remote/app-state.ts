/**
 * Conecta AppState con el refresco del token de Supabase y con el disparador "volver a primer
 * plano" del motor de sincronización (§12.3, paso 3).
 */
import { AppState } from 'react-native';

export interface AutoRefreshControl {
  startAutoRefresh(): Promise<void> | void;
  stopAutoRefresh(): Promise<void> | void;
}

export interface ForegroundListener {
  onForeground(): unknown;
}

export function bindToAppState(
  auth: AutoRefreshControl | null,
  runner: ForegroundListener | null,
): () => void {
  let previous: string | null = AppState.currentState ?? null;
  if (previous === 'active') void auth?.startAutoRefresh();
  const sub = AppState.addEventListener('change', (next) => {
    if (next === 'active') {
      void auth?.startAutoRefresh();
      if (previous !== 'active') runner?.onForeground();
    } else {
      void auth?.stopAutoRefresh();
    }
    previous = next;
  });
  return () => sub.remove();
}
