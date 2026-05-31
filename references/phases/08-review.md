# Phase 8: Final Review

Perform a thorough and skeptical review of everything created in Phases 1-7.
The goal is to catch misconfigurations, missing wiring, stale references, and anything
that would cause the scaffolded project to break on first use.

## Review Checklist

### 1. Constitution & Design Integrity

- Read the constitution/design doc created in Phase 1
- Verify it matches the config (framework, tiers, project name)
- Check that decisions documented there are reflected in subsequent phases

### 2. Directory Structure

- Verify the scaffold created in Phase 2 actually exists on disk
- Check that all directories referenced in CLAUDE.md and STRUCTURE.md exist
- Look for empty placeholder directories that were never populated

### 3. Enforcement Wiring

- **Validate `.claude/settings.json` hook schema** — run the validation command:
  ```bash
  node -e "const s=JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8')); const errs=[]; for(const [event,entries] of Object.entries(s.hooks||{})){if(!Array.isArray(entries)){errs.push(event+': must be an array');continue;} entries.forEach((e,i)=>{if(!e.hooks||!Array.isArray(e.hooks))errs.push(event+'['+i+']: missing \"hooks\" array (got \"'+(e.hook?'hook':''+Object.keys(e).join(','))+'\")');}); entries.forEach((e,i)=>(e.hooks||[]).forEach((h,j)=>{if(!['command'].includes(h.type))errs.push(event+'['+i+'].hooks['+j+']: invalid type \"'+h.type+'\" (must be \"command\")'); if(!h.command)errs.push(event+'['+i+'].hooks['+j+']: missing \"command\" key');}));} if(errs.length){console.error('SETTINGS VALIDATION FAILED:'); errs.forEach(e=>console.error('  - '+e)); process.exit(1);} console.log('settings.json schema valid');"
  ```
  This catches the most common errors: `"hook"` instead of `"hooks"`, invalid type values (`"intercept"`, `"notification"`), missing `"command"` key.
- Run the linter/formatter commands configured in Phase 3 — do they pass?
- If boundary rules were configured (Business+), verify they reference real paths
- Check that ESLint/Ruff/whatever config files parse without errors
- **Plugin enforcement hook dry-run** (semi-auto/full-auto tiers) — verify the 4 enforcement hooks respond correctly:
  ```bash
  # Should BLOCK: Write to subdirectory file without worktree
  echo '{"tool_input":{"file_path":"'$(pwd)'/src/index.ts","old_string":"x","new_string":"y"}}' | \
    CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" node "$PLUGIN_ROOT/scripts/enforce-delegation.js" 2>&1

  # Should ALLOW: Write to root-level config
  echo '{"tool_input":{"file_path":"'$(pwd)'/CLAUDE.md","old_string":"x","new_string":"y"}}' | \
    CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" node "$PLUGIN_ROOT/scripts/enforce-delegation.js" 2>&1

  # Should BLOCK: git commit on main
  echo '{"tool_input":{"command":"git commit -m \"test\""}}' | \
    CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" node "$PLUGIN_ROOT/scripts/enforce-bash-writes.js" 2>&1
  ```
  Where `$PLUGIN_ROOT` is the installed plugin path. If any hook errors or returns unexpected results, check the enforcement health log from SessionStart.

### 3.5. Design Infrastructure (UI projects, Business+ tier)

- If `config.stylingApproach` is set and not `"none"`:
  - Verify `{shadow}/docs/DESIGN.md` exists and is non-empty
  - Verify design tokens file exists at the location recorded in Phase 2 checkpoint
  - Verify the frontend agent's `{styling_approach}` placeholder is populated (not still a template variable)
  - Verify `ux-reviewer` agent exists in `~/.claude/agents/` (Business+ tier)
  - Verify `ux-reviewer` is listed in `{shadow}/delegation-manifest.json` agents array
  - Verify `{shadow}/agent-memory/ux-reviewer/MEMORY.md` exists

### 4. Agent Verification

- Read each agent `.md` file in `~/.claude/agents/` that is assigned to this project (check `{shadow}/delegation-manifest.json` for the agent list)
- Verify project-specific memory directories exist in `{shadow}/agent-memory/{agent-name}/`
- Check that agent tool permissions are correct and not overly broad
- If recall index was built, verify it exists at `{shadow}/agent-memory/.recall-index/` and is non-empty

### 5. Orchestrator Configuration

