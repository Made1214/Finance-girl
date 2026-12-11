/**
 * Contrato de gráficas (B-22, ADR 0003). Las pantallas solo dependen de esta interfaz:
 * - barras horizontales (categorías, comercios): View, con etiquetas directas;
 * - columnas agrupadas por mes (evolución): react-native-svg a medida (SvgCharts.tsx), que se
 *   degrada a la lista de View con texto muy grande.
 *
 * Requisitos que toda implementación cumple (D-20, PRODUCT §7.2):
 * - A11Y-G2: el contenedor lleva `summary` como etiqueta accesible.
 * - A11Y-G3: cada barra es enfocable/tocable y anuncia su `accessibilityLabel`.
 * - A11Y-G4: etiquetas de texto directas (nombre, importe, porcentaje), sin depender del color.
 * - A11Y-10: sin animaciones (respeta "Reducir movimiento").
 * - La alternativa tabular (A11Y-G1) la pone ChartWithTable, común a todas las implementaciones.
 */
import type { ComponentType } from 'react';

export interface ChartBar {
  readonly key: string;
  readonly label: string;
  /** Magnitud ≥ 0 para la longitud de la barra (los negativos se dibujan en 0). */
  readonly value: number;
  /** Texto del importe tal como se muestra ("XXX 400,00", "3 compras"). */
  readonly valueText: string;
  /** Texto secundario ("57,1 %"). */
  readonly detail?: string;
  readonly accessibilityLabel: string;
  readonly onPress?: () => void;
  readonly testID?: string;
}

export interface BarChartProps {
  readonly title: string;
  /** Resumen para lector de pantalla (A11Y-G2). */
  readonly summary: string;
  readonly bars: readonly ChartBar[];
}

export interface ChartSeries {
  readonly key: string;
  readonly label: string;
  /** El color sigue a la entidad, nunca a la posición (ingresos azul, gastos magenta). */
  readonly tone: 'income' | 'expense';
}

export interface ChartGroup {
  readonly key: string;
  readonly label: string;
  /** Un valor por serie, mismo orden que `series`. */
  readonly values: readonly { readonly value: number; readonly valueText: string }[];
  readonly note?: string;
  /** Etiqueta corta del eje X ("dic"); por defecto `label`. */
  readonly axisLabel?: string;
  /** Mes sin movimientos: etiqueta atenuada. */
  readonly empty?: boolean;
  readonly accessibilityLabel: string;
  readonly onPress?: () => void;
  readonly testID?: string;
}

export interface GroupedBarChartProps {
  readonly title: string;
  readonly summary: string;
  readonly series: readonly ChartSeries[];
  readonly groups: readonly ChartGroup[];
  /** Texto de las marcas del eje Y a partir del valor (unidades menores). */
  readonly formatTick?: (value: number) => string;
  /** Grupo cuyo detalle se muestra al abrir (por defecto, el último). */
  readonly initialSelectedKey?: string;
}

export interface ChartAdapter {
  readonly name: string;
  /** Barras horizontales (forma preferida, A11Y-G5): categorías, comercios. */
  readonly BarChart: ComponentType<BarChartProps>;
  /** Grupos de barras por período (evolución mensual: ingresos y gastos por mes). */
  readonly GroupedBarChart: ComponentType<GroupedBarChartProps>;
}
