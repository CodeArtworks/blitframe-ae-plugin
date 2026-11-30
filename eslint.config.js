import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      'src/vendor/',
      'src/host/lib/',
      'src/platform/cep/csinterface.js',
      'src/platform/cep/*.d.ts',
      'test-results/',
      'playwright-report/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/panel/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['src/host/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-var': 'off',
      'prefer-rest-params': 'off',
      'no-prototype-builtins': 'off',
      'no-constant-condition': 'off',
      // ExtendScript reads a || b && c as (a || b) && c.
      'no-mixed-operators': ['error', { groups: [['&&', '||', '??']], allowSamePrecedence: false }],
      // ExtendScript reads a ? b : c ? d : e as (a ? b : c) ? d : e.
      'no-nested-ternary': 'error',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tools/**/*.mjs', '*.config.{js,ts}', 'vite.*.ts'],
    languageOptions: { globals: globals.node },
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] } },
);
