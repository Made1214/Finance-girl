/**
 * Columnas agrupadas por mes con react-native-svg (ADR 0003, PAN-02).
 *
 * - Un solo eje Y desde 0 con marcas 1-2-5; rejilla recesiva y línea base.
 * - Barras finas (≤ 16 px) con esquinas superiores de 4 px ancladas a la base y 2 px entre ellas.
 * - El color sigue a la serie (ingresos/gastos); la identidad nunca depende solo del color: hay
 *   leyenda con texto y el detalle del mes nombra cada serie con su importe (D-20).
 * - Tocar un mes lo selecciona y muestra su detalle con "Ver movimientos" (el "tooltip" táctil).
 *   Cada franja es un botón accesible de alto completo con la etiqueta del mes (A11Y-G3).
 * - Con texto muy grande (escala > 1,5) se usa la lista de View, que no solapa (K4).
 * - Sin animaciones (A11Y-10).
 */
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { AppText } from '../AppText';
import { Button } from '../Button';
import { radius, spacing, useTheme, type Palette } from '../theme';
import type { ChartAdapter, ChartSeries, GroupedBarChartProps } from './ChartAdapter';
import { columnLayout, niceTicks, roundedTopBarPath } from './scale';
import { viewChartAdapter } from './ViewCharts';

const PLOT_HEIGHT = 168;
const PLOT_TOP = 10;
const AXIS_WIDTH = 52;
const TICK_FONT = 11;
/** En nativo, react-native-svg usa la fuente del sistema; en web el valor por defecto es serif. */
const TICK_FAMILY = Platform.OS === 'web' ? 'system-ui, sans-serif' : undefined;
/** Por encima de esta escala de texto, las etiquetas del eje no caben: lista accesible. */
export const MAX_SVG_FONT_SCALE = 1.5;

const seriesColor = (p: Palette, s: ChartSeries): string =>
  s.tone === 'income' ? p.chartIncome : p.chartExpense;

function Legend(props: { series: readonly ChartSeries[] }) {
  const p = useTheme();
  return (
    <View style={styles.legend} importantForAccessibility="no-hide-descendants">
      {props.series.map((s) => (
        <View key={s.key} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: seriesColor(p, s) }]} />
          <AppText variant="caption">{s.label}</AppText>
        </View>
      ))}
    </View>
  );
}

