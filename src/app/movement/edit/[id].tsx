import { useLocalSearchParams, useRouter } from 'expo-router';
import type { MovementId } from '@/domain';
import { MovementFormScreen } from '@/features/movements/MovementForm';

export default function EditMovementRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <MovementFormScreen key={id} editId={id as MovementId} onDone={() => router.back()} />;
}
