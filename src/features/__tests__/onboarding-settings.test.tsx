/** Onboarding (DAT-04), cuenta con servicios falsos (DAT-05/06) y borrado total (DAT-03). */
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { FAKE_EMAIL_CODE } from '@/features/account/fakes';
import { TestIds } from '@/testing/testIds';
import { labelOf, lastAmountMinor, renderApp } from './harness';

jest.setTimeout(60_000);

const ob = TestIds.onboarding;

async function press(testID: string): Promise<void> {
  const el = await screen.findByTestId(testID);
  await act(async () => {
    fireEvent.press(el);
  });
}

async function type(testID: string, text: string): Promise<void> {
  const el = await screen.findByTestId(testID);
  await act(async () => {
    fireEvent.changeText(el, text);
  });
}

describe('Onboarding (DAT-04)', () => {
  it('CA-DAT-04-1: Bienvenida → Moneda (MXN) → Primera cuenta → panel; el saldo inicial no es ingreso', async () => {
    const app = await renderApp('/', { scenario: 'empty' });
    await screen.findByTestId(ob.haveAccount);
    await press(ob.start);
    await type(ob.currencySearch, 'MXN');
    await press(ob.currencyOption('MXN'));
    await press(ob.currencyContinue);
    expect(app.db.snapshot().accounts).toHaveLength(0); // CA-DAT-04-4: nada guardado a mitad
    await type(ob.accountName, 'Principal');
    await press(ob.accountKind('bank'));
    await type(ob.accountBalance, '1000');
    await press(ob.finish);
    await screen.findByTestId(TestIds.panel.addMovement);
    await waitFor(() => expect(lastAmountMinor(labelOf(TestIds.panel.income('MXN')))).toBe('0'));
    expect(lastAmountMinor(labelOf(TestIds.panel.combinedBalance('MXN')))).toBe('100000');
    // TX-18 no es modal: el panel sigue utilizable con el aviso visible.
    expect(screen.getByTestId(TestIds.panel.syncBanner)).toBeTruthy();
    await press(TestIds.tabs.accounts);
    const row = await screen.findByLabelText(/^Principal, /);
    expect(lastAmountMinor(String(row.props.accessibilityLabel))).toBe('100000');
  });

  it('"Ya tengo cuenta" inicia sesión y llega al panel con los datos de la nube (CA-DAT-06-1)', async () => {
    await renderApp('/', { scenario: 'empty' });
    await press(ob.haveAccount);
    await type(TestIds.settings.signIn.email, 'ana@example.com');
    await press(TestIds.settings.signIn.sendCode);
    await type(TestIds.settings.signIn.code, FAKE_EMAIL_CODE);
    await press(TestIds.settings.signIn.verify);
    await screen.findByTestId(TestIds.panel.addMovement);
    await waitFor(() =>
      expect(lastAmountMinor(labelOf(TestIds.panel.combinedBalance('XXX')))).toBe('138000'),
    );
    expect(lastAmountMinor(labelOf(TestIds.panel.netFlow('XXX')))).toBe('38000');
  });
});

