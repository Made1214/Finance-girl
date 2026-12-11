/**
 * Registro y edición de movimientos (MOV-01..MOV-05, F-02..F-07).
 * - Gasto en ≤ 3 toques: tipo Gasto, cuenta (última usada) y fecha (hoy) por defecto (P5).
 * - Montos con parseAmountInput: decimales de más se rechazan, nunca se redondean (D-03, V-01).
 * - Reglas de negocio con validateMovement/createMovement/editMovement del dominio (§5.6).
 * - Avisos no bloqueantes: fecha futura (R-05) y anterior a la apertura (R-06) con la acción
 *   "Mover la fecha de apertura" (C-09).
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import {
  addMinor,
  cleanName,
  createMovement,
  editMovement,
  isCivilDate,
  linkedRefunds,
  normalizeName,
  parseAmountInput,
  parseOpeningBalanceInput,
  refundableRemaining,
  validateAccount,
  validateMovement,
  type Account,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type DomainContext,
  type Merchant,
  type MerchantId,
  type Movement,
  type MovementDraft,
  type MovementId,
  type MovementType,
  type ParseAmountError,
  type ValidationIssue,
  type WarningCode,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';
import { formatLongDate, formatMediumDate, useFormatter } from '@/features/shared/format';
import { beforeOpeningMessage, savedMessage, TX, TYPE_LABEL } from '@/features/shared/labels';
import { useNotices } from '@/features/shared/notices';
import { previousDay } from '@/features/shared/period';
import {
  useAccounts,
  useCategories,
  useDomainContext,
  useMovement,
  useRefundsOf,
  useSetting,
} from '@/features/shared/queries';
import { useWrite } from '@/features/shared/write';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { TestIds } from '@/testing/testIds';
import {
  AppText,
  Banner,
  Button,
  Chip,
  ConfirmDialog,
  MIN_TOUCH,
  radius,
  Screen,
  SegmentedControl,
  spacing,
  TextField,
  useTheme,
} from '@/ui';
import { amountErrorMessage, validationMessage } from './messages';

const ids = TestIds.movementForm;
const FREQUENT_CATEGORIES = 6;
export const NOTE_UI_MAX = 200;

export interface MovementFormParams {
  readonly type?: MovementType;
  /** Reembolso enlazado a este gasto (F-06 camino A). */
  readonly refundOf?: MovementId;
  /** Transferencia hacia esta cuenta (pago de tarjeta, F-05). */
  readonly to?: AccountId;
  readonly account?: AccountId;
  /** Monto prellenado en unidades menores (deuda de la tarjeta). */
  readonly amountMinor?: number;
}

/** Texto editable de un monto en unidades menores con el separador del dispositivo. */
function amountToText(amountMinor: number, exponent: number, decimal: string): string {
  const digits = String(Math.abs(amountMinor)).padStart(exponent + 1, '0');
  const cut = digits.length - exponent;
  return exponent === 0 ? digits : `${digits.slice(0, cut)}${decimal}${digits.slice(cut)}`;
}

interface FormState {
  readonly type: MovementType;
  readonly amountText: string;
  readonly amountTouched: boolean;
  readonly accountId: AccountId | null;
  readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly merchantText: string;
  readonly occurredOn: string;
  readonly note: string;
  readonly refundOfId: MovementId | null;
}

class ValidationFailed extends Error {
  constructor(readonly issues: readonly ValidationIssue[]) {
    super('validation');
  }
}

