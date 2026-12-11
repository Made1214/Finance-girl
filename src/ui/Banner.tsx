import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { radius, spacing, useTheme } from './theme';

export interface BannerProps {
  readonly tone?: 'info' | 'warning' | 'error';
  readonly title?: string;
  readonly message: string;
  readonly children?: ReactNode;
  readonly testID?: string;
}

/** Aviso en línea (no bloquea). Los errores se anuncian como alerta. */
export function Banner(props: BannerProps) {
  const p = useTheme();
  const tone = props.tone ?? 'info';
  const bg = tone === 'error' ? p.errorBg : tone === 'warning' ? p.warningBg : p.surfaceAlt;
  const border = tone === 'error' ? p.negative : tone === 'warning' ? p.warning : p.border;
  return (
    <View
      testID={props.testID}
      role={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'info' ? 'none' : 'polite'}
      style={[styles.banner, { backgroundColor: bg, borderColor: border }]}
    >
      {props.title !== undefined ? <AppText variant="bodyStrong">{props.title}</AppText> : null}
      <AppText>{props.message}</AppText>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.md, borderWidth: 1.5, padding: spacing.md, gap: spacing.sm },
});
