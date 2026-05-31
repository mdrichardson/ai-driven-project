# Python Adapter

> **Brownfield Detection Overrides**: When `config.mode === "convert"` and `config.detectedTools`
> has a value for a given tool category, use the detected tool instead of the default specified below.
> The defaults below apply to greenfield (`config.mode === "new"`) projects or as fallbacks when
> a category is absent from `detectedTools`.

## Scaffolders

| Framework | Command |
|-----------|---------|
| FastAPI | `uv init {name} && cd {name} && uv add fastapi uvicorn` |
| Django | `uv init {name} && cd {name} && uv add django && uv run django-admin startproject config .` |
| Flask | `uv init {name} && cd {name} && uv add flask` |
| Plain Python | `uv init {name}` |

Fallback if uv not available: use `pip` with `venv`:

| Framework | Fallback Command |
|-----------|-----------------|
| FastAPI | `python -m venv .venv && .venv/bin/pip install fastapi uvicorn` (or `.venv\Scripts\pip` on Windows) |
| Django | `python -m venv .venv && .venv/bin/pip install django && .venv/bin/django-admin startproject config .` |
| Flask | `python -m venv .venv && .venv/bin/pip install flask` |
| Plain Python | `python -m venv .venv` |

Detection: if `uv --version` fails, fall back to pip. Check `python3` then `python`.

## Package Managers

Detect from files: `uv.lock` → uv, `Pipfile.lock` → pipenv, `poetry.lock` → poetry, `requirements.txt` → pip.
Default: uv (recommended).

## Directory Conventions

```
src/
  {package_name}/
    features/
      {feature_name}/
        services/       # Business logic
        models/         # Pydantic models / data classes
        routes/         # API route handlers
        __init__.py     # Barrel export (public API)
    shared/
      lib/              # Utility functions
      types/            # Shared type definitions (Pydantic models, TypedDicts)
      test_utils/       # Test fixtures, factories
    main.py             # App entrypoint (FastAPI/Flask)
tests/
  features/
    {feature_name}/
      test_*.py
  conftest.py           # Shared fixtures
```

Barrel export convention: `__init__.py` in each feature directory. Re-exports the public API.

## Linter

**ruff** (replaces flake8, isort, pyflakes, and more):

Install: `uv add --dev ruff`

Config (`pyproject.toml`):
```toml
[tool.ruff]
target-version = "py312"
src = ["src"]

[tool.ruff.lint]
select = ["E", "F", "W", "I", "N", "UP", "B", "A", "C4", "SIM", "TCH"]
```

## Boundary Enforcement

**import-linter** for architecture rules:

Install: `uv add --dev import-linter`

Config (`pyproject.toml`):
```toml
[tool.importlinter]
root_packages = ["{package_name}"]

[[tool.importlinter.contracts]]
name = "Shared cannot import features"
type = "forbidden"
source_modules = ["{package_name}.shared"]
forbidden_modules = ["{package_name}.features"]

[[tool.importlinter.contracts]]
name = "Features use barrel exports"
type = "layers"
layers = [
    "{package_name}.features.*.routes",
    "{package_name}.features.*.services",
    "{package_name}.features.*.models",
]
```

Validate command: `uv run lint-imports`

## Formatter

**ruff format** (replaces black):

Format command: `uv run ruff format src/`

## Architecture Validator (Business+ tier)

**import-linter** (same tool as boundary enforcement, with stricter contracts):

Additional contracts:
```toml
[[tool.importlinter.contracts]]
name = "No circular imports"
type = "independence"
modules = ["{package_name}.features.*"]
```

## Type Checker

**mypy** with strict mode:

Install: `uv add --dev mypy`

Config (`pyproject.toml`):
```toml
[tool.mypy]
strict = true
python_version = "3.12"
warn_return_any = true
warn_unused_configs = true
```

Check command: `uv run mypy src/`

Alternative: **pyright** (faster, better for VS Code integration).

## Test Framework

**pytest**:

Install: `uv add --dev pytest pytest-asyncio pytest-cov`

Config (`pyproject.toml`):
```toml
[tool.pytest.ini_options]
testpaths = ["tests"]
asyncio_mode = "auto"
```

Run command: `uv run pytest`

### Test Enforcement (Business+ tier)

Coverage package: already included (`pytest-cov` in install above).

