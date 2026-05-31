# Claude Code Hooks Templates

Three tiers of `.claude/settings.json` hooks.

**PreToolUse and PostToolUse(Write|Edit) hooks are externalized scripts** stored in
`.claude/scripts/`. Phase 3 scaffolding copies them from
`${CLAUDE_PLUGIN_ROOT}/references/scaffold-hook-scripts/` into each consumer project, then
registers `settings.json` entries that reference them as `node .claude/scripts/<name>.js`.
This is how the plugin's own hooks work — it avoids the two classes of bug inline `node -e`
commands have on Windows:

1. `/dev/stdin` resolves to literal `C:\dev\stdin` on Windows Node, crashing any hook that
   reads stdin via `fs.readFileSync('/dev/stdin', ...)`. The externalized scripts use
   `fs.readFileSync(0, 'utf8')`, which is portable.
2. Multi-layer shell quoting (MSYS bash → cmd → Node) collapses on embedded JSON/regex/quote
   strings. A real `.js` file eliminates the escape layers entirely.

Stop hooks (type-check, test-changed, test-presence, coverage-ratchet) remain inline
`node -e` because they invoke subprocesses and don't read stdin — the `/dev/stdin` bug
doesn't apply, and the inline shell fragility is tolerable given their simpler body.

The Phase 3 subagent's job:
- Copy the three script files from `${CLAUDE_PLUGIN_ROOT}/references/scaffold-hook-scripts/`
  into `.claude/scripts/` in the consumer project.
- Interpolate placeholders: `__AIDP_TIER__` in `pre-tool-use-write-edit.js`,
  `__AIDP_MAX_LINES__` in `post-tool-use-write-edit.js` (Personal 500, Business 300,
  Enterprise 250).
- Write the `settings.json` tier block below (fixed — no inline-command splicing needed).
- For Stop hooks, substitute adapter-specific commands from the Adapter Command Table.

**CRITICAL — Hook schema:** Each hook entry MUST use `"hooks"` (plural, array of objects), NOT
`"hook"` (singular string). Every object in the array MUST have a `"type"` key. Valid types are
`"command"`, `"prompt"` (single-turn LLM evaluation), and `"agent"` (subagent with tools). These
templates use `"command"` exclusively because all checks are deterministic. Do NOT use
`"intercept"`, `"notification"`, or other invalid type values — they will cause a settings
validation error and the entire file will be skipped.
Wrong: `{"matcher": "Bash", "hook": "node ..."}`.
Wrong: `{"matcher": "Bash", "hooks": [{"type": "intercept", "command": "..."}]}`.
Right: `{"matcher": "Bash", "hooks": [{"type": "command", "command": "node .claude/scripts/pre-tool-use-bash.js"}]}`.

## File Size Enforcement (all tiers)

All tiers include a **language-agnostic PostToolUse hook** that checks file line count after every
Write/Edit. If a source file exceeds the tier's threshold, the hook blocks with a message telling
Claude to split the file into smaller modules.

| Tier | Max Lines | Severity |
|------|-----------|----------|
| Personal | 500 | Block (PostToolUse) |
| Business | 300 | Block (PostToolUse) |
| Enterprise | 250 | Block (PostToolUse) |

The hook only checks source code files (`.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.cs`, `.go`, `.rs`,
`.java`, `.kt`, `.rb`, `.php`, `.swift`, `.vue`, `.svelte`). Config files, lock files, and data
files are excluded to avoid false positives.

## What the externalized scripts do

All three ship in `${CLAUDE_PLUGIN_ROOT}/references/scaffold-hook-scripts/`:

- **`pre-tool-use-bash.js`** — PreToolUse(Bash): destructive-command guard (`rm -rf /`,
  `git push --force`, `git reset --hard`, `git checkout -- .`, `git clean -f`). Applies to all
  tiers. Does NOT duplicate the main-branch git-commit block — the plugin-level
  `enforce-bash-writes.js` hook handles that, with a correct `git merge` exception.
- **`pre-tool-use-write-edit.js`** — PreToolUse(Write|Edit): secret detection (all tiers) +
  protected-files check for `.env*` and `CONSTITUTION.md` (Business/Enterprise only, gated by
  the interpolated `TIER` constant). Does NOT protect `.claude/settings.json` — a self-protected
  settings file is an un-iterable hook.
