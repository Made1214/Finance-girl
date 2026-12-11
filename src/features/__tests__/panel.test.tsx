import { screen, waitFor } from 'expo-router/testing-library';
import { labelOf, lastAmountMinor, renderApp } from './harness';

jest.setTimeout(30_000);

describe('Panel con F-EJ01', () => {
  it('CA-PAN-01-1: ingresos 500,00, gastos 120,00, flujo neto 380,00 y combinado 1.380,00', async () => {
    await renderApp('/');
    await screen.findByTestId('panel-income-XXX');
    expect(lastAmountMinor(labelOf('panel-income-XXX'))).toBe('50000');
    expect(lastAmountMinor(labelOf('panel-expenses-XXX'))).toBe('12000');
    expect(lastAmountMinor(labelOf('panel-net-flow-XXX'))).toBe('38000');
    expect(lastAmountMinor(labelOf('panel-combined-balance-XXX'))).toBe('138000');
    await waitFor(() => expect(screen.getByText('XXX 1.380,00')).toBeTruthy());
  });
});
