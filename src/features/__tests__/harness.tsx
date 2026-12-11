/**
 * Arnés de pruebas de pantallas: la app real (src/app) con dependencias de fixtures deterministas
 * (FixedClock 2026-12-10, ids sembrados, locale es-ES) y un QueryClient propio por prueba.
 */
import { renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import {
  AppProviders,
  createFixtureDependencies,
  createQueryClient,
  type FixtureOptions,
} from '@/composition';
import { FixedClock, seededIdGenerator } from '@/fixtures';

export const TODAY = '2026-12-10';

export function makeFixture(options: FixtureOptions = {}) {
  const clock = new FixedClock(TODAY, '15:00:00.000');
  return createFixtureDependencies({
    scenario: 'ej01',
    clock,
    ids: seededIdGenerator(42),
    localeTag: 'es-ES',
    ...options,
  });
}

export async function renderApp(initialUrl = '/', options: FixtureOptions = {}) {
  const fixture = makeFixture(options);
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders deps={fixture.deps} queryClient={queryClient}>
      {children}
    </AppProviders>
  );
  const result = await renderRouter('./src/app', { initialUrl, wrapper });
  return { ...result, ...fixture, queryClient };
}

/** Texto accesible de un elemento por testID. */
export function labelOf(testID: string): string {
  const el = screen.getByTestId(testID);
  return String(el.props.accessibilityLabel ?? '');
}

/** Último importe del texto (mismo criterio que .maestro/scripts/amount.js, en unidades menores). */
export function lastAmountMinor(text: string, exponent = 2): string | null {
  const integerPart = "[-\\u2212]?(?:\\d{1,3}(?:[.,\\u00a0\\u202f' ]\\d{3})+|\\d+)";
  const pattern =
    exponent > 0
      ? new RegExp(`${integerPart}[.,]\\d{${exponent}}(?!\\d)`, 'g')
      : new RegExp(`${integerPart}(?![\\d.,])`, 'g');
  const matches = text.match(pattern);
  if (matches === null) return null;
  const last = matches[matches.length - 1] ?? '';
  const negative = /^[-−]/.test(last);
  const digits = last.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return (negative && digits !== '0' ? '-' : '') + digits;
}
