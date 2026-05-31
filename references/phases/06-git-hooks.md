# Phase 6: Git Hooks

Install git hooks for quality enforcement. These are separate from Claude Code hooks (Phase 3) —
git hooks run for humans and CI, Claude Code hooks run for agents.

Read tiers.md to determine which hooks apply.

## Hook Manager

Use the adapter's git hook manager:
- JavaScript: husky + lint-staged
- Python: pre-commit framework
- .NET: husky (via npm) or manual scripts
- Generic: manual `.git/hooks/` scripts

## Hooks by Tier

### Personal Tier

**Pre-commit:**
- Run linter fix + formatter on staged files (fast — no tests)
- Secret scanning (adapter-specific: secretlint for JS, gitleaks for others)
- Regenerate STRUCTURE.md and stage it

### Business Tier

**Pre-commit:**
- Linter fix + formatter on staged files
- Secret scanning
- Regenerate STRUCTURE.md and stage it

**Commit-msg:**
- Conventional commit format enforcement (commitlint, commitizen, or regex)

### Enterprise Tier

**All Business hooks + :**

**Pre-push:**
- Full test suite must pass before push
- Type checker must pass

## Installation Steps

### 1. Install Hook Manager

Using adapter's hook manager install command.

### 2. Install Pre-commit Hook (all tiers)

Configure staged-file linting:
- JS: `lint-staged` config in package.json or `.lintstagedrc`
- Python: `.pre-commit-config.yaml` with ruff hooks
- Generic: manual script calling linter on staged files

Add secret scanning:
- JS: add secretlint to lint-staged
- Python: add gitleaks to pre-commit config
- Generic: add gitleaks command to pre-commit script

Add STRUCTURE.md regeneration (runs after lint/format, stages the result):
```bash
{adapter.generateStructureCommand}
git add STRUCTURE.md
```

### 3. Install Commit-msg Hook (Business+ tier)

Configure conventional commit enforcement:
- JS: commitlint with `@commitlint/config-conventional`
- Python: commitizen or regex-based hook
- Generic: regex-based shell script

### 4. Install Pre-push Hook (Enterprise tier)

Script that runs full test suite + type checker:
```bash
#!/usr/bin/env sh
{adapter.typeCheckCommand} || exit 1
{adapter.testCommand} || exit 1
```

## Brownfield Additional

1. **Detect existing hook setup:** Check for `.husky/`, `.pre-commit-config.yaml`, `simple-git-hooks` in package.json
2. **Merge, don't replace:** Add new hooks alongside existing ones
3. **Warn on conflicts:** If existing hooks do similar things, ask user which to keep

## Commit

```bash
git add -A
git commit -m "build: add git hooks ({tier} tier quality gates)"
```

## Checkpoint

Write `{shadow}/phase-06.md`:
```
Phase 6 complete.
- Hook manager: {husky|pre-commit|manual}
- Pre-commit: {linter + formatter + secret scanning}
- Commit-msg: {conventional commits or "skipped (Personal tier)"}
- Pre-commit STRUCTURE.md regen: yes
- Pre-push: {test suite or "skipped (non-Enterprise)"}
- Brownfield: {merged with existing | fresh install}
```
