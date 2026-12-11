/**
 * Historial (BUS-01..BUS-03, PAN-05): lista en orden canónico agrupada por día, filtros por
 * período, cuenta, categoría, comercio, tipo y texto (combinados con Y entre dimensiones y O dentro
 * de cada una) y encabezado de totales por moneda calculado con summarize sobre el MISMO filtro,
 * así que coincide con la cifra del panel que lo abrió (D-11).
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  NO_FILTER,
  normalizeFilter,
  summarize,
  withPeriod,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type DomainContext,
  type MerchantId,
  type Movement,
  type MovementFilter,
  type MovementType,
  type PeriodSummary,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';
import {
  capitalize,
  formatDayHeader,
  formatMediumDate,
  formatMonthTitle,
  formatPeriod,
  useFormatter,
} from '@/features/shared/format';
import { purchases, TX, TYPE_LABEL, TYPE_LABEL_PLURAL } from '@/features/shared/labels';
import { periodOfFilter, previousDay } from '@/features/shared/period';
import { PeriodSelector } from '@/features/shared/PeriodSelector';
import { useBuckets, useDomainContext, useMovementPages } from '@/features/shared/queries';
import { TestIds } from '@/testing/testIds';
import {
  AppText,
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  spacing,
  TextField,
  useTheme,
} from '@/ui';
import { MovementRow } from './MovementRow';

const ids = TestIds.history;

export interface HistoryScreenProps {
  readonly filter: MovementFilter;
  readonly onChangeFilter: (f: MovementFilter) => void;
  /** Los parámetros de la ruta no eran un filtro válido (se muestra el mes en curso). */
  readonly invalidParams?: boolean;
}

export function HistoryScreen(props: HistoryScreenProps) {
  const ctx = useDomainContext();
  if (ctx === undefined) {
    return (
      <View style={styles.center}>
        <AppText tone="muted">Cargando…</AppText>
      </View>
    );
  }
  return <HistoryContent {...props} ctx={ctx} />;
}

