# Phase 3: Architecture Enforcement

Install and configure all enforcement layers. The goal: machine-enforced architecture rules
so agents (and humans) can't accidentally violate them.

Read the tiers.md reference to determine which enforcement layers apply for the selected
professionalism tier.

## Enforcement Layers (fastest to slowest)

| Layer | Tool (from adapter) | What It Catches | When It Runs |
|-------|---------------------|-----------------|--------------|
| Lint rules | {adapter.linter} + boundary plugin | Wrong imports, deep feature access | `lint` command |
| Architecture validator | {adapter.architectureValidator} | Circular deps, layer violations | `validate:arch` command |
| Type checker | {adapter.typeChecker} | Type errors | `type-check` command |
| File size enforcement | PostToolUse hook (language-agnostic) | Oversized source files | Every Write/Edit |
| Claude Code hooks | `.claude/settings.json` | Destructive cmds, secrets, auto-format | Every agent action |

## Greenfield

Install everything at once — strict from day one while codebase is empty.

### 1. Install Linter + Boundary Rules (all tiers)

Using adapter instructions:
1. Install the linter package
2. Configure boundary rules (feature imports via barrel only, shared can't import features)
3. Configure `no-restricted-imports` or equivalent for deep import blocking
4. Enable strict rules (the strictest settings — painless now, painful later)

### 2. Install Formatter (all tiers)

Using adapter instructions:
1. Install formatter
2. Create config file with project defaults

### 3. Install Architecture Validator (Business+ tier only)

Using adapter instructions:
1. Install architecture validation tool
2. Configure rules: no circular deps, shared→features forbidden, barrel-only cross-feature imports
3. Add `validate:arch` script

### 4. Enable Strict Type Checking (all tiers)

Using adapter instructions:
1. Enable strictest type checking options
2. Verify it passes on current codebase: run type checker, fix any issues

### 4b. Standardize Task Runner Scripts & Verify Dependencies

Ensure every quality gate tool is properly installed and accessible through the project's task runner.

**All adapters:**
1. Read the project's dependency manifest (`package.json`, `pyproject.toml`, `*.csproj`)
2. For each quality gate tool (linter, formatter, type checker, test framework, arch validator):
   a. Verify the tool package is listed as a dev dependency. If missing, install it.
   b. Verify a named script/target exists for the tool. If missing, create one using the adapter's standard names.
3. Update `config.verifyConfig.commands` to use task runner commands (not raw tool paths)
4. Update `config.detectedTools.*Cmd` fields likewise

**JS/TS specifics:**
- Use the standard script names table from the adapter's **Standard Scripts & Dependencies** section
- Brownfield: if the project already has a non-standard name (e.g., `type-check` instead of `typecheck`), use the existing name — never rename existing scripts
- Verify all scripts work: run each one and confirm exit 0
- Create aggregate `validate` script if missing

**Python specifics:**
- Verify `uv sync` installs all dev dependencies
- Commands should use `uv run {tool}` format (already standard)

**.NET specifics:**
- Verify `dotnet restore` resolves all analyzer packages
- Commands should use `dotnet {cmd}` format (already standard)

### 5. Install Claude Code Hooks

Create `.claude/settings.json` with hooks based on professionalism tier.

Use the Claude Code hooks template from `references/templates/enforcement/claude-code-hooks.md`.

**All tiers:**
- PostToolUse (Write/Edit): file size enforcement — blocks if source file exceeds tier limit
  (Personal: 500 lines, Business: 300, Enterprise: 250). Language-agnostic, skips config/data files.

**Personal tier:**
- PreToolUse (Bash): block destructive commands (`rm -rf /`, `git push --force`, `git reset --hard`)
- PreToolUse (Write/Edit): block secret patterns (API keys, tokens)

**Business tier** (Personal + these):
- PreToolUse (Bash): block commits directly to main/master
- PreToolUse (Write/Edit): block writes to protected files (.env, lock files, CONSTITUTION.md, settings.json)
- PreToolUse (Write/Edit): agent scope enforcement — blocks agents from writing outside their declared directories (see scope enforcement hook in claude-code-hooks.md)
- PostToolUse (Write/Edit): auto-format with formatter, auto-fix with linter
- Stop: run type checker (using command from verifyConfig, NOT hardcoded npx), run tests on changed files, **warn on missing test files**

**Enterprise tier** (Business + these):
- PreToolUse (Write/Edit): block writes to auth/security paths, additional secret patterns
- PreToolUse (Bash): additional destructive command patterns
- Stop: same as Business but **block on missing test files** (not just warn)

### 6. Test Enforcement Setup (Business+ tier)

Using `config.testEnforcement` (populated in Phase 0):

1. **Install coverage package** if not already present (see adapter's Test Enforcement section)
2. **Add test-presence Stop hook** to `.claude/settings.json` — substitute adapter-specific values
   into the template from `claude-code-hooks.md` (Test-presence section)
   - Business: warn only (no `process.exit(1)`)
   - Enterprise: block (`process.exit(1)`)
3. **Generate `scripts/check-coverage.js`** from the template in `claude-code-hooks.md` (Coverage
   Ratchet section) — substitute `coverageCmd`, `coverageOutputPath`, `coverageTolerance` from config
4. **Add coverage-check to `verifyConfig.commands`**:
   ```json
   { "name": "coverage-check", "cmd": "node scripts/check-coverage.js", "cwd": null, "scope": null }
   ```
5. **Add to `.gitignore`**: `coverage/`, `TestResults/`, `.nyc_output/`, `.aidp-*`
6. **Do NOT create `.coverage-baseline.json` yet** — it will be created on the first coverage run
   after tests exist

### 6b. Browser Verification Setup (Business+ tier, UI projects, optional)

If `config.browserVerification.enabled` is true:

1. **Install Playwright** as a devDependency if not already present (see adapter's Browser Verification section)
2. **Create `playwright.config.ts`** if it doesn't exist — use project-agnostic defaults:
   - `testDir` set to `config.browserVerification.e2eDir`
   - `webServer` configured with `devServerCmd`, `devServerUrl`, `devServerCwd`
   - Only Chromium project (no full browser matrix — keeps CI fast)
3. **Add `test:e2e` script** to the project's task runner (e.g., `package.json` scripts)
4. **Add E2E entry to `verifyConfig.commands`**:
   ```json
   { "name": "e2e", "cmd": "{pm} run test:e2e", "cwd": "{devServerCwd or null}", "scope": null }
   ```
5. **Add to `.gitignore`**: `test-results/`, `playwright-report/`, `blob-report/`
6. **Ensure playwright-cli is available** — install the CLI globally (`npm install -g @playwright/cli@latest`). Agents invoke via `npx playwright-cli` for reliable PATH resolution in worktrees.
   Install the skill (`npx skills add https://github.com/microsoft/playwright-cli --skill playwright-cli -g -y`).
   CLI is preferred over MCP — 4x fewer tokens since snapshots go to disk instead of context.

### 7. Plugin Data Permissions

The plugin stores agent memory and project artifacts in `~/.claude/plugin-data/ai-driven-project/`.
If the project has a `.claude/settings.local.json` with a restrictive `permissions.allow` list,
agents will be prompted for every memory write unless the plugin data path is allowed.

The `ensure-plugin-permissions.js` SessionStart hook handles this automatically — it detects
restrictive `settings.local.json` files and injects Read/Write/Edit permissions for the plugin
data directory. No manual action is needed.

### 8. Validate `.claude/settings.json` Schema

After writing `.claude/settings.json`, run this validation command to catch schema errors:

```bash
node -e "const s=JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8')); const errs=[]; for(const [event,entries] of Object.entries(s.hooks||{})){if(!Array.isArray(entries)){errs.push(event+': must be an array');continue;} entries.forEach((e,i)=>{if(!e.hooks||!Array.isArray(e.hooks))errs.push(event+'['+i+']: missing \"hooks\" array (got \"'+(e.hook?'hook':''+Object.keys(e).join(','))+'\")');}); entries.forEach((e,i)=>(e.hooks||[]).forEach((h,j)=>{if(!['command'].includes(h.type))errs.push(event+'['+i+'].hooks['+j+']: invalid type \"'+h.type+'\" (must be \"command\")'); if(!h.command)errs.push(event+'['+i+'].hooks['+j+']: missing \"command\" key');}));} if(errs.length){console.error('SETTINGS VALIDATION FAILED:'); errs.forEach(e=>console.error('  - '+e)); process.exit(1);} console.log('settings.json schema valid');"
```

If validation fails, fix the errors before proceeding. Common mistakes:
- Using `"hook"` (singular string) instead of `"hooks"` (array of objects)
- Using `"type": "intercept"` or `"type": "notification"` instead of `"type": "command"`
- Missing `"command"` key in hook objects

### 9. Run Verification

Run linter, type checker, and formatter to ensure everything passes on the current codebase.
Fix any issues before committing.

### 10. Commit

```bash
git add -A
git commit -m "build: add architecture enforcement (linting, boundaries, type-checking, hooks)"
```

## Brownfield

### 1. Establish Baseline

Run existing linter and type checker. Record current error count.

### 2. Install Boundary Rules

Install boundary enforcement plugin. Run it. Report violations:
"Found {N} boundary violations. Here are the categories: {list}"

### 3. Ask User About Violations

Use AskUserQuestion for each violation category:
"Found {N} violations of '{rule_name}'. Options:
1. Fix them now (I'll update the imports)
2. Suppress inline (add ignore comments)
3. Skip this rule for now"

### 4. Install Architecture Validator (Business+ tier)

Same as brownfield step 2-3 but for architecture validation rules.

### 4b. Standardize Task Runner Scripts & Verify Dependencies (Brownfield)

Same as greenfield step 4b, with these additional brownfield considerations:
- If the project already has non-standard script names (e.g., `type-check` instead of `typecheck`), use the existing names — never rename
- Only add scripts that are missing; never modify existing script commands
- Check that all quality gate tools are already in devDependencies (they should be if step 1-4 ran correctly)
- Update `config.verifyConfig.commands` and `config.detectedTools.*Cmd` to use task runner format

### 5. Install Claude Code Hooks

These don't break existing code — install the same as greenfield, tier-appropriate.
If `.claude/settings.json` already exists, merge hooks (don't replace).

### 6. Test Enforcement Setup (Business+ tier)

Same as greenfield step 6. Additional brownfield considerations:
- If tests already exist, run coverage once to establish `.coverage-baseline.json` baseline
- If no tests exist yet, skip baseline creation — it will happen on first coverage run

### 7. Commit

```bash
git add -A
git commit -m "build: add architecture enforcement layers"
```

**Critical rule for brownfield:** Never break existing code. All violations must be fixed or
suppressed before enforcement goes live.

## Checkpoint

Write `{shadow}/phase-03.md`:
```
Phase 3 complete.
- Linter: {tool} with boundary rules configured
- Formatter: {tool} configured
- Architecture validator: {tool or "skipped (Personal tier)"}
- Type checker: strict mode enabled
- File size enforcement: {threshold} lines max (PostToolUse hook)
- Claude Code hooks: {tier} tier hooks in .claude/settings.json
- Test file presence: {warn|block|"skipped (Personal tier)"}
- Coverage ratchet: {tolerance}pp tolerance via verify command or "skipped (Personal tier)"
- Browser verification: {enabled with Playwright | "skipped (not UI)" | "skipped (Personal tier)"}
- Brownfield violations: {N fixed, M suppressed, K skipped}
```
