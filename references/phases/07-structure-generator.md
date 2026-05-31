# Phase 7: STRUCTURE.md Generator

Create an auto-generated codebase map that gives agents context without reading every file.

## Output Location

STRUCTURE.md output depends on mode:
- **Greenfield (`mode === "new"`)**: Write to project root `STRUCTURE.md` (committed to repo)
- **Brownfield (`mode === "convert"`)**: Write to `{shadow}/docs/STRUCTURE.md` (external only)

## Both Flows

### 1. Create Generator Script

**Greenfield**: Write `scripts/generate-structure.{ext}` to the repo based on the adapter:
- JavaScript/TypeScript: `scripts/generate-structure.ts` using TypeScript Compiler API
- Python: `scripts/generate_structure.py` using `ast` module
- .NET: `scripts/generate-structure.sh` using regex-based parsing
- Generic: `scripts/generate-structure.sh` using directory tree only

**Brownfield**: The plugin's built-in generator handles STRUCTURE.md regen via the SessionStart hook.
No generator script is written to the repo. The plugin's `scripts/generate-structure.js` runs
automatically on session start if the STRUCTURE.md is missing or >24h stale.

Use the structure generator template from `references/templates/structure-generator.md`.

### 2. Core Algorithm (all adapters)

The script must implement these steps:

1. **Discover** all source files (exclude tests, node_modules, __pycache__, etc.)
2. **Parse** each file using the adapter's AST parser
3. **Extract exports** — functions, types, interfaces, classes, components, re-exports
4. **Extract imports** — resolve paths (including aliases like `@/`)
5. **Build dependency graph** — file→file edges from imports
6. **Run PageRank** — rank files by structural importance (most-imported = most important)
7. **Format output** into sections with token budget

### 3. Output Sections (with budget allocation)

| Section | Budget | Content |
|---------|--------|---------|
| Directory tree | 15% | Visual tree at depth 3 |
| Feature barrel exports | 25% | Public API of each feature |
| API routes/endpoints | 15% | Route handlers with HTTP methods |
| Key exports by PageRank | 35% | Most important symbols, trimmed first if over budget |
| Quick stats | 10% | File count, feature count, route count |

**Default token budget: 2000** (estimated via `words × 1.3`)

### 4. Budget Strategy

- Over budget → trim lowest-ranked symbols from key exports section
- Still over → reduce directory tree depth to 2
- The budget is non-negotiable — the whole point is context minimization

### 5. Run Generator

Execute the script to create the initial `STRUCTURE.md`:
```bash
{adapter.generateStructureCommand}
```

### 6. Add Script Command

Add a script runner command per adapter:
- JS: add `"generate:structure"` to package.json scripts
- Python: add to pyproject.toml scripts or Makefile
- Generic: document in README

### 7. Wire Pre-commit Hook (greenfield only)

For greenfield projects, the Phase 6 pre-commit hook should already include the generate-structure
command and `git add STRUCTURE.md`. Verify it's wired correctly.

For brownfield, STRUCTURE.md lives in the shadow dir — no pre-commit hook needed. The SessionStart
hook handles regen automatically.

### 8. Commit (greenfield only)

```bash
git add scripts/generate-structure.* STRUCTURE.md
git commit -m "build: add STRUCTURE.md generator with PageRank ranking"
```

For brownfield: no commit — STRUCTURE.md is in shadow dir, generator is in the plugin.

## Adapter-Specific Parsing Notes

### JavaScript/TypeScript
- Use `ts.createSourceFile(path, content, target)` — zero new deps (TypeScript already installed)
- Walk `sourceFile.statements` to find exports/imports
- Resolve `@/` alias to `src/` directory
- Detect React components: TSX files with PascalCase exports
- Handle re-exports: `export { x } from './y'` and `export * from './y'`

### Python
- Use `ast.parse(source)` — stdlib, zero deps
- Walk `ast.Module.body` for `FunctionDef`, `ClassDef`, `Assign`, `ImportFrom`
- Check `__all__` in `__init__.py` for public API
- Handle relative imports: `from .models import User`
- Detect FastAPI/Flask routes via decorator patterns (`@app.get`, `@router.post`)

### .NET
- Regex-based: scan for `public class`, `public interface`, `public record`, `public enum`
- Parse `using` statements for dependency graph
- Less precise but avoids Roslyn dependency

### Generic
- Directory tree + file listing only
- No AST parsing, no PageRank
- Still useful for agent orientation

## Checkpoint

Write `{shadow}/phase-07.md`:
```
Phase 7 complete.
- Generator script: {scripts/generate-structure.{ext} (greenfield) | plugin built-in (brownfield)}
- STRUCTURE.md location: {project root (greenfield) | {shadow}/docs/STRUCTURE.md (brownfield)}
- STRUCTURE.md: generated ({N} estimated tokens)
- Sections: {list sections included}
- Pre-commit wiring: {yes (greenfield) | N/A — SessionStart auto-regen (brownfield)}
- Parser: {TypeScript API | Python ast | regex | directory-only}
```
