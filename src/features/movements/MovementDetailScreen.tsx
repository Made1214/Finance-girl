/**
 * Detalle de movimiento: datos completos, reembolsos enlazados (F-06), Editar (MOV-05),
 * Registrar reembolso y Eliminar sin diálogo con "Deshacer" (MOV-06, R-01). Solo un gasto con
 * reembolsos enlazados pide confirmación (TX-06, CA-MOV-06-5).
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { addMinor, type DomainContext, type Movement, type MovementId } from '@/domain';
import { describeMovement } from '@/features/history/MovementRow';
import { useDeps } from '@/features/shared/deps';
import { formatLongDate, useFormatter } from '@/features/shared/format';
import { deletedMessage, TX, TYPE_LABEL } from '@/features/shared/labels';
import { useNotices } from '@/features/shared/notices';
import { useDomainContext, useMovement, useRefundsOf } from '@/features/shared/queries';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import {
  AppText,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  ListRow,
  Screen,
  Section,
  spacing,
} from '@/ui';

export function MovementDetailScreen(props: { readonly id: MovementId }) {
  const ctx = useDomainContext();
  const movement = useMovement(props.id);
  const refunds = useRefundsOf(props.id);
  if (ctx === undefined || movement.isPending || refunds.isPending) {
    return (
      <Screen>
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  const m = movement.data;
  if (m === null || m === undefined || m.deletedAt !== null) {
    return (
      <Screen>
        <Banner tone="info" message="Este movimiento ya no existe." />
      </Screen>
    );
  }
  return (
    <Detail
      movement={m}
      refunds={(refunds.data ?? []).filter((r) => r.deletedAt === null)}
      ctx={ctx}
    />
  );
}

function Detail(props: { movement: Movement; refunds: readonly Movement[]; ctx: DomainContext }) {
  const { movement: m, refunds, ctx } = props;
  const { clock } = useDeps();
  const router = useRouter();
  const fmt = useFormatter();
  const write = useWrite();
  const notices = useNotices();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const account = ctx.accountsById.get(m.accountId);
  const counter =
    m.counterAccountId === null ? undefined : ctx.accountsById.get(m.counterAccountId);
  const category = m.categoryId === null ? null : ctx.categoriesById.get(m.categoryId);
  const merchant = m.merchantId === null ? null : ctx.merchantsById.get(m.merchantId);
  const refunded = refunds.reduce((a, r) => addMinor(a, r.amountMinor), 0);
  const remaining = m.type === 'expense' ? m.amountMinor - refunded : 0;
  const amount = fmt.money(m.amountMinor, m.currency);
  const today = clock.today();

  const remove = async (): Promise<void> => {
    setConfirming(false);
    if (busy) return;
    setBusy(true);
    try {
      const snapshot = await write(['movement'], (repos) => repos.movements.delete(m.id));
      notices.showUndo(deletedMessage(m.type), async () => {
        await write(['movement'], (repos) => repos.movements.restore(snapshot));
      });
      if (router.canGoBack()) router.back();
      else router.replace('/history');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const rows: { label: string; value: string }[] = [
    {
      label: 'Fecha',
      value: `${formatLongDate(m.occurredOn)}${m.occurredOn > today ? ` · ${TX.TX17}` : ''}`,
    },
    m.type === 'transfer'
      ? { label: 'Cuentas', value: `${account?.name ?? '—'} → ${counter?.name ?? '—'}` }
      : { label: 'Cuenta', value: account?.name ?? '—' },
  ];
  if (m.type !== 'transfer') {
    rows.push({
      label: 'Categoría',
      value:
        category === null || category === undefined
          ? 'Sin categoría'
          : `${category.name}${category.archivedAt !== null ? ' (archivada)' : ''}`,
    });
  }
  if (merchant !== null && merchant !== undefined)
    rows.push({ label: 'Comercio', value: merchant.name });
  if (m.note !== null && m.note.length > 0) rows.push({ label: 'Nota', value: m.note });

  return (
    <Screen
      testID="movement-detail"
      footer={
        <View style={styles.footer}>
          <Button
            label="Editar"
            variant="secondary"
            style={styles.flex}
            onPress={() => router.push({ pathname: '/movement/edit/[id]', params: { id: m.id } })}
          />
          <Button
            label="Eliminar"
            variant="danger"
            style={styles.flex}
            disabled={busy}
            onPress={() => (refunds.length > 0 ? setConfirming(true) : void remove())}
            testID={TestIds.movementForm.delete}
          />
        </View>
      }
    >
      <Card
        accessibilityLabel={`${TYPE_LABEL[m.type]}, ${describeMovement(m, ctx)}, ${fmt.moneySpoken(m.amountMinor, m.currency)}`}
      >
        <AppText variant="caption" tone="muted">
          {TYPE_LABEL[m.type]}
        </AppText>
        <AppText variant="amountLarge">{amount}</AppText>
        <AppText>{describeMovement(m, ctx)}</AppText>
      </Card>
      {failed ? <Banner tone="error" message="No se pudo eliminar. Inténtalo de nuevo." /> : null}
      <View>
        {rows.map((r) => (
          <ListRow
            key={r.label}
            title={r.label}
            subtitle={r.value}
            accessibilityLabel={`${r.label}: ${r.value}`}
          />
        ))}
      </View>
      {m.type === 'transfer' && counter?.kind === 'credit_card' ? (
        <AppText tone="muted">{TX.TX02}</AppText>
      ) : null}
      {m.type === 'refund' ? <AppText tone="muted">{TX.TX03}</AppText> : null}
      {m.refundOfId !== null ? (
        <Button
          label="Ver el gasto original"
          variant="ghost"
          onPress={() =>
            router.push({ pathname: '/movement/[id]', params: { id: m.refundOfId as string } })
          }
        />
      ) : null}
      {m.type === 'expense' ? (
        <Section title="Reembolsos">
          {refunds.length === 0 ? <AppText tone="muted">Sin reembolsos enlazados.</AppText> : null}
          {refunds.map((r) => (
            <ListRow
              key={r.id}
              title={formatLongDate(r.occurredOn)}
              value={fmt.money(r.amountMinor, r.currency)}
              onPress={() => router.push({ pathname: '/movement/[id]', params: { id: r.id } })}
              accessibilityLabel={`Reembolso del ${formatLongDate(r.occurredOn)}, ${fmt.moneySpoken(r.amountMinor, r.currency)}`}
            />
          ))}
          {refunds.length > 0 ? (
            <AppText tone="muted">{`Pendiente de reembolsar: ${fmt.money(remaining, m.currency)}`}</AppText>
          ) : null}
          {remaining > 0 ? (
            <Button
              label="Registrar reembolso"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/movement/new',
                  params: { type: 'refund', refundOf: m.id },
                })
              }
            />
          ) : null}
        </Section>
      ) : null}
      <ConfirmDialog
        visible={confirming}
        title="Eliminar gasto"
        message={`¿Eliminar este gasto de ${amount}? Tiene ${refunds.length} ${refunds.length === 1 ? 'reembolso enlazado' : 'reembolsos enlazados'} (${fmt.money(refunded, m.currency)}). ${refunds.length === 1 ? 'Se conservará' : 'Se conservarán'}, sin enlace.`}
        onDismiss={() => setConfirming(false)}
        actions={[
          { label: 'Eliminar', variant: 'danger', onPress: () => void remove() },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setConfirming(false) },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
