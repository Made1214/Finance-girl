import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { MIN_TOUCH, radius, spacing, useTheme } from './theme';

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly testID?: string;
  readonly disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  readonly label: string;
  readonly options: readonly SegmentOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
}

/**
 * Selector segmentado: cada opción es un "radio" con estado seleccionado y posición
 * ("Gasto, seleccionado, 1 de 4", A11Y-01). Envuelve en varias líneas con texto grande.
 */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const p = useTheme();
  const n = props.options.length;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={props.label} style={styles.row}>
      {props.options.map((o, i) => {
        const selected = o.value === props.value;
        const disabled = props.disabled === true || o.disabled === true;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityHint={`${i + 1} de ${n}`}
            accessibilityState={{ checked: selected, selected, disabled }}
            disabled={disabled}
            onPress={() => props.onChange(o.value)}
            testID={o.testID}
            style={[
              styles.option,
              {
                backgroundColor: selected ? p.primary : p.surface,
                borderColor: selected ? p.primary : p.border,
                opacity: disabled && !selected ? 0.5 : 1,
              },
            ]}
          >
            <AppText
              variant="bodyStrong"
              style={{ color: selected ? p.onPrimary : p.text, textAlign: 'center' }}
            >
              {selected ? `✓ ${o.label}` : o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
