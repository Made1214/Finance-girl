import { createContext, useContext, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Button } from '../Button';
import { DataTable, type DataTableProps } from '../DataTable';
import { spacing } from '../theme';
import type { ChartAdapter } from './ChartAdapter';
import { viewChartAdapter } from './ViewCharts';

const ChartAdapterContext = createContext<ChartAdapter>(viewChartAdapter);

/** Inyecta otra implementación de gráficas (tras el spike B-08) sin tocar las pantallas. */
export function ChartAdapterProvider(props: { adapter: ChartAdapter; children: ReactNode }) {
  return (
    <ChartAdapterContext.Provider value={props.adapter}>
      {props.children}
    </ChartAdapterContext.Provider>
  );
}

export function useChartAdapter(): ChartAdapter {
  return useContext(ChartAdapterContext);
}

export interface ChartWithTableProps {
  readonly chart: ReactNode;
  readonly table: DataTableProps;
  readonly testID?: string;
}

/** Gráfica + "Ver como tabla"/"Ver como gráfica" (A11Y-G1, CA-PAN-02-7). */
export function ChartWithTable(props: ChartWithTableProps) {
  const [asTable, setAsTable] = useState(false);
  return (
    <View style={{ gap: spacing.sm }} testID={props.testID}>
      {asTable ? <DataTable {...props.table} /> : props.chart}
      <Button
        label={asTable ? 'Ver como gráfica' : 'Ver como tabla'}
        variant="ghost"
        onPress={() => setAsTable((v) => !v)}
      />
    </View>
  );
}
