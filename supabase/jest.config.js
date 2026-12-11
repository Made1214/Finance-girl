/**
 * Pruebas del Frente B: src/remote (motor y adaptadores con falsos en memoria) y supabase/tests
 * (migraciones sobre PGlite, Postgres en WASM). Uso: npx jest -c supabase/jest.config.js
 * Mientras el jest.config.js raíz no incluya estos proyectos, `npx jest` no los ejecuta.
 */
/* global __dirname */
const path = require('node:path');

const expoPreset = require('jest-expo/jest-preset');

const rootDir = path.resolve(__dirname, '..');

module.exports = {
  rootDir,
  projects: [
    {
      rootDir,
      displayName: 'remote',
      preset: 'jest-expo',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/remote/**/*.test.ts'],
    },
    {
      // Sin el preset de jest-expo: su setup define `window` y PGlite se cree en un navegador.
      rootDir,
      displayName: 'supabase',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/supabase/tests/**/*.test.ts'],
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
      transform: {
        // PGlite (CommonJS con import() dinámico) necesita su propio transformador en Jest.
        '/@electric-sql/pglite/dist/.+\\.c?js$': '<rootDir>/supabase/tests/pglite-transform.js',
        '\\.[jt]sx?$': expoPreset.transform['\\.[jt]sx?$'],
      },
      transformIgnorePatterns: ['/node_modules/(?!@electric-sql/pglite/)'],
    },
  ],
};
