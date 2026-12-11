/** Cuentas (CTA-03, CTA-05) y contrato de accesibilidad de docs/TESTING.md §4.2. */
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { IDS } from '@/fixtures';
import { TestIds } from '@/testing/testIds';
import { labelOf, lastAmountMinor, renderApp } from './harness';

jest.setTimeout(60_000);

describe('Cuentas con F-EJ01', () => {
  it('CA-CTA-05-1: filas con nombre y saldo al final; combinado 1.380,00', async () => {
    await renderApp('/accounts');
    await screen.findByTestId(TestIds.accounts.row(IDS.principal));
    const principal = labelOf(TestIds.accounts.row(IDS.principal));
    expect(principal).toMatch(/^Principal, Banco A, /);
    expect(lastAmountMinor(principal)).toBe('118000');
    expect(lastAmountMinor(labelOf(TestIds.accounts.row(IDS.ahorros)))).toBe('20000');
    expect(screen.getByTestId(TestIds.accounts.balance(IDS.principal))).toHaveTextContent(
      'XXX 1.180,00',
    );
    expect(lastAmountMinor(labelOf(TestIds.accounts.combined('XXX')))).toBe('138000');
    expect(screen.queryByTestId(TestIds.accounts.archivedNote('XXX'))).toBeNull();
  });

  it('CA-CTA-03-1/3: archivar Ahorros conserva el combinado con la nota TX-16 y el historial', async () => {
    const app = await renderApp('/accounts');
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.accounts.row(IDS.ahorros)));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.accounts.archive));
    });
    await screen.findByText(/Ahorros tiene un saldo de XXX 200,00/);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.accounts.archiveConfirm));
    });
    await waitFor(() => expect(app.db.liveAccount(IDS.ahorros)?.archivedAt).not.toBeNull());
    await screen.findByTestId(TestIds.accounts.archivedNote('XXX'));
    expect(lastAmountMinor(labelOf(TestIds.accounts.combined('XXX')))).toBe('138000');
    expect(lastAmountMinor(labelOf(TestIds.accounts.archivedNote('XXX')))).toBe('20000');
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.tabs.panel));
    });
    await waitFor(() =>
      expect(lastAmountMinor(labelOf(TestIds.panel.combinedBalance('XXX')))).toBe('138000'),
    );
    expect(labelOf(TestIds.panel.combinedBalance('XXX'))).toMatch(/cuentas archivadas/);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.tabs.history));
    });
    await screen.findByTestId(TestIds.history.row(IDS.transfer));
    // El formulario ya no ofrece la cuenta archivada como destino.
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.tabs.panel));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.panel.addMovement));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.movementForm.type('transfer')));
    });
    expect(screen.queryByTestId(TestIds.movementForm.accountOption(IDS.ahorros))).toBeNull();
  });

  it('CTA-01: crear una cuenta desde la pestaña la muestra con su saldo', async () => {
    await renderApp('/accounts');
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.accounts.add));
    });
    await act(async () => {
      fireEvent.changeText(await screen.findByTestId(TestIds.accounts.form.name), 'Cartera');
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.accounts.form.kind('cash')));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId(TestIds.accounts.form.balance), '50');
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.accounts.form.save));
    });
    const row = await screen.findByLabelText(/^Cartera, efectivo, /);
    expect(lastAmountMinor(String(row.props.accessibilityLabel))).toBe('5000');
    await waitFor(() =>
      expect(lastAmountMinor(labelOf(TestIds.accounts.combined('XXX')))).toBe('143000'),
    );
  });
});

describe('Tarjeta y reembolsos', () => {
  it('el pago de la tarjeta no es gasto y el reembolso enlazado resta de gastos (D-05, F-06)', async () => {
    await renderApp('/', { scenario: 'card' });
    await screen.findByTestId(TestIds.panel.expenses('XXX'));
    expect(lastAmountMinor(labelOf(TestIds.panel.expenses('XXX')))).toBe('35000');
    expect(labelOf(TestIds.panel.expenses('XXX'))).toMatch(/reembolsos/);
    expect(lastAmountMinor(labelOf(TestIds.panel.netFlow('XXX')))).toBe('15000');
    expect(lastAmountMinor(labelOf(TestIds.panel.combinedBalance('XXX')))).toBe('85000');
  });

  it('TX-06: borrar un gasto con reembolso enlazado pide confirmación y Cancelar no cambia nada', async () => {
    const app = await renderApp(`/movement/${IDS.expense}`, { scenario: 'card' });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.movementForm.delete));
    });
    await screen.findByText(/Tiene 1 reembolso enlazado \(XXX 20,00\)/);
    await act(async () => {
      fireEvent.press(screen.getByText('Cancelar'));
    });
    expect(app.db.movement(IDS.expense)?.deletedAt).toBeNull();
    expect(app.db.movement(IDS.refund)?.refundOfId).toBe(IDS.expense);
  });
});
