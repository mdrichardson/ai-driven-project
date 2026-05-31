# Phase 0: Brownfield Tool Detection

When `config.mode === "convert"`, scan the existing project to discover what tools are already in use.
This populates `config.detectedTools` so that subsequent phases use the project's actual tools
instead of adapter defaults.

## Where to Look

- **Root config files** — `*.json`, `*.toml`, `*.yaml`, `*.config.*`, `.*rc*`
- **package.json** — `devDependencies`, `dependencies`, and `scripts` sections
- **pyproject.toml** — `[tool.*]` sections, `[project.scripts]`
- **Git hook directories** — `.husky/`, `.githooks/`, `.git/hooks/`, `.simple-git-hooks.*`
- **Lock files** — `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, `poetry.lock`, `uv.lock`

## What to Detect

Scan for the following categories. Use your judgment to identify tools — no hardcoded mapping.
Only include categories where a tool was actually found. Missing categories → phases fall back to adapter defaults.

| Category | Config Keys | Examples |
|----------|------------|---------|
| Linter | `linter`, `linterCmd` | eslint, biome, ruff, pylint, golangci-lint |
| Formatter | `formatter`, `formatCmd` | prettier, biome, black, ruff format, gofmt |
| Test framework | `testFramework`, `testCmd` | vitest, jest, pytest, go test |
| Type checker | `typeChecker`, `typeCheckCmd` | typescript (tsc), mypy, pyright |
| Git hook manager | `gitHookManager` | husky, simple-git-hooks, pre-commit, lefthook |
| Package manager | `packageManager` | npm, pnpm, yarn, bun, pip, poetry, uv |
| Architecture validator | `architectureValidator` | dependency-cruiser, eslint-plugin-boundaries, deptry |
| Commit enforcement | `commitEnforcement` | commitlint, commitizen, conventional-changelog |
| Secret scanning | `secretScanning` | secretlint, gitleaks, trufflehog |
| Styling approach | `stylingApproach`, `uiLibrary` | tailwind, css-modules, css-in-js, raw-css; shadcn, radix-ui, material-ui |
| Browser testing | `browserVerification` | playwright, cypress (detect e2e config, devDependency, or dev server scripts) |

### Detection Hints

- **Commands**: Always populate `*Cmd` fields using the project's task runner (e.g., `npm run typecheck`, `pnpm lint`, `uv run ruff check src/`). These should be copy-paste-ready commands that work from the correct working directory.
- **Task runner rule (all adapters):** Quality gate commands (`*Cmd` fields) must invoke tools through the project's task runner with tools installed as project dependencies. Never use auto-install mechanisms (`npx`, `pnpm dlx`, `bunx`) or rely on global installations.
  - **JS/TS:** Use `{pm} run {script}`. If no matching `package.json` script exists for a detected tool, create one using the adapter's standard script names, and install the tool as a devDependency if missing.
  - **Python:** Use `uv run {tool}` (tools must be in dev dependencies via `uv add --dev`).
  - **.NET:** Use `dotnet {cmd}` (tools are project references or global tools).
  - If a `*Cmd` field would contain `npx`, `pnpm dlx`, or `bunx`, that's wrong — fix it.
- **Biome**: A single tool can fill multiple categories (linter + formatter).
- **Lock files**: The presence of a lock file definitively identifies the package manager.
- **Monorepos / multi-scope**: If tools live in a subdirectory (e.g., `frontend/`), set the `cwd` field in `verifyConfig` commands accordingly.
- **Styling**: Look for `tailwind.config.*`, `postcss.config.*`, `styled-components`/`@emotion` in deps, `*.module.css` files, or a dominant CSS pattern. For UI libraries, check `package.json` deps for `@radix-ui`, `@shadcn/ui`, `@mui/material`, `antd`, etc. Store in `config.stylingApproach` and `config.uiLibrary`.

### LSP Plugin Detection & Enablement

After tool detection, check whether the user has LSP plugins enabled for the project's language(s).
LSP plugins are Claude Code environment capabilities, not project tools — they live outside the repo.

#### Detection

**How to detect:** Attempt `LSP({ operation: "hover", filePath: "<any source file>", line: 1, character: 1 })` on an existing source file. If it returns a result (even empty), the language server is active. If it errors with "no server configured", the plugin is not enabled.

- **Brownfield:** Probe using an existing source file per language. Success → record plugin name. Failure → enable it (see below).
- **Greenfield:** No source files yet — skip the probe. Store the adapter's recommended plugin name from its `## LSP Plugin` section. Enable it (see below).
- **Polyglot:** Probe each language independently. Store all detected plugins.

