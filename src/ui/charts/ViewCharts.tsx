import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../AppText';
import { MIN_TOUCH, radius, spacing, useTheme } from '../theme';
import type { BarChartProps, ChartAdapter, GroupedBarChartProps } from './ChartAdapter';

/** Barras con View: horizontales siempre, y columnas agrupadas como lista con texto grande (ADR 0003). */

function Track(props: { fraction: number; color: string; hollow?: boolean; border: string }) {
  const pct = Math.max(0, Math.min(1, props.fraction)) * 100;
  return (
    <View style={[styles.track, { borderColor: props.border }]} importantForAccessibility="no">
      <View
        style={[
          styles.fill,
          {
            width: `${pct}%`,
            backgroundColor: props.hollow === true ? 'transparent' : props.color,
            borderColor: props.color,
            borderWidth: props.hollow === true ? 2 : 0,
          },
        ]}
      />
    </View>
  );
}

function BarChart(props: BarChartProps) {
  const p = useTheme();
  const max = Math.max(0, ...props.bars.map((b) => b.value));
  return (
    <View accessible={false} accessibilityLabel={props.summary} style={styles.chart}>
      <AppText variant="caption" tone="muted" accessibilityLabel={props.summary}>
        {props.title}
      </AppText>
      {props.bars.map((b, i) => {
        const body = (
          <>
            <View style={styles.labels}>
              <AppText variant="bodyStrong" style={styles.name}>
                {`${i + 1}. ${b.label}`}
              </AppText>
              <AppText variant="bodyStrong" style={styles.amount}>
                {b.valueText}
              </AppText>
              {b.detail !== undefined ? (
                <AppText variant="caption" tone="muted">
                  {b.detail}
                </AppText>
              ) : null}
            </View>
            <Track
              fraction={max > 0 ? b.value / max : 0}
              color={p.chartExpense}
              border={p.border}
            />
          </>
        );
        return b.onPress !== undefined ? (
          <Pressable
            key={b.key}
            accessibilityRole="button"
            accessibilityLabel={b.accessibilityLabel}
            accessibilityHint="Toca dos veces para ver los movimientos"
            onPress={b.onPress}
            testID={b.testID}
            style={styles.bar}
          >
            {body}
          </Pressable>
        ) : (
          <View
            key={b.key}
            accessible
            accessibilityLabel={b.accessibilityLabel}
            testID={b.testID}
            style={styles.bar}
          >
            {body}
          </View>
        );
      })}
    </View>
  );
}

function GroupedBarChart(props: GroupedBarChartProps) {
  const p = useTheme();
  const max = Math.max(0, ...props.groups.flatMap((g) => g.values.map((v) => v.value)));
  return (
    <View accessibilityLabel={props.summary} style={styles.chart}>
      <AppText variant="caption" tone="muted" accessibilityLabel={props.summary}>
        {props.title}
      </AppText>
      {props.groups.map((g) => {
        const body = (
          <>
            <AppText variant="bodyStrong">{g.label}</AppText>
            {props.series.map((s, i) => {
              const v = g.values[i];
              if (v === undefined) return null;
              return (
                <View key={s.key} style={styles.seriesRow}>
                  <AppText variant="caption" style={styles.seriesLabel}>
                    {`${s.label}: ${v.valueText}`}
                  </AppText>
                  <Track
                    fraction={max > 0 ? v.value / max : 0}
                    color={s.tone === 'income' ? p.chartIncome : p.chartExpense}
                    hollow={s.tone === 'income'}
                    border={p.border}
                  />
                </View>
              );
            })}
            {g.note !== undefined ? (
              <AppText variant="caption" tone="muted">
                {g.note}
              </AppText>
            ) : null}
          </>
        );
        return g.onPress !== undefined ? (
          <Pressable
            key={g.key}
            accessibilityRole="button"
            accessibilityLabel={g.accessibilityLabel}
            accessibilityHint="Toca dos veces para ver los movimientos del mes"
            onPress={g.onPress}
            testID={g.testID}
            style={styles.group}
          >
            {body}
          </Pressable>
        ) : (
          <View
            key={g.key}
            accessible
            accessibilityLabel={g.accessibilityLabel}
            style={styles.group}
          >
            {body}
          </View>
        );
      })}
    </View>
  );
}

export const viewChartAdapter: ChartAdapter = {
  name: 'view-bars (provisional)',
  BarChart,
  GroupedBarChart,
};

const styles = StyleSheet.create({
  chart: { gap: spacing.sm },
  bar: { minHeight: MIN_TOUCH, gap: spacing.xs, paddingVertical: spacing.xs },
  labels: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing.sm },
  name: { flexGrow: 1, flexShrink: 1 },
  amount: { fontVariant: ['tabular-nums'] },
  track: {
    height: 14,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.sm },
  group: { minHeight: MIN_TOUCH, gap: spacing.xs, paddingVertical: spacing.sm },
  seriesRow: { gap: 2 },
  seriesLabel: { fontVariant: ['tabular-nums'] },
});