/** Carga lo necesario y monta el formulario con su estado inicial (sin efectos). */
export function MovementFormScreen(props: {
  readonly editId?: MovementId;
  readonly params?: MovementFormParams;
  readonly onDone: () => void;
}) {
  const ctx = useDomainContext();
  const accounts = useAccounts().data;
  const lastAccount = useSetting(SETTING_KEYS.lastAccountId);
  const editing = useMovement(props.editId ?? null);
  const refundOfId = props.params?.refundOf ?? null;
  const target = useMovement(refundOfId);
  if (
    ctx === undefined ||
    accounts === undefined ||
    lastAccount.isPending ||
    editing.isPending ||
    target.isPending
  ) {
    return (
      <Screen>
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  if (props.editId !== undefined && editing.data === null) {
    return (
      <Screen>
        <Banner tone="error" message="Este movimiento ya no existe." />
      </Screen>
    );
  }
  return (
    <MovementForm
      ctx={ctx}
      accounts={accounts}
      editing={editing.data ?? null}
      target={target.data ?? null}
      lastAccountId={(lastAccount.data ?? null) as AccountId | null}
      params={props.params ?? {}}
      onDone={props.onDone}
    />
  );
}

function initialState(input: {
  readonly accounts: readonly Account[];
  readonly editing: Movement | null;
  readonly target: Movement | null;
  readonly lastAccountId: AccountId | null;
  readonly params: MovementFormParams;
  readonly ctx: DomainContext;
  readonly today: CivilDate;
  readonly decimal: string;
  readonly exponentOf: (c: CurrencyCode) => number;
}): FormState {
  const { editing, target, params, ctx } = input;
  if (editing !== null) {
    return {
      type: editing.type,
      amountText: amountToText(
        editing.amountMinor,
        input.exponentOf(editing.currency),
        input.decimal,
      ),
      amountTouched: false,
      accountId: editing.accountId,
      counterAccountId: editing.counterAccountId,
      categoryId: editing.categoryId,
      merchantText:
        editing.merchantId === null ? '' : (ctx.merchantsById.get(editing.merchantId)?.name ?? ''),
      occurredOn: editing.occurredOn,
      note: editing.note ?? '',
      refundOfId: editing.refundOfId,
    };
  }
  const active = input.accounts.filter((a) => a.archivedAt === null);
  const lastActive = active.find((a) => a.id === input.lastAccountId);
  if (target !== null && target.type === 'expense') {
    const sameCurrency = active.filter((a) => a.currency === target.currency);
    const account = sameCurrency.find((a) => a.id === target.accountId) ?? sameCurrency[0] ?? null;
    return {
      type: 'refund',
      amountText: '',
      amountTouched: false,
      accountId: account?.id ?? null,
      counterAccountId: null,
      categoryId: target.categoryId,
      merchantText:
        target.merchantId === null ? '' : (ctx.merchantsById.get(target.merchantId)?.name ?? ''),
      occurredOn: input.today,
      note: '',
      refundOfId: target.id,
    };
  }
  const type = params.type ?? 'expense';
  let accountId = params.account ?? lastActive?.id ?? active[0]?.id ?? null;
  let counterAccountId: AccountId | null = null;
  let amountText = '';
  if (type === 'transfer' && params.to !== undefined) {
    // F-05: destino = la tarjeta; origen = última cuenta no-tarjeta usada de la misma moneda.
    const dest = input.accounts.find((a) => a.id === params.to);
    counterAccountId = params.to;
    const candidates = active.filter(
      (a) => a.id !== params.to && a.kind !== 'credit_card' && a.currency === dest?.currency,
    );
    accountId =
      candidates.find((a) => a.id === input.lastAccountId)?.id ?? candidates[0]?.id ?? null;
    if (dest !== undefined && params.amountMinor !== undefined && params.amountMinor > 0) {
      amountText = amountToText(params.amountMinor, input.exponentOf(dest.currency), input.decimal);
    }
  }
  return {
    type,
    amountText,
    amountTouched: false,
    accountId,
    counterAccountId,
    categoryId: null,
    merchantText: '',
    occurredOn: input.today,
    note: '',
    refundOfId: null,
  };
}

interface FormProps {
  readonly ctx: DomainContext;
  readonly accounts: readonly Account[];
  readonly editing: Movement | null;
  readonly target: Movement | null;
  readonly lastAccountId: AccountId | null;
  readonly params: MovementFormParams;
  readonly onDone: () => void;
}

function MovementForm(props: FormProps) {
  const { ctx, accounts, editing } = props;
  const deps = useDeps();
  const fmt = useFormatter();
  const write = useWrite();
  const notices = useNotices();
  const today = deps.clock.today();
  const exponentOf = (c: CurrencyCode): number => fmt.table.get(c)?.exponent ?? 2;
  const [initial] = useState(() =>
    initialState({
      accounts,
      editing,
      target: props.target,
      lastAccountId: props.lastAccountId,
      params: props.params,
      ctx,
      today,
      decimal: fmt.locale.decimal,
      exponentOf,
    }),
  );
  const [s, setS] = useState<FormState>(initial);
  const [submitted, setSubmitted] = useState(false);
  const [issues, setIssues] = useState<readonly ValidationIssue[]>([]);
  const [writeError, setWriteError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const categories = useCategories().data ?? [];
  const linkTargetId = s.refundOfId;
  const target = useMovement(linkTargetId).data ?? null;
  const targetRefunds = useRefundsOf(linkTargetId).data ?? [];
  const editingRefunds =
    useRefundsOf(editing !== null && editing.type === 'expense' ? editing.id : null).data ?? [];
  const merchantSuggestions = useMerchantSuggestions(s.merchantText);

  const set = (patch: Partial<FormState>): void => {
    setS((prev) => ({ ...prev, ...patch }));
    setWriteError(false);
  };
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);

  const account = s.accountId === null ? undefined : ctx.accountsById.get(s.accountId);
  const currency: CurrencyCode | null = account?.currency ?? target?.currency ?? null;
  const isLinkedRefund = s.type === 'refund' && s.refundOfId !== null;
  const canPickCategory = s.type !== 'transfer';
  const canPickMerchant = s.type === 'expense' || s.type === 'refund';

  // Monto (D-03): se valida en vivo; los errores de formato bloquean Guardar (V-01).
  let amountMinor = 0;
  let amountError: ParseAmountError | 'ZERO' | null = null;
  if (currency !== null) {
    const parsed = parseAmountInput(s.amountText, currency, fmt.locale, fmt.table);
    if (parsed.ok) amountMinor = parsed.value;
    else {
      const zero = parseOpeningBalanceInput(
        s.amountText,
        currency,
        fmt.locale,
        'balance',
        fmt.table,
      );
      amountError = zero.ok && zero.value === 0 ? 'ZERO' : parsed.error;
    }
  }
  const blockingAmount =
    amountError === 'TOO_MANY_DECIMALS' ||
    amountError === 'INVALID_FORMAT' ||
    amountError === 'AMOUNT_OUT_OF_RANGE';
  const showAmountError = amountError !== null && (blockingAmount || submitted);

  const movementsForValidation: Movement[] = [
    ...(target !== null ? [target] : []),
    ...targetRefunds,
    ...(editing !== null ? [editing] : []),
    ...editingRefunds,
  ];
  const draft: MovementDraft | null =
    s.accountId === null
      ? null
      : {
          type: s.type,
          amountMinor,
          accountId: s.accountId,
          counterAccountId: s.type === 'transfer' ? s.counterAccountId : null,
          categoryId: canPickCategory ? s.categoryId : null,
          merchantId: null,
          refundOfId: s.type === 'refund' ? s.refundOfId : null,
          occurredOn: s.occurredOn as CivilDate,
          note: s.note.trim().length === 0 ? null : s.note,
        };
  const vctx = {
    ...ctx,
    movements: movementsForValidation,
    today,
    amountReentered: s.amountTouched,
    confirmUnlinkRefunds: false,
  };
  const live = draft === null ? null : validateMovement(draft, { ...vctx, editing });
  const warnings: readonly WarningCode[] = live?.warnings ?? [];
  const remaining =
    target !== null && target.type === 'expense'
      ? refundableRemaining(target, movementsForValidation, editing?.id ?? null)
      : null;
  const refunded =
    editing !== null && editing.type === 'expense'
      ? linkedRefunds(movementsForValidation, editing.id).reduce(
          (a, r) => addMinor(a, r.amountMinor),
          0,
        )
      : null;
  const msgCtx = { currency, fmt, remaining, refunded };
  const fieldError = (field: keyof MovementDraft): string | null => {
    if (!submitted) return null;
    const issue = issues.find((i) => i.field === field);
    return issue === undefined ? null : validationMessage(issue.code, msgCtx);
  };

  // Selectores de cuenta (D-09: archivadas fuera, salvo la que ya usa el movimiento editado).
  const selectable = (id: AccountId | null | undefined) => (a: Account) =>
    a.archivedAt === null || (id !== null && id !== undefined && a.id === id);
  const originOptions = accounts
    .filter(selectable(editing?.accountId))
    .filter((a) => (isLinkedRefund && target !== null ? a.currency === target.currency : true));
  const destOptions = accounts
    .filter(selectable(editing?.counterAccountId))
    .filter(
      (a) => a.id !== s.accountId && (account === undefined || a.currency === account.currency),
    );
  const otherCurrencyExists =
    s.type === 'transfer' &&
    account !== undefined &&
    accounts.some((a) => a.archivedAt === null && a.currency !== account.currency);

  const kind = s.type === 'income' ? 'income' : 'expense';
  const categoryOptions = categories.filter(
    (c) => c.kind === kind && (c.archivedAt === null || c.id === editing?.categoryId),
  );
  const visibleCategories = showAllCategories
    ? categoryOptions
    : categoryOptions.slice(0, FREQUENT_CATEGORIES);
  const selectedHidden =
    s.categoryId !== null && !visibleCategories.some((c) => c.id === s.categoryId);
  const shownCategories = selectedHidden
    ? [...visibleCategories, ...categoryOptions.filter((c) => c.id === s.categoryId)]
    : visibleCategories;

  const typeLocked = editing !== null && (editing.type === 'transfer' || editing.type === 'refund');
  const typeOptions = (['expense', 'income', 'transfer', 'refund'] as const).map((t) => ({
    value: t,
    label: TYPE_LABEL[t],
    testID: ids.type(t),
    disabled:
      isLinkedRefund ||
      typeLocked ||
      (editing !== null && (t === 'transfer' || t === 'refund') && editing.type !== t),
  }));

  const changeType = (t: MovementType): void => {
    // CA-MOV-05-6: al cambiar de tipo la categoría se vacía.
    set({
      type: t,
      categoryId: null,
      merchantText: t === 'expense' || t === 'refund' ? s.merchantText : '',
      counterAccountId: t === 'transfer' ? s.counterAccountId : null,
      refundOfId: t === 'refund' ? s.refundOfId : null,
    });
  };

  const save = async (confirmUnlinkRefunds = false): Promise<void> => {
    setSubmitted(true);
    if (draft === null || amountError !== null) {
      setIssues(draft === null ? [{ code: 'ACCOUNT_NOT_FOUND', field: 'accountId' }] : []);
      return;
    }
    const pre = validateMovement(draft, { ...vctx, editing, confirmUnlinkRefunds });
    if (!pre.ok) {
      if (pre.errors.some((e) => e.code === 'EXPENSE_HAS_REFUNDS') && !confirmUnlinkRefunds) {
        setConfirmUnlink(true);
      }
      setIssues(pre.errors);
      return;
    }
    setSaving(true);
    try {
      const merchantName = cleanName(s.merchantText);
      const result = await write(['movement', 'merchant', 'settings'], async (repos) => {
        let merchantId: MerchantId | null = null;
        let merchantsById = ctx.merchantsById;
        if (canPickMerchant && merchantName.length > 0) {
          const normalized = normalizeName(merchantName);
          const existing = await repos.merchants.findByNormalizedName(normalized);
          if (existing !== null) merchantId = existing.id;
          else {
            const now = deps.clock.now();
            const created: Merchant = {
              id: deps.ids.uuid() as MerchantId,
              name: merchantName.slice(0, 60),
              normalizedName: normalized,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            };
            await repos.merchants.insert(created);
            merchantId = created.id;
            merchantsById = new Map([...ctx.merchantsById, [created.id, created]]);
          }
        }
        const finalDraft: MovementDraft = { ...draft, merchantId };
        const fullCtx = { ...vctx, merchantsById, confirmUnlinkRefunds };
        if (editing === null) {
          const r = createMovement(finalDraft, fullCtx, { clock: deps.clock, ids: deps.ids });
          if (!r.ok) throw new ValidationFailed(r.errors);
          await repos.movements.insert(r.movement);
          await repos.settings.set(SETTING_KEYS.lastAccountId, finalDraft.accountId);
          return r.movement;
        }
        const r = editMovement(editing, finalDraft, fullCtx, { clock: deps.clock });
        if (!r.ok) throw new ValidationFailed(r.errors);
        await repos.movements.update(r.movement);
        for (const u of r.unlinkedRefunds) await repos.movements.update(u);
        return r.movement;
      });
      const message = savedMessage(result.type);
      notices.notify(message);
      AccessibilityInfo.announceForAccessibility(message);
      props.onDone();
    } catch (e) {
      if (e instanceof ValidationFailed) setIssues(e.issues);
      else setWriteError(true); // V-17: el formulario conserva lo escrito.
    } finally {
      setSaving(false);
    }
  };

  const moveOpeningDate = async (): Promise<void> => {
    const targets = [
      account,
      s.type === 'transfer' && s.counterAccountId !== null
        ? ctx.accountsById.get(s.counterAccountId)
        : undefined,
    ].filter(
      (a): a is Account =>
        a !== undefined && isCivilDate(s.occurredOn) && s.occurredOn < a.openingDate,
    );
    await write(['account'], async (repos) => {
      for (const a of targets) {
        const updated = { ...a, openingDate: s.occurredOn as CivilDate };
        const v = validateAccount(updated, { movements: [], editing: a, table: fmt.table });
        if (v.errors.length > 0) continue;
        await repos.accounts.update({ ...updated, updatedAt: deps.clock.now() });
      }
    });
  };

  const cancel = (): void => {
    if (dirty) setConfirmDiscard(true);
    else props.onDone();
  };

  const allErrors = submitted
    ? [
        ...(amountError !== null && currency !== null
          ? [amountErrorMessage(amountError, currency, fmt)]
          : []),
        ...issues.map((i) => validationMessage(i.code, msgCtx)),
      ]
    : [];
  const beforeOpening = warnings.includes('BEFORE_OPENING_DATE');
  const openingAccount = [
    account,
    s.counterAccountId !== null ? ctx.accountsById.get(s.counterAccountId) : undefined,
  ].find((a) => a !== undefined && isCivilDate(s.occurredOn) && s.occurredOn < a.openingDate);
  const amountLabel =
    isLinkedRefund && remaining !== null && currency !== null
      ? `Monto (hasta ${fmt.money(remaining, currency)})`
      : `Monto${currency !== null ? ` en ${currency}` : ''}`;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {writeError ? <Banner tone="error" message={TX.V17} /> : null}
          <View style={styles.footerButtons}>
            <Button label="Cancelar" variant="secondary" onPress={cancel} style={styles.flex} />
            <Button
              label={saving ? 'Guardando…' : 'Guardar'}
              onPress={() => void save()}
              disabled={blockingAmount || saving}
              accessibilityHint={blockingAmount ? 'Corrige el monto para poder guardar' : undefined}
              testID={ids.save}
              style={styles.flex}
            />
          </View>
        </View>
      }
    >
      <SegmentedControl
        label="Tipo de movimiento"
        options={typeOptions}
        value={s.type}
        onChange={changeType}
      />
      {s.type === 'refund' ? <AppText tone="muted">{TX.TX03}</AppText> : null}
      {s.type === 'transfer' &&
      s.counterAccountId !== null &&
      ctx.accountsById.get(s.counterAccountId)?.kind === 'credit_card' ? (
        <AppText tone="muted">{TX.TX02}</AppText>
      ) : null}
      {isLinkedRefund && target !== null && remaining !== null ? (
        <Banner
          message={
            remaining > 0
              ? `Reembolso del gasto del ${formatMediumDate(target.occurredOn)} (${fmt.money(target.amountMinor, target.currency)}). Hasta ${fmt.money(remaining, target.currency)}.`
              : 'Este gasto ya está totalmente reembolsado.'
          }
        />
      ) : null}

      <TextField
        label={amountLabel}
        value={s.amountText}
        onChangeText={(t) => set({ amountText: t, amountTouched: true })}
        keyboardType="decimal-pad"
        inputMode="decimal"
        autoFocus={editing === null}
        placeholder={`0${(currency !== null ? exponentOf(currency) : 2) > 0 ? `${fmt.locale.decimal}00` : ''}`}
        error={
          showAmountError && currency !== null && amountError !== null
            ? amountErrorMessage(amountError, currency, fmt)
            : fieldError('amountMinor')
        }
        testID={ids.amount}
      />

      <AccountPicker
        label={s.type === 'transfer' ? 'Desde la cuenta' : 'Cuenta'}
        accounts={originOptions}
        value={s.accountId}
        onChange={(id) =>
          set({
            accountId: id,
            counterAccountId: s.counterAccountId === id ? null : s.counterAccountId,
          })
        }
        error={fieldError('accountId')}
        testID={ids.account}
      />

      {s.type === 'transfer' ? (
        <>
          <AccountPicker
            label="Hacia la cuenta"
            accounts={destOptions}
            value={s.counterAccountId}
            onChange={(id) => set({ counterAccountId: id })}
            error={fieldError('counterAccountId')}
            testID={ids.counterAccount}
            emptyText="No hay otra cuenta activa en esta moneda."
          />
          {otherCurrencyExists && account !== undefined ? (
            <AppText variant="caption" tone="muted">
              {`Solo puedes transferir entre cuentas de la misma moneda (${account.currency}). Las transferencias entre monedas llegarán en una versión posterior.`}
            </AppText>
          ) : null}
        </>
      ) : null}

      {canPickCategory ? (
        <View style={styles.group} testID={ids.category}>
          <AppText variant="bodyStrong">
            {s.type === 'income' ? 'Categoría (opcional)' : 'Categoría'}
          </AppText>
          <View style={styles.chips} accessibilityRole="list">
            {shownCategories.map((c, i) => (
              <Chip
                key={c.id}
                label={c.archivedAt !== null ? `${c.name} (archivada)` : c.name}
                selected={s.categoryId === c.id}
                accessibilityHint={`${i + 1} de ${shownCategories.length}`}
                onPress={() =>
                  set({
                    categoryId: s.categoryId === c.id && s.type === 'income' ? null : c.id,
                  })
                }
                testID={ids.categoryOption(c.id)}
              />
            ))}
            {categoryOptions.length > FREQUENT_CATEGORIES ? (
              <Chip
                label={showAllCategories ? 'Menos' : 'Todas'}
                accessibilityLabel={
                  showAllCategories ? 'Mostrar menos categorías' : 'Mostrar todas las categorías'
                }
                accessibilityHint={undefined}
                onPress={() => setShowAllCategories((v) => !v)}
              />
            ) : null}
          </View>
          {fieldError('categoryId') !== null ? (
            <AppText variant="caption" tone="negative" role="alert">
              {fieldError('categoryId')}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {canPickMerchant ? (
        <View style={styles.group}>
          <TextField
            label="Comercio (opcional)"
            value={s.merchantText}
            onChangeText={(t) => set({ merchantText: t })}
            autoCapitalize="words"
            maxLength={60}
            testID={ids.merchant}
          />
          {merchantSuggestions.length > 0 ? (
            <View style={styles.chips} accessibilityLabel="Sugerencias de comercio">
              {merchantSuggestions
                .filter((m) => m.name !== s.merchantText)
                .map((m) => (
                  <Chip
                    key={m.id}
                    label={m.name}
                    accessibilityLabel={`Usar comercio ${m.name}`}
                    onPress={() => set({ merchantText: m.name })}
                  />
                ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.group}>
        <TextField
          label="Fecha (AAAA-MM-DD)"
          value={s.occurredOn}
          onChangeText={(t) => set({ occurredOn: t.trim() })}
          autoCapitalize="none"
          autoCorrect={false}
          help={isCivilDate(s.occurredOn) ? formatLongDate(s.occurredOn) : null}
          error={fieldError('occurredOn')}
          testID={ids.date}
        />
        <View style={styles.chips}>
          <Chip
            label="Hoy"
            selected={s.occurredOn === today}
            onPress={() => set({ occurredOn: today })}
          />
          <Chip
            label="Ayer"
            selected={s.occurredOn === previousDay(today)}
            onPress={() => set({ occurredOn: previousDay(today) })}
          />
        </View>
        {warnings.includes('FUTURE_DATE') && isCivilDate(s.occurredOn) ? (
          <AppText
            tone="warning"
            variant="bodyStrong"
            accessibilityLabel={`${TX.TX17}, cuenta en tu saldo desde el ${formatLongDate(s.occurredOn)}`}
          >
            {`⚠ ${TX.TX17}`}
          </AppText>
        ) : null}
        {beforeOpening && openingAccount !== undefined ? (
          <Banner
            tone="warning"
            message={beforeOpeningMessage(
              openingAccount.name,
              formatMediumDate(openingAccount.openingDate),
            )}
          >
            <Button
              label="Mover la fecha de apertura"
              variant="secondary"
              onPress={() => void moveOpeningDate()}
            />
          </Banner>
        ) : null}
      </View>

      <TextField
        label="Nota (opcional)"
        value={s.note}
        onChangeText={(t) => set({ note: t })}
        maxLength={NOTE_UI_MAX}
        multiline
        help={`${s.note.length}/${NOTE_UI_MAX}`}
        testID={ids.note}
      />

      {allErrors.length > 0 ? (
        <View testID={ids.error} role="alert" accessibilityLiveRegion="assertive">
          {allErrors.map((m) => (
            <AppText key={m} tone="negative" variant="bodyStrong">
              {m}
            </AppText>
          ))}
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmDiscard}
        title="¿Descartar cambios?"
        message="Lo que escribiste no se guardará."
        onDismiss={() => setConfirmDiscard(false)}
        actions={[
          {
            label: 'Descartar',
            variant: 'danger',
            onPress: () => {
              setConfirmDiscard(false);
              props.onDone();
            },
          },
          { label: 'Seguir editando', onPress: () => setConfirmDiscard(false) },
        ]}
      />
      <ConfirmDialog
        visible={confirmUnlink}
        title="Este gasto tiene reembolsos enlazados"
        message="Si guardas el cambio, los reembolsos se conservarán, sin enlace."
        onDismiss={() => setConfirmUnlink(false)}
        actions={[
          {
            label: 'Guardar y desenlazar',
            variant: 'danger',
            onPress: () => {
              setConfirmUnlink(false);
              void save(true);
            },
          },
          { label: 'Cancelar', onPress: () => setConfirmUnlink(false) },
        ]}
      />
    </Screen>
  );
}

function useMerchantSuggestions(text: string): readonly Merchant[] {
  const { repositories } = useDeps();
  const prefix = cleanName(text);
  const q = useQuery({
    queryKey: ['merchants', 'search', normalizeName(prefix)],
    queryFn: () => repositories.merchants.search(prefix, 5),
    enabled: prefix.length > 0,
  });
  return prefix.length > 0 ? (q.data ?? []) : [];
}

/**
 * Selector de cuenta plegable: el encabezado (testID del campo) muestra la cuenta elegida y, al
 * tocarlo, despliega las opciones. Al elegir, se pliega; así en una transferencia nunca hay dos
 * listas de opciones visibles a la vez (docs/TESTING.md §4.2). Sin valor, se muestra abierto.
 */
function AccountPicker(props: {
  readonly label: string;
  readonly accounts: readonly Account[];
  readonly value: AccountId | null;
  readonly onChange: (id: AccountId) => void;
  readonly error: string | null;
  readonly testID: string;
  readonly emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const p = useTheme();
  const expanded = open || props.value === null;
  const selected = props.accounts.find((a) => a.id === props.value);
  const display = (a: Account): string =>
    `${a.name}${a.archivedAt !== null ? ' (archivada)' : ''} · ${a.currency}`;
  return (
    <View style={styles.group}>
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${props.label}: ${selected !== undefined ? display(selected) : 'sin elegir'}`}
        accessibilityHint={expanded ? 'Oculta las cuentas' : 'Muestra las cuentas'}
        onPress={() => setOpen(!expanded)}
        style={[styles.pickerHeader, { borderColor: p.border }]}
      >
        <View style={styles.flex}>
          <AppText variant="caption" tone="muted">
            {props.label}
          </AppText>
          <AppText variant="bodyStrong">
            {selected !== undefined ? display(selected) : 'Elige una cuenta'}
          </AppText>
        </View>
        <AppText tone="muted">{expanded ? '▲' : '▼'}</AppText>
      </Pressable>
      {expanded && props.accounts.length === 0 ? (
        <AppText tone="muted">{props.emptyText ?? 'No hay cuentas activas.'}</AppText>
      ) : null}
      {expanded ? (
        <View style={styles.chips} accessibilityLabel={props.label}>
          {props.accounts.map((a, i) => (
            <Chip
              key={a.id}
              label={display(a)}
              selected={props.value === a.id}
              accessibilityHint={`${i + 1} de ${props.accounts.length}`}
              onPress={() => {
                props.onChange(a.id);
                setOpen(false);
              }}
              testID={TestIds.movementForm.accountOption(a.id)}
            />
          ))}
        </View>
      ) : null}
      {props.error !== null ? (
        <AppText variant="caption" tone="negative" role="alert">
          {props.error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { padding: spacing.lg, gap: spacing.sm },
  footerButtons: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  pickerHeader: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