function HistoryContent(props: HistoryScreenProps & { readonly ctx: DomainContext }) {
  const { filter, ctx } = props;
  const { clock } = useDeps();
  const today = clock.today();
  const p = useTheme();
  const router = useRouter();
  const pages = useMovementPages(filter);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [text, setText] = useState(filter.text ?? '');
  const period = periodOfFilter(filter);
  const { onChangeFilter } = props;

  // Búsqueda: se aplica 250 ms después de dejar de escribir (CA-BUS-03-5).
  useEffect(() => {
    const next = normalizeFilter({ ...NO_FILTER, text }).text;
    if (next === filter.text) return;
    const t = setTimeout(() => onChangeFilter({ ...filter, text: next }), 250);
    return () => clearTimeout(t);
  }, [text, filter, onChangeFilter]);

  const movements = useMemo(
    () => (pages.data?.pages ?? []).flatMap((pg) => pg.items),
    [pages.data],
  );
  const sections = useMemo(() => {
    const out: { title: CivilDate; data: Movement[] }[] = [];
    for (const m of movements) {
      const last = out[out.length - 1];
      if (last !== undefined && last.title === m.occurredOn) last.data.push(m);
      else out.push({ title: m.occurredOn, data: [m] });
    }
    return out;
  }, [movements]);
  const yesterday = previousDay(today);
  const hasExtraFilters =
    filter.accountIds !== null ||
    filter.categoryIds !== null ||
    filter.merchantIds !== null ||
    filter.types !== null ||
    filter.currencies !== null ||
    filter.text !== null;
  const clearFilters = (): void => {
    setText('');
    onChangeFilter({ ...NO_FILTER, dateFrom: filter.dateFrom, dateTo: filter.dateTo });
  };

  const header = (
    <View style={styles.header}>
      {props.invalidParams === true ? (
        <Banner
          tone="warning"
          message="El enlace tenía un filtro no válido; se muestra el mes en curso."
        />
      ) : null}
      <PeriodSelector
        period={period}
        today={today}
        onChange={(np) => onChangeFilter(withPeriod(filter, np))}
      />
      {period === null && filter.dateTo !== null ? (
        <AppText tone="muted">{`Hasta el ${formatMediumDate(filter.dateTo)}`}</AppText>
      ) : null}
      <TextField
        label="Buscar"
        placeholder="Nota, comercio o categoría"
        value={text}
        onChangeText={setText}
        autoCorrect={false}
        returnKeyType="search"
        testID={ids.search}
      />
      <View style={styles.rowWrap}>
        <Button
          label="Filtros"
          variant="secondary"
          onPress={() => setFiltersOpen(true)}
          testID={ids.filterButton}
        />
        {hasExtraFilters ? (
          <Button label="Limpiar filtros" variant="ghost" onPress={clearFilters} />
        ) : null}
      </View>
      <FilterChips
        filter={filter}
        ctx={ctx}
        onChange={(f) => {
          if (f.text === null) setText('');
          onChangeFilter(f);
        }}
      />
      <Totals filter={filter} ctx={ctx} />
    </View>
  );

  const empty = pages.isPending ? (
    <AppText tone="muted">Cargando…</AppText>
  ) : filter.text !== null ? (
    <EmptyState
      message={`Ningún movimiento coincide con «${filter.text}».`}
      actionLabel="Limpiar búsqueda"
      onAction={() => {
        setText('');
        onChangeFilter({ ...filter, text: null });
      }}
    />
  ) : hasExtraFilters ? (
    <EmptyState
      message="Ningún movimiento coincide con estos filtros."
      actionLabel="Limpiar filtros"
      onAction={clearFilters}
    />
  ) : (
    <EmptyState
      message={`No hay movimientos en ${period === null ? 'el historial' : formatPeriod(period)}.`}
      actionLabel="Registrar movimiento"
      onAction={() => router.push('/movement/new')}
    />
  );

  return (
    <View style={[styles.fill, { backgroundColor: p.background }]}>
      <SectionList
        testID={ids.list}
        sections={sections}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => (
          <AppText
            variant="bodyStrong"
            tone="muted"
            accessibilityRole="header"
            style={[styles.day, { backgroundColor: p.background }]}
          >
            {formatDayHeader(section.title, today, yesterday)}
          </AppText>
        )}
        renderItem={({ item }) => (
          <MovementRow movement={item} ctx={ctx} accountIds={filter.accountIds} today={today} />
        )}
        onEndReached={() => {
          if (pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        initialNumToRender={20}
        stickySectionHeadersEnabled={false}
      />
      {filtersOpen ? (
        <FiltersDialog
          filter={filter}
          ctx={ctx}
          onClose={() => setFiltersOpen(false)}
          onApply={(f) => {
            setFiltersOpen(false);
            onChangeFilter(f);
          }}
        />
      ) : null}
    </View>
  );
}

/** Encabezado de totales por moneda: misma función (summarize) y mismo filtro que el panel. */
function Totals(props: { filter: MovementFilter; ctx: DomainContext }) {
  const { filter, ctx } = props;
  const fmt = useFormatter();
  const q = useBuckets(filter);
  if (q.isError) return <Banner tone="error" message={TX.V15} />;
  if (q.data === undefined) return null;
  const summaries = summarize(q.data, filter.accountIds);
  const onlyTransfers =
    filter.types !== null && filter.types.length === 1 && filter.types[0] === 'transfer';
  const purchaseCounts = new Map<string, number>();
  for (const b of q.data) {
    if (b.type === 'expense')
      purchaseCounts.set(b.currency, (purchaseCounts.get(b.currency) ?? 0) + b.count);
  }
  return (
    <View style={styles.totals}>
      {summaries.map((s) => (
        <TotalCard
          key={s.currency}
          s={s}
          filter={filter}
          ctx={ctx}
          purchaseCount={purchaseCounts.get(s.currency) ?? 0}
          fmtMoney={(v, opts) => fmt.money(v, s.currency, opts)}
          spoken={(v) => fmt.moneySpoken(v, s.currency)}
        />
      ))}
      {onlyTransfers ? <AppText tone="muted">{TX.TRANSFERS_NOTE}</AppText> : null}
    </View>
  );
}

/**
 * Cifra principal de la lista según el filtro: la que el panel abrió (D-11). Va al final de la
 * etiqueta accesible para cumplir docs/TESTING.md §4.2 (el importe verificado es el último).
 */
export function primaryTotal(
  s: PeriodSummary,
  filter: MovementFilter,
  openingBalance: number | null,
): { label: string; amount: number } {
  const types = filter.types;
  if (openingBalance !== null && s.accounts !== null) {
    return { label: 'Saldo', amount: openingBalance + s.accounts.balanceChange };
  }
  if (types !== null && types.length > 0) {
    if (types.every((t) => t === 'income')) return { label: 'Ingresos', amount: s.income };
    if (types.every((t) => t === 'expense' || t === 'refund')) {
      return { label: 'Gastos', amount: s.netExpense };
    }
  }
  if (s.accounts !== null) {
    return { label: 'Variación de saldo', amount: s.accounts.balanceChange };
  }
  return { label: 'Flujo neto', amount: s.netFlow };
}

function TotalCard(props: {
  s: PeriodSummary;
  filter: MovementFilter;
  ctx: DomainContext;
  purchaseCount: number;
  fmtMoney: (v: number, o?: { sign?: 'auto' | 'always' }) => string;
  spoken: (v: number) => string;
}) {
  const { s, filter, ctx, fmtMoney } = props;
  const lines: string[] = [];
  if (filter.merchantIds !== null) {
    lines.push(`${purchases(props.purchaseCount)} · Gastos ${fmtMoney(s.netExpense)}`);
  }
  lines.push(
    `Ingresos ${fmtMoney(s.income)} · Gastos ${fmtMoney(s.netExpense)} · Flujo neto ${fmtMoney(s.netFlow)}`,
  );
  if (s.refunds > 0)
    lines.push(`Gastos brutos ${fmtMoney(s.grossExpense)} · Reembolsos ${fmtMoney(s.refunds)}`);
  if (s.netExpense < 0) lines.push(TX.TX10);
  let opening: number | null = null;
  if (s.accounts !== null) {
    const n = filter.accountIds?.length ?? 0;
    lines.push(
      `Variación ${n === 1 ? 'de la cuenta' : 'de las cuentas'} ${fmtMoney(s.accounts.balanceChange, { sign: 'always' })} (incluye transferencias)`,
    );
    if (filter.dateFrom === null && filter.dateTo !== null) {
      // Cifra de saldo (explain 'balance'): saldo = saldos iniciales vigentes + lista (EJ-19).
      opening = (filter.accountIds ?? [])
        .map((id) => ctx.accountsById.get(id))
        .filter(
          (a) =>
            a !== undefined && a.currency === s.currency && a.openingDate <= (filter.dateTo ?? ''),
        )
        .reduce((acc, a) => acc + (a?.openingBalanceMinor ?? 0), 0);
      lines.push(`Saldos iniciales ${fmtMoney(opening)}`);
    }
  }
  const count = `${s.movementCount} ${s.movementCount === 1 ? 'movimiento' : 'movimientos'}`;
  const primary = primaryTotal(s, filter, opening);
  return (
    <Card
      testID={TestIds.history.total(s.currency)}
      accessibilityLabel={`Totales en ${s.currency}. ${lines.join('. ')}. ${count}. ${primary.label} de la lista, ${props.spoken(primary.amount)}`}
    >
      <AppText variant="caption" tone="muted">
        {`Total de la lista · ${s.currency} · ${count}`}
      </AppText>
      <AppText variant="amountLarge">{`${primary.label} ${fmtMoney(primary.amount)}`}</AppText>
      {lines.map((l) => (
        <AppText key={l} variant="body">
          {l}
        </AppText>
      ))}
    </Card>
  );
}

function typesLabel(types: readonly MovementType[]): string {
  const key = [...types].sort().join(',');
  if (key === 'expense,refund') return 'Gastos y reembolsos';
  if (key === 'expense,income,refund') return 'Ingresos, gastos y reembolsos';
  return types.map((t) => TYPE_LABEL_PLURAL[t]).join(', ');
}

/** Chips de los filtros activos; tocar uno lo quita (CA-BUS-02-6, CA-PAN-05-5). */
function FilterChips(props: {
  filter: MovementFilter;
  ctx: DomainContext;
  onChange: (f: MovementFilter) => void;
}) {
  const { filter: f, ctx, onChange } = props;
  const period = periodOfFilter(f);
  const chips: { key: string; label: string; next: MovementFilter }[] = [];
  if (f.dateFrom !== null || f.dateTo !== null) {
    const label =
      period?.kind === 'month'
        ? formatMonthTitle(period.month)
        : period !== null
          ? capitalize(formatPeriod(period))
          : f.dateTo !== null
            ? `Hasta ${formatMediumDate(f.dateTo)}`
            : `Desde ${formatMediumDate(f.dateFrom as CivilDate)}`;
    chips.push({ key: 'date', label, next: { ...f, dateFrom: null, dateTo: null } });
  }
  if (f.types !== null)
    chips.push({
      key: 'types',
      label: typesLabel(f.types),
      next: { ...f, types: null, transferScope: null },
    });
  if (f.currencies !== null)
    chips.push({ key: 'cur', label: f.currencies.join(', '), next: { ...f, currencies: null } });
  const accName = (id: AccountId): string => {
    const a = ctx.accountsById.get(id);
    return a === undefined ? '—' : `${a.name}${a.archivedAt !== null ? ' (archivada)' : ''}`;
  };
  if (f.accountIds !== null)
    chips.push({
      key: 'acc',
      label: f.accountIds.map(accName).join(', '),
      next: { ...f, accountIds: null, transferScope: null },
    });
  if (f.categoryIds !== null)
    chips.push({
      key: 'cat',
      label: f.categoryIds
        .map((id) => (id === null ? 'Sin categoría' : (ctx.categoriesById.get(id)?.name ?? '—')))
        .join(', '),
      next: { ...f, categoryIds: null },
    });
  if (f.merchantIds !== null)
    chips.push({
      key: 'mer',
      label: f.merchantIds
        .map((id) => (id === null ? 'Sin comercio' : (ctx.merchantsById.get(id)?.name ?? '—')))
        .join(', '),
      next: { ...f, merchantIds: null },
    });
  if (f.text !== null) chips.push({ key: 'q', label: `«${f.text}»`, next: { ...f, text: null } });
  if (chips.length === 0) return null;
  return (
    <View style={styles.rowWrap} accessibilityLabel="Filtros activos">
      {chips.map((c) => (
        <Chip key={c.key} label={c.label} removable onPress={() => onChange(c.next)} />
      ))}
    </View>
  );
}

function toggle<T>(list: readonly T[] | null, value: T): readonly T[] | null {
  const cur = list ?? [];
  const next = cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
  return next.length === 0 ? null : next;
}

/** Modal de filtros (F-11): selección múltiple por dimensión. */
function FiltersDialog(props: {
  filter: MovementFilter;
  ctx: DomainContext;
  onClose: () => void;
  onApply: (f: MovementFilter) => void;
}) {
  const p = useTheme();
  const [draft, setDraft] = useState<MovementFilter>(props.filter);
  const { ctx } = props;
  const accounts = [...ctx.accountsById.values()].filter((a) => a.deletedAt === null);
  const categories = [...ctx.categoriesById.values()]
    .filter((c) => c.deletedAt === null)
    .sort((a, b) =>
      a.kind === b.kind ? a.sortOrder - b.sortOrder : a.kind === 'expense' ? -1 : 1,
    );
  const merchants = [...ctx.merchantsById.values()]
    .filter((m) => m.deletedAt === null)
    .sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
  const currencies = [...new Set(accounts.map((a) => a.currency))].sort();
  const types: readonly MovementType[] = ['income', 'expense', 'refund', 'transfer'];
  return (
    <Modal visible animationType="none" onRequestClose={props.onClose}>
      <View style={[styles.fill, { backgroundColor: p.background }]}>
        <ScrollView contentContainerStyle={styles.dialog}>
          <View style={styles.dialogBody}>
            <AppText variant="title" accessibilityRole="header">
              Filtros
            </AppText>
            <FilterGroup title="Tipo">
              {types.map((t) => (
                <Chip
                  key={t}
                  label={TYPE_LABEL[t]}
                  selected={draft.types?.includes(t) === true}
                  onPress={() =>
                    setDraft({ ...draft, types: toggle(draft.types, t), transferScope: null })
                  }
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Cuentas">
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  label={`${a.name}${a.archivedAt !== null ? ' (archivada)' : ''}`}
                  selected={draft.accountIds?.includes(a.id) === true}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      accountIds: toggle(draft.accountIds, a.id),
                      transferScope: null,
                    })
                  }
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Categorías">
              <Chip
                label="Sin categoría"
                selected={draft.categoryIds?.includes(null) === true}
                onPress={() =>
                  setDraft({
                    ...draft,
                    categoryIds: toggle<CategoryId | null>(draft.categoryIds, null),
                  })
                }
              />
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={`${c.name}${c.archivedAt !== null ? ' (archivada)' : ''}${c.kind === 'income' ? ' · ingreso' : ''}`}
                  selected={draft.categoryIds?.includes(c.id) === true}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      categoryIds: toggle<CategoryId | null>(draft.categoryIds, c.id),
                    })
                  }
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Comercios">
              <Chip
                label="Sin comercio"
                selected={draft.merchantIds?.includes(null) === true}
                onPress={() =>
                  setDraft({
                    ...draft,
                    merchantIds: toggle<MerchantId | null>(draft.merchantIds, null),
                  })
                }
              />
              {merchants.map((m) => (
                <Chip
                  key={m.id}
                  label={m.name}
                  selected={draft.merchantIds?.includes(m.id) === true}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      merchantIds: toggle<MerchantId | null>(draft.merchantIds, m.id),
                    })
                  }
                />
              ))}
            </FilterGroup>
            {currencies.length > 1 ? (
              <FilterGroup title="Moneda">
                {currencies.map((c) => (
                  <Chip
                    key={c}
                    label={c}
                    selected={draft.currencies?.includes(c) === true}
                    onPress={() =>
                      setDraft({ ...draft, currencies: toggle<CurrencyCode>(draft.currencies, c) })
                    }
                  />
                ))}
              </FilterGroup>
            ) : null}
            <View style={styles.dialogButtons}>
              <Button label="Aplicar" onPress={() => props.onApply(normalizeFilter(draft))} />
              <Button
                label="Limpiar filtros"
                variant="secondary"
                onPress={() =>
                  setDraft({ ...NO_FILTER, dateFrom: draft.dateFrom, dateTo: draft.dateTo })
                }
              />
              <Button label="Cancelar" variant="ghost" onPress={props.onClose} />
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function FilterGroup(props: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="subheading" accessibilityRole="header">
        {props.title}
      </AppText>
      <View style={styles.rowWrap}>{props.children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl * 3 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  totals: { gap: spacing.sm },
  day: { paddingTop: spacing.md, paddingBottom: spacing.xs },
  dialog: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  dialogBody: { gap: spacing.lg },
  group: { gap: spacing.sm },
  dialogButtons: { gap: spacing.sm },
});
