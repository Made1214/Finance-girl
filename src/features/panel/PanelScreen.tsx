/**
 * Panel (PAN-01..PAN-05). Cada cifra es tocable y abre Movimientos con el filtro de explain()
 * codificado en la ruta; la suma de esa lista iguala la cifra (D-11). Totales siempre por moneda
 * (D-15) y sin mezclar monedas en ninguna gráfica (CA-PAN-02-6, CA-PAN-04-8).
 */
import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  categoryBreakdownFromBuckets,
  explain,
  merchantRankingFromBuckets,
  NO_FILTER,
  summarize,
  withPeriod,
  type Account,
  type CategoryBreakdown,
  type CivilDate,
  type CombinedBalance,
  type CurrencyCode,
  type DomainContext,
  type MerchantRanking,
  type MovementFilter,
  type Period,
  type PeriodSummary,
  type RankingMetric,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';
import {
  formatMediumDate,
  formatMonthAxis,
  formatMonthLong,
  formatMonthShort,
  formatPeriod,
  useFormatter,
  type Formatter,
} from '@/features/shared/format';
import { archivedNote, purchases, TX } from '@/features/shared/labels';
import { useOpenMovements } from '@/features/shared/navigation';
import { balanceDateFor, monthOf } from '@/features/shared/period';
import { PeriodSelector } from '@/features/shared/PeriodSelector';
import {
  useBalances,
  useBuckets,
  useDomainContext,
  useMovementCount,
  useSetting,
} from '@/features/shared/queries';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import {
  AppText,
  Banner,
  Button,
  Card,
  Chip,
  ChartWithTable,
  EmptyState,
  Screen,
  Section,
  SegmentedControl,
  spacing,
  trimZeroDecimals,
  useChartAdapter,
} from '@/ui';
import { useEvolution, type Evolution } from './usePanelData';

const ids = TestIds.panel;
const TOP_CATEGORIES = 6;
const TOP_MERCHANTS = 5;
const HINT = 'Toca dos veces para ver los movimientos';

export function PanelScreen() {
  const ctx = useDomainContext();
  if (ctx === undefined) {
    return (
      <Screen>
        <AppText tone="muted">Cargando…</AppText>
      </Screen>
    );
  }
  return <PanelContent ctx={ctx} />;
}

