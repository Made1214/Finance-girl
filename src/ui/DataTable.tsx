import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { MIN_TOUCH, spacing, useTheme } from './theme';

export interface DataColumn {
  readonly key: string;
  readonly title: string;
  readonly numeric?: boolean;
}

export interface DataRow {
  readonly key: string;
  readonly cells: readonly string[];
  readonly onPress?: () => void;
  readonly testID?: string;
  /** Nota bajo la fila (p. ej. TX-10). */
  readonly note?: string;
}

export interface DataTableProps {
  readonly caption: string;
  readonly columns: readonly DataColumn[];
  readonly rows: readonly DataRow[];
  readonly footer?: DataRow;
}

/**
 * Alternativa tabular de las gráficas (A11Y-G1): encabezados de columna y una lectura por fila
 * ("Mes: diciembre 2026, Ingresos: 500,00…"). Se desplaza en horizontal con texto grande para
 * no truncar importes (A11Y-04).
 */
export function DataTable(props: DataTableProps) {
  const p = useTheme();
  const label = (row: DataRow): string =>
    props.columns.map((c, i) => `${c.title}: ${row.cells[i] ?? ''}`).join(', ') +
    (row.note !== undefined ? `. ${row.note}` : '');
  const renderRow = (row: DataRow, strong: boolean) => {
    const cells = (
      <View style={styles.row}>
        {props.columns.map((c, i) => (
          <AppText
            key={c.key}
            variant={strong ? 'bodyStrong' : 'body'}
            style={[styles.cell, c.numeric === true && styles.numeric]}
          >
            {row.cells[i] ?? ''}
          </AppText>
        ))}
      </View>
    );
    const note =
      row.note !== undefined ? (
        <AppText variant="caption" tone="muted">
          {row.note}
        </AppText>
      ) : null;
    const style = [styles.rowWrap, { borderBottomColor: p.border }];
    return row.onPress !== undefined ? (
      <Pressable
        key={row.key}
        accessibilityRole="button"
        accessibilityLabel={label(row)}
        accessibilityHint="Toca dos veces para ver los movimientos"
        onPress={row.onPress}
        testID={row.testID}
        style={style}
      >
        {cells}
        {note}
      </Pressable>
    ) : (
      <View
        key={row.key}
        accessible
        accessibilityLabel={label(row)}
        testID={row.testID}
        style={style}
      >
        {cells}
        {note}
      </View>
    );
  };
  return (
    <View accessibilityLabel={props.caption} style={styles.wrap}>
      <AppText variant="caption" tone="muted">
        {props.caption}
      </AppText>
      <ScrollView horizontal contentContainerStyle={styles.scroll}>
        <View>
          <View
            accessibilityRole="header"
            style={[styles.row, styles.rowWrap, { borderBottomColor: p.border }]}
          >
            {props.columns.map((c) => (
              <AppText
                key={c.key}
                variant="caption"
                tone="muted"
                style={[styles.cell, c.numeric === true && styles.numeric, styles.headerCell]}
              >
                {c.title}
              </AppText>
            ))}
          </View>
          {props.rows.map((r) => renderRow(r, false))}
          {props.footer !== undefined ? renderRow(props.footer, true) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  scroll: { flexGrow: 1 },
  rowWrap: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  cell: { minWidth: 104, paddingHorizontal: spacing.xs },
  numeric: { textAlign: 'right' },
  headerCell: { fontWeight: '700' },
});
