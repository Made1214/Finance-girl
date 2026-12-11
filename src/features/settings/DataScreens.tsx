/**
 * Pantallas de datos: Privacidad (DAT-03, CA-DAT-03-1), Exportar CSV (DAT-02 vía ExportService),
 * Borrar todos los datos (CA-DAT-03-2/3, TX-09) y Moneda principal.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CurrencyCode } from '@/domain';
import { currencyName, searchCurrencies } from '@/features/shared/currencyInfo';
import { useDeps } from '@/features/shared/deps';
import { TX } from '@/features/shared/labels';
import { useSetting } from '@/features/shared/queries';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import { AppText, Banner, Button, Card, Chip, Screen, Section, spacing, TextField } from '@/ui';
import type { ExportResult } from './services';

const ids = TestIds.settings;

/** Las 4 afirmaciones de CA-DAT-03-1 (TX-11, TX-19, D-17, D-21). */
export const PRIVACY_STATEMENTS: readonly { title: string; body: string }[] = [
  {
    title: 'Sin cuenta, todo se queda en tu teléfono',
    body: 'Si no creas una cuenta, tus cuentas y movimientos se guardan solo en este dispositivo. No se envían a ningún servidor.',
  },
  {
    title: 'Con cuenta, una copia protegida solo para ti',
    body: 'Si creas una cuenta, se guarda una copia cifrada en tránsito y en reposo en nuestro servidor (Supabase), visible solo para tu cuenta. No vendemos tus datos ni los compartimos con terceros para publicidad.',
  },
  {
    title: 'Cambiar de teléfono',
    body: 'Para pasar tus datos a otro teléfono basta con instalar Finance Girl e iniciar sesión, también entre Android e iPhone.',
  },
  {
    title: 'Exportar o eliminar',
    body: 'Puedes exportar tus datos a CSV en Ajustes → Exportar a CSV. Para eliminar tu cuenta y sus datos del servidor, ve a Ajustes → Cuenta → Eliminar cuenta. Para borrar los datos de este teléfono, usa Ajustes → Borrar todos los datos.',
  },
];

export function PrivacyScreen() {
  const { auth } = useDeps();
  const session = useSyncExternalStore(
    (l) => auth.subscribe(l),
    () => auth.getSession(),
  );
  return (
    <Screen testID="settings-privacy-screen">
      <Banner message={session === null ? TX.TX11_LOCAL : TX.TX11_SIGNED_IN} />
      {PRIVACY_STATEMENTS.map((s) => (
        <Section key={s.title} title={s.title}>
          <AppText>{s.body}</AppText>
        </Section>
      ))}
      <AppText tone="muted">{TX.TX19}</AppText>
    </Screen>
  );
}

export function ExportScreen() {
  const { exporter } = useDeps();
  const hasData = useQuery({ queryKey: ['export', 'hasData'], queryFn: () => exporter.hasData() });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      setResult(await exporter.exportCsv());
    } catch {
      setResult({ ok: false, error: 'FAILED' });
    } finally {
      setBusy(false);
    }
  };
  const empty = hasData.data === false;
  return (
    <Screen testID="settings-export-screen">
      <AppText>
        Se genera un archivo con dos CSV: tus movimientos y tus cuentas (incluidas las archivadas).
        Los importes se exportan exactos, sin redondeos.
      </AppText>
      <Button
        label={busy ? 'Exportando…' : 'Exportar'}
        onPress={() => void run()}
        disabled={busy || hasData.data !== true}
        accessibilityHint={empty ? 'No hay datos para exportar.' : undefined}
      />
      {empty ? <AppText tone="muted">No hay datos para exportar.</AppText> : null}
      {result !== null && result.ok ? (
        <Card accessibilityLabel={`Exportación lista: ${result.fileName}. ${TX.TX12}`}>
          <AppText variant="bodyStrong">{`Listo: ${result.fileName}`}</AppText>
          <AppText tone="muted">
            {`${result.movementRows} movimientos · ${result.accountRows} cuentas`}
          </AppText>
          <AppText>{TX.TX12}</AppText>
        </Card>
      ) : null}
      {result !== null && !result.ok && result.error !== 'CANCELLED' ? (
        <Banner
          tone="error"
          message={
            result.error === 'NO_DATA'
              ? 'No hay datos para exportar.'
              : 'No se pudo exportar. Inténtalo de nuevo.'
          }
        />
      ) : null}
    </Screen>
  );
}

const DELETE_WORD = 'BORRAR';

export function DeleteDataScreen(props: { readonly onDeleted: () => void }) {
  const { maintenance } = useDeps();
  const router = useRouter();
  const write = useWrite();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const confirm = async (): Promise<void> => {
    if (text !== DELETE_WORD || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await maintenance.wipeAllLocalData();
      await write(['all'], async () => undefined);
      props.onDeleted();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Screen testID="settings-delete-all-screen">
      <Banner tone="warning" title="Borrar todos los datos" message={TX09} />
      <Button
        label="Exportar antes"
        variant="secondary"
        onPress={() => router.push('/settings/export')}
      />
      <TextField
        label={`Escribe ${DELETE_WORD} para confirmar`}
        value={text}
        onChangeText={setText}
        autoCapitalize="characters"
        autoCorrect={false}
        testID={ids.deleteAllInput}
      />
      {failed ? <Banner tone="error" message="No se pudo borrar. Inténtalo de nuevo." /> : null}
      <View style={styles.actions}>
        <Button
          label="Borrar"
          variant="danger"
          onPress={() => void confirm()}
          disabled={text !== DELETE_WORD || busy}
          testID={ids.deleteAllConfirm}
        />
        <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

export const TX09 =
  'Se borrarán todas tus cuentas, movimientos, categorías personalizadas y comercios de este teléfono. No se puede deshacer. Si iniciaste sesión, se cerrará la sesión y la copia de tu cuenta se conserva (para borrarla, elimina la cuenta). Te recomendamos exportar antes. Escribe BORRAR para confirmar.';

export function DefaultCurrencyScreen() {
  const { currencies } = useDeps();
  const write = useWrite();
  const current = useSetting(SETTING_KEYS.defaultCurrency).data ?? null;
  const [query, setQuery] = useState('');
  const list = searchCurrencies(query, currencies).slice(0, 40);
  return (
    <Screen testID="settings-currency-screen">
      <AppText>
        Es la moneda que se propone al crear una cuenta. No cambia la moneda de las cuentas que ya
        existen.
      </AppText>
      <TextField
        label="Buscar moneda"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <View style={styles.chips} accessibilityLabel="Monedas">
        {list.map((c: CurrencyCode) => (
          <Chip
            key={c}
            label={`${c} · ${currencyName(c)}`}
            selected={c === current}
            onPress={() =>
              void write(['settings'], async (repos) => {
                await repos.settings.set(SETTING_KEYS.defaultCurrency, c);
              })
            }
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
