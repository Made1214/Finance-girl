/** Registro (MOV-01..04). Parámetros opcionales: type, refundOf, to, account, amountMinor. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MOVEMENT_TYPES, type AccountId, type MovementId, type MovementType } from '@/domain';
import { MovementFormScreen, type MovementFormParams } from '@/features/movements/MovementForm';

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default function NewMovementRoute() {
  const raw = useLocalSearchParams();
  const router = useRouter();
  const type = one(raw.type);
  const amount = Number(one(raw.amountMinor));
  const params: MovementFormParams = {
    type: MOVEMENT_TYPES.includes(type as MovementType) ? (type as MovementType) : undefined,
    refundOf: one(raw.refundOf) as MovementId | undefined,
    to: one(raw.to) as AccountId | undefined,
    account: one(raw.account) as AccountId | undefined,
    amountMinor: Number.isSafeInteger(amount) && amount > 0 ? amount : undefined,
  };
  return <MovementFormScreen params={params} onDone={() => router.back()} />;
}
