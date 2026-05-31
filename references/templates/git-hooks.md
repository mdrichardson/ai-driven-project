# Git Hooks Templates

Git hook scripts by tier. Adapt commands based on the framework adapter.

## Platform Note

Hook scripts use `#!/usr/bin/env sh` shebangs. On Windows, these require Git Bash (included
with Git for Windows). Modern hook managers (husky v9+, pre-commit framework) handle this
automatically. For manual `.git/hooks/` scripts on Windows, the subagent should use `node -e`
wrappers as an alternative if Git Bash is not available.

---

## Pre-commit Hook

### JavaScript (husky + lint-staged)

`.husky/pre-commit`:
```
npx lint-staged
npx tsx scripts/generate-structure.ts
git add STRUCTURE.md
```

`.lintstagedrc` or in `package.json`:
```json
{
  "*.{ts,tsx,js,jsx}": ["eslint --fix", "prettier --write"],
  "*.{json,css,md}": ["prettier --write"]
}
```

### Python (pre-commit framework)

`.pre-commit-config.yaml`:
```yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.8.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
  - repo: local
    hooks:
      - id: structure-md
        name: Regenerate STRUCTURE.md
        entry: python scripts/generate_structure.py
        language: system
        always_run: true
        pass_filenames: false
        stages: [pre-commit]
      - id: stage-structure-md
        name: Stage STRUCTURE.md
        entry: git add STRUCTURE.md
        language: system
        always_run: true
        pass_filenames: false
        stages: [pre-commit]
```

### Generic

`.git/hooks/pre-commit`:
```bash
#!/usr/bin/env sh
# Run linter on staged files
git diff --cached --name-only --diff-filter=ACM | xargs {lint_command}

# Regenerate STRUCTURE.md
{adapter.generateStructureCommand}
git add STRUCTURE.md
```

---

## Commit-msg Hook (Business+ tier)

### JavaScript (commitlint)

`.husky/commit-msg`:
```
npx commitlint --edit "$1"
```

`commitlint.config.js`:
```javascript
export default { extends: ['@commitlint/config-conventional'] };
```

### Python / Generic

`.git/hooks/commit-msg`:
```bash
#!/usr/bin/env sh
commit_msg=$(cat "$1")
if ! echo "$commit_msg" | grep -qE '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(.+\))?!?: .{1,}$'; then
  echo "ERROR: Commit message must follow Conventional Commits format"
  echo "Example: feat(search): add fuzzy matching"
  exit 1
fi
```

---

## Pre-push Hook (Enterprise tier only)

### JavaScript

`.husky/pre-push`:
```bash
#!/usr/bin/env sh
npx tsc --noEmit || exit 1
npx vitest run || exit 1
```

### Python

`.git/hooks/pre-push`:
```bash
#!/usr/bin/env sh
mypy src/ || exit 1
pytest || exit 1
```

---

## Secret Scanning (all tiers)

### JavaScript (secretlint)

Add to lint-staged:
```json
{
  "*": ["secretlint"]
}
```

Install: `npm i -D secretlint @secretlint/secretlint-rule-preset-recommend`

### Python / Generic (gitleaks)

Add to `.pre-commit-config.yaml`:
```yaml
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.21.0
    hooks:
      - id: gitleaks
```

Or as standalone pre-commit addition:
```bash
# Append to pre-commit hook
gitleaks protect --staged --no-banner || exit 1
```