- Verify `_aidp-orchestrator.md` exists in project memory (`~/.claude/projects/{encoded-cwd}/memory/`)
- Check that it contains: shadow dir path, assigned agents, orchestrator workflow, `verify:` in quality gate
- Verify `MEMORY.md` in project memory references `_aidp-orchestrator.md` (agent won't discover it otherwise)
- Verify the shadow dir path in `_aidp-orchestrator.md` actually exists and contains `config.json` + `delegation-manifest.json`
- If CLAUDE.md was written (Phase 5 included in `inRepoPhases`):
  - Read the project's `CLAUDE.md`
  - Verify the inline orchestrator sentinel block is present (`<!-- aidp-orchestrator-start -->` ... `<!-- aidp-orchestrator-end -->`)
  - Check that the sentinel block contains: agent roster table, 13-step workflow, enforcement rules, direct-edit scope
  - Cross-reference agent names in sentinel block with delegation manifest — must match
  - Look for template placeholders that were never filled in (`{projectName}`, `{adapter}`, etc.)
- If CLAUDE.md was NOT written (Phase 5 skipped):
  - Verify `_aidp-orchestrator.md` contains the full orchestrator workflow (classify → research → plan → delegate → validate → ship)

### 6. Git Hooks

- If Business+ tier: verify `.claude/hooks/` scripts exist and are syntactically valid
- Check that hook trigger patterns reference real commands/scripts
- If pre-commit hooks exist, do a dry-run syntax check

### 7. STRUCTURE.md

- Verify `STRUCTURE.md` exists and is non-empty
- Check that the generator script exists and runs without errors
- Verify the pre-commit hook includes the generator and `git add STRUCTURE.md`

### 8. Cross-Phase Consistency

- Config says framework X — did all phases use the right adapter?
- Config says tier Y — did enforcement/hooks/agents match that tier?
- `verifyConfig` present in config.json with non-empty `commands` and `depDirs`?
- `verifyConfig.commands[].scope` values match delegation manifest scope names?
- `verifyConfig.commands[].cwd` directories exist relative to the repo root?
- Quality gate in `_aidp-orchestrator.md` uses the same commands as `verifyConfig`?

### 9. Uncommitted / Gitignore Audit

Run `git status` and inspect every untracked and modified file. Flag anything that should be gitignored:

- `node_modules/`, `__pycache__/`, `.venv/`, `bin/`, `obj/` — dependency/build artifacts
- `.env`, `.env.*`, `*.local` — environment files with potential secrets
- `*.log`, `*.tmp`, `*.swp` — transient files
- Any file containing API keys, tokens, passwords, or connection strings (grep for common patterns: `sk-`, `ghp_`, `AKIA`, `password=`, `secret=`, `token=`)

**Important:** AI artifacts now live in the shadow dir, NOT in the repo. There should be no
`.ai-driven-project/`, `.recall-index/`, or `.claude/agent-memory/` directories in the repo.
If any of these exist, they are leftovers from a previous version and should be removed.

For greenfield projects, verify STRUCTURE.md and CLAUDE.md are tracked (they are project artifacts).
For brownfield, verify NO ai-driven-project files were accidentally written to the repo.

If `.gitignore` is missing entries, add them. If suspicious files are staged, unstage them.

### 10. Smoke Test (verifyConfig)

Run every command from `config.verifyConfig.commands`:

```
for each command in config.verifyConfig.commands:
  cd {command.cwd || repo root}
  run {command.cmd}
  record pass/fail + exit code
```

- All commands must exit 0 for the smoke test to pass
- If a command fails, determine root cause:
  - Missing dependencies → install them, re-run
  - Wrong cwd → fix `verifyConfig` in config.json
  - Legitimate code issue → flag as warning (pre-existing, not caused by scaffolding)
- Also verify `verifyConfig.depDirs` entries exist (these will be symlinked into worktrees)

## Reporting

Present findings to the user organized as:

- **Passed** — checks that succeeded (brief list)
- **Warnings** — non-blocking issues worth knowing about
- **Errors** — things that will break and need fixing now

For each error, fix it immediately. For warnings, ask the user if they'd like them addressed.

## Checkpoint

Write `{shadow}/phase-08.md`:
```
Phase 8 complete — Final Review.
- Checks passed: {N}/{total}
- Warnings: {list or "none"}
- Errors found and fixed: {list or "none"}
- Gitignore fixes: {list of entries added or "none needed"}
- Smoke test: {passed|skipped|failed — details}
```
