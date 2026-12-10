import type { Account, Category, Institution, Merchant, Movement } from './types';

/** Estado completo de las tablas sincronizables, incluidas las filas marcadas (§12). */
export interface StoreSnapshot {
  readonly institutions: readonly Institution[];
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly merchants: readonly Merchant[];
  readonly movements: readonly Movement[];
}

export const EMPTY_STORE: StoreSnapshot = {
  institutions: [],
  accounts: [],
  categories: [],
  merchants: [],
  movements: [],
};
