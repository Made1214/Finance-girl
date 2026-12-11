import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Button, type ButtonVariant } from './Button';
import { radius, spacing, useTheme } from './theme';

export interface DialogAction {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly testID?: string;
}

export interface ConfirmDialogProps {
  readonly visible: boolean;
  readonly title: string;
  readonly message?: string;
  readonly children?: ReactNode;
  readonly actions: readonly DialogAction[];
  /** Atrás del sistema / toque fuera: equivale a Cancelar. */
  readonly onDismiss: () => void;
}

/**
 * Diálogo propio (funciona igual en Android, iOS y web, donde Alert.alert no muestra nada).
 * El título es el primer elemento y se marca como encabezado (A11Y-07).
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const p = useTheme();
  if (!props.visible) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={props.onDismiss}>
      <View style={[styles.backdrop, { backgroundColor: p.overlay }]}>
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: p.surface, borderColor: p.border }]}
        >
          <AppText variant="heading" accessibilityRole="header">
            {props.title}
          </AppText>
          {props.message !== undefined ? <AppText>{props.message}</AppText> : null}
          {props.children}
          <View style={styles.actions}>
            {props.actions.map((a) => (
              <Button
                key={a.label}
                label={a.label}
                onPress={a.onPress}
                variant={a.variant ?? 'secondary'}
                disabled={a.disabled}
                testID={a.testID}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  dialog: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xl,
    gap: spacing.md,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
