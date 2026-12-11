import { useRouter } from 'expo-router';
import { DeleteDataScreen } from '@/features/settings/DataScreens';

export default function DeleteDataRoute() {
  const router = useRouter();
  // Tras el borrado total no quedan ajustes: las pestañas redirigen al onboarding (CA-DAT-03-2).
  return <DeleteDataScreen onDeleted={() => router.dismissTo('/')} />;
}
