// Lint config for the TypeScript packages and the game server.
// The mobile app has its own config (apps/mobile/eslint.config.js, via `expo lint`).
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'apps/mobile/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // The engine must stay pure: it runs on the phone and on the server.
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'expo*', '@expo/*'],
              message: 'Engine must not import UI code.',
            },
            {
              group: ['node:*', 'colyseus', '@colyseus/*'],
              message: 'Engine must not import server code.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded RNG; the engine must be deterministic.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Pass time in; the engine must be deterministic.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'Pass time in; the engine must be deterministic.',
        },
      ],
    },
  },
);
