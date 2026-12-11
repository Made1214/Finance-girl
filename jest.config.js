/** Proyectos de prueba (ARCHITECTURE §7). Los de src/remote y supabase/ viven en supabase/jest.config.js. */
const backend = require('./supabase/jest.config.js');

module.exports = {
  projects: [
    ...backend.projects,
    {
      displayName: 'domain',
      preset: 'jest-expo',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/domain/**/*.test.ts'],
    },
    {
      displayName: 'data',
      preset: 'jest-expo',
      testEnvironment: 'node',
      testMatch: [
        '<rootDir>/src/data/**/*.test.ts',
        '<rootDir>/test/**/*.test.ts',
        '<rootDir>/src/platform/**/*.test.ts',
      ],
    },
    {
      displayName: 'ui',
      preset: 'jest-expo',
      testMatch: ['<rootDir>/src/{ui,features,app}/**/*.test.{ts,tsx}'],
    },
  ],
  collectCoverageFrom: ['src/domain/**/*.ts', '!src/domain/**/*.test.ts'],
  coverageThreshold: {
    './src/domain/': { branches: 90, lines: 95 },
  },
};
