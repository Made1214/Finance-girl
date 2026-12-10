import type { CategoryId, CategoryKind } from './types';

export interface SeedCategory {
  readonly id: CategoryId;
  readonly kind: CategoryKind;
  readonly sortOrder: number;
  readonly name: string;
}

const seed = (kind: CategoryKind, sortOrder: number, name: string, id: string): SeedCategory => ({
  id: id as CategoryId,
  kind,
  sortOrder,
  name,
});

/** Categorías iniciales v1 con UUID fijos, iguales en todas las instalaciones (§3.6). */
export const SEED_CATEGORIES: readonly SeedCategory[] = [
  seed('expense', 10, 'Comida', 'd408ccaa-2e2c-40bb-8d69-e7a9e438a83c'),
  seed('expense', 20, 'Supermercado', '47e34339-857c-48bc-88ae-8d8e0c190332'),
  seed('expense', 30, 'Transporte', '942453c0-5f98-4198-b55e-8c604fac5c71'),
  seed('expense', 40, 'Vivienda', '5bb30053-10a2-4f3a-b588-b8d8823dd38f'),
  seed('expense', 50, 'Servicios', '79b8cb82-e33b-4617-ba26-9b62ad45448b'),
  seed('expense', 60, 'Salud', '7a77e5c6-053f-45a2-8ea8-4c71d603ad6b'),
  seed('expense', 70, 'Educación', '8cb9fc53-752d-4c4a-8220-03bc5cb0e567'),
  seed('expense', 80, 'Ocio', 'a2070105-7ad7-4683-87c5-9e1eac24b3b2'),
  seed('expense', 90, 'Compras', '3870911b-6375-4ffb-a359-c5d132c74e83'),
  seed('expense', 100, 'Cuidado personal', 'e83a898f-dc6b-4e2c-a3e2-6e991bdd3717'),
  seed('expense', 110, 'Regalos', '5f75a716-938a-4157-845f-e2918dcc258c'),
  seed('expense', 999, 'Otros gastos', 'c9a6aa53-3c43-4f36-8df0-6f7598cd6bdd'),
  seed('income', 10, 'Salario', '1368fd75-ef3f-40ea-a167-cb0b24592dc2'),
  seed('income', 20, 'Trabajo independiente', '0a8935c5-690e-48bd-a846-fd7f96cfe488'),
  seed('income', 30, 'Ventas', 'a962f99d-5301-428c-9e15-1dbbd38dd280'),
  seed('income', 40, 'Intereses', '4efdf8d6-55e0-49cb-8731-ad19d33c7ef7'),
  seed('income', 50, 'Regalos recibidos', 'fd209bd3-6c2c-41ea-861b-35eae3b3debc'),
  seed('income', 999, 'Otros ingresos', 'ee478d60-593a-4d7e-aedb-a6521fccf47c'),
];
