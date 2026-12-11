import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { radius, spacing, useTheme } from './theme';

export interface ToastProps {
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly actionTestID?: string;
  /** Botón para cerrar: imprescindible si no se cierra solo (lector de pantalla, A11Y-09). */
  readonly onClose?: () => void;
}

/** Aviso flotante inferior con acción (TX-05 "Gasto eliminado · Deshacer"). */
export function Toast(props: ToastProps) {
  const p = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.toast, { backgroundColor: p.text, borderColor: p.border }]}
    >
      <AppText style={[styles.message, { color: p.surface }]}>{props.message}</AppText>
      <View style={styles.actions}>
        {props.actionLabel !== undefined && props.onAction !== undefined ? (
          <Button
            label={props.actionLabel}
            onPress={props.onAction}
            variant="secondary"
            testID={props.actionTestID}
            compact
          />
        ) : null}
        {props.onClose !== undefined ? (
          <Button
            label="Cerrar"
            accessibilityLabel="Cerrar aviso"
            onPress={props.onClose}
            variant="secondary"
            compact
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  message: { flexGrow: 1, flexShrink: 1, flexBasis: 140, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
