# ESLint Boundary Rules Template

Framework-agnostic patterns for `eslint-plugin-boundaries` and `no-restricted-imports`.
Adapt to the specific project's directory structure.

## eslint.config.mjs Template

```javascript
import { defineConfig, globalIgnores } from 'eslint/config';
import boundaries from 'eslint-plugin-boundaries';
import unusedImports from 'eslint-plugin-unused-imports';
import tseslint from 'typescript-eslint';

const eslintConfig = defineConfig([
  // Add framework-specific configs here (e.g., next/core-web-vitals)

  // Default ignores
  globalIgnores(['{build_dirs}', 'coverage/**']),

  // Strict type-checked rules
  ...tseslint.configs.strictTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.{ts,tsx}'],
  })),

  // Parser options
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true },
    },
  },

  // Strict custom rules
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', {
        prefer: 'type-imports',
        fixStyle: 'inline-type-imports',
      }],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/naming-convention': ['error', {
        selector: 'typeLike',
        format: ['PascalCase'],
      }],
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      }],
      // Block deep feature imports
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['{import_alias}/features/*/*/**'],
          message: 'Import from feature barrel export (index.ts) instead of deep paths.',
        }],
      }],
    },
  },

  // Unused imports
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'unused-imports': unusedImports },
    rules: { 'unused-imports/no-unused-imports': 'error' },
  },

  // Boundaries — architecture enforcement
  {
    files: ['{src_dir}/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'app', pattern: '{src_dir}/{app_pattern}/**' },
        { type: 'feature', pattern: '{src_dir}/features/**', capture: ['feature'] },
        { type: 'shared', pattern: '{src_dir}/shared/**' },
      ],
    },
    rules: {
      'boundaries/dependencies': ['error', {
        default: 'disallow',
        rules: [
          { from: 'app', allow: ['feature', 'shared'] },
          { from: 'feature', allow: ['feature', 'shared'] },
          { from: 'shared', allow: ['shared'] },
        ],
      }],
    },
  },

  // Relax rules for config files
  {
    files: ['*.config.{ts,mjs,cjs,js}', '*.setup.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);

export default eslintConfig;
```

## Placeholders

| Placeholder | Example | Source |
|-------------|---------|--------|
| `{build_dirs}` | `.next/**`, `out/**`, `dist/**` | Framework-specific |
| `{import_alias}` | `@` | From tsconfig paths |
| `{src_dir}` | `src` | From adapter conventions |
| `{app_pattern}` | `app` (Next.js), `pages` (Vite) | Framework-specific |
