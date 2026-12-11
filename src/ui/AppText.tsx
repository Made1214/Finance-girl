import { StyleSheet, Text, type TextProps } from 'react-native';
import { useTheme, type Palette } from './theme';

export type TextVariant =
  'title' | 'heading' | 'subheading' | 'body' | 'bodyStrong' | 'caption' | 'amount' | 'amountLarge';
export type TextTone = 'default' | 'muted' | 'positive' | 'negative' | 'primary' | 'warning';

export interface AppTextProps extends TextProps {
  readonly variant?: TextVariant;
  readonly tone?: TextTone;
}

const toneColor = (p: Palette, tone: TextTone): string =>
  ({
    default: p.text,
    muted: p.textMuted,
    positive: p.positive,
    negative: p.negative,
    primary: p.primary,
    warning: p.warning,
  })[tone];

/**
 * Texto con escala de fuente del sistema (A11Y-04): nunca fija `numberOfLines` en importes,
 * para que envuelvan en lugar de truncarse con "…".
 */
export function AppText({ variant = 'body', tone = 'default', style, ...rest }: AppTextProps) {
  const p = useTheme();
  return <Text {...rest} style={[styles[variant], { color: toneColor(p, tone) }, style]} />;
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '700' },
  heading: { fontSize: 20, fontWeight: '700' },
  subheading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 16 },
  bodyStrong: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 14 },
  amount: { fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  amountLarge: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
