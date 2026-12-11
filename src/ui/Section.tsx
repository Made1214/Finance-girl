import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { spacing } from './theme';

export interface SectionProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly right?: ReactNode;
  readonly testID?: string;
}

/** Bloque con título marcado como encabezado (navegación por encabezados del lector). */
export function Section(props: SectionProps) {
  return (
    <View style={styles.section} testID={props.testID}>
      <View style={styles.header}>
        <AppText variant="heading" accessibilityRole="header" style={styles.title}>
          {props.title}
        </AppText>
        {props.right}
      </View>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm, marginTop: spacing.lg },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: { flexShrink: 1 },
});