function SvgGroupedBarChart(props: GroupedBarChartProps) {
  const p = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const lastKey = props.groups[props.groups.length - 1]?.key ?? null;
  const [selectedKey, setSelectedKey] = useState<string | null>(
    props.initialSelectedKey ?? lastKey,
  );
  if (fontScale > MAX_SVG_FONT_SCALE) return <viewChartAdapter.GroupedBarChart {...props} />;

  const max = Math.max(0, ...props.groups.flatMap((g) => g.values.map((v) => v.value)));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] ?? 0;
  const plotWidth = Math.max(0, width - AXIS_WIDTH);
  const slots = columnLayout({
    plotX: AXIS_WIDTH,
    plotWidth,
    plotTop: PLOT_TOP,
    plotHeight: PLOT_HEIGHT,
    values: props.groups.map((g) => g.values.map((v) => v.value)),
    top,
  });
  const yOf = (v: number): number =>
    PLOT_TOP + PLOT_HEIGHT - (top > 0 ? (v / top) * PLOT_HEIGHT : 0);
  const baseline = PLOT_TOP + PLOT_HEIGHT;
  const format = props.formatTick ?? ((v: number) => String(v));
  const selected =
    props.groups.find((g) => g.key === selectedKey) ?? props.groups[props.groups.length - 1];
  const slotWidth = slots[0]?.width ?? 0;
  const n = props.groups.length;

  return (
    <View style={styles.chart} accessibilityLabel={props.summary}>
      <AppText variant="caption" tone="muted">
        {props.title}
      </AppText>
      <Legend series={props.series} />
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: baseline + 4 }}
        testID="chart-columns"
      >
        {width > 0 ? (
          <Svg width={width} height={baseline + 4} accessible={false}>
            {slots.map((s, i) =>
              props.groups[i]?.key === selected?.key ? (
                <Rect
                  key={`sel-${s.x}`}
                  x={s.x + 1}
                  y={PLOT_TOP - 6}
                  width={Math.max(0, s.width - 2)}
                  height={PLOT_HEIGHT + 6}
                  rx={radius.sm}
                  fill={p.surfaceAlt}
                />
              ) : null,
            )}
            {ticks.map((t) => (
              <Line
                key={`grid-${t}`}
                x1={AXIS_WIDTH}
                x2={width}
                y1={yOf(t)}
                y2={yOf(t)}
                stroke={t === 0 ? p.border : p.chartGrid}
                strokeWidth={t === 0 ? 1 : StyleSheet.hairlineWidth}
              />
            ))}
            {ticks.map((t) => (
              <SvgText
                key={`tick-${t}`}
                x={AXIS_WIDTH - 6}
                y={yOf(t) + TICK_FONT / 3}
                fontSize={TICK_FONT}
                fontFamily={TICK_FAMILY}
                fill={p.textMuted}
                textAnchor="end"
              >
                {format(t)}
              </SvgText>
            ))}
            {slots.flatMap((s, i) =>
              s.bars.map((r, k) => {
                const serie = props.series[k];
                const d = roundedTopBarPath(r);
                if (serie === undefined || d === '') return null;
                return <Path key={`bar-${i}-${k}`} d={d} fill={seriesColor(p, serie)} />;
              }),
            )}
          </Svg>
        ) : null}
        {slots.map((s, i) => {
          const g = props.groups[i];
          if (g === undefined) return null;
          return (
            <Pressable
              key={g.key}
              accessibilityRole="button"
              accessibilityLabel={g.accessibilityLabel}
              accessibilityState={{ selected: g.key === selected?.key }}
              accessibilityHint="Toca dos veces para ver el detalle del mes"
              onPress={() => setSelectedKey(g.key)}
              testID={g.testID}
              style={[styles.hit, { left: s.x, width: s.width, height: baseline + 4 }]}
            />
          );
        })}
      </View>
      <View style={[styles.axis, { marginLeft: AXIS_WIDTH }]} importantForAccessibility="no">
        {props.groups.map((g, i) => {
          // Con franjas estrechas se etiqueta un mes de cada dos, contando desde el último; el mes
          // elegido no se fuerza (chocaría con sus vecinos): lo nombra el detalle.
          const show = slotWidth >= 26 || (n - 1 - i) % 2 === 0;
          return (
            <AppText
              key={g.key}
              variant="caption"
              tone={g.empty === true ? 'muted' : undefined}
              numberOfLines={1}
              style={[styles.axisLabel, g.key === selected?.key ? styles.axisSelected : null]}
            >
              {show ? (g.axisLabel ?? g.label) : ''}
            </AppText>
          );
        })}
      </View>
      {selected !== undefined ? (
        <View
          style={[styles.detail, { borderColor: p.border }]}
          testID="chart-columns-detail"
          accessibilityLiveRegion="polite"
        >
          <AppText variant="bodyStrong">{selected.label}</AppText>
          {props.series.map((s, k) => {
            const v = selected.values[k];
            if (v === undefined) return null;
            return (
              <View key={s.key} style={styles.detailRow}>
                <View style={[styles.swatch, { backgroundColor: seriesColor(p, s) }]} />
                <AppText style={styles.detailName}>{s.label}</AppText>
                <AppText variant="bodyStrong" style={styles.num}>
                  {v.valueText}
                </AppText>
              </View>
            );
          })}
          {selected.note !== undefined ? (
            <AppText variant="caption" tone="muted">
              {selected.note}
            </AppText>
          ) : null}
          {selected.onPress !== undefined ? (
            <Button
              label="Ver movimientos"
              variant="secondary"
              onPress={selected.onPress}
              accessibilityHint={`Abre los movimientos de ${selected.label}`}
              testID="chart-columns-open"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export const svgChartAdapter: ChartAdapter = {
  name: 'react-native-svg',
  BarChart: viewChartAdapter.BarChart,
  GroupedBarChart: SvgGroupedBarChart,
};

const styles = StyleSheet.create({
  chart: { gap: spacing.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  hit: { position: 'absolute', top: 0 },
  axis: { flexDirection: 'row' },
  axisLabel: { flex: 1, textAlign: 'center' },
  axisSelected: { fontWeight: '700' },
  detail: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detailName: { flex: 1 },
  num: { fontVariant: ['tabular-nums'] },
});
