// The shared lint config, plus the same purity rules the card engine has:
// the Domino rules run on the phone and on the server, and must be deterministic.
import root from '../../eslint.config.mjs';

export default [
  ...root,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'expo*', '@expo/*'],
              message: 'Domino rules must not import UI code.',
            },
            {
              group: ['node:*', 'colyseus', '@colyseus/*'],
              message: 'Domino rules must not import server code.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded RNG; the rules must be deterministic.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Pass time in; the rules must be deterministic.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'Pass time in; the rules must be deterministic.',
        },
      ],
    },
  },
];
