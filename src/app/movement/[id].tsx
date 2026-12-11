import { useLocalSearchParams } from 'expo-router';
import type { MovementId } from '@/domain';
import { MovementDetailScreen } from '@/features/movements/MovementDetailScreen';

export default function MovementDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MovementDetailScreen key={id} id={id as MovementId} />;
}
