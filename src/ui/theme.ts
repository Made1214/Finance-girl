/**
 * Tokens de diseño (D-20, A11Y-03). Claro y oscuro siguen el tema del sistema (DA-09 abierta:
 * los tokens ya son compatibles). Pares de texto con contraste ≥ 4,5:1 sobre `surface` y
 * `background`; bordes y barras ≥ 3:1.
 */
import { useColorScheme } from 'react-native';

export interface Palette {
  readonly background: string;
  readonly surface: string;
  readonly surfaceAlt: string;
  readonly text: string;
  readonly textMuted: string;
  readonly primary: string;
  readonly onPrimary: string;
  readonly border: string;
  readonly positive: string;
  readonly negative: string;
  readonly warning: string;
  readonly warningBg: string;
  readonly errorBg: string;
  readonly chip: string;
  /** Series validadas con validate_palette (ADR 0003): CVD ΔE ≥ 13,8 y ≥ 3:1 sobre surface. */
  readonly chartExpense: string;
  readonly chartIncome: string;
  /** Rejilla recesiva; la línea base usa `border`. */
  readonly chartGrid: string;
  readonly overlay: string;
}

export const lightPalette: Palette = {
  background: '#F7F3F6',
  surface: '#FFFFFF',
  surfaceAlt: '#F1E7EE',
  text: '#1C1B1F',
  textMuted: '#4A4458',
  primary: '#7A1F5C',
  onPrimary: '#FFFFFF',
  border: '#79747E',
  positive: '#1B6E3A',
  negative: '#B3261E',
  warning: '#6B4500',
  warningBg: '#FFF1D6',
  errorBg: '#FCEDEC',
  chip: '#F3E3EE',
  chartExpense: '#C7407A',
  chartIncome: '#2A78D6',
  chartGrid: '#E4DCE2',
  overlay: 'rgba(0,0,0,0.45)',
};

export const darkPalette: Palette = {
  background: '#141218',
  surface: '#1F1B22',
  surfaceAlt: '#2B2430',
  text: '#ECE6EE',
  textMuted: '#CEC6D2',
  primary: '#F2B8D6',
  onPrimary: '#3B0A2A',
  border: '#9A94A0',
  positive: '#7DD69B',
  negative: '#FFB4AB',
  warning: '#F0C26B',
  warningBg: '#3A2C10',
  errorBg: '#3B1A1A',
  chip: '#3A2B34',
  chartExpense: '#E2649A',
  chartIncome: '#4B9CF0',
  chartGrid: '#3A333E',
  overlay: 'rgba(0,0,0,0.6)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Objetivo táctil mínimo: 44 pt en iOS / 48 dp en Android (A11Y-02). Se usa 48 en ambos. */
export const MIN_TOUCH = 48;

export const radius = { sm: 6, md: 12, lg: 16, pill: 999 } as const;

export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? darkPalette : lightPalette;
}