- **`post-tool-use-write-edit.js`** — PostToolUse(Write|Edit): file-size enforcement against
  the interpolated `MAX_LINES` constant.

---

## Personal Tier

Minimal: block destructive commands + detect secrets + file size enforcement.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-bash.js" }
        ]
      },
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-write-edit.js" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/post-tool-use-write-edit.js" }
        ]
      }
    ]
  }
}
```

Interpolate `pre-tool-use-write-edit.js` with `TIER = 'personal'` (disables protected-files,
keeps secret detection). Interpolate `post-tool-use-write-edit.js` with `MAX_LINES = 500`.

---

## Business Tier

Personal + protected files (via the same script, tier-gated) + type-check + tests on Stop.

**Important:** The Stop commands below are adapter-specific. The Phase 3 subagent must
substitute the correct commands from the Adapter Command Table.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-bash.js" }
        ]
      },
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-write-edit.js" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "SEE NOTE: Use the Auto-format hook from the Adapter Command Table (optional)" },
          { "type": "command", "command": "node .claude/scripts/post-tool-use-write-edit.js" }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "SEE NOTE: Use the Type-check hook from the Adapter Command Table" },
          { "type": "command", "command": "SEE NOTE: Use the Test-changed hook from the Adapter Command Table" },
          { "type": "command", "command": "SEE NOTE: Use the Test-presence hook from the Adapter Command Table (Business = warn only)" }
        ]
      }
    ]
  }
}
```

Interpolate `pre-tool-use-write-edit.js` with `TIER = 'business'` (enables protected-files
check). Interpolate `post-tool-use-write-edit.js` with `MAX_LINES = 300`.

---

## Enterprise Tier

