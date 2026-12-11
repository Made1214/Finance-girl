import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from './theme';

export interface CardProps {
  readonly children: ReactNode;
  /** Si se da, la tarjeta es un único elemento enfocable y tocable (§7.3 Panel). */
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function Card(props: CardProps) {
  const p = useTheme();
  const style = [styles.card, { backgroundColor: p.surface, borderColor: p.border }, props.style];
  if (props.onPress === undefined) {
    return (
      <View
        style={style}
        testID={props.testID}
        accessible={props.accessibilityLabel !== undefined}
        accessibilityLabel={props.accessibilityLabel}
      >
        {props.children}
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
      style={({ pressed }) => [style, styles.pressable, pressed && { opacity: 0.85 }]}
    >
      {props.children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  pressable: { minHeight: MIN_TOUCH },
});
