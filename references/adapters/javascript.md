# JavaScript/TypeScript Adapter

> **Brownfield Detection Overrides**: When `config.mode === "convert"` and `config.detectedTools`
> has a value for a given tool category, use the detected tool instead of the default specified below.
> The defaults below apply to greenfield (`config.mode === "new"`) projects or as fallbacks when
> a category is absent from `detectedTools`.

## Scaffolders

| Framework | Command |
|-----------|---------|
| Next.js (App Router) | `npx create-next-app@latest {name} --ts --tailwind --eslint --app --src-dir --import-alias "@/*"` |
| Vite + React | `npm create vite@latest {name} -- --template react-ts` |
| Express | `mkdir {name} && cd {name} && npm init -y && npm i express && npm i -D typescript @types/express @types/node ts-node` |
| Fastify | `npx fastify-cli generate {name} --lang=ts` |

## Package Managers

Detect from lockfile: `package-lock.json` → npm, `pnpm-lock.yaml` → pnpm, `yarn.lock` → yarn, `bun.lockb` → bun.
Default: npm.

## Standard Scripts & Dependencies

All quality gate commands — in verifyConfig, Stop hooks, and orchestrator references — MUST use
`{pm} run {script}` format. Raw `npx` or direct tool binaries are forbidden in verify commands.
Each script requires its tool installed as a devDependency.

### Standard Scripts (package.json)

| Script | Raw Command | Required devDependency |
|--------|-------------|----------------------|
| `typecheck` | `tsc --noEmit` | `typescript` |
| `lint` | `eslint src/` | `eslint` |
| `lint:strict` | `eslint --max-warnings 0` | `eslint` |
| `format` | `prettier --write .` | `prettier` |
| `format:check` | `prettier --check .` | `prettier` |
| `test` | `vitest run` | `vitest` |
| `test:related` | `vitest run --related` | `vitest` |
| `test:coverage` | `vitest run --coverage --coverage.reporter=json-summary` | `vitest`, `@vitest/coverage-v8` |
| `validate:arch` | `depcruise src --config .dependency-cruiser.cjs` | `dependency-cruiser` |
| `validate` | `{pm} run format:check && {pm} run lint:strict && {pm} run typecheck && {pm} run test` | (aggregate) |
| `generate:structure` | `tsx scripts/generate-structure.ts` | `tsx` |

### Install Commands

```bash
# Core quality gate dependencies (all tiers)
{pm} add -D typescript eslint prettier vitest

# Business+ tier additions
{pm} add -D dependency-cruiser @vitest/coverage-v8

# Utility
{pm} add -D tsx
```

Brownfield: check `devDependencies` first — only install what's missing.

## Directory Conventions

```
src/
  features/
    {feature-name}/
      components/       # React components (frontend frameworks)
      hooks/            # Custom React hooks (frontend frameworks)
      store/            # State management (frontend frameworks)
      services/         # Server-only business logic
      types.ts          # Feature-specific types
      index.ts          # Barrel export (public API)
  shared/
    components/         # Reusable UI components
    lib/                # Utility functions
    types/              # Foundation types shared across features
    test-utils/         # Test helpers, custom renders
  app/                  # Next.js App Router pages/layouts (Next.js only)
```

Barrel export convention: `index.ts` in each feature directory. Re-exports the public API.

## Linter

**ESLint** with:
- `typescript-eslint` strict type-checked rules
- `eslint-plugin-boundaries` for architecture enforcement
- `eslint-plugin-unused-imports` for dead import detection
- `no-restricted-imports` pattern: `@/features/*/*/**` to block deep feature imports

Install command:
```bash
npm i -D eslint typescript-eslint eslint-plugin-boundaries eslint-plugin-unused-imports
```

Boundary rules configuration (for `eslint-plugin-boundaries`):
```javascript
settings: {
  'boundaries/elements': [
    { type: 'app', pattern: 'src/app/**' },
    { type: 'feature', pattern: 'src/features/**', capture: ['feature'] },
    { type: 'shared', pattern: 'src/shared/**' },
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
}
```

## Formatter

**Prettier**

Install: `npm i -D prettier`

## Architecture Validator (Business+ tier)

**dependency-cruiser**

Install: `npm i -D dependency-cruiser`

Key rules:
- `shared-cannot-import-features`: `from: src/shared/` → `to: src/features/` = error
- `features-deep-import`: cross-feature imports must go through `index.ts`
- `no-circular`: circular dependencies = error

Verify command: `{pm} run validate:arch` (underlying: `depcruise src --config .dependency-cruiser.cjs`)

## Type Checker