Same structure as Business, with stricter file-size limit (250). The `pre-tool-use-write-edit.js`
script already gates protected-files on `TIER === 'business' || TIER === 'enterprise'`, so
Enterprise uses the same body with `TIER = 'enterprise'` interpolated. Stop hooks: Business's
test-presence becomes a block (not warn) — see the Adapter Command Table.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-bash.js" }
        ]
      },
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "node .claude/scripts/pre-tool-use-write-edit.js" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "SEE NOTE: Use the Auto-format hook from the Adapter Command Table (optional)" },
          { "type": "command", "command": "node .claude/scripts/post-tool-use-write-edit.js" }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "SEE NOTE: Same as Business — use Adapter Command Table" },
          { "type": "command", "command": "SEE NOTE: Same as Business — use Adapter Command Table" },
          { "type": "command", "command": "SEE NOTE: Use the Test-presence hook from the Adapter Command Table (Enterprise = BLOCK with process.exit(1))" }
        ]
      }
    ]
  }
}
```

Interpolate `pre-tool-use-write-edit.js` with `TIER = 'enterprise'`. Interpolate
`post-tool-use-write-edit.js` with `MAX_LINES = 250`.

---

## Adapter Command Table

The Phase 3 subagent replaces the `SEE NOTE` placeholders with the correct command for the
detected adapter. Stop hooks remain inline `node -e` — they don't read stdin and the shell
quoting stays simple.

**IMPORTANT: Do not hardcode absolute paths.** When hooks need a `cwd` or file path, use
`process.cwd()` with relative path resolution (e.g., `require('path').resolve(process.cwd(), 'frontend')`)
so hooks work regardless of where the repo is cloned.

**Stop hooks must use project task runner commands.** Read `config.verifyConfig.commands` to get
the correct type-check and test commands for the project. The adapter examples below show
defaults — substitute with the project's actual commands during Phase 3 scaffolding.

**PostToolUse auto-format hooks are an exception** — they intentionally use raw tool commands
(`prettier --write`, `eslint --fix`, `ruff format`) because they operate on individual files
after each Write/Edit, not project-wide.

#### Auto-format (PostToolUse Write|Edit) — optional

**JavaScript/TypeScript:**
```
node -e "const input=JSON.parse(require('fs').readFileSync(0,'utf8')); const fp=input.tool_input?.file_path||input.tool_input?.path||''; if(/\.(ts|tsx|js|jsx|mjs|cjs|json|css|md)$/.test(fp)){try{require('child_process').execSync('npx prettier --write \"'+fp.replace(/\"/g,'\\\"')+'\"',{stdio:'pipe'});}catch(e){}} if(/\.(ts|tsx)$/.test(fp)){try{require('child_process').execSync('npx eslint --fix \"'+fp.replace(/\"/g,'\\\"')+'\"',{stdio:'pipe'});}catch(e){}}"
```

**Python:**
```
node -e "const input=JSON.parse(require('fs').readFileSync(0,'utf8')); const fp=input.tool_input?.file_path||input.tool_input?.path||''; if(/\.py$/.test(fp)){try{require('child_process').execSync('ruff format \"'+fp.replace(/\"/g,'\\\"')+'\"',{stdio:'pipe'});}catch(e){} try{require('child_process').execSync('ruff check --fix \"'+fp.replace(/\"/g,'\\\"')+'\"',{stdio:'pipe'});}catch(e){}}"
```

**.NET:**
```
node -e "const input=JSON.parse(require('fs').readFileSync(0,'utf8')); const fp=input.tool_input?.file_path||input.tool_input?.path||''; if(/\.cs$/.test(fp)){try{require('child_process').execSync('dotnet format --include \"'+fp.replace(/\"/g,'\\\"')+'\"',{stdio:'pipe'});}catch(e){}}"
```

**Generic:** Omit PostToolUse auto-format hook (no formatter configured).

Note: these use `readFileSync(0,'utf8')`, not `/dev/stdin`, so they work on Windows.

#### Type-check (Stop)

Source the type-check command from `config.verifyConfig.commands` (entry with `name: "typecheck"`)
or `config.detectedTools.typeCheckCmd`. Defaults shown below — substitute with project-specific values.

**JavaScript/TypeScript** (default: `npm run typecheck`):
```
node -e "try{require('child_process').execSync('{typecheck_cmd}',{stdio:'inherit'});}catch(e){process.exit(1);}"
```

**Python** (default: `uv run mypy src/`):
```
node -e "try{require('child_process').execSync('{typecheck_cmd}',{stdio:'inherit'});}catch(e){process.exit(1);}"
```

**.NET** (default: `dotnet build --no-restore`):
```
node -e "try{require('child_process').execSync('dotnet build --no-restore',{stdio:'inherit'});}catch(e){process.exit(1);}"
```

**Generic:** Omit type-check Stop hook.

#### Test-changed (Stop)

Source the test-related command from `config.verifyConfig.commands` (entry with `name: "test"`)
or `config.detectedTools.testCmd`. For JS/TS, the `test:related` script is preferred for
changed-file testing.

**JavaScript/TypeScript** (default: `npm run test:related --`):
```
node -e "const files=require('child_process').execSync('git diff --name-only HEAD',{encoding:'utf8'}).trim().split('\\n').filter(f=>/\\.(ts|tsx)$/.test(f)); if(files.length&&files[0]){try{require('child_process').execSync('{test_related_cmd} '+files.join(' '),{stdio:'inherit'});}catch(e){process.exit(1);}}"
```

**Python** (default: `uv run pytest`):
```
node -e "const files=require('child_process').execSync('git diff --name-only HEAD',{encoding:'utf8'}).trim().split('\\n').filter(f=>/\\.py$/.test(f)); if(files.length&&files[0]){try{require('child_process').execSync('{test_related_cmd} '+files.join(' '),{stdio:'inherit'});}catch(e){process.exit(1);}}"
```

**.NET** (default: `dotnet test --no-build`):
```
node -e "try{require('child_process').execSync('dotnet test --no-build',{stdio:'inherit'});}catch(e){process.exit(1);}"
```

**Generic:** Omit test Stop hook.

#### Test-presence (Stop) — Business+ tier

Checks that changed source files have corresponding test files. **Business: warn only. Enterprise: block.**

Uses `config.testEnforcement` fields. The Phase 3 subagent must substitute the adapter-specific values into the template below.

**Template (all adapters):**

```
node -e "const fs=require('fs'); const files=require('child_process').execSync('git diff --name-only HEAD',{encoding:'utf8'}).trim().split('\n').filter(f=>f&&{SOURCE_FILTER}&&!({EXCLUSION_FILTER})&&!({TEST_FILTER})); const missing=files.filter(f=>{const t={TEST_PATH_RESOLVER};return !fs.existsSync(t);}); if(missing.length){console.log('MISSING TESTS (source files without corresponding test files):\n'+missing.map(f=>'  '+f).join('\n')+'\n\nExpected test file convention: {CONVENTION_DESCRIPTION}');{EXIT_ACTION}}"
```

**Substitution values by adapter:**

**JavaScript/TypeScript:**
- `{SOURCE_FILTER}`: `/\.(ts|tsx|js|jsx)$/.test(f)&&/^src\//.test(f)`
- `{EXCLUSION_FILTER}`: `/\.(d\.ts|config\.)/.test(f)||/\.module\.css$/.test(f)||/\/index\.(ts|tsx|js|jsx)$/.test(f)||/\/types[\/.]/.test(f)`
- `{TEST_FILTER}`: `/\.(test|spec)\.(ts|tsx|js|jsx)$/.test(f)`
- `{TEST_PATH_RESOLVER}`: `f.replace(/\.(ts|tsx|js|jsx)$/,s=>'.test'+s)`
- `{CONVENTION_DESCRIPTION}`: `{name}.test.{ext} colocated beside source`

