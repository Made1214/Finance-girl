import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { spacing, useTheme } from './theme';

export interface ScreenProps {
  readonly children: ReactNode;
  /** false para pantallas con su propia lista virtualizada. */
  readonly scroll?: boolean;
  readonly footer?: ReactNode;
  readonly testID?: string;
}

/** Contenedor de pantalla con fondo del tema y márgenes; desplazable por defecto (A11Y-04). */
export function Screen(props: ScreenProps) {
  const p = useTheme();
  if (props.scroll === false) {
    return (
      <View style={[styles.fill, { backgroundColor: p.background }]} testID={props.testID}>
        {props.children}
        {props.footer}
      </View>
    );
  }
  return (
    <View style={[styles.fill, { backgroundColor: p.background }]} testID={props.testID}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        style={styles.fill}
      >
        {props.children}
      </ScrollView>
      {props.footer}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl * 2 },
});
