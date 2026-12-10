import type { Account, Category, DeviceId, Institution, Merchant, Movement } from '../model/types';

/** Tablas sincronizables (§12.1). */
export type SyncEntity = 'institution' | 'account' | 'category' | 'merchant' | 'movement';

/** Orden de aplicación de un lote: padres antes que hijos (§12.3, paso 2). */
export const SYNC_APPLY_ORDER: readonly SyncEntity[] = [
  'institution',
  'account',
  'category',
  'merchant',
  'movement',
];

export interface EntityRowMap {
  readonly institution: Institution;
  readonly account: Account;
  readonly category: Category;
  readonly merchant: Merchant;
  readonly movement: Movement;
}

/**
 * Versión de una fila en tránsito: su estado completo (incluido deletedAt) y el dispositivo que
 * la escribió, desempate de LWW (§12.2, §12.3).
 */
export type SyncRowOf<E extends SyncEntity> = {
  readonly entity: E;
  readonly row: EntityRowMap[E];
  readonly deviceId: DeviceId;
};
export type SyncRow = { [E in SyncEntity]: SyncRowOf<E> }[SyncEntity];

/** Clave única entidad + id. */
export function syncKey(
  r: Pick<SyncRow, 'entity'> & { readonly row: { readonly id: string } },
): string {
  return `${r.entity}:${r.row.id}`;
}
