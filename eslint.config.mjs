import { defineConfig } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

const BASE_GLOBALS = {
  window: 'readonly',
  document: 'readonly',
  console: 'readonly',
  require: 'readonly',
  module: 'readonly',
  process: 'readonly',
  getComputedStyle: 'readonly',
  ResizeObserver: 'readonly',
  MutationObserver: 'readonly',
  MouseEvent: 'readonly',
  Event: 'readonly',
  Node: 'readonly',
  HTMLElement: 'readonly',
  createEl: 'readonly',
  innerWidth: 'readonly',
};

export default defineConfig([
  { ignores: ['node_modules/**', 'dist/**', 'main.js', 'styles.css', 'verification/**', 'scripts/**', 'tests/**', 'build.cjs'] },
  ...obsidianmd.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: BASE_GLOBALS,
      parserOptions: {
        project: './tsconfig.lint.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-implicit-globals': 'off',
      'no-redeclare': ['error', { builtinGlobals: false }],
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      '@typescript-eslint/no-deprecated': 'warn',
      'obsidianmd/no-unsupported-api': 'error',
      'obsidianmd/prefer-create-el': 'warn',
      'obsidianmd/ui/sentence-case': ['warn', {
        brands: ['Niflheim', 'Obsidian', 'Git', 'LXGW WenKai', 'HEX', 'RGB', 'RRGGBB', 'Markdown'],
        acronyms: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'F6', 'Esc', 'UI', 'CSS', 'ID', 'JSON', 'PDF'],
      }],
    },
  },
  {
    files: ['src/i18n.js'],
    rules: {
      'obsidianmd/ui/sentence-case-locale-module': ['warn', {
        brands: ['Niflheim', 'Obsidian', 'Git', 'LXGW WenKai', 'HEX', 'RGB', 'RRGGBB', 'Markdown', 'Graphite white', 'Night slate', 'Mist pine', 'Moon blue', 'Old paper', 'Moss field', 'Rose ash', 'Iris mist', 'Rain jade', 'Appearance', 'Files', 'Outline', 'Callout'],
        acronyms: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'F6', 'Esc', 'UI', 'CSS', 'ID', 'JSON', 'PDF'],
      }],
    },
  },
  {
    files: ['src/**/*.js'],
    ignores: ['src/i18n.js'],
    languageOptions: {
      globals: { NiflheimI18n: 'readonly' },
    },
  },
  {
    files: ['src/plugin.js'],
    languageOptions: {
      globals: {
        ThemeSettingsModel: 'readonly',
        createPersonalSettings: 'readonly',
        ToolbarModel: 'readonly',
        createFunctionLauncher: 'readonly',
        createFocusMode: 'readonly',
        countFocusWords: 'readonly',
        RecentDocuments: 'readonly',
        createSharedProfile: 'readonly',
        WorkspaceHelpers: 'readonly',
        SidebarController: 'readonly',
      },
    },
  },
]);
