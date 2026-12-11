/** Fila del historial: fecha, tipo, descripción, cuenta e importe con signo en una lectura (§7.3). */
import { useRouter } from 'expo-router';
import {
  signedAmount,
  type AccountId,
  type CivilDate,
  type DomainContext,
  type Movement,
} from '@/domain';
import { formatLongDate, formatMediumDate, useFormatter } from '@/features/shared/format';
import { TX, TYPE_LABEL } from '@/features/shared/labels';
import { TestIds } from '@/testing/testIds';
import { AppText, ListRow } from '@/ui';

export function describeMovement(m: Movement, ctx: DomainContext): string {
  if (m.type === 'transfer') {
    const from = ctx.accountsById.get(m.accountId)?.name ?? '—';
    const to = ctx.accountsById.get(m.counterAccountId)?.name ?? '—';
    return `${from} → ${to}`;
  }
  const category =
    m.categoryId === null ? 'Sin categoría' : (ctx.categoriesById.get(m.categoryId)?.name ?? '—');
  const merchant = m.merchantId === null ? null : ctx.merchantsById.get(m.merchantId)?.name;
  return merchant === undefined || merchant === null ? category : `${category} · ${merchant}`;
}

export function MovementRow(props: {
  readonly movement: Movement;
  readonly ctx: DomainContext;
  /** Cuentas del filtro: dan el signo de las transferencias (§5.2). */
  readonly accountIds: readonly AccountId[] | null;
  readonly today: CivilDate;
}) {
  const { movement: m, ctx } = props;
  const fmt = useFormatter();
  const router = useRouter();
  const description = describeMovement(m, ctx);
  const account = ctx.accountsById.get(m.accountId);
  const future = m.occurredOn > props.today;
  const signed = signedAmount(m, props.accountIds);
  const unsignedTransfer = m.type === 'transfer' && props.accountIds === null;
  const value = unsignedTransfer
    ? fmt.money(m.amountMinor, m.currency)
    : fmt.money(signed, m.currency, { sign: 'always' });
  const spoken = unsignedTransfer
    ? fmt.moneySpoken(m.amountMinor, m.currency)
    : `${signed > 0 ? 'más ' : ''}${fmt.moneySpoken(signed, m.currency)}`;
  const subtitle = [
    TYPE_LABEL[m.type],
    m.type === 'transfer' ? null : account?.name,
    m.refundOfId !== null ? 'enlazado' : null,
    m.note,
  ]
    .filter((x) => x !== null && x !== undefined && x !== '')
    .join(' · ');
  const label = [
    formatLongDate(m.occurredOn),
    TYPE_LABEL[m.type],
    description,
    m.type === 'transfer' ? null : account?.name,
    spoken,
    future ? `${TX.TX17}, cuenta en tu saldo desde el ${formatLongDate(m.occurredOn)}` : null,
  ]
    .filter((x) => x !== null && x !== undefined)
    .join(', ');
  return (
    <ListRow
      title={description}
      subtitle={subtitle}
      value={value}
      valueTone={signed > 0 ? 'positive' : 'default'}
      detail={formatMediumDate(m.occurredOn)}
      badge={
        future ? (
          <AppText variant="caption" tone="warning">
            {`⚠ ${TX.TX17}`}
          </AppText>
        ) : null
      }
      accessibilityLabel={label}
      accessibilityHint="Toca dos veces para ver el detalle"
      onPress={() => router.push({ pathname: '/movement/[id]', params: { id: m.id } })}
      testID={TestIds.history.row(m.id)}
    />
  );
}
