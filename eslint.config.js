// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'coverage/*', 'supabase/*'] },
  {
    // Regla de capas (ARCHITECTURE §2.1): el dominio es TypeScript puro.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'react-native*'],
              message: 'El dominio no importa React ni React Native.',
            },
            { group: ['expo', 'expo-*', '@expo/*'], message: 'El dominio no importa Expo.' },
            {
              group: ['@/data/*', '@/ui/*', '@/features/*', '@/app/*', '@/fixtures/*'],
              message: 'El dominio no depende de otras capas.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Inyecta el reloj (Clock) en vez de new Date().',
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: 'Inyecta el reloj (Clock) en vez de Date.now().',
        },
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: 'Inyecta el generador de IDs.',
        },
      ],
    },
  },
]);
