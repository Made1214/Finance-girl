import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { spacing } from './theme';

export interface EmptyStateProps {
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly actionTestID?: string;
}

export function EmptyState(props: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      <AppText tone="muted" style={styles.text}>
        {props.message}
      </AppText>
      {props.actionLabel !== undefined && props.onAction !== undefined ? (
        <Button label={props.actionLabel} onPress={props.onAction} testID={props.actionTestID} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: spacing.xl, gap: spacing.md, alignItems: 'stretch' },
  text: { textAlign: 'center' },
});
