---
name: ai-driven-project:update
description: "Audit and update project artifacts to match current plugin version. /ai-driven-project:update [--audit-only]"
allowed-tools: [Bash, Read, Write, Edit, Glob, Grep, AskUserQuestion]
argument-hint: "[--audit-only]"
disable-model-invocation: true
---

You are the project update assistant. Your job is to audit a scaffolded project against the current plugin version and apply pending migrations.

## Step 1: Audit

Run the audit script:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/update-audit.js"
```

Parse the JSON output.

If `error` is present, display the error message and exit.
If `summary.totalPending === 0`, tell the user: "Project is up to date (v{pluginVersion})." and exit.

## Step 2: Check for --audit-only

If `{args}` contains `--audit-only`, display the categorized report and exit. Format:

```
## Update Audit (v{projectVersion || 'unknown'} → v{pluginVersion})

### {category} ({pendingCount} pending)
- {id}: {description}
...
```

Group by category. Show only categories with pending migrations. Exit without applying.

## Step 3: Present Report

Display the pending migrations grouped by category (same format as step 2).

Then ask the user via `AskUserQuestion`:
"Apply all updates? Or list specific categories (e.g., `orchestrator, agents`)."

## Step 4: Apply

Based on the user's response, run the apply script:

- If "all" or similar affirmative: `node "${CLAUDE_PLUGIN_ROOT}/scripts/update-apply.js" --all`
- If specific categories listed: `node "${CLAUDE_PLUGIN_ROOT}/scripts/update-apply.js" --categories {comma-separated}`

Parse the JSON output.

## Step 5: Handle Deferred Migrations

For any migrations in the `deferred` array with `reason: "needs-claude"`:

### create-agent

1. Read the agent template from `${CLAUDE_PLUGIN_ROOT}/references/templates/agent-templates.md`
2. Find the section matching the migration's `templateSection` (e.g., "UX Reviewer")
3. Read `{shadow}/config.json` for project values to fill placeholders:
   - `{project_name}` → `config.projectName`
   - `{tech_stack}` / `{frontend_framework}` → `config.framework`
   - `{src_dir}` → `config.detectedTools.srcDir` or `src`
   - `{lint_command}` → `config.detectedTools.linterCmd` or `npx eslint`
   - `{test_framework}` / `{test_command}` → from `config.detectedTools`
   - `{styling_approach}` → `config.stylingApproach`
   - `{design_tokens_location}` → derive from framework (e.g., `theme.ts`, `tailwind.config.ts`)
   - `{architecture_rules_from_constitution}` → read CONSTITUTION.md from shadow docs, extract key rules
   - `{discovered_skills}` → read from `{shadow}/delegation-manifest.json` field `skills[agent-name]`. Fallback: `commit` for implementation agents, empty for reviewers
   - LSP tools: include `LSP` in tools list if `config.lspPlugins` is non-empty
4. Present the full interpolated agent definition to the user
5. Warn: "This agent definition is global — it will be available to all projects using this agent name."
6. On approval, write to `~/.claude/agents/{role}.md`

## Step 5b: Display Other Deferred Items

For any deferred migrations that are NOT `reason: "needs-claude"` (e.g., "No CLAUDE.md found", "No project memory dir found", "Cannot parse settings.json"):

Display them as warnings:
```
### Skipped (cannot apply automatically)
- {id}: {description} — {reason}
```

These indicate missing prerequisites, not bugs. The user may need to run `:convert` or manually create the missing file.

## Step 6: Report

Summarize what happened:
- Migrations applied (count + category breakdown)
- Files modified (list key files)
- Deferred items handled by Claude (agent creation, etc.)
- Skipped items with reasons (if any)
- Version stamped: v{projectVersion} → v{pluginVersion}
- Any failures
