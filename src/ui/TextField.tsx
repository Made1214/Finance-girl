import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { AppText } from './AppText';
import { MIN_TOUCH, radius, spacing, useTheme } from './theme';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  readonly error?: string | null;
  readonly help?: string | null;
}

/**
 * Campo con etiqueta visible y error asociado (A11Y-08): el error forma parte de la pista
 * accesible del campo y se anuncia en una región viva.
 */
export function TextField({ label, error, help, editable, ...rest }: TextFieldProps) {
  const p = useTheme();
  const hasError = error !== undefined && error !== null && error.length > 0;
  const disabled = editable === false;
  return (
    <View style={styles.wrap}>
      <AppText variant="bodyStrong" accessible={false} importantForAccessibility="no">
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hasError ? error : (help ?? undefined)}
        accessibilityState={{ disabled }}
        editable={editable}
        placeholderTextColor={p.textMuted}
        {...rest}
        style={[
          styles.input,
          {
            color: p.text,
            borderColor: hasError ? p.negative : p.border,
            backgroundColor: disabled ? p.surfaceAlt : p.surface,
          },
        ]}
      />
      {help !== undefined && help !== null && !hasError ? (
        <AppText variant="caption" tone="muted">
          {help}
        </AppText>
      ) : null}
      {hasError ? (
        <AppText variant="caption" tone="negative" accessibilityLiveRegion="polite" role="alert">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 17,
  },
});