Store results in `config.lspPlugins` (string array). Empty `[]` when none detected.

#### Enablement

If an LSP plugin is not already active, **enable it now** — don't just recommend it. LSP is critical for agents to navigate code precisely; skipping it degrades every downstream phase.

**Official plugin qualified names:**

| Adapter Plugin Name | Qualified Name |
|---|---|
| `typescript-lsp` | `typescript-lsp@claude-plugins-official` |
| `pyright-lsp` | `pyright-lsp@claude-plugins-official` |
| `rust-analyzer-lsp` | `rust-analyzer-lsp@claude-plugins-official` |
| `csharp-lsp` | `csharp-lsp@claude-plugins-official` |

**How to enable:** Add the plugin to `enabledPlugins` in a `settings.json` file:

```json
{
  "enabledPlugins": {
    "typescript-lsp@claude-plugins-official": true
  }
}
```

#### Where to Enable (Settings Scope)

The settings file to use depends on the project mode and type:

| Mode | Project Type | Settings File | Rationale |
|---|---|---|---|
| **Greenfield** | Any | `.claude/settings.local.json` | New project — keep LSP scoped to this project. Use `.local` so it's gitignored (LSP depends on local tooling). |
| **Brownfield** | Personal | `.claude/settings.local.json` | Same as greenfield — scoped, gitignored. |
| **Brownfield** | Work | Ask the user | Work repos may share LSP needs across projects. Ask: "Enable LSP in **project settings** (`.claude/settings.local.json`, this project only) or **global settings** (`~/.claude/settings.json`, all projects)?" Default suggestion: global for work projects where the same language is used across repos. |

**Important:** Always use `.claude/settings.local.json` (not `.claude/settings.json`) for project-scoped LSP — it's gitignored, so it won't pollute the repo or conflict with teammates' setups. The committed `.claude/settings.json` should only contain LSP plugins if the team explicitly wants to standardize them.

**After enabling:** If modifying project settings, the plugin activates on next tool call — no restart needed. If modifying global settings, the same applies. Verify by re-running the LSP probe on a source file (brownfield) or note in config that it was enabled and will be verified once source files exist (greenfield).

## Output Format

Present findings to the user for confirmation:

```
Detected tools:
  Linter:       biome (biome.json)
  Formatter:    biome (biome.json)
  Tests:        vitest (vitest.config.ts)
  Types:        typescript (tsconfig.json)
  Git hooks:    husky (.husky/)
  Packages:     pnpm (pnpm-lock.yaml)
  Commits:      commitlint (commitlint.config.mjs)
  LSP:          typescript-lsp (detected)
```

Ask: **"Are these correct? Any tools I missed or got wrong?"**

After user confirmation, write the detected tools into `config.detectedTools`.

## detectedTools Schema

```json
{
  "detectedTools": {
    "linter": "biome",
    "linterCmd": "biome lint ./apps",
    "formatter": "biome",
    "formatCmd": "biome check --write ./apps",
    "testFramework": "vitest",
    "testCmd": "pnpm test",
    "typeChecker": "typescript",
    "typeCheckCmd": "pnpm typecheck",
    "gitHookManager": "husky",
    "packageManager": "pnpm",
    "architectureValidator": "dependency-cruiser",
    "commitEnforcement": "commitlint",
    "secretScanning": "secretlint"
  },
  "lspPlugins": ["typescript-lsp"]
}
```

Only include `detectedTools` keys where a tool was found. Empty/missing keys mean "use adapter default".

`lspPlugins` is a string array of detected/recommended LSP plugin names. Empty array `[]` if none detected. Present for both `"new"` and `"convert"` modes.

