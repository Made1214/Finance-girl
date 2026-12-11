import { useLocalSearchParams, useRouter } from 'expo-router';
import { AccountSettingsScreen } from '@/features/settings/AccountSettingsScreen';

export default function AccountSettingsRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const router = useRouter();
  return (
    <AccountSettingsScreen
      fromOnboarding={from === 'onboarding'}
      onSignedInFromOnboarding={() => router.replace('/')}
    />
  );
}
