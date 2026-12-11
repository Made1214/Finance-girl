/**
 * Alta y edición de cuenta (CTA-01, CTA-02): nombre, tipo, moneda (bloqueada si tiene
 * movimientos, D-15), saldo inicial (en tarjeta, "Deuda actual", D-05), fecha de apertura (R-06,
 * aviso BEFORE_OPENING_DATE), institución (no en efectivo, D-14) y límite de crédito.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cleanName,
  currencyExponent,
  isCivilDate,
  NO_FILTER,
  normalizeName,
  parseAmountInput,
  parseOpeningBalanceInput,
  validateAccount,
  type Account,
  type AccountId,
  type AccountKind,
  type AccountValidationCode,
  type CivilDate,
  type CurrencyCode,
  type Institution,
  type InstitutionId,
  type ParseAmountError,
  type Repositories,
} from '@/domain';
import { useDeps, type AppDependencies } from '@/features/shared/deps';
import { currencyName, searchCurrencies } from '@/features/shared/currencyInfo';
import { formatLongDate, useFormatter } from '@/features/shared/format';
import { ACCOUNT_KIND_LABEL, TX } from '@/features/shared/labels';
import { loadAll, useAccounts, useInstitutions, useSetting } from '@/features/shared/queries';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { useWrite } from '@/features/shared/write';
import { amountErrorMessage } from '@/features/movements/messages';
import { TestIds } from '@/testing/testIds';
import { AppText, Banner, Button, Chip, Screen, SegmentedControl, spacing, TextField } from '@/ui';

const ids = TestIds.accounts.form;
export const ACCOUNT_KINDS: readonly AccountKind[] = ['bank', 'cash', 'credit_card'];

export function accountErrorMessage(code: AccountValidationCode): string {
  switch (code) {
    case 'NAME_EMPTY':
      return 'Escribe un nombre para la cuenta.';
    case 'NAME_TOO_LONG':
      return 'El nombre admite hasta 60 caracteres.';
    case 'CURRENCY_NOT_SELECTABLE':
      return 'Elige una moneda de la lista.';
    case 'CURRENCY_LOCKED':
      return 'La moneda no se puede cambiar porque la cuenta tiene movimientos.';
    case 'OPENING_BALANCE_OUT_OF_RANGE':
      return 'El saldo inicial supera el límite admitido.';
    case 'INVALID_DATE':
      return 'Escribe la fecha como AAAA-MM-DD.';
    case 'INSTITUTION_NOT_ALLOWED':
      return 'Una cuenta de efectivo no tiene institución.';
    case 'CREDIT_LIMIT_NOT_ALLOWED':
      return 'Solo las tarjetas de crédito tienen límite.';
    case 'CREDIT_LIMIT_OUT_OF_RANGE':
      return 'El límite debe ser mayor que cero y no superar el máximo admitido.';
  }
}

/** Texto editable de un monto en unidades menores (sin signo). */
export function minorToInput(amountMinor: number, exponent: number, decimal: string): string {
  const digits = String(Math.abs(amountMinor)).padStart(exponent + 1, '0');
  if (exponent === 0) return digits;
  const cut = digits.length - exponent;
  const frac = digits.slice(cut);
  return /^0+$/.test(frac) ? digits.slice(0, cut) : `${digits.slice(0, cut)}${decimal}${frac}`;
}