## testEnforcement (Business+ tiers)

Populates test file presence checking (Stop hook) and coverage ratchet (verify command). Skip entirely for Personal tier.

### Detection

1. **Convention** — check if existing tests live next to source files (`colocated`) or in a separate `tests/` directory (`separated`). Default from adapter if no tests exist yet.
2. **Coverage tooling** — check if a coverage package is installed (e.g., `@vitest/coverage-v8`, `pytest-cov`, `coverlet.collector`). If missing, add it to the install list.
3. **Exclusions** — start with the adapter defaults, then add any project-specific patterns (e.g., generated files, proto stubs).

### Schema

```json
{
  "testEnforcement": {
    "convention": "colocated",
    "testFilePattern": "{name}.test.{ext}",
    "testDir": null,
    "exclusions": ["*.d.ts", "types.ts", "types/**", "index.ts", "__init__.py", "*.config.*", "*.module.css"],
    "coverageCmd": "{pm} run test:coverage",
    "coverageOutputPath": "coverage/coverage-summary.json",
    "coverageTolerance": 5
  }
}
```

| Field | Description |
|-------|-------------|
| `convention` | `"colocated"` (test beside source) or `"separated"` (tests in dedicated dir) |
| `testFilePattern` | How to derive test filename from source: `{name}.test.{ext}`, `test_{name}.{ext}`, `{name}Tests.{ext}` |
| `testDir` | For `"separated"` convention: path to test directory relative to repo root (e.g., `"tests/"`) |
| `exclusions` | Glob patterns for source files that do not require tests |
| `coverageCmd` | Command to generate JSON coverage report |
| `coverageOutputPath` | Where the JSON coverage report is written |
| `coverageTolerance` | Max allowed coverage drop in percentage points (Business: `5`, Enterprise: `2`) |

Present findings alongside `detectedTools` for user confirmation. After confirmation, write into `config.testEnforcement`.

## verifyConfig (required)

After tool detection, build a `verifyConfig` that the orchestrator scripts use verbatim.
This is the **only** source of verify commands and worktree dependency setup — scripts do not
auto-detect anything. You must analyze the project and populate this correctly.

### How to Build

