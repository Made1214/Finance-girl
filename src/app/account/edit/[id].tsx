import { useLocalSearchParams, useRouter } from 'expo-router';
import type { AccountId } from '@/domain';
import { AccountFormScreen } from '@/features/accounts/AccountForm';

export default function EditAccountRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <AccountFormScreen key={id} editId={id as AccountId} onDone={() => router.back()} />;
}
