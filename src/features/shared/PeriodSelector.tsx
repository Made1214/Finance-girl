/** Selector de período (D-10): mes (por defecto), año o rango inclusivo; anterior/siguiente. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { asCivilDate, type CivilDate, type Period } from '@/domain';
import { AppText, Button, SegmentedControl, spacing, TextField } from '@/ui';
import { capitalize, formatPeriod } from './format';
import { convertPeriod, isValidRange, monthOf, shiftPeriod } from './period';

export interface PeriodSelectorProps {
  /** null = sin límite de fechas ("Todo el historial"). */
  readonly period: Period | null;
  readonly onChange: (p: Period) => void;
  readonly today: CivilDate;
  readonly testIDs?: { readonly label?: string; readonly prev?: string; readonly next?: string };
}

export function PeriodSelector(props: PeriodSelectorProps) {
  const period = props.period;
  const [from, setFrom] = useState(period?.kind === 'custom' ? period.from : '');
  const [to, setTo] = useState(period?.kind === 'custom' ? period.to : '');
  const label = period === null ? 'Todo el historial' : capitalize(formatPeriod(period));
  const unit = period?.kind === 'year' ? 'Año' : period?.kind === 'custom' ? 'Rango' : 'Mes';
  return (
    <View style={styles.wrap}>
      <SegmentedControl
        label="Tipo de período"
        value={period?.kind ?? 'month'}
        options={[
          { value: 'month', label: 'Mes' },
          { value: 'year', label: 'Año' },
          { value: 'custom', label: 'Rango' },
        ]}
        onChange={(kind) => {
          const base = period ?? monthOf(props.today);
          const next = convertPeriod(base, kind);
          if (next.kind === 'custom') {
            setFrom(next.from);
            setTo(next.to);
          }
          props.onChange(next);
        }}
      />
      <View style={styles.row}>
        <Button
          label="‹"
          accessibilityLabel={`${unit} anterior`}
          variant="secondary"
          compact
          disabled={period === null}
          onPress={() => period !== null && props.onChange(shiftPeriod(period, -1))}
          testID={props.testIDs?.prev}
        />
        <AppText
          variant="subheading"
          style={styles.label}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          testID={props.testIDs?.label}
        >
          {label}
        </AppText>
        <Button
          label="›"
          accessibilityLabel={`${unit} siguiente`}
          variant="secondary"
          compact
          disabled={period === null}
          onPress={() => period !== null && props.onChange(shiftPeriod(period, 1))}
          testID={props.testIDs?.next}
        />
      </View>
      {period?.kind === 'custom' ? (
        <View style={styles.range}>
          <TextField
            label="Desde (AAAA-MM-DD)"
            value={from}
            onChangeText={setFrom}
            autoCapitalize="none"
          />
          <TextField
            label="Hasta (AAAA-MM-DD)"
            value={to}
            onChangeText={setTo}
            autoCapitalize="none"
          />
          <Button
            label="Aplicar rango"
            variant="secondary"
            disabled={!isValidRange(from, to)}
            accessibilityHint={
              isValidRange(from, to)
                ? undefined
                : 'Escribe dos fechas válidas, la primera no posterior a la segunda'
            }
            onPress={() =>
              props.onChange({ kind: 'custom', from: asCivilDate(from), to: asCivilDate(to) })
            }
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { flex: 1, textAlign: 'center' },
  range: { gap: spacing.sm },
});
