/** Reglas de capas autoritativas en CI (ARCHITECTURE §2.1). */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^src/domain' },
      to: { pathNot: '^src/domain' },
    },
    {
      name: 'no-data-from-ui',
      severity: 'error',
      from: { path: '^src/(app|ui|features)' },
      to: { path: '^src/data' },
    },
    {
      name: 'fixtures-only-domain',
      severity: 'error',
      from: { path: '^src/fixtures' },
      to: { path: '^src/(data|ui|features|app)' },
    },
    {
      name: 'remote-is-adapter',
      severity: 'error',
      from: { path: '^src/remote' },
      to: { path: '^src/(app|ui|features|data|fixtures)' },
    },
    {
      name: 'no-remote-from-ui',
      severity: 'error',
      from: { path: '^src/(app|ui|features)' },
      to: { path: '^src/remote' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(\\.test\\.tsx?$|/__tests__/)' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  },
};