/** Busca o crea la institución por nombre normalizado (único). */
export async function resolveInstitution(
  repos: Repositories,
  deps: Pick<AppDependencies, 'clock' | 'ids'>,
  name: string,
): Promise<InstitutionId | null> {
  const clean = cleanName(name).slice(0, 60);
  if (clean.length === 0) return null;
  const normalized = normalizeName(clean);
  const existing = (await repos.institutions.list()).find(
    (i) => i.deletedAt === null && i.normalizedName === normalized,
  );
  if (existing !== undefined) return existing.id;
  const now = deps.clock.now();
  const created: Institution = {
    id: deps.ids.uuid() as InstitutionId,
    name: clean,
    normalizedName: normalized,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await repos.institutions.insert(created);
  return created.id;
}

export function AccountFormScreen(props: {
  readonly editId?: AccountId;
  readonly onDone: () => void;
}) {
  const { repositories, clock } = useDeps();
  const accounts = useAccounts().data;
  const institutions = useInstitutions().data;
  const defaultCurrency = useSetting(SETTING_KEYS.defaultCurrency);
  const editing =
    props.editId === undefined ? null : (accounts?.find((a) => a.id === props.editId) ?? null);
  const movements = useQuery({
    queryKey: ['movements', 'account-all', props.editId ?? null],
    queryFn: () =>
      props.editId === undefined
        ? Promise.resolve([])
        : loadAll(repositories, { ...NO_FILTER, accountIds: [props.editId] }),
  });
  if (
    accounts === undefined ||
    institutions === undefined ||
    defaultCurrency.isPending ||
    movements.data === undefined
  ) {
    return (
      <Screen>
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  if (props.editId !== undefined && editing === null) {
    return (
      <Screen>
        <Banner tone="error" message="Esta cuenta ya no existe." />
      </Screen>
    );
  }
  const fallbackCurrency =
    (defaultCurrency.data as CurrencyCode | null) ??
    accounts.find((a) => a.deletedAt === null)?.currency ??
    ('USD' as CurrencyCode);
  return (
    <AccountForm
      editing={editing}
      institutions={institutions.filter((i) => i.deletedAt === null)}
      movements={movements.data}
      defaultCurrency={fallbackCurrency}
      today={clock.today()}
      onDone={props.onDone}
    />
  );
}

function AccountForm(props: {
  readonly editing: Account | null;
  readonly institutions: readonly Institution[];
  readonly movements: Parameters<typeof validateAccount>[1]['movements'];
  readonly defaultCurrency: CurrencyCode;
  readonly today: CivilDate;
  readonly onDone: () => void;
}) {
  const deps = useDeps();
  const { numberLocale, currencies } = deps;
  const write = useWrite();
  const fmt = useFormatter();
  const { editing } = props;
  const initialCurrency = editing?.currency ?? props.defaultCurrency;
  const exp = (c: CurrencyCode): number => {
    try {
      return currencyExponent(c, currencies);
    } catch {
      return 2;
    }
  };
  const [name, setName] = useState(editing?.name ?? '');
  const [kind, setKind] = useState<AccountKind>(editing?.kind ?? 'bank');
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [currencyQuery, setCurrencyQuery] = useState('');
  const [balanceText, setBalanceText] = useState(
    editing === null
      ? ''
      : `${editing.openingBalanceMinor < 0 && editing.kind !== 'credit_card' ? '-' : ''}${minorToInput(editing.openingBalanceMinor, exp(editing.currency), numberLocale.decimal)}`,
  );
  const [openingDate, setOpeningDate] = useState<string>(editing?.openingDate ?? props.today);
  const [institutionText, setInstitutionText] = useState(
    props.institutions.find((i) => i.id === editing?.institutionId)?.name ?? '',
  );
  const [limitText, setLimitText] = useState(
    editing?.creditLimitMinor != null
      ? minorToInput(editing.creditLimitMinor, exp(editing.currency), numberLocale.decimal)
      : '',
  );
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const currencyLocked = editing !== null && props.movements.some((m) => m.deletedAt === null);
  const isCard = kind === 'credit_card';
  const balance =
    balanceText.trim().length === 0
      ? ({ ok: true, value: 0 } as const)
      : parseOpeningBalanceInput(
          balanceText,
          currency,
          numberLocale,
          isCard ? 'debt' : 'balance',
          currencies,
        );
  const limit =
    !isCard || limitText.trim().length === 0
      ? ({ ok: true, value: null } as const)
      : parseAmountInput(limitText, currency, numberLocale, currencies);
  const institutionName = kind === 'cash' ? '' : cleanName(institutionText);
  const existingInstitution = props.institutions.find(
    (i) => i.normalizedName === normalizeName(institutionName),
  );
  const draft = {
    name: cleanName(name),
    kind,
    currency,
    openingBalanceMinor: balance.ok ? balance.value : 0,
    openingDate: openingDate as CivilDate,
    // Una institución nueva aún no tiene id: para validar basta con saber si habrá una.
    institutionId:
      institutionName.length === 0
        ? null
        : (existingInstitution?.id ?? ('pending' as InstitutionId)),
    creditLimitMinor: isCard && limit.ok ? limit.value : null,
  };
  const result = validateAccount(draft, { movements: props.movements, editing, table: currencies });
  const balanceError: ParseAmountError | null = balance.ok ? null : balance.error;
  const limitError: ParseAmountError | null = limit.ok ? null : limit.error;
  const dateError = isCivilDate(openingDate) ? null : 'Escribe la fecha como AAAA-MM-DD.';
  const errorFor = (codes: readonly AccountValidationCode[]): string | null => {
    const c = result.errors.find((e) => codes.includes(e));
    return c === undefined ? null : accountErrorMessage(c);
  };
  const blocking = result.errors.length > 0 || balanceError !== null || limitError !== null;
  const show = (msg: string | null, always = false): string | null =>
    submitted || always ? msg : null;
  const currencyOptions = searchCurrencies(currencyQuery, currencies).slice(
    0,
    currencyQuery.trim().length === 0 ? 8 : 30,
  );

  const save = async (): Promise<void> => {
    setSubmitted(true);
    if (blocking || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await write(['account', 'institution', 'settings'], async (repos) => {
        const institutionId =
          kind === 'cash' ? null : await resolveInstitution(repos, deps, institutionName);
        const now = deps.clock.now();
        const row: Account = {
          id: editing?.id ?? (deps.ids.uuid() as AccountId),
          name: draft.name,
          kind,
          currency,
          openingBalanceMinor: draft.openingBalanceMinor,
          openingDate: draft.openingDate,
          institutionId,
          creditLimitMinor: draft.creditLimitMinor,
          archivedAt: editing?.archivedAt ?? null,
          createdAt: editing?.createdAt ?? now,
          updatedAt: now,
          deletedAt: null,
        };
        if (editing === null) await repos.accounts.insert(row);
        else await repos.accounts.update(row);
      });
      props.onDone();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <Screen
      testID="account-form"
      footer={
        <Button
          label={editing === null ? 'Crear cuenta' : 'Guardar'}
          onPress={() => void save()}
          disabled={saving}
          testID={ids.save}
        />
      }
    >
      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        maxLength={60}
        autoCapitalize="sentences"
        error={show(errorFor(['NAME_EMPTY', 'NAME_TOO_LONG']))}
        testID={ids.name}
      />
      <SegmentedControl
        label="Tipo de cuenta"
        value={kind}
        onChange={setKind}
        options={ACCOUNT_KINDS.map((k) => ({
          value: k,
          label: ACCOUNT_KIND_LABEL[k],
          testID: ids.kind(k),
        }))}
      />
      <View style={styles.group}>
        <TextField
          label={`Moneda: ${currency} · ${currencyName(currency)}`}
          value={currencyQuery}
          onChangeText={setCurrencyQuery}
          placeholder="Buscar moneda (código o nombre)"
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!currencyLocked}
          help={
            currencyLocked
              ? 'La moneda no se puede cambiar porque la cuenta tiene movimientos.'
              : null
          }
          error={show(errorFor(['CURRENCY_NOT_SELECTABLE', 'CURRENCY_LOCKED']))}
          testID={ids.currency}
        />
        {!currencyLocked ? (
          <View style={styles.chips} accessibilityLabel="Monedas">
            {currencyOptions.map((c) => (
              <Chip
                key={c}
                label={c}
                accessibilityLabel={`${c}, ${currencyName(c)}`}
                selected={c === currency}
                onPress={() => setCurrency(c)}
              />
            ))}
          </View>
        ) : null}
      </View>
      <TextField
        label={isCard ? 'Deuda actual (opcional)' : 'Saldo inicial (opcional)'}
        value={balanceText}
        onChangeText={setBalanceText}
        keyboardType={isCard ? 'decimal-pad' : 'numbers-and-punctuation'}
        help={
          isCard
            ? 'Lo que debes hoy en la tarjeta. Se guarda como saldo negativo.'
            : 'Lo que hay en la cuenta el día de apertura. No cuenta como ingreso.'
        }
        error={
          balanceError !== null
            ? amountErrorMessage(balanceError, currency, fmt)
            : show(errorFor(['OPENING_BALANCE_OUT_OF_RANGE']))
        }
        testID={ids.balance}
      />
      <TextField
        label="Fecha de apertura"
        value={openingDate}
        onChangeText={setOpeningDate}
        placeholder="AAAA-MM-DD"
        keyboardType="numbers-and-punctuation"
        help={isCivilDate(openingDate) ? formatLongDate(openingDate) : null}
        error={show(dateError)}
      />
      {result.warnings.includes('BEFORE_OPENING_DATE') ? (
        <Banner
          tone="warning"
          message="Hay movimientos de esta cuenta anteriores a la nueva fecha de apertura. Se seguirán sumando al saldo."
        />
      ) : null}
      {kind !== 'cash' ? (
        <View style={styles.group}>
          <TextField
            label="Institución (opcional)"
            value={institutionText}
            onChangeText={setInstitutionText}
            maxLength={60}
            placeholder="Banco A"
          />
          {props.institutions.length > 0 ? (
            <View style={styles.chips} accessibilityLabel="Instituciones">
              {props.institutions.map((i) => (
                <Chip
                  key={i.id}
                  label={i.name}
                  selected={i.normalizedName === normalizeName(institutionName)}
                  onPress={() => setInstitutionText(i.name)}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {isCard ? (
        <TextField
          label="Límite de crédito (opcional)"
          value={limitText}
          onChangeText={setLimitText}
          keyboardType="decimal-pad"
          error={
            limitError !== null
              ? amountErrorMessage(limitError, currency, fmt)
              : show(errorFor(['CREDIT_LIMIT_OUT_OF_RANGE']))
          }
        />
      ) : null}
      {failed ? <Banner tone="error" message={TX.V17} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
