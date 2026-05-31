# Generic Adapter

> **Brownfield Detection Overrides**: When `config.mode === "convert"` and `config.detectedTools`
> has a value for a given tool category, use the detected tool instead of the default specified below.
> The defaults below apply to greenfield (`config.mode === "new"`) projects or as fallbacks when
> a category is absent from `detectedTools`.

Minimal fallback for frameworks without a specific adapter. Provides constitution, agents, CLAUDE.md,
and basic hooks — but no language-specific enforcement tooling.

## Scaffolders

No framework scaffolder. Create the project directory manually:
```bash
mkdir {name} && cd {name} && git init
```

## Package Manager

Detect from project files. If none found, skip package management steps.

## Directory Conventions

```
src/
  features/
    {feature-name}/
  shared/
    lib/
    types/
```

Barrel export convention: depends on language. If unknown, skip barrel exports.

## Linter

Skip — no language-specific linter configured. Recommend the user install one manually.

## Formatter

Skip — recommend the user install one.

## Boundary Enforcement

Skip — no automated boundary enforcement. Architecture rules documented in CONSTITUTION.md and CLAUDE.md only.

## Architecture Validator

Skip.

## Type Checker

Skip.

## Test Framework

Skip — recommend the user choose one.

## Commit Message Enforcement (Business+ tier)

Language-agnostic: git hook with regex check for conventional commit format:
```bash
#!/bin/sh
commit_msg=$(cat "$1")
if ! echo "$commit_msg" | grep -qE '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(.+\))?!?: .{1,}$'; then
  echo "ERROR: Commit message must follow Conventional Commits format"
  exit 1
fi
```

## Git Hook Manager

Manual `.git/hooks/` scripts — no framework-specific hook manager.

## Secret Scanning

**gitleaks** (language-agnostic binary): `gitleaks protect --staged`

## LSP Plugin

No default — depends on detected language. Map by file extension:

| Extensions | Plugin | Prerequisite |
|-----------|--------|-------------|
| `.ts`, `.tsx`, `.js`, `.jsx` | `typescript-lsp` | `typescript` in project |
| `.py` | `pyright-lsp` | `pyright` installed |
| `.cs` | `csharp-lsp` | OmniSharp |
| `.rs` | `rust-analyzer-lsp` | `rust-analyzer` via rustup |
| `.go` | `gopls-lsp` | `gopls` installed |
| `.kt`, `.kts` | `kotlin-lsp` | Kotlin language server |
| `.java` | `jdtls-lsp` | Eclipse JDT.LS (~8s JVM warmup) |

If no source files match known extensions, omit LSP from config.

## AST Parser for STRUCTURE.md

**Directory tree + file listing only** — no AST parsing. The generate-structure script produces:
- Directory tree
- File listing with sizes
- Basic stats (file count, directory count)

## Script Runner

Use a `Makefile` or shell scripts in `scripts/`.
