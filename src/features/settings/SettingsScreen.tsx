/**
 * Ajustes: cuenta y sincronización (DAT-05..07), moneda principal, catálogos (MOV-07, MOV-08,
 * instituciones), exportar CSV (DAT-02), privacidad (TX-11/TX-19) y borrado total (DAT-03).
 */
import { useRouter, type Href } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { useDeps } from '@/features/shared/deps';
import { useSetting } from '@/features/shared/queries';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { TestIds } from '@/testing/testIds';
import { ListRow, Screen, Section } from '@/ui';
import { syncStatusText } from './syncText';

const ids = TestIds.settings;

export function SettingsScreen() {
  const router = useRouter();
  const { auth, sync, clock } = useDeps();
  const session = useSyncExternalStore(
    (l) => auth.subscribe(l),
    () => auth.getSession(),
  );
  const status = useSyncExternalStore(
    (l) => sync.subscribe(l),
    () => sync.getStatus(),
  );
  const currency = useSetting(SETTING_KEYS.defaultCurrency).data;
  const go = (href: Href) => () => router.push(href);
  return (
    <Screen testID="settings-screen">
      <Section title="Cuenta y respaldo">
        <ListRow
          title="Cuenta"
          subtitle={
            session === null
              ? 'Sin cuenta: tus datos están solo en este teléfono'
              : `${session.email ?? 'Sesión iniciada'} · ${syncStatusText(status, clock.now())}`
          }
          onPress={go('/settings/account')}
          accessibilityHint="Inicia sesión, sincroniza o cierra sesión"
          testID={ids.account}
        />
      </Section>
      <Section title="Preferencias">
        <ListRow
          title="Moneda principal"
          subtitle={currency ?? 'Sin elegir'}
          onPress={go('/settings/currency')}
        />
        <ListRow
          title="Categorías"
          subtitle="Crear, renombrar y archivar"
          onPress={go('/categories')}
        />
        <ListRow title="Comercios" subtitle="Renombrar y fusionar" onPress={go('/merchants')} />
        <ListRow
          title="Instituciones"
          subtitle="Bancos y emisores de tarjetas"
          onPress={go('/institutions')}
        />
      </Section>
      <Section title="Tus datos">
        <ListRow
          title="Exportar a CSV"
          subtitle="Movimientos y cuentas en un archivo"
          onPress={go('/settings/export')}
          testID={ids.exportCsv}
        />
        <ListRow
          title="Privacidad"
          subtitle="Qué datos se guardan y dónde"
          onPress={go('/settings/privacy')}
          testID={ids.privacy}
        />
        <ListRow
          title="Borrar todos los datos"
          subtitle="Elimina cuentas y movimientos de este teléfono"
          onPress={go('/settings/delete-data')}
          testID={ids.deleteAll}
        />
      </Section>
    </Screen>
  );
}
