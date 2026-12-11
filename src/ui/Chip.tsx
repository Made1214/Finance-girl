import { Pressable, StyleSheet } from 'react-native';
import { AppText } from './AppText';
import { MIN_TOUCH, radius, spacing, useTheme } from './theme';

export interface ChipProps {
  readonly label: string;
  readonly onPress: () => void;
  /** Chip de selección (role checkbox) con estado marcado. */
  readonly selected?: boolean;
  /** Chip de filtro activo: el toque lo quita ("Quitar filtro: …"). */
  readonly removable?: boolean;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
  readonly disabled?: boolean;
}

export function Chip(props: ChipProps) {
  const p = useTheme();
  const selected = props.selected === true;
  const removable = props.removable === true;
  return (
    <Pressable
      accessibilityRole={removable ? 'button' : 'checkbox'}
      accessibilityLabel={
        props.accessibilityLabel ?? (removable ? `Quitar filtro: ${props.label}` : props.label)
      }
      accessibilityHint={props.accessibilityHint}
      accessibilityState={
        removable ? { disabled: props.disabled } : { checked: selected, disabled: props.disabled }
      }
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? p.primary : p.chip,
          borderColor: selected ? p.primary : p.border,
          opacity: props.disabled === true ? 0.5 : 1,
        },
      ]}
    >
      <AppText
        variant="caption"
        style={{ color: selected ? p.onPrimary : p.text, fontWeight: '600' }}
      >
        {selected ? `✓ ${props.label}` : props.label}
        {removable ? '  ✕' : ''}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