function PanelContent({ ctx }: { readonly ctx: DomainContext }) {
  const { clock } = useDeps();
  const today = clock.today();
  const router = useRouter();
  const fmt = useFormatter();
  const open = useOpenMovements();
  const [period, setPeriod] = useState<Period>(() => monthOf(today));
  const [metric, setMetric] = useState<RankingMetric>('amount');
  const [chartCurrency, setChartCurrency] = useState<CurrencyCode | null>(null);
  const base = withPeriod(NO_FILTER, period);
  const buckets = useBuckets(base);
  const asOf = balanceDateFor(period, today);
  const balances = useBalances(asOf);

  const summaries: readonly PeriodSummary[] =
    buckets.data === undefined ? [] : summarize(buckets.data, null);
  const combined: readonly CombinedBalance[] = balances.data?.combined ?? [];
  const currencies = [
    ...new Set([...summaries.map((s) => s.currency), ...combined.map((c) => c.currency)]),
  ].sort();
  const selectedCurrency =
    chartCurrency !== null && currencies.includes(chartCurrency)
      ? chartCurrency
      : (currencies[0] ?? null);
  const breakdowns =
    buckets.data === undefined ? [] : categoryBreakdownFromBuckets(buckets.data, ctx);
  const rankings =
    buckets.data === undefined ? [] : merchantRankingFromBuckets(buckets.data, metric, ctx);
  const noMovements = buckets.data !== undefined && summaries.length === 0;

  return (
    <Screen testID="panel-screen">
      <Button
        label="＋ Nuevo movimiento"
        accessibilityLabel="Nuevo movimiento"
        onPress={() => router.push('/movement/new')}
        testID={ids.addMovement}
      />
      <AccountInvite />
      <PeriodSelector
        period={period}
        today={today}
        onChange={setPeriod}
        testIDs={{ label: ids.periodLabel, prev: ids.periodPrev, next: ids.periodNext }}
      />
      {buckets.isError ? <Banner tone="error" message={TX.V15} /> : null}
      {noMovements ? (
        <EmptyState
          message={`Aún no hay movimientos en ${formatPeriod(period)}.`}
          actionLabel="Registrar movimiento"
          onAction={() => router.push('/movement/new')}
        />
      ) : null}
      {currencies.map((currency) => (
        <SummaryBlock
          key={currency}
          currency={currency}
          summary={summaries.find((s) => s.currency === currency)}
          combined={combined.find((c) => c.currency === currency)}
          accounts={[...ctx.accountsById.values()].filter(
            (a) => a.deletedAt === null && a.currency === currency,
          )}
          base={base}
          asOf={asOf}
          today={today}
          showCode={currencies.length > 1}
          fmt={fmt}
          open={open}
        />
      ))}

      {currencies.length > 1 ? (
        <View style={styles.rowWrap} accessibilityLabel="Moneda de las gráficas">
          {currencies.map((c) => (
            <Chip
              key={c}
              label={c}
              selected={c === selectedCurrency}
              onPress={() => setChartCurrency(c)}
            />
          ))}
        </View>
      ) : null}

      {selectedCurrency !== null ? (
        <>
          <CategoriesBlock
            breakdown={breakdowns.find((b) => b.currency === selectedCurrency)}
            currency={selectedCurrency}
            base={base}
            period={period}
            ctx={ctx}
            fmt={fmt}
            open={open}
          />
          <MerchantsBlock
            ranking={rankings.find((r) => r.currency === selectedCurrency)}
            hasExpenses={
              (summaries.find((s) => s.currency === selectedCurrency)?.grossExpense ?? 0) > 0
            }
            currency={selectedCurrency}
            metric={metric}
            onMetric={setMetric}
            base={base}
            period={period}
            ctx={ctx}
            fmt={fmt}
            open={open}
          />
          <EvolutionBlock
            period={period}
            currency={selectedCurrency}
            today={today}
            fmt={fmt}
            open={open}
          />
        </>
      ) : null}
    </Screen>
  );
}

/** TX-18: invitación a crear cuenta (una vez tras el onboarding, o con ≥ 10 movimientos). */
function AccountInvite() {
  const { auth, clock } = useDeps();
  const router = useRouter();
  const write = useWrite();
  const session = useSyncExternalStore(
    (l) => auth.subscribe(l),
    () => auth.getSession(),
  );
  const pending = useSetting(SETTING_KEYS.accountInvitePending).data;
  const dismissedAt = useSetting(SETTING_KEYS.accountInviteDismissedAt).data;
  const count = (useMovementCount().data ?? []).reduce((a, b) => a + b.count, 0);
  const today = clock.today();
  const dismissedRecently =
    dismissedAt !== null &&
    dismissedAt !== undefined &&
    Date.parse(today) - Date.parse(dismissedAt) < 30 * 86_400_000;
  const show = session === null && (pending === '1' || (count >= 10 && !dismissedRecently));
  if (!show) return null;
  return (
    <Banner message={TX.TX18} testID={ids.syncBanner}>
      <View style={styles.rowWrap}>
        <Button label="Crear cuenta" onPress={() => router.push('/settings/account')} />
        <Button
          label="Ahora no"
          variant="secondary"
          onPress={() =>
            void write(['settings'], async (repos) => {
              await repos.settings.set(SETTING_KEYS.accountInvitePending, '0');
              await repos.settings.set(SETTING_KEYS.accountInviteDismissedAt, today);
            })
          }
        />
      </View>
    </Banner>
  );
}

interface BlockProps {
  readonly fmt: Formatter;
  readonly open: (f: MovementFilter) => void;
}

