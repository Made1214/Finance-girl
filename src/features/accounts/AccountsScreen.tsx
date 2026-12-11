/**
 * Cuentas (CTA-05): saldo por cuenta a hoy, combinado por moneda (D-07) con la nota de archivadas
 * (R-07, TX-16) y sección de archivadas plegable (CTA-03). Etiquetas accesibles con el saldo al
 * final (docs/TESTING.md §4.2): "Principal, Banco A, 1.180,00 MXN".
 */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  availableCredit,
  type Account,
  type CombinedBalance,
  type CurrencyCode,
  type Institution,
  type Money,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';
import { useFormatter, type Formatter } from '@/features/shared/format';
import { ACCOUNT_KIND_LABEL, archivedNote } from '@/features/shared/labels';
import { useAccounts, useBalances, useInstitutions } from '@/features/shared/queries';
import { TestIds } from '@/testing/testIds';
import { AppText, Button, Card, EmptyState, ListRow, Screen, Section, spacing } from '@/ui';

const ids = TestIds.accounts;

/** Texto visible y hablado del saldo de una cuenta (tarjeta: "Deuda", A11Y-05/06). */
export function balanceTexts(
  account: Account,
  balance: Money,
  fmt: Formatter,
): { readonly visible: string; readonly spoken: string; readonly detail: string | null } {
  const v = balance.amountMinor;
  if (account.kind === 'credit_card' && v < 0) {
    const available = availableCredit(account, balance);
    return {
      visible: `Deuda ${fmt.money(-v, balance.currency)}`,
      spoken: `deuda ${fmt.moneySpoken(-v, balance.currency)}`,
      detail: available === null ? null : `Disponible ${fmt.money(available, balance.currency)}`,
    };
  }
  return {
    visible: fmt.money(v, balance.currency),
    spoken: fmt.moneySpoken(v, balance.currency),
    detail: null,
  };
}

export function accountRowLabel(
  account: Account,
  institution: Institution | undefined,
  spokenBalance: string,
): string {
  const parts = [account.name];
  if (institution !== undefined) parts.push(institution.name);
  if (account.kind !== 'bank' || institution === undefined)
    parts.push(ACCOUNT_KIND_LABEL[account.kind].toLowerCase());
  if (account.archivedAt !== null) parts.push('archivada');
  parts.push(spokenBalance);
  return parts.join(', ');
}

export function AccountsScreen() {
  const { clock } = useDeps();
  const today = clock.today();
  const router = useRouter();
  const fmt = useFormatter();
  const accounts = useAccounts().data;
  const institutions = useInstitutions().data;
  const balances = useBalances(today).data;
  const [showArchived, setShowArchived] = useState(false);

  const add = (
    <Button
      label="＋ Nueva cuenta"
      accessibilityLabel="Nueva cuenta"
      onPress={() => router.push('/account/new')}
      testID={ids.add}
    />
  );
  if (accounts === undefined || institutions === undefined || balances === undefined) {
    return (
      <Screen>
        {add}
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  const live = accounts.filter((a) => a.deletedAt === null);
  const active = live.filter((a) => a.archivedAt === null);
  const archived = live.filter((a) => a.archivedAt !== null);
  const currencies = balances.combined.map((c) => c.currency);
  const instById = new Map(institutions.map((i) => [i.id, i]));
  const row = (a: Account) => {
    const balance = balances.byAccount.get(a.id) ?? { amountMinor: 0, currency: a.currency };
    const t = balanceTexts(a, balance, fmt);
    const inst = a.institutionId === null ? undefined : instById.get(a.institutionId);
    return (
      <ListRow
        key={a.id}
        title={a.name}
        subtitle={[inst?.name, ACCOUNT_KIND_LABEL[a.kind]]
          .filter((x) => x !== undefined)
          .join(' · ')}
        value={t.visible}
        valueTone={balance.amountMinor < 0 ? 'negative' : 'default'}
        detail={t.detail}
        accessibilityLabel={accountRowLabel(a, inst, t.spoken)}
        accessibilityHint="Abre el detalle de la cuenta"
        onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })}
        testID={ids.row(a.id)}
        valueTestID={ids.balance(a.id)}
      />
    );
  };

  return (
    <Screen testID="accounts-screen">
      {add}
      {live.length === 0 ? (
        <EmptyState message="Aún no tienes cuentas. Crea una para empezar a registrar." />
      ) : null}
      {currencies.map((currency) => (
        <CurrencyGroup
          key={currency}
          currency={currency}
          showCode={currencies.length > 1}
          combined={balances.combined.find((c) => c.currency === currency)}
          fmt={fmt}
        >
          {active.filter((a) => a.currency === currency).map(row)}
        </CurrencyGroup>
      ))}
      {archived.length > 0 ? (
        <Section title={`Archivadas (${archived.length})`}>
          <Button
            label={showArchived ? 'Ocultar archivadas' : 'Mostrar archivadas'}
            variant="ghost"
            onPress={() => setShowArchived((v) => !v)}
            accessibilityHint={showArchived ? undefined : 'Muestra las cuentas archivadas'}
          />
          {showArchived ? archived.map(row) : null}
        </Section>
      ) : null}
    </Screen>
  );
}

function CurrencyGroup(props: {
  currency: CurrencyCode;
  showCode: boolean;
  combined: CombinedBalance | undefined;
  fmt: Formatter;
  children: ReactNode;
}) {
  const { currency, fmt } = props;
  const total = props.combined?.amountMinor ?? 0;
  const archived = props.combined?.archivedAmountMinor ?? 0;
  return (
    <Section title={props.showCode ? `Cuentas en ${currency}` : 'Cuentas'}>
      <View style={styles.list}>{props.children}</View>
      <Card
        testID={ids.combined(currency)}
        accessibilityLabel={`Saldo combinado en ${currency}, ${fmt.moneySpoken(total, currency)}`}
      >
        <AppText variant="caption" tone="muted">
          {`Saldo combinado · ${currency}`}
        </AppText>
        <AppText variant="amountLarge" tone={total < 0 ? 'negative' : 'default'}>
          {fmt.money(total, currency)}
        </AppText>
      </Card>
      {archived !== 0 ? (
        <AppText
          tone="muted"
          accessible
          accessibilityLabel={archivedNote(fmt.moneySpoken(archived, currency))}
          testID={ids.archivedNote(currency)}
        >
          {archivedNote(fmt.money(archived, currency))}
        </AppText>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
});
