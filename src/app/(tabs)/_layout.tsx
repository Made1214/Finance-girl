/** Pestañas principales. Sin onboarding completado se redirige a él (DAT-04, CA-DAT-04-5). */
import { Redirect, Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { useSetting } from '@/features/shared/queries';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { TestIds } from '@/testing/testIds';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return (
      <Text style={{ color, fontSize: 18 }} accessible={false} importantForAccessibility="no">
        {glyph}
      </Text>
    );
  };

export default function TabsLayout() {
  const onboarded = useSetting(SETTING_KEYS.onboardingCompleted);
  // Mientras se recarga tras una escritura no se redirige con el valor viejo.
  if (onboarded.isPending || (onboarded.isFetching && onboarded.data !== '1')) return null;
  if (onboarded.data !== '1') return <Redirect href="/onboarding" />;
  return (
    <Tabs backBehavior="history">
      <Tabs.Screen
        name="index"
        options={{ title: 'Panel', tabBarButtonTestID: TestIds.tabs.panel, tabBarIcon: icon('▦') }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Movimientos',
          tabBarButtonTestID: TestIds.tabs.history,
          tabBarIcon: icon('☰'),
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'Cuentas',
          tabBarButtonTestID: TestIds.tabs.accounts,
          tabBarIcon: icon('▤'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarButtonTestID: TestIds.tabs.settings,
          tabBarIcon: icon('⚙'),
        }}
      />
    </Tabs>
  );
}
