/** Textos del estado de sincronización (TX-20, DAT-06). */
import type { UtcTimestamp } from '@/domain';
import type { SyncStatus } from '@/features/account/services';

function ago(from: UtcTimestamp, now: UtcTimestamp): string {
  const minutes = Math.max(0, Math.floor((Date.parse(now) - Date.parse(from)) / 60_000));
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** "Sincronizado" solo sin cambios pendientes (docs/TESTING.md §4.2, punto 6). */
export function syncStatusText(status: SyncStatus, now: UtcTimestamp): string {
  switch (status.phase) {
    case 'local-only':
      return 'Solo en este teléfono';
    case 'syncing':
      return 'Sincronizando…';
    case 'offline':
      return status.pendingChanges > 0
        ? `Sin conexión · Pendiente de sincronizar (${status.pendingChanges})`
        : 'Sin conexión';
    case 'error':
      return status.pendingChanges > 0
        ? `No se pudo sincronizar · Pendiente de sincronizar (${status.pendingChanges})`
        : 'No se pudo sincronizar; se reintentará';
    case 'idle':
      if (status.pendingChanges > 0) return `Pendiente de sincronizar (${status.pendingChanges})`;
      return status.lastSyncedAt === null
        ? 'Sincronizado'
        : `Sincronizado ${ago(status.lastSyncedAt, now)}`;
  }
}
