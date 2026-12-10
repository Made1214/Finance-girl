/**
 * Puertos de persistencia (ARCHITECTURE §3.2). Solo tipos: los implementan src/data (SQLite)
 * y src/fixtures (memoria). Todas las lecturas excluyen filas con deletedAt (D-21) salvo las de
 * sincronización, que las incluyen.
 */
import type { MinorUnits } from '../money/money';
import type { AccountBalanceBucket } from '../calc/balance';
import type { AmountBucket } from '../calc/buckets';
import type { MovementFilter } from '../filter/filter';
import type { DeletedMovementSnapshot } from '../model/commands';
import type {
  Account,
  AccountId,
  Category,
  CategoryId,
  CategoryKind,
  CivilDate,
  Institution,
  InstitutionId,
  Merchant,
  MerchantId,
  Movement,
  MovementId,
} from '../model/types';

/** Cursor keyset del orden canónico (occurred_on, created_at, id) DESC (C-02). */
export interface MovementCursor {
  readonly occurredOn: Movement['occurredOn'];
  readonly createdAt: Movement['createdAt'];
  readonly id: MovementId;
}

export interface Page<T> {
  readonly items: readonly T[];
  /** null si no hay más. */
  readonly next: MovementCursor | null;
}

export interface MovementRepository {
  /** Lista del historial en orden canónico. */
  page(filter: MovementFilter, cursor?: MovementCursor, limit?: number): Promise<Page<Movement>>;
  /**
   * Buckets de §5.3 para el filtro (sin texto: si hay texto, el dominio aplica matchesFilter).
   * Debe lanzar AmountOverflow si un SUM no es entero seguro (D-02).
   */
  buckets(filter: MovementFilter): Promise<readonly AmountBucket[]>;
  getById(id: MovementId): Promise<Movement | null>;
  /** Reembolsos vivos enlazados a un gasto (validación de §5.6 dentro de la transacción). */
  refundsOf(expenseId: MovementId): Promise<readonly Movement[]>;
  /** D-06: monto del gasto − Σ reembolsos vivos enlazados. */
  refundableRemaining(expenseId: MovementId): Promise<MinorUnits>;
  insert(m: Movement): Promise<void>;
  update(m: Movement): Promise<void>;
  /** Tombstone + desenlace de reembolsos en la misma transacción (§6.7, §12.1). */
  delete(id: MovementId): Promise<DeletedMovementSnapshot>;
  /** Deshacer: limpia deletedAt y reenlaza (R-01). */
  restore(s: DeletedMovementSnapshot): Promise<void>;
}

export interface AccountRepository {
  list(opts?: { readonly includeArchived?: boolean }): Promise<readonly Account[]>;
  getById(id: AccountId): Promise<Account | null>;
  insert(a: Account): Promise<void>;
  update(a: Account): Promise<void>;
  /** D-09 */
  setArchived(id: AccountId, archived: boolean): Promise<void>;
  /** Lanza si la cuenta tiene movimientos vivos (D-09, INV-10). */
  delete(id: AccountId): Promise<void>;
  /** Efectos por cuenta hasta asOf (D-07); se combinan con computeBalances. */
  balanceBuckets(asOf: CivilDate): Promise<readonly AccountBalanceBucket[]>;
}

export interface CategoryRepository {
  list(opts?: {
    readonly kind?: CategoryKind;
    readonly includeArchived?: boolean;
  }): Promise<readonly Category[]>;
  getById(id: CategoryId): Promise<Category | null>;
  insert(c: Category): Promise<void>;
  update(c: Category): Promise<void>;
  setArchived(id: CategoryId, archived: boolean): Promise<void>;
}

export interface MerchantRepository {
  /** Autocompletado por prefijo normalizado (D-13). */
  search(prefix: string, limit?: number): Promise<readonly Merchant[]>;
  getById(id: MerchantId): Promise<Merchant | null>;
  findByNormalizedName(normalizedName: string): Promise<Merchant | null>;
  insert(m: Merchant): Promise<void>;
  update(m: Merchant): Promise<void>;
  /** MOV-08: mueve los movimientos de `from` a `into` y marca `from` como borrado. */
  merge(from: MerchantId, into: MerchantId): Promise<void>;
}

export interface InstitutionRepository {
  list(): Promise<readonly Institution[]>;
  getById(id: InstitutionId): Promise<Institution | null>;
  insert(i: Institution): Promise<void>;
  update(i: Institution): Promise<void>;
  /** Desasocia sus cuentas en la misma transacción (§6.4). */
  delete(id: InstitutionId): Promise<void>;
}

export interface SettingsRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface Repositories {
  readonly movements: MovementRepository;
  readonly accounts: AccountRepository;
  readonly categories: CategoryRepository;
  readonly merchants: MerchantRepository;
  readonly institutions: InstitutionRepository;
  readonly settings: SettingsRepository;
}

/** Toda escritura pasa por aquí: una transacción SQL (ARCHITECTURE §3.2). */
export interface UnitOfWork {
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}
