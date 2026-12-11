import { useLocalSearchParams } from 'expo-router';
import type { AccountId } from '@/domain';
import { AccountDetailScreen } from '@/features/accounts/AccountDetailScreen';

export default function AccountDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AccountDetailScreen key={id} id={id as AccountId} />;
}
