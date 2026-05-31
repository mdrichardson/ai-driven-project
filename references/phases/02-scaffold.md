# Phase 2: Scaffold Structure

Create the project's directory structure and foundation types. Scaffold structure, not code —
empty barrel exports, no placeholder implementations.

## Greenfield

### 1. Run Framework Scaffolder

Use the adapter's scaffolder command. Pass opinionated flags for strict defaults.

If the scaffolder creates its own CLAUDE.md, AGENTS.md, or similar AI config files, remove them —
we'll create our own in later phases.

### 2. Create Feature-Based Directory Structure

Based on the constitution's project scope, infer 2-3 initial features. If unclear, ask the user:
"Based on the constitution, I'd suggest these initial features: {list}. Sound right, or would you change them?"

Create directories per the adapter's conventions:
```
{src}/features/{feature-name}/   # One dir per feature
{src}/shared/components/          # Reusable UI (frontend frameworks)
{src}/shared/lib/                 # Utilities
{src}/shared/types/               # Foundation types
{src}/shared/test-utils/          # Test helpers
```

### 3. Create Barrel Exports

Per adapter convention:
- JavaScript/TypeScript: empty `index.ts` in each feature dir and shared dir
- Python: `__init__.py` with empty `__all__` in each feature dir
- .NET: N/A (namespaces)
- Generic: skip

### 4. Create Foundation Types

Based on the constitution's domain model, create shared type definitions in `{src}/shared/types/`:
- Identify 2-4 core entities that multiple features will share
- Write type/interface definitions (the "contract" between features)
- These are minimal — just the shape, not full implementation

Ask the user: "I'd suggest these foundation types based on the constitution: {list}. Should I create them?"

### 4.5. Create Design Infrastructure (UI projects, Business+ tier)

Skip this step if `config.stylingApproach` is `"none"` or absent, or if professionalism tier is Personal.

**Scaffold `{shadow}/docs/DESIGN.md`** containing:
- Visual direction summary (from `config.designTokens.style` — mood, color temperature, contrast)
- Token definitions table (colors, spacing, typography, border radius — from `config.designTokens`)
- Component patterns (composition rules: shared vs feature-scoped, compound component conventions)
- Accessibility standards (from `config.accessibilityTarget` — e.g., "WCAG 2.1 AA")

**Scaffold design tokens file** in the repo based on `config.stylingApproach`:

| Approach | Token File | Format |
|----------|-----------|--------|
| `tailwind` (v4) | `globals.css` `@theme` block | CSS `@theme` with semantic tokens from `config.designTokens` |
| `tailwind` (v3) | `tailwind.config.ts` `theme.extend` | JS object with token values |
| `css-modules` / `raw-css` | `{src}/shared/styles/tokens.css` | CSS custom properties (`--color-primary: #hex`) |
| `css-in-js` | `{src}/shared/styles/theme.ts` | Typed const object with token values |

Map `config.designTokens` values into the appropriate format. If `config.designTokens` is empty (user skipped visual walkthrough), scaffold the file with sensible defaults and TODO comments.

Record the design tokens file path in the Phase 2 checkpoint — Phase 4 needs it for `{design_tokens_location}`.

### 5. Fix .gitignore

Framework scaffolders often glob-ignore all `.env*`. Fix so `.env.example` is tracked:
```
# Environment
.env
.env.local
.env.production
!.env.example
```

Note: `.ai-driven-project/` gitignore is no longer needed — all AI state lives in the shadow dir.
Add `.aidp-*` to `.gitignore` — enforcement marker files (`.aidp-reviewed`, `.aidp-verified`) are runtime artifacts.

### 6. Create .env.example

Document required environment variables based on the constitution's integrations:
```
# Required API keys
API_KEY=your-api-key-here
```

### 7. Create .worktreeinclude (semi-auto and full-auto only)

Skip this step if `config.automation` is `"manual"` — manual tier does not use worktrees.

Claude Code reads `.worktreeinclude` from the project root when creating worktrees and copies
matching gitignored files into each new worktree. The file itself is committed to git — it
contains no secrets, just a listing of which gitignored files agents need at runtime.

Create `.worktreeinclude` in the project root:

**Base entries (all adapters):**
```
.env
.env.local
```

**Framework-specific additions** (append based on adapter/framework):

| Framework | Additional entries | Reason |
|-----------|-------------------|--------|
| Next.js | `.env.development.local` | Next.js loads `.env.development.local` in dev mode |
| Vite | `.env.development.local` | Vite loads `.env.*.local` variants |
| ASP.NET | `appsettings.Development.json` | .NET uses gitignored appsettings overlays |

Scan the existing `.gitignore` for additional config file patterns (`config/*.local.*`,
`*.local.json`, etc.) and include any that exist on disk.

Ask the user: "These gitignored files will be copied into worktrees so agents can run tests and
dev servers. Anything to add or remove?"

### 8. Commit

```bash
git add CONSTITUTION.md .gitignore .env.example {src_dir}/ # Add specific files/dirs, not -A
# If semi-auto or full-auto: also add .worktreeinclude
git commit -m "feat: scaffold project structure with feature-based architecture"
```

## Brownfield

### 1. Analyze Existing Structure

Read the directory tree and identify:
- Is it already feature-based? → acknowledge, skip restructuring
- Is it layer-based (components/, hooks/, services/ at top level)? → propose migration
- Mixed? → identify what needs to move

### 2. Propose Migration (if needed)

If layer-based, show a migration mapping:
```
Current                    → Proposed
src/components/Search.tsx  → src/features/search/components/Search.tsx
src/hooks/useSearch.ts     → src/features/search/hooks/useSearch.ts
src/services/api.ts        → src/features/search/services/api.ts
```

Ask user: "This is the proposed restructuring. Approve, modify, or skip?"

**Important:** Do NOT move files automatically. Present the plan and let the user decide.
If approved, move files and update all import paths.

### 3. Create Missing Directories

Add any missing shared directories and barrel exports.

### 4. Foundation Types

Check for existing shared types. If found, document them. If not, propose foundation types
based on the existing codebase and constitution.

### 5. Create .worktreeinclude (semi-auto and full-auto only)

Skip if `config.automation` is `"manual"`.

Scan the project for existing gitignored config files:
- Glob for `.env*` files that exist on disk
- Check for `config/*.local.*`, `*.local.json`, `appsettings.*.json`
- Check existing documentation for referenced config files

Propose `.worktreeinclude` contents based on what exists. Ask user to confirm.
Write `.worktreeinclude` to the project root.

### 6. Commit

```bash
git add {src_dir}/ .gitignore  # Add specific changed dirs, not -A
# If semi-auto or full-auto: also add .worktreeinclude
git commit -m "refactor: add feature-based directory structure"
```

## Checkpoint

Write `{shadow}/phase-02.md`:
```
Phase 2 complete.
- Features created: {list feature dirs}
- Foundation types: {list type names and their file paths}
- Structure: {feature-based | migrated from layer-based | existing preserved}
- Framework scaffolder: {command used, or "N/A for brownfield"}
- Design infrastructure: {DESIGN.md path, tokens file path, or "N/A — non-UI or Personal tier"}
- Worktree include: {.worktreeinclude created with N entries | skipped — manual tier}
```
