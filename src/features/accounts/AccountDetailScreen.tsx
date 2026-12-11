/**
 * Detalle de cuenta (CTA-02..CTA-04): saldo a hoy, ver movimientos, pagar tarjeta (F-05),
 * editar, archivar/desarchivar (TX-07/TX-08, D-09) y eliminar solo si no tiene movimientos (INV-10).
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NO_FILTER, withPeriod, type Account, type AccountId } from '@/domain';
import { useDeps } from '@/features/shared/deps';
import { formatLongDate, useFormatter } from '@/features/shared/format';
import { ACCOUNT_KIND_LABEL, archiveMessage } from '@/features/shared/labels';
import { useNotices } from '@/features/shared/notices';
import { useOpenMovements } from '@/features/shared/navigation';
import { monthOf } from '@/features/shared/period';
import { useAccounts, useBalances, useBuckets, useInstitutions } from '@/features/shared/queries';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import { AppText, Banner, Button, Card, ConfirmDialog, Screen, Section, spacing } from '@/ui';
import { balanceTexts } from './AccountsScreen';

export function AccountDetailScreen(props: { readonly id: AccountId }) {
  const accounts = useAccounts().data;
  const account = accounts?.find((a) => a.id === props.id && a.deletedAt === null);
  if (accounts === undefined) {
    return (
      <Screen>
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  if (account === undefined) {
    return (
      <Screen>
        <Banner tone="error" message="Esta cuenta ya no existe." />
      </Screen>
    );
  }
  return <AccountDetail account={account} />;
}

function AccountDetail({ account }: { readonly account: Account }) {
  const { clock } = useDeps();
  const today = clock.today();
  const router = useRouter();
  const fmt = useFormatter();
  const write = useWrite();
  const notices = useNotices();
  const openMovements = useOpenMovements();
  const institutions = useInstitutions().data ?? [];
  const balances = useBalances(today).data;
  const usage = useBuckets({ ...NO_FILTER, accountIds: [account.id] }).data;
  const [dialog, setDialog] = useState<'archive' | 'delete' | 'cannotDelete' | null>(null);
  const [failed, setFailed] = useState(false);

  const balance = balances?.byAccount.get(account.id) ?? {
    amountMinor: 0,
    currency: account.currency,
  };
  const texts = balanceTexts(account, balance, fmt);
  const institution = institutions.find((i) => i.id === account.institutionId);
  const hasMovements = (usage ?? []).some((b) => b.count > 0);
  const archived = account.archivedAt !== null;
  const debt = account.kind === 'credit_card' && balance.amountMinor < 0 ? -balance.amountMinor : 0;

  const run = async (work: () => Promise<void>): Promise<boolean> => {
    try {
      await work();
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  };

  const archive = async (value: boolean): Promise<void> => {
    setDialog(null);
    const ok = await run(() =>
      write(['account'], async (repos) => {
        await repos.accounts.setArchived(account.id, value);
      }),
    );
    if (!ok) return;
    notices.notify(value ? `${account.name} archivada` : `${account.name} desarchivada`);
    if (value && router.canGoBack()) router.back();
  };

  const remove = async (): Promise<void> => {
    setDialog(null);
    const ok = await run(() =>
      write(['account'], async (repos) => {
        await repos.accounts.delete(account.id);
      }),
    );
    if (!ok) return;
    notices.notify(`${account.name} eliminada`);
    if (router.canGoBack()) router.back();
  };

  return (
    <Screen testID="account-detail">
      <Card accessibilityLabel={`${account.name}, saldo a hoy, ${texts.spoken}`}>
        <AppText variant="title" accessibilityRole="header">
          {account.name}
        </AppText>
        <AppText tone="muted">
          {[
            ACCOUNT_KIND_LABEL[account.kind],
            institution?.name,
            account.currency,
            archived ? 'Archivada' : null,
          ]
            .filter((x) => x !== null && x !== undefined)
            .join(' · ')}
        </AppText>
        <AppText variant="amountLarge" tone={balance.amountMinor < 0 ? 'negative' : 'default'}>
          {texts.visible}
        </AppText>
        {texts.detail !== null ? <AppText tone="muted">{texts.detail}</AppText> : null}
        <AppText variant="caption" tone="muted">
          {`Saldo inicial ${fmt.money(account.openingBalanceMinor, account.currency)} desde el ${formatLongDate(account.openingDate)}`}
        </AppText>
      </Card>
      {failed ? <Banner tone="error" message="No se pudo guardar. Inténtalo de nuevo." /> : null}

      <Section title="Acciones">
        <View style={styles.actions}>
          <Button
            label="Ver movimientos"
            variant="secondary"
            onPress={() =>
              openMovements({ ...withPeriod(NO_FILTER, monthOf(today)), accountIds: [account.id] })
            }
          />
          {!archived ? (
            <Button
              label="Registrar movimiento"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/movement/new', params: { account: account.id } })
              }
            />
          ) : null}
          {account.kind === 'credit_card' && !archived ? (
            <Button
              label="Pagar tarjeta"
              variant="secondary"
              accessibilityHint="Registra una transferencia desde otra cuenta hacia esta tarjeta"
              onPress={() =>
                router.push({
                  pathname: '/movement/new',
                  params: {
                    type: 'transfer',
                    to: account.id,
                    ...(debt > 0 ? { amountMinor: String(debt) } : {}),
                  },
                })
              }
            />
          ) : null}
          <Button
            label="Editar"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/account/edit/[id]', params: { id: account.id } })
            }
          />
          {archived ? (
            <Button label="Desarchivar" variant="secondary" onPress={() => void archive(false)} />
          ) : (
            <Button
              label="Archivar"
              variant="secondary"
              onPress={() => setDialog('archive')}
              testID={TestIds.accounts.archive}
            />
          )}
          <Button
            label="Eliminar cuenta"
            variant="danger"
            onPress={() => setDialog(hasMovements ? 'cannotDelete' : 'delete')}
          />
        </View>
      </Section>

      <ConfirmDialog
        visible={dialog === 'archive'}
        title="Archivar cuenta"
        message={archiveMessage(
          account.name,
          balance.amountMinor !== 0 ? fmt.money(balance.amountMinor, account.currency) : null,
        )}
        onDismiss={() => setDialog(null)}
        actions={[
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) },
          {
            label: 'Archivar',
            onPress: () => void archive(true),
            testID: TestIds.accounts.archiveConfirm,
          },
        ]}
      />
      <ConfirmDialog
        visible={dialog === 'delete'}
        title="Eliminar cuenta"
        message={`¿Eliminar ${account.name}? No tiene movimientos. Esta acción no se puede deshacer.`}
        onDismiss={() => setDialog(null)}
        actions={[
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) },
          { label: 'Eliminar', variant: 'danger', onPress: () => void remove() },
        ]}
      />
      <ConfirmDialog
        visible={dialog === 'cannotDelete'}
        title="No se puede eliminar"
        message={`${account.name} tiene movimientos. Para dejar de usarla sin perder su historial, archívala.`}
        onDismiss={() => setDialog(null)}
        actions={[
          { label: 'Cerrar', variant: 'ghost', onPress: () => setDialog(null) },
          ...(!archived ? [{ label: 'Archivar', onPress: () => setDialog('archive') }] : []),
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});