function SummaryBlock(
  props: BlockProps & {
    currency: CurrencyCode;
    summary: PeriodSummary | undefined;
    combined: CombinedBalance | undefined;
    accounts: readonly Account[];
    base: MovementFilter;
    asOf: CivilDate;
    today: CivilDate;
    showCode: boolean;
  },
) {
  const { currency, fmt, open, base } = props;
  const s = props.summary;
  const income = s?.income ?? 0;
  const netExpense = s?.netExpense ?? 0;
  const netFlow = s?.netFlow ?? 0;
  const money = (v: number) => fmt.money(v, currency);
  const spoken = (v: number) => fmt.moneySpoken(v, currency);
  const figure = (field: 'income' | 'netExpense' | 'netFlow') => () =>
    open(explain({ kind: 'summary', base, currency, field }));
  const archived = props.combined?.archivedAmountMinor ?? 0;
  return (
    <View style={styles.block}>
      {props.showCode ? (
        <AppText variant="heading" accessibilityRole="header">
          {currency}
        </AppText>
      ) : null}
      <View style={styles.grid}>
        <Card
          style={styles.card}
          onPress={figure('income')}
          accessibilityLabel={`Ingresos, ${spoken(income)}`}
          accessibilityHint={HINT}
          testID={ids.income(currency)}
        >
          <AppText variant="caption" tone="muted">
            Ingresos
          </AppText>
          <AppText variant="amountLarge">{money(income)}</AppText>
        </Card>
        <Card
          style={styles.card}
          onPress={figure('netExpense')}
          accessibilityLabel={`Gastos${
            (s?.refunds ?? 0) > 0
              ? ` (brutos ${spoken(s?.grossExpense ?? 0)}, reembolsos ${spoken(s?.refunds ?? 0)})`
              : ''
          }${netExpense < 0 ? `. ${TX.TX10}. Gastos netos` : ''}, ${spoken(netExpense)}`}
          accessibilityHint={HINT}
          testID={ids.expenses(currency)}
        >
          <AppText variant="caption" tone="muted">
            Gastos
          </AppText>
          <AppText variant="amountLarge">{money(netExpense)}</AppText>
          {(s?.refunds ?? 0) > 0 ? (
            <AppText variant="caption" tone="muted">
              {`Brutos ${fmt.money(s?.grossExpense ?? 0, currency, { code: false })} · Reembolsos ${fmt.money(s?.refunds ?? 0, currency, { code: false })}`}
            </AppText>
          ) : null}
          {netExpense < 0 ? (
            <AppText variant="caption" tone="muted">
              {TX.TX10}
            </AppText>
          ) : null}
        </Card>
        <Card
          style={styles.card}
          onPress={figure('netFlow')}
          accessibilityLabel={`Flujo neto, ${spoken(netFlow)}`}
          accessibilityHint={`${TX.NET_FLOW_HELP} ${HINT}`}
          testID={ids.netFlow(currency)}
        >
          <AppText variant="caption" tone="muted">
            Flujo neto
          </AppText>
          <AppText variant="amountLarge" tone={netFlow < 0 ? 'negative' : 'default'}>
            {money(netFlow)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {netFlow < 0 ? 'Flujo neto negativo · ' : ''}
            {TX.NET_FLOW_HELP}
          </AppText>
        </Card>
        <Card
          style={styles.card}
          onPress={() =>
            open(
              explain({
                kind: 'balance',
                currency,
                accountIds: props.accounts.map((a) => a.id),
                asOf: props.asOf,
              }),
            )
          }
          accessibilityLabel={`Saldo combinado al ${formatMediumDate(props.asOf)}${
            archived !== 0 ? ` (${archivedNote(spoken(archived)).toLowerCase()})` : ''
          }, ${spoken(props.combined?.amountMinor ?? 0)}`}
          accessibilityHint={HINT}
          testID={ids.combinedBalance(currency)}
        >
          <AppText variant="caption" tone="muted">
            {props.asOf === props.today
              ? 'Saldo combinado'
              : `Saldo combinado al ${formatMediumDate(props.asOf)}`}
          </AppText>
          <AppText variant="amountLarge">{money(props.combined?.amountMinor ?? 0)}</AppText>
          {archived !== 0 ? (
            <AppText variant="caption" tone="muted">
              {archivedNote(money(archived))}
            </AppText>
          ) : null}
        </Card>
      </View>
    </View>
  );
}

function CategoriesBlock(
  props: BlockProps & {
    breakdown: CategoryBreakdown | undefined;
    currency: CurrencyCode;
    base: MovementFilter;
    period: Period;
    ctx: DomainContext;
  },
) {
  const { BarChart } = useChartAdapter();
  const { fmt, currency, base, ctx, open } = props;
  const rows = props.breakdown?.rows ?? [];
  const name = (id: string): string => {
    const c = ctx.categoriesById.get(id as never);
    return c === undefined ? '—' : `${c.name}${c.archivedAt !== null ? ' (archivada)' : ''}`;
  };
  const positive = rows.filter((r) => r.sharePermille !== null);
  const others = positive.slice(TOP_CATEGORIES);
  const top = positive.slice(0, TOP_CATEGORIES);
  const openCategory = (categoryId: (typeof rows)[number]['categoryId']) => () =>
    open(explain({ kind: 'category', base, currency, categoryId, field: 'netExpense' }));
  const othersTotal = others.reduce((a, r) => a + r.netExpense, 0);
  const othersShare = others.reduce((a, r) => a + (r.sharePermille ?? 0), 0);
  const bars = [
    ...top.map((r) => ({
      key: r.categoryId,
      label: name(r.categoryId),
      value: r.netExpense,
      valueText: fmt.money(r.netExpense, currency),
      detail: fmt.permille(r.sharePermille ?? 0),
      accessibilityLabel: `${name(r.categoryId)}, ${fmt.permilleSpoken(r.sharePermille ?? 0)}, ${fmt.moneySpoken(r.netExpense, currency)}`,
      onPress: openCategory(r.categoryId),
      testID: TestIds.panel.categoryRow(r.categoryId),
    })),
    ...(others.length > 0
      ? [
          {
            key: 'others',
            label: `Otras (${others.length})`,
            value: othersTotal,
            valueText: fmt.money(othersTotal, currency),
            detail: fmt.permille(othersShare),
            accessibilityLabel: `Otras ${others.length} categorías, ${fmt.permilleSpoken(othersShare)}, ${fmt.moneySpoken(othersTotal, currency)}`,
            onPress: () =>
              open({
                ...base,
                currencies: [currency],
                categoryIds: others.map((r) => r.categoryId),
                types: ['expense', 'refund'],
              }),
          },
        ]
      : []),
  ];
  const total = props.breakdown?.totalNetExpense ?? 0;
  const summary = `Gastos por categoría, ${formatPeriod(props.period)}, total ${fmt.moneySpoken(total, currency)}. ${top
    .map(
      (r) =>
        `${name(r.categoryId)} ${fmt.money(r.netExpense, currency, { code: false })}, ${fmt.permilleSpoken(r.sharePermille ?? 0)}`,
    )
    .join('; ')}`;
  const nonPositive = rows.filter((r) => r.sharePermille === null);
  return (
    <Section title="Gastos por categoría">
      {rows.length === 0 ? (
        <AppText tone="muted">{`Sin gastos en ${formatPeriod(props.period)}.`}</AppText>
      ) : (
        <ChartWithTable
          chart={
            <BarChart title={`Total ${fmt.money(total, currency)}`} summary={summary} bars={bars} />
          }
          table={{
            caption: `Gastos por categoría, ${formatPeriod(props.period)} (${currency})`,
            columns: [
              { key: 'cat', title: 'Categoría' },
              { key: 'net', title: 'Gastos', numeric: true },
              { key: 'pct', title: '%', numeric: true },
            ],
            rows: rows.map((r) => ({
              key: r.categoryId,
              cells: [
                name(r.categoryId),
                fmt.money(r.netExpense, currency, { code: false }),
                r.sharePermille === null ? '—' : fmt.permille(r.sharePermille),
              ],
              note: r.netExpense < 0 ? TX.TX10 : undefined,
              onPress: openCategory(r.categoryId),
            })),
            footer: {
              key: 'total',
              cells: [
                'Total',
                fmt.money(total, currency, { code: false }),
                positive.length > 0 ? '100,0 %'.replace(',', fmt.locale.decimal) : '—',
              ],
            },
          }}
        />
      )}
      {nonPositive.length > 0 ? (
        <AppText variant="caption" tone="muted">
          {`${nonPositive.map((r) => name(r.categoryId)).join(', ')}: ${TX.TX10} No entran en los porcentajes.`}
        </AppText>
      ) : null}
    </Section>
  );
}

function MerchantsBlock(
  props: BlockProps & {
    ranking: MerchantRanking | undefined;
    hasExpenses: boolean;
    currency: CurrencyCode;
    metric: RankingMetric;
    onMetric: (m: RankingMetric) => void;
    base: MovementFilter;
    period: Period;
    ctx: DomainContext;
  },
) {
  const { BarChart } = useChartAdapter();
  const [all, setAll] = useState(false);
  const { fmt, currency, base, ctx, open, metric } = props;
  const rows = props.ranking?.rows ?? [];
  const shown = all ? rows : rows.slice(0, TOP_MERCHANTS);
  const name = (id: string) => ctx.merchantsById.get(id as never)?.name ?? '—';
  const unassigned = props.ranking?.unassigned;
  const valueOf = (r: (typeof rows)[number]) =>
    metric === 'amount' ? fmt.money(r.netExpense, currency) : purchases(r.purchaseCount);
  const spokenOf = (r: (typeof rows)[number]) =>
    metric === 'amount' ? fmt.moneySpoken(r.netExpense, currency) : purchases(r.purchaseCount);
  const openMerchant = (merchantId: (typeof rows)[number]['merchantId'] | null) => () =>
    open(explain({ kind: 'merchant', base, currency, merchantId, metric }));
  return (
    <Section title="Comercios">
      <SegmentedControl
        label="Ordenar comercios por"
        value={metric}
        onChange={props.onMetric}
        options={[
          { value: 'amount', label: 'Importe', testID: TestIds.panel.merchantMetricAmount },
          {
            value: 'frequency',
            label: 'Frecuencia',
            testID: TestIds.panel.merchantMetricFrequency,
          },
        ]}
      />
      {!props.hasExpenses ? (
        <AppText tone="muted">{`Sin gastos en ${formatPeriod(props.period)}.`}</AppText>
      ) : rows.length === 0 ? (
        <AppText tone="muted">
          Añade el comercio al registrar un gasto para ver aquí dónde compras más.
        </AppText>
      ) : (
        <ChartWithTable
          chart={
            <BarChart
              title={metric === 'amount' ? 'Por importe' : 'Por número de compras'}
              summary={`Ranking de comercios por ${metric === 'amount' ? 'importe' : 'frecuencia'}: ${shown
                .map((r, i) => `${i + 1}, ${name(r.merchantId)}, ${spokenOf(r)}`)
                .join('; ')}`}
              bars={shown.map((r, i) => ({
                key: r.merchantId,
                label: name(r.merchantId),
                value: metric === 'amount' ? Math.max(0, r.netExpense) : r.purchaseCount,
                valueText: valueOf(r),
                detail:
                  metric === 'amount'
                    ? purchases(r.purchaseCount)
                    : fmt.money(r.netExpense, currency),
                accessibilityLabel: `${i + 1}, ${name(r.merchantId)}, ${spokenOf(r)}`,
                onPress: openMerchant(r.merchantId),
                testID: TestIds.panel.merchantRow(r.merchantId),
              }))}
            />
          }
          table={{
            caption: `Ranking de comercios (${currency})`,
            columns: [
              { key: 'pos', title: '#' },
              { key: 'name', title: 'Comercio' },
              { key: 'amount', title: 'Importe', numeric: true },
              { key: 'count', title: 'Compras', numeric: true },
            ],
            rows: rows.map((r, i) => ({
              key: r.merchantId,
              cells: [
                String(i + 1),
                name(r.merchantId),
                fmt.money(r.netExpense, currency, { code: false }),
                String(r.purchaseCount),
              ],
              onPress: openMerchant(r.merchantId),
            })),
          }}
        />
      )}
      {rows.length > TOP_MERCHANTS ? (
        <Button
          label={all ? 'Ver menos' : `Ver todos (${rows.length})`}
          variant="ghost"
          onPress={() => setAll((v) => !v)}
        />
      ) : null}
      {unassigned !== undefined && unassigned.purchaseCount > 0 ? (
        <Button
          label={`${fmt.money(unassigned.netExpense, currency)} en ${unassigned.purchaseCount} ${
            unassigned.purchaseCount === 1 ? 'gasto' : 'gastos'
          } sin comercio`}
          variant="ghost"
          accessibilityHint={HINT}
          onPress={openMerchant(null)}
        />
      ) : null}
    </Section>
  );
}

function EvolutionBlock(
  props: BlockProps & { period: Period; currency: CurrencyCode; today: CivilDate },
) {
  const { GroupedBarChart } = useChartAdapter();
  const { fmt, currency, open } = props;
  const q = useEvolution(props.period, currency, props.today);
  const evo: Evolution | null | undefined = q.data;
  if (q.isError) return <Banner tone="error" message={TX.V15} />;
  if (evo === undefined || evo === null) return null;
  const rows = evo.rows;
  const money = (v: number) => fmt.money(v, currency, { code: false });
  const variation = (i: number): string => {
    const cur = rows[i];
    const prev = rows[i - 1];
    if (cur === undefined || prev === undefined) return '—';
    const diff = cur.netExpense - prev.netExpense;
    const sign = diff > 0 ? '+' : '';
    if (prev.netExpense === 0) return `${sign}${fmt.money(diff, currency, { code: false })} (—)`;
    const permille = Math.round((diff * 1000) / Math.abs(prev.netExpense));
    return `${sign}${fmt.money(diff, currency, { code: false })} (${diff > 0 ? '+' : ''}${fmt.permille(permille)})`;
  };
  const openMonth = (month: string) => () =>
    open({
      ...withPeriod(NO_FILTER, { kind: 'month', month: month as never }),
      currencies: [currency],
    });
  return (
    <Section title="Evolución mensual">
      <ChartWithTable
        chart={
          <GroupedBarChart
            title={`Ingresos y gastos por mes (${currency})`}
            summary={`Evolución mensual en ${currency}: ${rows
              .map(
                (r) =>
                  `${formatMonthLong(r.month)}, ingresos ${money(r.income)}, gastos ${money(r.netExpense)}, flujo neto ${money(r.netFlow)}`,
              )
              .join('; ')}`}
            series={[
              { key: 'income', label: 'Ingresos', tone: 'income' },
              { key: 'expense', label: 'Gastos', tone: 'expense' },
            ]}
            formatTick={(v) => trimZeroDecimals(money(v), fmt.locale.decimal)}
            groups={rows.map((r) => ({
              key: r.month,
              label: `${formatMonthShort(r.month)}${r.hasMovements ? '' : ' · Sin movimientos'}`,
              values: [
                { value: Math.max(0, r.income), valueText: money(r.income) },
                { value: Math.max(0, r.netExpense), valueText: money(r.netExpense) },
              ],
              note: `Flujo neto ${money(r.netFlow)} · Saldo al cierre ${money(r.closingBalance)}`,
              axisLabel: formatMonthAxis(r.month),
              empty: !r.hasMovements,
              testID: TestIds.panel.evolutionMonth(r.month),
              accessibilityLabel: `${formatMonthLong(r.month)}${r.hasMovements ? '' : ', sin movimientos'}. Ingresos ${money(r.income)}, gastos ${money(r.netExpense)}, flujo neto ${money(r.netFlow)}, saldo al cierre ${money(r.closingBalance)}`,
              onPress: openMonth(r.month),
            }))}
          />
        }
        table={{
          caption: `Evolución mensual (${currency})`,
          columns: [
            { key: 'month', title: 'Mes' },
            { key: 'income', title: 'Ingresos', numeric: true },
            { key: 'expense', title: 'Gastos', numeric: true },
            { key: 'flow', title: 'Flujo neto', numeric: true },
            { key: 'closing', title: 'Saldo al cierre', numeric: true },
            { key: 'var', title: 'Var. gastos', numeric: true },
          ],
          rows: rows.map((r, i) => ({
            key: r.month,
            cells: [
              formatMonthShort(r.month),
              money(r.income),
              money(r.netExpense),
              money(r.netFlow),
              money(r.closingBalance),
              variation(i),
            ],
            note: r.hasMovements ? undefined : 'Sin movimientos',
            onPress: openMonth(r.month),
          })),
        }}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { flexGrow: 1, flexBasis: 150 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