**Python:**
- `{SOURCE_FILTER}`: `/\.py$/.test(f)&&/^src\//.test(f)`
- `{EXCLUSION_FILTER}`: `/\/__init__\.py$/.test(f)||/\/conftest\.py$/.test(f)||/\/types[\/.]/.test(f)||/\.pyi$/.test(f)`
- `{TEST_FILTER}`: `/\/test_/.test(f)||/^tests\//.test(f)`
- `{TEST_PATH_RESOLVER}`: `'tests/'+f.replace(/^src\/[^/]+\//,'').replace(/([^/]+)\.py$/,'test_$1.py')`
- `{CONVENTION_DESCRIPTION}`: `test_{name}.py in tests/ directory`

**.NET:**
- `{SOURCE_FILTER}`: `/\.cs$/.test(f)&&/^src\//.test(f)`
- `{EXCLUSION_FILTER}`: `/\.Designer\.cs$/.test(f)||/GlobalUsings\.cs$/.test(f)||/Program\.cs$/.test(f)||/\.g\.cs$/.test(f)`
- `{TEST_FILTER}`: `/Tests\.cs$/.test(f)||/^tests\//.test(f)`
- `{TEST_PATH_RESOLVER}`: `f.replace(/^src\//,'tests/').replace(/([^/]+)\.cs$/,'$1Tests.cs').replace(/\/([^.]+)\//,'/$1.Tests/')`
- `{CONVENTION_DESCRIPTION}`: `{name}Tests.cs in tests/ project`

**Exit action by tier:**
- **Business:** `{EXIT_ACTION}` = `` (empty — warn only, no exit)
- **Enterprise:** `{EXIT_ACTION}` = `process.exit(1);`

**Generic:** Omit test-presence Stop hook.

---

## Coverage Ratchet (Verify Command) — Business+ tier

This is NOT a Claude Code hook. It is a **verify command** added to `verifyConfig.commands` during Phase 3 scaffolding. It runs at quality gate time (after tester agent, before merge) — not on every agent stop.

### How It Works

1. Runs the adapter's `coverageCmd` to generate a JSON coverage report
2. Reads the report from `coverageOutputPath`
3. Normalizes to a canonical format (handles vitest, pytest, dotnet)
4. Compares against `.coverage-baseline.json` (git-tracked)
5. If current >= baseline: updates baseline (ratchet up), exits 0
6. If drop <= tolerance: warns but exits 0
7. If drop > tolerance: prints report, exits 1

### Verify Command Entry

Add to `verifyConfig.commands` (Business+ tiers):

```json
{ "name": "coverage-check", "cmd": "node scripts/check-coverage.js", "cwd": null, "scope": null }
```

### Baseline File Format (`.coverage-baseline.json`)

```json
{
  "tool": "vitest",
  "timestamp": "2026-03-27T12:00:00Z",
  "overall": { "lines": 85.2, "branches": 72.1 },
  "tolerance": 5
}
```

Git-track this file. Add `coverage/` and `TestResults/` to `.gitignore`.

### Script Template (`scripts/check-coverage.js`)

The Phase 3 subagent generates this file. Template:

