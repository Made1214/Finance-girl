import { InvalidArgument } from '../errors';
import type {
  AccountId,
  CategoryId,
  DeviceId,
  InstitutionId,
  MerchantId,
  MovementId,
} from './types';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** UUID v4 en minúsculas, 36 caracteres (§3.1). */
export function isUuidV4(s: string): boolean {
  return UUID_V4_RE.test(s);
}

function brandId<T extends string>(s: string): T {
  if (!isUuidV4(s)) throw new InvalidArgument(`Invalid UUID v4: ${s}`);
  return s as T;
}

export const asInstitutionId = (s: string): InstitutionId => brandId<InstitutionId>(s);
export const asAccountId = (s: string): AccountId => brandId<AccountId>(s);
export const asCategoryId = (s: string): CategoryId => brandId<CategoryId>(s);
export const asMerchantId = (s: string): MerchantId => brandId<MerchantId>(s);
export const asMovementId = (s: string): MovementId => brandId<MovementId>(s);
export const asDeviceId = (s: string): DeviceId => brandId<DeviceId>(s);