**TypeScript** with strict mode:
```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

Verify command: `{pm} run typecheck` (underlying: `tsc --noEmit`)

## Test Framework

| Framework | Tool | Install |
|-----------|------|---------|
| Next.js / Vite | Vitest + React Testing Library | `npm i -D vitest @testing-library/react @testing-library/jest-dom jsdom` |
| Express / Fastify | Vitest + supertest | `npm i -D vitest supertest @types/supertest` |

Verify command: `{pm} run test` (underlying: `vitest run`)

### Test Enforcement (Business+ tier)

Coverage package: `npm i -D @vitest/coverage-v8`

`testEnforcement` defaults for this adapter:

```json
{
  "convention": "colocated",
  "testFilePattern": "{name}.test.{ext}",
  "testDir": null,
  "exclusions": ["*.d.ts", "types.ts", "types/**", "index.ts", "index.tsx", "*.config.*", "*.module.css"],
  "coverageCmd": "{pm} run test:coverage",
  "coverageOutputPath": "coverage/coverage-summary.json",
  "coverageTolerance": 5
}
```

Test file mapping: `src/features/auth/services/auth.service.ts` → `src/features/auth/services/auth.service.test.ts`

## Styling Setup (UI projects only)

Based on `config.stylingApproach`:

| Approach | Scaffolder handles | Additional setup | Design tokens location |
|----------|-------------------|-----------------|----------------------|
| `tailwind` | `--tailwind` flag (Next.js), `npm i -D tailwindcss` (Vite) | Verify config exists | `tailwind.config.ts` `theme.extend` (v3) or `globals.css` `@theme` block (v4) |
| `css-modules` | Built into Next.js/Vite | Create `{src}/shared/styles/tokens.module.css` | `{src}/shared/styles/tokens.css` (CSS custom properties) |
| `css-in-js` | N/A | `npm i styled-components` or `npm i @emotion/react @emotion/styled` | `{src}/shared/styles/theme.ts` (typed const) |
| `raw-css` | N/A | None | `{src}/shared/styles/tokens.css` (CSS custom properties) |

Based on `config.uiLibrary`:

| Library | Install |
|---------|---------|
| `shadcn` | `npx shadcn@latest init` (sets up `components/ui/`, `lib/utils.ts`, CSS variables) |
| `radix-ui` | `npm i @radix-ui/react-dialog @radix-ui/react-tooltip` (install per-component as needed) |
| `material-ui` | `npm i @mui/material @emotion/react @emotion/styled` |
| `none` | No additional install |

## Browser Verification (Business+ tier, UI projects, optional)

**Playwright** for browser-based E2E verification:

Install: `{pm} add -D @playwright/test && npx playwright install chromium`

Add to `package.json` scripts:

| Script | Raw Command | Required devDependency |
|--------|-------------|----------------------|
| `test:e2e` | `playwright test` | `@playwright/test` |

### browserVerification Defaults

| Framework | devServerCmd | devServerUrl | devServerReadyPattern |
|-----------|-------------|-------------|----------------------|
| Next.js | `{pm} run dev` | `http://localhost:3000` | `Ready in` |
| Vite + React | `{pm} run dev` | `http://localhost:5173` | `Local:` |
| Express | `{pm} run dev` | `http://localhost:3000` | `listening on` |

Default `triggerPaths` per framework:
- **Next.js**: `["src/**/*.tsx", "src/**/*.css", "app/**/*.tsx", "app/**/*.ts"]`
- **Vite + React**: `["src/**/*.tsx", "src/**/*.css"]`
- **Express**: `["src/**/*.ejs", "src/**/*.hbs", "public/**/*"]` (for SSR/template projects)

Default `smokeRoutes`: `["/"]`
Default `e2eDir`: `"e2e"`

Brownfield: check for existing `playwright.config.ts` or `cypress.config.*` — adapt E2E command accordingly.

## Commit Message Enforcement (Business+ tier)

**commitlint** with conventional commits:

Install: `npm i -D @commitlint/cli @commitlint/config-conventional`

Config (`commitlint.config.js`):
```javascript
export default { extends: ['@commitlint/config-conventional'] };
```

## Git Hook Manager

**husky** (preferred) or **simple-git-hooks**:

Install husky:
```bash
npm i -D husky
npx husky init
```

**lint-staged** for pre-commit:

Install: `npm i -D lint-staged`

Config in `package.json`:
```json
{
  "lint-staged": {
    "*.{ts,tsx,js,jsx}": ["eslint --fix", "prettier --write"],
    "*.{json,css,md}": ["prettier --write"]
  }
}
```

## Secret Scanning

**secretlint**:

Install: `npm i -D secretlint @secretlint/secretlint-rule-preset-recommend`

Config (`.secretlintrc.json`):
```json
{
  "rules": [
    { "id": "@secretlint/secretlint-rule-preset-recommend" }
  ]
}
```

## LSP Plugin

**typescript-lsp** — covers `.ts`, `.tsx`, `.js`, `.jsx` files. Requires `typescript` installed in the project (already a dev dependency for all JS/TS adapters). Provides goToDefinition, findReferences, hover, documentSymbol, workspaceSymbol, call hierarchy.

## AST Parser for STRUCTURE.md

**TypeScript Compiler API** (`ts.createSourceFile`) — zero new dependencies since TypeScript is already a dev dependency.

Key functions:
- `ts.createSourceFile(path, content, target)` — parse file to AST
- Walk `sourceFile.statements` to extract exports/imports
- Resolve `@/` alias to `src/` directory

## Script Runner

See **Standard Scripts & Dependencies** section above for the full script table and install commands.
The standard scripts table is the authoritative source for `package.json` scripts and verifyConfig commands.
