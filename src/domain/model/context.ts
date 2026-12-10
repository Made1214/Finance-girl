import type { Account, AccountId, Category, CategoryId, Merchant, MerchantId } from './types';

/** Catálogos que necesitan filtros, cálculos y validación (§5.1). */
export interface DomainContext {
  readonly accountsById: ReadonlyMap<AccountId, Account>;
  readonly categoriesById: ReadonlyMap<CategoryId, Category>;
  readonly merchantsById: ReadonlyMap<MerchantId, Merchant>;
}

export function makeDomainContext(input: {
  readonly accounts?: readonly Account[];
  readonly categories?: readonly Category[];
  readonly merchants?: readonly Merchant[];
}): DomainContext {
  return {
    accountsById: new Map((input.accounts ?? []).map((a) => [a.id, a])),
    categoriesById: new Map((input.categories ?? []).map((c) => [c.id, c])),
    merchantsById: new Map((input.merchants ?? []).map((m) => [m.id, m])),
  };
}
