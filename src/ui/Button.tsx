import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from './AppText';
import { MIN_TOUCH, radius, spacing, useTheme } from './theme';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  /** Nombre accesible si difiere del texto visible (p. ej. "Mes anterior" para "‹"). */
  readonly accessibilityLabel?: string;
  /** Explica, entre otras cosas, por qué está deshabilitado (§7.3). */
  readonly accessibilityHint?: string;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly compact?: boolean;
}

/** Botón accesible: rol, estado deshabilitado y objetivo táctil ≥ 48 (A11Y-01, A11Y-02). */
export function Button(props: ButtonProps) {
  const p = useTheme();
  const variant = props.variant ?? 'primary';
  const bg = {
    primary: p.primary,
    secondary: p.surface,
    danger: p.negative,
    ghost: 'transparent',
  }[variant];
  const fg = {
    primary: p.onPrimary,
    secondary: p.primary,
    danger: p.surface,
    ghost: p.primary,
  }[variant];
  const disabled = props.disabled === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={props.onPress}
      testID={props.testID}
      style={({ pressed }) => [
        styles.base,
        props.compact === true && styles.compact,
        {
          backgroundColor: bg,
          borderColor: variant === 'secondary' ? p.primary : bg,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        props.style,
      ]}
    >
      <AppText variant="bodyStrong" style={[styles.label, { color: fg }]}>
        {props.label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { paddingHorizontal: spacing.md },
  label: { textAlign: 'center' },
});
