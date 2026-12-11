/**
 * Onboarding (DAT-04, F-01): Bienvenida → Moneda → Primera cuenta → Panel, en ≤ 3 pantallas.
 * Nada se guarda hasta "Empezar a usar": cerrar a mitad reinicia el onboarding sin crear cuentas
 * (CA-DAT-04-4). "Ya tengo cuenta" lleva a iniciar sesión (DAT-06).
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cleanName,
  currencyExponent,
  parseOpeningBalanceInput,
  validateAccount,
  type Account,
  type AccountId,
  type AccountKind,
  type CurrencyCode,
} from '@/domain';
import { ACCOUNT_KINDS } from '@/features/accounts/AccountForm';
import { amountErrorMessage } from '@/features/movements/messages';
import { currencyName, regionCurrency, searchCurrencies } from '@/features/shared/currencyInfo';
import { useDeps } from '@/features/shared/deps';
import { useFormatter } from '@/features/shared/format';
import { ACCOUNT_KIND_LABEL, TX } from '@/features/shared/labels';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import { AppText, Banner, Button, Chip, Screen, SegmentedControl, spacing, TextField } from '@/ui';

const ids = TestIds.onboarding;
type Step = 'welcome' | 'currency' | 'account';

export function OnboardingScreen(props: { readonly onFinished: () => void }) {
  const deps = useDeps();
  const router = useRouter();
  const suggested = regionCurrency(deps.region, deps.currencies);
  const [step, setStep] = useState<Step>('welcome');
  const [currency, setCurrency] = useState<CurrencyCode | null>(suggested);

  if (step === 'welcome') {
    return (
      <Screen
        testID="onboarding-welcome"
        footer={
          <View style={styles.footer}>
            <Button label="Empezar" onPress={() => setStep('currency')} testID={ids.start} />
            <Button
              label="Ya tengo cuenta"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/settings/account', params: { from: 'onboarding' } })
              }
              testID={ids.haveAccount}
            />
          </View>
        }
      >
        <AppText variant="title" accessibilityRole="header">
          Finance Girl
        </AppText>
        <AppText variant="subheading">Tus cuentas claras, en un solo lugar.</AppText>
        <AppText>
          Registra ingresos, gastos y transferencias en segundos y mira a dónde se va tu dinero.
          Todo funciona sin conexión.
        </AppText>
        <AppText tone="muted">{TX.TX19}</AppText>
      </Screen>
    );
  }
  if (step === 'currency') {
    return (
      <CurrencyStep
        value={currency}
        suggested={suggested}
        onChange={setCurrency}
        onBack={() => setStep('welcome')}
        onContinue={() => setStep('account')}
      />
    );
  }
  return (
    <FirstAccountStep
      currency={currency ?? ('USD' as CurrencyCode)}
      onBack={() => setStep('currency')}
      onFinished={props.onFinished}
    />
  );
}

function CurrencyStep(props: {
  value: CurrencyCode | null;
  suggested: CurrencyCode | null;
  onChange: (c: CurrencyCode) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { currencies } = useDeps();
  const [query, setQuery] = useState('');
  const found = searchCurrencies(query, currencies);
  const pinned = [props.value, props.suggested].filter((c): c is CurrencyCode => c !== null);
  const list =
    query.trim().length === 0
      ? [
          ...new Set([
            ...pinned,
            ...(['MXN', 'USD', 'EUR', 'COP', 'ARS', 'CLP', 'PEN'] as CurrencyCode[]).filter((c) =>
              found.includes(c),
            ),
          ]),
        ]
      : found.slice(0, 40);
  return (
    <Screen
      testID="onboarding-currency"
      footer={
        <View style={styles.footer}>
          <Button
            label="Continuar"
            onPress={props.onContinue}
            disabled={props.value === null}
            testID={ids.currencyContinue}
          />
          <Button label="Atrás" variant="ghost" onPress={props.onBack} />
        </View>
      }
    >
      <AppText variant="heading" accessibilityRole="header">
        ¿En qué moneda llevas tus cuentas?
      </AppText>
      <AppText tone="muted">
        Será la moneda de tu primera cuenta. Más adelante puedes crear cuentas en otras monedas; los
        totales se muestran siempre por moneda, sin conversiones.
      </AppText>
      <TextField
        label="Buscar moneda"
        value={query}
        onChangeText={setQuery}
        placeholder="Código o nombre, p. ej. MXN o peso"
        autoCapitalize="characters"
        autoCorrect={false}
        testID={ids.currencySearch}
      />
      {list.length === 0 ? <AppText tone="muted">No hay monedas que coincidan.</AppText> : null}
      <View style={styles.chips} accessibilityLabel="Monedas">
        {list.map((c) => (
          <Chip
            key={c}
            label={`${c} · ${currencyName(c)}`}
            selected={c === props.value}
            onPress={() => props.onChange(c)}
            testID={ids.currencyOption(c)}
          />
        ))}
      </View>
    </Screen>
  );
}

function FirstAccountStep(props: {
  currency: CurrencyCode;
  onBack: () => void;
  onFinished: () => void;
}) {
  const deps = useDeps();
  const fmt = useFormatter();
  const write = useWrite();
  const { currency } = props;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [balanceText, setBalanceText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const today = deps.clock.today();
  const isCard = kind === 'credit_card';
  const balance =
    balanceText.trim().length === 0
      ? ({ ok: true, value: 0 } as const)
      : parseOpeningBalanceInput(
          balanceText,
          currency,
          deps.numberLocale,
          isCard ? 'debt' : 'balance',
          deps.currencies,
        );
  const draft = {
    name: cleanName(name),
    kind,
    currency,
    openingBalanceMinor: balance.ok ? balance.value : 0,
    openingDate: today,
    institutionId: null,
    creditLimitMinor: null,
  };
  const result = validateAccount(draft, { movements: [], editing: null, table: deps.currencies });
  const nameError =
    submitted && result.errors.includes('NAME_EMPTY')
      ? 'Escribe un nombre, p. ej. "Principal".'
      : null;

  const finish = async (): Promise<void> => {
    setSubmitted(true);
    if (result.errors.length > 0 || !balance.ok || saving) return;
    setSaving(true);
    try {
      await write(['account', 'settings'], async (repos) => {
        const now = deps.clock.now();
        const account: Account = {
          id: deps.ids.uuid() as AccountId,
          ...draft,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        await repos.accounts.insert(account);
        await repos.settings.set(SETTING_KEYS.defaultCurrency, currency);
        await repos.settings.set(SETTING_KEYS.lastAccountId, account.id);
        await repos.settings.set(SETTING_KEYS.accountInvitePending, '1');
        await repos.settings.set(SETTING_KEYS.onboardingCompleted, '1');
      });
      props.onFinished();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };

  const exponent = currencyExponent(currency, deps.currencies);
  return (
    <Screen
      testID="onboarding-account"
      footer={
        <View style={styles.footer}>
          <Button
            label="Empezar a usar"
            onPress={() => void finish()}
            disabled={saving}
            testID={ids.finish}
          />
          <Button label="Atrás" variant="ghost" onPress={props.onBack} />
        </View>
      }
    >
      <AppText variant="heading" accessibilityRole="header">
        Tu primera cuenta
      </AppText>
      <AppText tone="muted">{`Moneda: ${currency} · ${currencyName(currency)}`}</AppText>
      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Principal"
        maxLength={60}
        error={nameError}
        testID={ids.accountName}
      />
      <SegmentedControl
        label="Tipo"
        value={kind}
        onChange={setKind}
        options={ACCOUNT_KINDS.map((k) => ({
          value: k,
          label: ACCOUNT_KIND_LABEL[k],
          testID: ids.accountKind(k),
        }))}
      />
      <TextField
        label={isCard ? 'Deuda actual (opcional)' : 'Saldo actual (opcional)'}
        value={balanceText}
        onChangeText={setBalanceText}
        keyboardType={exponent === 0 ? 'number-pad' : 'decimal-pad'}
        help="Es tu punto de partida: no cuenta como ingreso."
        error={balance.ok ? null : amountErrorMessage(balance.error, currency, fmt)}
        testID={ids.accountBalance}
      />
      {failed ? <Banner tone="error" message={TX.V17} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
