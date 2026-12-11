/**
 * Raíz: dependencias + TanStack Query (composition.ts), avisos globales con "Deshacer" y la pila.
 * Las pestañas comprueban el onboarding; el resto de pantallas se apilan encima.
 */
import { Stack } from 'expo-router';
import { AppProviders } from '@/composition';
import { NoticesProvider } from '@/features/shared/notices';

export default function RootLayout() {
  return (
    <AppProviders>
      <NoticesProvider>
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="movements" options={{ title: 'Movimientos' }} />
          <Stack.Screen
            name="movement/new"
            options={{ title: 'Nuevo movimiento', presentation: 'modal' }}
          />
          <Stack.Screen name="movement/[id]" options={{ title: 'Movimiento' }} />
          <Stack.Screen
            name="movement/edit/[id]"
            options={{ title: 'Editar movimiento', presentation: 'modal' }}
          />
          <Stack.Screen
            name="account/new"
            options={{ title: 'Nueva cuenta', presentation: 'modal' }}
          />
          <Stack.Screen name="account/[id]" options={{ title: 'Cuenta' }} />
          <Stack.Screen
            name="account/edit/[id]"
            options={{ title: 'Editar cuenta', presentation: 'modal' }}
          />
          <Stack.Screen name="categories" options={{ title: 'Categorías' }} />
          <Stack.Screen name="merchants" options={{ title: 'Comercios' }} />
          <Stack.Screen name="institutions" options={{ title: 'Instituciones' }} />
          <Stack.Screen name="settings/account" options={{ title: 'Cuenta' }} />
          <Stack.Screen name="settings/privacy" options={{ title: 'Privacidad' }} />
          <Stack.Screen name="settings/export" options={{ title: 'Exportar a CSV' }} />
          <Stack.Screen name="settings/delete-data" options={{ title: 'Borrar todos los datos' }} />
          <Stack.Screen name="settings/currency" options={{ title: 'Moneda principal' }} />
        </Stack>
      </NoticesProvider>
    </AppProviders>
  );
}
