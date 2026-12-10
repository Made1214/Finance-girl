/**
 * API pública del dominio de Finance Girl (contrato v1, DATA-MODEL). TypeScript puro:
 * sin React Native, Expo, SQLite ni reloj del sistema (D-18, P-02).
 */
export const CONTRACT_VERSION = '1.0.0';

export * from './errors';
export * from './money';
export * from './model';
export * from './filter';
export * from './calc';
export * from './validation';
export type * from './ports';
export * from './sync';
