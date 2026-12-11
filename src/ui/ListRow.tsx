import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, type TextTone } from './AppText';
import { MIN_TOUCH, spacing, useTheme } from './theme';

export interface ListRowProps {
  readonly title: string;
  readonly subtitle?: string | null;
  readonly value?: string | null;
  readonly valueTone?: TextTone;
  readonly detail?: string | null;
  readonly badge?: ReactNode;
  readonly onPress?: () => void;
  /** Lectura completa en una sola pasada (§7.3 Movimientos). */
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
  /** testID del importe (p. ej. accounts-balance-<id>, para RNTL). */
  readonly valueTestID?: string;
}

/** Fila de lista: título y subtítulo a la izquierda, importe a la derecha; envuelve con texto grande. */
export function ListRow(props: ListRowProps) {
  const p = useTheme();
  const content = (
    <>
      <View style={styles.main}>
        <AppText variant="bodyStrong">{props.title}</AppText>
        {props.subtitle ? (
          <AppText variant="caption" tone="muted">
            {props.subtitle}
          </AppText>
        ) : null}
        {props.badge}
      </View>
      {props.value ? (
        <View style={styles.trailing}>
          <AppText
            variant="amount"
            tone={props.valueTone}
            style={styles.value}
            testID={props.valueTestID}
          >
            {props.value}
          </AppText>
          {props.detail ? (
            <AppText variant="caption" tone="muted" style={styles.value}>
              {props.detail}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </>
  );
  const style = [styles.row, { borderBottomColor: p.border }];
  if (props.onPress === undefined) {
    return (
      <View
        style={style}
        testID={props.testID}
        accessible
        accessibilityLabel={props.accessibilityLabel}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityHint}
      onPress={props.onPress}
      testID={props.testID}
      style={({ pressed }) => [style, pressed && { backgroundColor: p.surfaceAlt }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flexGrow: 1, flexShrink: 1, flexBasis: 160, gap: 2 },
  trailing: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '100%' },
  value: { textAlign: 'right' },
});