```javascript
#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Read config — Phase 3 subagent substitutes these from config.testEnforcement
const COVERAGE_CMD = '{coverageCmd}';
const COVERAGE_OUTPUT = '{coverageOutputPath}';
const TOLERANCE = {coverageTolerance};
const BASELINE_PATH = '.coverage-baseline.json';

// Step 1: Run coverage
console.log('Running coverage...');
try {
  execSync(COVERAGE_CMD, { stdio: 'inherit' });
} catch (e) {
  console.error('Coverage command failed — tests may be failing.');
  process.exit(1);
}

// Step 2: Read and normalize coverage report
function readCoverage() {
  // Handle glob paths (dotnet: TestResults/**/coverage.json)
  let reportPath = COVERAGE_OUTPUT;
  if (reportPath.includes('*')) {
    const glob = require('child_process')
      .execSync(`node -e "const g=require('fs');const p=require('path');function walk(d){let r=[];for(const f of g.readdirSync(d,{withFileTypes:true})){const fp=p.join(d,f.name);if(f.isDirectory())r.push(...walk(fp));else if(f.name==='coverage.json')r.push(fp);}return r;};console.log(walk('.').filter(f=>f.includes('TestResults'))[0]||'')"`, { encoding: 'utf8' })
      .trim();
    if (!glob) { console.error('No coverage report found.'); process.exit(1); }
    reportPath = glob;
  }

  const raw = JSON.parse(fs.readFileSync(reportPath, 'utf8'));

  // Normalize: vitest (coverage-summary.json)
  if (raw.total?.lines?.pct !== undefined) {
    return { lines: raw.total.lines.pct, branches: raw.total.branches?.pct ?? 0 };
  }
  // Normalize: pytest-cov (coverage.json)
  if (raw.totals?.percent_covered !== undefined) {
    return { lines: raw.totals.percent_covered, branches: raw.totals.percent_covered_branches ?? 0 };
  }
  // Normalize: coverlet (coverage.json) — Lines is { lineNum: hitCount }, Branches is array with Hits
  const assemblies = Object.values(raw);
  if (assemblies.length && assemblies[0] && typeof assemblies[0] === 'object') {
    let totalLines = 0, coveredLines = 0, totalBranches = 0, coveredBranches = 0;
    for (const asm of assemblies) {
      for (const cls of Object.values(asm)) {
        for (const method of Object.values(cls)) {
          if (method.Lines) {
            for (const hits of Object.values(method.Lines)) {
              totalLines++;
              if (hits > 0) coveredLines++;
            }
          }
          if (method.Branches) {
            for (const br of method.Branches) {
              totalBranches++;
              if (br.Hits > 0) coveredBranches++;
            }
          }
        }
      }
    }
    return {
      lines: totalLines ? (coveredLines / totalLines) * 100 : 0,
      branches: totalBranches ? (coveredBranches / totalBranches) * 100 : 0
    };
  }

  console.error('Unrecognized coverage format.');
  process.exit(1);
}

const current = readCoverage();

// Step 3: Compare against baseline
if (!fs.existsSync(BASELINE_PATH)) {
  console.log(`No baseline found. Creating initial baseline: ${current.lines.toFixed(1)}% lines.`);
  fs.writeFileSync(BASELINE_PATH, JSON.stringify({
    tool: path.basename(COVERAGE_CMD.split(' ')[0]),
    timestamp: new Date().toISOString(),
    overall: current,
    tolerance: TOLERANCE
  }, null, 2) + '\n');
  process.exit(0);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
const drop = baseline.overall.lines - current.lines;

console.log(`\nCOVERAGE REPORT`);
console.log(`===============`);
console.log(`Baseline: ${baseline.overall.lines.toFixed(1)}% lines`);
console.log(`Current:  ${current.lines.toFixed(1)}% lines`);
console.log(`Delta:    ${drop > 0 ? '-' : '+'}${Math.abs(drop).toFixed(1)}pp`);
console.log(`Tolerance: ${TOLERANCE}pp\n`);

if (drop > TOLERANCE) {
  console.error(`FAILED: Coverage dropped ${drop.toFixed(1)}pp (max allowed: ${TOLERANCE}pp).`);
  console.error('Add tests to restore coverage before merging.');
  process.exit(1);
}

// Ratchet up if coverage improved
if (current.lines >= baseline.overall.lines) {
  baseline.overall = current;
  baseline.timestamp = new Date().toISOString();
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n');
  console.log('Baseline updated (coverage improved or held steady).');
}

console.log('PASSED.');
```

### Tolerance by Tier

| Tier | `coverageTolerance` | Behavior on drop |
|------|---------------------|-----------------|
| Personal | N/A | No coverage check |
| Business | `5` | Block if drop > 5pp |
| Enterprise | `2` | Block if drop > 2pp |