`testEnforcement` defaults for this adapter:

```json
{
  "convention": "separated",
  "testFilePattern": "test_{name}.{ext}",
  "testDir": "tests/",
  "exclusions": ["__init__.py", "types.py", "types/**", "conftest.py", "*.pyi"],
  "coverageCmd": "uv run pytest --cov=src --cov-report=json",
  "coverageOutputPath": "coverage.json",
  "coverageTolerance": 5
}
```

Test file mapping: `src/myapp/features/auth/services.py` → `tests/features/auth/test_services.py`

Note: the `src/` prefix and package directory are stripped when mapping to the test path. The mapping resolves `src/{package}/X/Y.py` → `tests/X/test_Y.py`.

## Browser Verification (Business+ tier, UI projects, optional)

**Playwright for Python** for browser-based E2E verification:

Install: `uv add --dev pytest-playwright && playwright install chromium`

### browserVerification Defaults

| Framework | devServerCmd | devServerUrl | devServerReadyPattern |
|-----------|-------------|-------------|----------------------|
| FastAPI | `uv run uvicorn {package}.main:app --reload` | `http://localhost:8000` | `Uvicorn running` |
| Django | `uv run python manage.py runserver` | `http://localhost:8000` | `Starting development server` |
| Flask | `uv run flask run` | `http://localhost:5000` | `Running on` |

Default `triggerPaths`: `["src/**/*.html", "src/**/templates/**", "static/**/*"]`
Default `smokeRoutes`: `["/"]`
Default `e2eDir`: `"tests/e2e"`

Standard verify command for Python E2E:

| Name | Command | Required dev dep |
|------|---------|-----------------|
| e2e | `uv run pytest tests/e2e/` | `pytest-playwright` |

## Commit Message Enforcement (Business+ tier)

**commitizen**:

Install: `uv add --dev commitizen`

Config (`pyproject.toml`):
```toml
[tool.commitizen]
name = "cz_conventional_commits"
version_provider = "pep621"
```

Or use a language-agnostic pre-commit hook with a regex check.

## Git Hook Manager

**pre-commit** framework:

Install: `uv add --dev pre-commit && uv run pre-commit install`

Config (`.pre-commit-config.yaml`):
```yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.8.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
  - repo: https://github.com/pre-commit/mirrors-mypy
    rev: v1.13.0
    hooks:
      - id: mypy
        additional_dependencies: []
```

## Secret Scanning

**gitleaks** (language-agnostic):

Install as pre-commit hook:
```yaml
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.21.0
    hooks:
      - id: gitleaks
```

Or standalone: `brew install gitleaks` / download binary.

## LSP Plugin

**pyright-lsp** — covers `.py` files. Requires `pyright` language server (`npm i -g pyright` or bundled via Pylance). Provides goToDefinition, findReferences, hover, documentSymbol, workspaceSymbol, call hierarchy.

## AST Parser for STRUCTURE.md

**Python `ast` module** (stdlib, zero dependencies):

Key functions:
- `ast.parse(source)` — parse file to AST
- Walk `ast.Module.body` for `ast.FunctionDef`, `ast.ClassDef`, `ast.Assign`, `ast.ImportFrom`
- Check for `__all__` in `__init__.py` to determine public API

## Script Runner

**Dependency rule:** Every tool referenced in verifyConfig must be in `[dependency-groups] dev` (or `[tool.uv] dev-dependencies`). Run `uv sync` to verify all dev dependencies are installed before creating verifyConfig. All verify commands must use `uv run {tool}` — never invoke tools directly without `uv run`.

Add to `pyproject.toml` scripts or Makefile:
```toml
[project.scripts]
generate-structure = "{package_name}.scripts.generate_structure:main"

# Or as tool.scripts with uv
[tool.uv.scripts]
lint = "ruff check src/"
format = "ruff format src/"
type-check = "mypy src/"
validate-arch = "lint-imports"
generate-structure = "python scripts/generate_structure.py"
test = "pytest"
```

Standard verify commands for Python verifyConfig:

| Name | Command | Required dev dep |
|------|---------|-----------------|
| lint | `uv run ruff check src/` | `ruff` |
| typecheck | `uv run mypy src/` | `mypy` |
| test | `uv run pytest` | `pytest` |
| validate-arch | `uv run lint-imports` | `import-linter` |
