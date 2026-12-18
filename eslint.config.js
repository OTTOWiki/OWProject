import js from '@eslint/js';
import globals from 'globals';

const qualityRules = {
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-var': 'error',
  'prefer-const': 'error',
  'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
  'no-empty': ['error', { allowEmptyCatch: true }],
};

const styleRules = {
  indent: ['error', 2, { SwitchCase: 1 }],
  quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
  semi: ['error', 'always'],
  'comma-dangle': ['error', 'always-multiline'],
  'object-curly-spacing': ['error', 'always'],
  'arrow-parens': ['error', 'always'],
  'keyword-spacing': 'error',
  'space-infix-ops': 'error',
  'no-trailing-spaces': 'error',
  'eol-last': ['error', 'always'],
  'no-multiple-empty-lines': ['error', { max: 1, maxEOF: 0, maxBOF: 0 }],
};

export default [
  {
    ignores: [
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      '.scratch/**',
      '.local-evidence/**',
      '.pi-preview/**',
      '.worktrees/**',
      '.grok/**',
      'assets/**',
      '参考/**',
      'tools/**/node_modules/**',
    ],
  },
  js.configs.recommended,
  { rules: { ...qualityRules, ...styleRules } },
  {
    files: ['js/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['test/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['test/e2e/**/*.js'],
    languageOptions: { globals: { owDebug: 'readonly' } },
  },
  {
    files: ['functions/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['tools/**/*.{js,mjs}', '*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
];
