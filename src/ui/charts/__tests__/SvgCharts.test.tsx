import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { GroupedBarChartProps } from '../ChartAdapter';
import { MAX_SVG_FONT_SCALE, svgChartAdapter } from '../SvgCharts';

// El mock de RN usa fontScale 2; un teléfono con el texto por defecto tiene 1.
let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 800, scale: 2, fontScale: mockFontScale }),
}));

const { GroupedBarChart } = svgChartAdapter;

function props(onOpen: (month: string) => void): GroupedBarChartProps {
  const months = [
    { key: '2026-10', label: 'oct 2026', income: 80000, expense: 30000 },
    { key: '2026-11', label: 'nov 2026 · Sin movimientos', income: 0, expense: 0 },
    { key: '2026-12', label: 'dic 2026', income: 50000, expense: 12000 },
  ];
  return {
    title: 'Ingresos y gastos por mes (XXX)',
    summary: 'Evolución mensual en XXX',
    series: [
      { key: 'income', label: 'Ingresos', tone: 'income' },
      { key: 'expense', label: 'Gastos', tone: 'expense' },
    ],
    formatTick: (v) => String(v / 100),
    groups: months.map((m) => ({
      key: m.key,
      label: m.label,
      axisLabel: m.label.slice(0, 3),
      empty: m.income === 0 && m.expense === 0,
      values: [
        { value: m.income, valueText: `${m.income / 100},00` },
        { value: m.expense, valueText: `${m.expense / 100},00` },
      ],
      note: `Flujo neto ${(m.income - m.expense) / 100},00`,
      accessibilityLabel: `${m.label}. Ingresos ${m.income / 100},00, gastos ${m.expense / 100},00`,
      onPress: () => onOpen(m.key),
      testID: `month-${m.key}`,
    })),
  };
}

type Node = { type: string; props: Record<string, unknown>; children: Node[] | null };
/** Nodos nativos de react-native-svg de un tipo (el texto SVG vive en la prop `content`). */
function svgNodes(type: string): Node[] {
  const out: Node[] = [];
  const walk = (n: unknown): void => {
    if (n === null || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as Node;
    if (node.type === type) out.push(node);
    node.children?.forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}

async function layout(width = 320): Promise<void> {
  await act(async () => {
    fireEvent(screen.getByTestId('chart-columns'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 182 } },
    });
  });
}

describe('GroupedBarChart (SVG)', () => {
  beforeEach(() => {
    mockFontScale = 1;
  });

  it('leyenda con texto, eje con marcas redondas y detalle del último mes', async () => {
    await render(<GroupedBarChart {...props(() => undefined)} />);
    await layout();
    expect(
      screen.getAllByText('Ingresos', { includeHiddenElements: true }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText('Gastos', { includeHiddenElements: true }).length,
    ).toBeGreaterThanOrEqual(2);
    // 0..800 en pasos de 200 (máximo 800,00).
    expect(svgNodes('RNSVGTSpan').map((n) => n.props.content)).toEqual([
      '0',
      '200',
      '400',
      '600',
      '800',
    ]);
    expect(svgNodes('RNSVGLine')).toHaveLength(5);
    // oct: 2 barras; nov sin movimientos: ninguna; dic: 2.
    expect(svgNodes('RNSVGPath')).toHaveLength(4);
    const detail = screen.getByTestId('chart-columns-detail');
    expect(detail).toHaveTextContent(/dic 2026/);
    expect(detail).toHaveTextContent(/500,00/);
    expect(detail).toHaveTextContent(/120,00/);
  });

  it('cada mes es un botón accesible; tocarlo lo selecciona y "Ver movimientos" lo abre', async () => {
    const opened: string[] = [];
    await render(<GroupedBarChart {...props((m) => opened.push(m))} />);
    await layout();
    const oct = screen.getByTestId('month-2026-10');
    expect(oct.props.accessibilityRole).toBe('button');
    expect(oct.props.accessibilityLabel).toBe('oct 2026. Ingresos 800,00, gastos 300,00');
    await act(async () => {
      fireEvent.press(oct);
    });
    expect(screen.getByTestId('month-2026-10').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId('chart-columns-detail')).toHaveTextContent(/oct 2026/);
    expect(opened).toEqual([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId('chart-columns-open'));
    });
    expect(opened).toEqual(['2026-10']);
  });

  it('con texto muy grande usa la lista de barras (sin solapes)', async () => {
    mockFontScale = MAX_SVG_FONT_SCALE + 0.5;
    await render(<GroupedBarChart {...props(() => undefined)} />);
    expect(screen.queryByTestId('chart-columns')).toBeNull();
    expect(screen.getByText('Ingresos: 800,00')).toBeTruthy();
  });
});
