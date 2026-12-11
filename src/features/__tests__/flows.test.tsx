/**
 * Flujos mínimos de la tarea (RNTL sobre la app real con F-EJ01):
 * cifra del panel = historial filtrado (D-11), registrar un gasto actualiza el panel (D-12),
 * borrar + deshacer (MOV-06), decimales de más (V-02) y transferencia ≠ gasto (MOV-03).
 */
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { SEED_CATEGORIES } from '@/domain';
import { IDS } from '@/fixtures';
import { TestIds } from '@/testing/testIds';
import { labelOf, lastAmountMinor, renderApp } from './harness';

jest.setTimeout(60_000);

const FOOD = SEED_CATEGORIES.find((c) => c.name === 'Comida')?.id ?? '';

async function panelFigure(testID: string): Promise<string | null> {
  await screen.findByTestId(testID);
  return lastAmountMinor(labelOf(testID));
}

async function waitFigure(testID: string, minor: string): Promise<void> {
  await waitFor(() => expect(lastAmountMinor(labelOf(testID))).toBe(minor));
}

describe('Panel = historial filtrado (D-11, CA-PAN-05-1)', () => {
  it.each([
    ['panel-income-XXX', '50000', 2],
    ['panel-expenses-XXX', '12000', 1],
    [TestIds.panel.categoryRow(FOOD), '12000', 1],
  ])('%s abre Movimientos con el mismo total', async (testID, expected, rows) => {
    await renderApp('/');
    expect(await panelFigure(testID)).toBe(expected);
    await act(async () => {
      fireEvent.press(screen.getByTestId(testID));
    });
    await screen.findByTestId('history-total-XXX');
    expect(screen).toHavePathname('/movements');
    await waitFor(() => expect(lastAmountMinor(labelOf('history-total-XXX'))).toBe(expected));
    const listed = screen.queryAllByTestId(/^history-row-/);
    expect(listed).toHaveLength(rows === 2 ? 1 : rows);
  });
});

describe('Registrar', () => {
  it('un gasto en ≤ 3 toques actualiza el panel (CA-MOV-01-1)', async () => {
    await renderApp('/');
    expect(await panelFigure('panel-expenses-XXX')).toBe('12000');
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.panel.addMovement)); // toque 1
    });
    const amount = await screen.findByTestId(TestIds.movementForm.amount);
    await act(async () => {
      fireEvent.changeText(amount, '30'); // teclado del sistema
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.movementForm.categoryOption(FOOD))); // toque 2
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.movementForm.save)); // toque 3
    });
    await waitFor(() => expect(screen.queryByTestId(TestIds.movementForm.save)).toBeNull());
    await waitFigure('panel-expenses-XXX', '15000');
    await waitFigure('panel-net-flow-XXX', '35000');
    await waitFigure('panel-combined-balance-XXX', '135000');
  });

  it('rechaza decimales de más y no guarda (V-02)', async () => {
    const app = await renderApp('/movement/new');
    const amount = await screen.findByTestId(TestIds.movementForm.amount);
    await act(async () => {
      fireEvent.changeText(amount, '12,345');
    });
    await screen.findByText(/admite 2 decimales|2 decimales/);
    const save = screen.getByTestId(TestIds.movementForm.save);
    expect(save.props.accessibilityState?.disabled).toBe(true);
    await act(async () => {
      fireEvent.press(save);
    });
    expect(app.db.liveMovements()).toHaveLength(3);
  });

  it('una transferencia no cuenta como gasto ni como ingreso (MOV-03)', async () => {
    const app = await renderApp('/');
    await screen.findByTestId('panel-expenses-XXX');
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.panel.addMovement));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.movementForm.type('transfer')));
    });
    const amount = await screen.findByTestId(TestIds.movementForm.amount);
    await act(async () => {
      fireEvent.changeText(amount, '100');
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.movementForm.counterAccount));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.movementForm.accountOption(IDS.ahorros)));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.movementForm.save));
    });
    await waitFor(() => expect(app.db.liveMovements()).toHaveLength(4));
    await waitFor(() => expect(screen.queryByTestId(TestIds.movementForm.save)).toBeNull());
    await waitFigure('panel-expenses-XXX', '12000');
    await waitFigure('panel-income-XXX', '50000');
    await waitFigure('panel-net-flow-XXX', '38000');
    await waitFigure('panel-combined-balance-XXX', '138000');
  });
});

describe('Borrar y deshacer (MOV-06)', () => {
  it('borra el gasto sin diálogo, actualiza el panel y Deshacer lo restaura con el mismo id', async () => {
    const app = await renderApp(`/movement/${IDS.expense}`);
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.movementForm.delete));
    });
    const undo = await screen.findByTestId(TestIds.history.undo);
    expect(app.db.movement(IDS.expense)?.deletedAt).not.toBeNull();
    expect(screen.getByText('Gasto eliminado')).toBeTruthy();
    await act(async () => {
      fireEvent.press(undo);
    });
    await waitFor(() => expect(app.db.movement(IDS.expense)?.deletedAt).toBeNull());
    expect(app.db.liveMovements()).toHaveLength(3);
  });

  it('el panel refleja el borrado y el deshacer', async () => {
    await renderApp('/');
    expect(await panelFigure('panel-expenses-XXX')).toBe('12000');
    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-history'));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.history.row(IDS.expense)));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId(TestIds.movementForm.delete));
    });
    const undo = await screen.findByTestId(TestIds.history.undo);
    await waitFor(() => expect(screen.queryByTestId(TestIds.history.row(IDS.expense))).toBeNull());
    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-panel'));
    });
    await waitFigure('panel-expenses-XXX', '0');
    await waitFigure('panel-net-flow-XXX', '50000');
    await act(async () => {
      fireEvent.press(undo);
    });
    await waitFigure('panel-expenses-XXX', '12000');
    await waitFigure('panel-combined-balance-XXX', '138000');
  });
});