describe('Ajustes', () => {
  it('CA-DAT-05-2/3: código incorrecto no inicia sesión; el correcto muestra "Sincronizado"', async () => {
    await renderApp('/settings');
    await press(TestIds.settings.account);
    await type(TestIds.settings.signIn.email, 'ana@example.com');
    await press(TestIds.settings.signIn.sendCode);
    await type(TestIds.settings.signIn.code, '999999');
    await press(TestIds.settings.signIn.verify);
    await screen.findByText(/El código no es correcto/);
    await type(TestIds.settings.signIn.code, FAKE_EMAIL_CODE);
    await press(TestIds.settings.signIn.verify);
    const status = await screen.findByTestId(TestIds.settings.syncStatus);
    await waitFor(() => expect(String(status.props.children)).toMatch(/^Sincronizado/));
    await press(TestIds.settings.syncNow);
    await waitFor(() =>
      expect(String(screen.getByTestId(TestIds.settings.syncStatus).props.children)).toMatch(
        /^Sincronizado/,
      ),
    );
    await press(TestIds.settings.signOut);
    await act(async () => {
      fireEvent.press(await screen.findByText('Conservar los datos en este teléfono'));
    });
    await screen.findByTestId(TestIds.settings.signIn.email);
  });

  it('CA-DAT-05-7/8: crear contraseña con sesión iniciada y luego entrar con ella (D-22)', async () => {
    const ids = TestIds.settings;
    await renderApp('/settings');
    await press(ids.account);
    // Sin contraseña todavía: entrar con contraseña falla con un mensaje que orienta al código.
    await press(ids.signIn.usePassword);
    await type(ids.signIn.email, 'ana@example.com');
    await type(ids.signIn.password, 'una clave larga');
    await press(ids.signIn.passwordSubmit);
    await screen.findByText(/Correo o contraseña incorrectos/);
    // "¿Olvidaste tu contraseña?" vuelve al código; la cuenta se crea o se abre con él.
    await press(ids.signIn.forgotPassword);
    await type(ids.signIn.email, 'ana@example.com');
    await press(ids.signIn.sendCode);
    await type(ids.signIn.code, FAKE_EMAIL_CODE);
    await press(ids.signIn.verify);
    // Crear la contraseña: se validan longitud y coincidencia antes de llamar al servicio.
    await press(ids.setPassword);
    await type(ids.newPassword, 'corta');
    await type(ids.newPasswordConfirm, 'corta');
    await press(ids.savePassword);
    await screen.findByText('La contraseña debe tener entre 8 y 72 caracteres.');
    await type(ids.newPassword, 'una clave larga');
    await type(ids.newPasswordConfirm, 'otra clave larga');
    await press(ids.savePassword);
    await screen.findByText('Las contraseñas no coinciden.');
    await type(ids.newPasswordConfirm, 'una clave larga');
    await press(ids.savePassword);
    await screen.findByText(/Contraseña guardada/);
    // Cerrar sesión y volver a entrar con la contraseña.
    await press(ids.signOut);
    await act(async () => {
      fireEvent.press(await screen.findByText('Conservar los datos en este teléfono'));
    });
    await press(ids.signIn.usePassword);
    await type(ids.signIn.email, 'Ana@Example.com');
    await type(ids.signIn.password, 'otra');
    await press(ids.signIn.passwordSubmit);
    await screen.findByText(/Correo o contraseña incorrectos/);
    await type(ids.signIn.password, 'una clave larga');
    await press(ids.signIn.passwordSubmit);
    const status = await screen.findByTestId(ids.syncStatus);
    await waitFor(() => expect(String(status.props.children)).toMatch(/^Sincronizado/));
  });

  it('CA-DAT-03-2/3: borrar todo exige BORRAR exacto y vuelve al onboarding', async () => {
    const app = await renderApp('/settings');
    await press(TestIds.settings.deleteAll);
    await type(TestIds.settings.deleteAllInput, 'borrar ya');
    const confirm = screen.getByTestId(TestIds.settings.deleteAllConfirm);
    expect(confirm.props.accessibilityState?.disabled).toBe(true);
    await act(async () => {
      fireEvent.press(confirm);
    });
    expect(app.db.liveMovements()).toHaveLength(3);
    await type(TestIds.settings.deleteAllInput, 'BORRAR');
    await press(TestIds.settings.deleteAllConfirm);
    await screen.findByTestId(ob.start);
    const snap = app.db.snapshot();
    expect(app.db.liveMovements()).toHaveLength(0);
    expect(snap.accounts.filter((a) => a.deletedAt === null)).toHaveLength(0);
    expect(snap.merchants.filter((m) => m.deletedAt === null)).toHaveLength(0);
  });

  it('CA-DAT-03-1: privacidad muestra las 4 afirmaciones', async () => {
    await renderApp('/settings/privacy');
    await screen.findByText(/solo en este dispositivo/);
    expect(screen.getByText(/cifrada en tránsito y en reposo/)).toBeTruthy();
    expect(screen.getByText(/también entre Android e iPhone/)).toBeTruthy();
    expect(screen.getByText(/Eliminar cuenta/)).toBeTruthy();
  });
});
