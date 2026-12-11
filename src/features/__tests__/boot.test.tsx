/** Arranque de la app (B-24): carga, error con "Reintentar" y base en solo lectura (§4.3). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import {
  AppProviders,
  createFixtureDependencies,
  fixtureFromEnv,
  type AppBootstrap,
} from '@/composition';
import { useDeps } from '@/features/shared/deps';

function Probe() {
  const deps = useDeps();
  return <Text testID="probe">{deps.sync.getStatus().phase}</Text>;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('AppProviders: arranque', () => {
  it('muestra la carga y después la app; libera recursos al desmontar', async () => {
    const d = deferred<AppBootstrap>();
    const dispose = jest.fn();
    const view = await render(
      <AppProviders bootstrap={() => d.promise}>
        <Probe />
      </AppProviders>,
    );
    expect(screen.getByTestId('app-boot-loading')).toBeTruthy();
    await act(async () => {
      d.resolve({
        status: 'ready',
        deps: createFixtureDependencies().deps,
        readOnly: false,
        dispose,
      });
    });
    expect(screen.getByTestId('probe').props.children).toBe('local-only');
    expect(screen.queryByTestId('app-read-only')).toBeNull();
    await view.unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('si abrir la base falla, ofrece Reintentar y vuelve a intentarlo', async () => {
    const attempts: number[] = [];
    const bootstrap = async (): Promise<AppBootstrap> => {
      attempts.push(attempts.length + 1);
      return attempts.length === 1
        ? { status: 'failed', error: new Error('SQLITE_CANTOPEN') }
        : {
            status: 'ready',
            deps: createFixtureDependencies().deps,
            readOnly: false,
            dispose: () => undefined,
          };
    };
    await render(
      <AppProviders bootstrap={bootstrap}>
        <Probe />
      </AppProviders>,
    );
    await screen.findByTestId('app-boot-failed');
    expect(screen.getByText('No se pudieron abrir tus datos')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('Reintentar'));
    });
    await screen.findByTestId('probe');
    expect(attempts).toEqual([1, 2]);
  });

  it('base de una versión más nueva: aviso "Actualiza la app" encima de la app', async () => {
    await render(
      <AppProviders
        bootstrap={async () => ({
          status: 'ready',
          deps: createFixtureDependencies().deps,
          readOnly: true,
          dispose: () => undefined,
        })}
      >
        <Probe />
      </AppProviders>,
    );
    await screen.findByTestId('app-read-only');
    expect(screen.getByText('Actualiza la app')).toBeTruthy();
    expect(screen.getByTestId('probe')).toBeTruthy();
  });
});

describe('fixtureFromEnv', () => {
  it('solo acepta escenarios conocidos', () => {
    expect(fixtureFromEnv(undefined)).toBeNull();
    expect(fixtureFromEnv('nope')).toBeNull();
    expect(fixtureFromEnv('ej01')).toBe('ej01');
    expect(fixtureFromEnv('generated')).toBe('generated');
  });
});