1. **Read project config files** — `package.json` scripts, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Makefile`, etc.
1b. **Verify dev dependencies & task runner scripts** — For each tool the project uses, confirm:
   (a) The tool package is installed as a dev dependency (not relying on npx/dlx auto-install)
   (b) A named script/target exists in the project's task runner config (e.g., `package.json` scripts for JS/TS)
   If either is missing, install the dependency and/or create the script before proceeding.
2. **Determine verify commands** — typecheck, lint, test, build check — whatever the project uses. Commands must go through the project's task runner (see Detection Hints → Task runner rule).
3. **Determine working directories** — where each command runs relative to the repo root
4. **Map to agent scopes** — which agent scope is responsible if a command fails
5. **Find dependency directories** — dirs that need symlinking into worktrees (`node_modules`, `.venv`, etc.)

### Schema

```json
{
  "verifyConfig": {
    "commands": [
      { "name": "typecheck", "cmd": "pnpm typecheck", "cwd": "frontend", "scope": "frontend" },
      { "name": "lint", "cmd": "pnpm lint", "cwd": "frontend", "scope": "frontend" },
      { "name": "test", "cmd": "pnpm test:all", "cwd": "frontend", "scope": "frontend" },
      { "name": "cargo-check", "cmd": "cargo check", "cwd": "backend", "scope": "backend" }
    ],
    "depDirs": ["frontend/node_modules"]
  }
}
```

| Field | Description |
|-------|-------------|
| `commands[].name` | Human-readable label for the check |
| `commands[].cmd` | Exact shell command to run (copy-paste-ready) |
| `commands[].cwd` | Working directory relative to repo root (`null` for root) |
| `commands[].scope` | Agent scope name for failure routing (`null` for general) |
| `depDirs` | Directories to symlink from main repo into worktrees |

**Forbidden patterns:** `npx {tool}`, `pnpm dlx {tool}`, `bunx {tool}` are never valid in `verifyConfig.commands[].cmd`. These auto-install mechanisms don't guarantee consistent versions and fail in environments without network access (like worktrees with symlinked node_modules). Use task runner commands instead (e.g., `npm run typecheck`, `uv run mypy src/`, `dotnet test`).

### depDirs Guidance

- **JS/TS**: `node_modules` at each package root (e.g., `frontend/node_modules`)
- **Python**: `.venv` or `venv` at project root
- **Rust**: Do NOT symlink `target/` — cargo manages its own build cache per worktree
- **Go**: No deps to symlink — module cache is global
- Only include dirs that exist and contain installed dependencies

### Validation

After populating `verifyConfig`, validate before proceeding:

1. **Working directories exist** — for each command with a non-null `cwd`, verify the directory exists relative to the repo root
2. **Commands are non-empty** — every `cmd` field must be a non-empty string
3. **depDirs exist** — each entry in `depDirs` must be an existing directory in the repo
4. **Scopes match manifest** — any non-null `scope` value must correspond to a scope in the delegation manifest
5. **Dry-run commands** — run each command and verify it exits 0. If a command fails, investigate and fix `verifyConfig` before proceeding. Common issues:
   - Dependencies not installed → run install first, but the command itself should be correct
   - Wrong working directory → fix `cwd`
   - Script name doesn't exist → check `package.json`/`pyproject.toml` scripts

Present the validation results to the user before moving to Phase 1.

## browserVerification (Business+ tier, UI projects, optional)

Populates browser-based verification for UI projects. Skip for backend-only projects, Personal tier,
or projects without a dev server.

### Detection

1. **E2E framework** — check for `playwright.config.*`, `cypress.config.*`, `@playwright/test` or `cypress` in devDependencies
2. **Dev server** — check `package.json` scripts for `dev`, `start`, `serve`; check framework config for port
3. **UI routes** — check for `app/` or `pages/` directory (Next.js), `src/routes/` (SvelteKit), etc.

For greenfield UI projects at Business+ tier, propose enabling with adapter defaults.
For brownfield, detect existing E2E setup and propose integration.

### Schema

```json
{
  "browserVerification": {
    "enabled": true,
    "devServerCmd": "pnpm dev",
    "devServerCwd": null,
    "devServerUrl": "http://localhost:3000",
    "devServerReadyPattern": "Ready in",
    "devServerReadyTimeout": 30,
    "triggerPaths": ["src/**/*.tsx", "src/**/*.css", "app/**/*.tsx"],
    "smokeRoutes": ["/"],
    "e2eDir": "e2e"
  }
}
```

| Field | Description |
|-------|-------------|
| `enabled` | Master switch — set to true to enable browser verification workflow step |
| `devServerCmd` | Command to start the dev server (empty = assume already running) |
| `devServerCwd` | Working directory for devServerCmd relative to repo root (null = root) |
| `devServerUrl` | Base URL to test against |
| `devServerReadyPattern` | Stdout pattern indicating server is ready |
| `devServerReadyTimeout` | Seconds to wait for ready pattern before failing |
| `triggerPaths` | Glob patterns of files that should trigger browser verification |
| `smokeRoutes` | Routes to always check regardless of diff |
| `e2eDir` | Directory for generated E2E test files |

Present alongside other detected tools for user confirmation. After confirmation, write into `config.browserVerification`.

## In-Repo Phase Selection (Convert Mode Only)

After tool detection and tier selection, ask the user which phases should write to the repo.
This controls whether project improvements are applied or skipped.

Present as a checklist:

```
Which improvements should be applied to the repo?
(Uncheck all for zero repo footprint — useful for work repos)

[x] Directory structure analysis (Phase 2)
[x] Linting & enforcement config (Phase 3)
[x] CLAUDE.md orchestrator instructions (Phase 5)
[x] Git hooks (Phase 6)
```

Store the selected phase numbers as `"inRepoPhases": [2, 3, 5, 6]` in config.json.
An empty array means no phases write to the repo.

**Note:** Phases 0, 1, 4, 7, 8 always run regardless — they write to the shadow dir only.
For `mode === "new"`, always set `"inRepoPhases": [2, 3, 5, 6]` without prompting.
