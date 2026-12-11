/** Evolución mensual con la gráfica SVG (PAN-02, ADR 0003). */
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { TestIds } from '@/testing/testIds';
import { renderApp } from './harness';

jest.setTimeout(30_000);

// Texto a tamaño normal: la gráfica SVG (con fontScale 2 del mock de RN se usaría la lista).
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));

const ids = TestIds.panel;

describe('Evolución mensual (SVG) con F-EJ01', () => {
  it('muestra el detalle de diciembre y "Ver movimientos" abre el mes (CA-PAN-02-5)', async () => {
    await renderApp('/');
    const detail = await screen.findByTestId(ids.evolutionDetail);
    await waitFor(() => expect(detail).toHaveTextContent(/dic 2026/));
    expect(detail).toHaveTextContent(/500,00/);
    expect(detail).toHaveTextContent(/120,00/);
    expect(detail).toHaveTextContent(/Flujo neto 380,00/);

    await act(async () => {
      fireEvent(screen.getByTestId('chart-columns'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 182 } },
      });
    });
    const dec = screen.getByTestId(ids.evolutionMonth('2026-12'));
    expect(dec.props.accessibilityLabel).toMatch(/^diciembre de 2026\. Ingresos 500,00/);
    expect(dec.props.accessibilityState).toEqual({ selected: true });

    await act(async () => {
      fireEvent.press(screen.getByTestId(ids.evolutionOpen));
    });
    expect(screen).toHavePathname('/movements');
    await waitFor(() => expect(screen.queryAllByTestId(/^history-row-/)).toHaveLength(3));
  });
});
