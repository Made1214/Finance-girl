import { useRouter } from 'expo-router';
import { AccountFormScreen } from '@/features/accounts/AccountForm';

export default function NewAccountRoute() {
  const router = useRouter();
  return <AccountFormScreen onDone={() => router.back()} />;
}
