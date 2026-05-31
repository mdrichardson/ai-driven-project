---
name: ai-driven-project
description: "Scaffold an AI-driven project — asks which mode (new/convert/resume) then runs it. Use /ai-driven-project:new, :convert, or :resume to skip the prompt."
allowed-tools: [Agent, Read, Write, Edit, Glob, Grep, Bash, AskUserQuestion]
disable-model-invocation: true
---

# AI-Driven Project Scaffolding

Sets up a complete AI-driven development environment in 8 phases.
Each phase runs as a subagent with fresh context to prevent bloat.

## Step 1: Determine Mode

Resolve the shadow directory using `~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/`.
Check if `{shadow}/config.json` exists:

- **If it exists**: read it, scan for `{shadow}/phase-{NN}.md` checkpoint files, and report:
  "Found existing project: {projectName}, last completed phase: {N}."
  Ask: "Resume from phase {N+1}, or start over? (resume / new / convert)"
- **If it doesn't exist**: ask the user:
  "What would you like to do?
  - **new** — Greenfield: scaffold a new project from scratch
  - **convert** — Brownfield: add AI scaffolding to an existing project"

## Step 2: Run Phase 0 (Configuration)

Based on the mode chosen:

### Greenfield (new)

Ask the user (batch into 1-2 AskUserQuestion calls):

1. **Project name** + brief description
2. **Tech stack / framework** — present options:
   - Next.js (App Router), Vite + React, Express, Fastify (→ `javascript` adapter)
   - FastAPI, Django, Flask (→ `python` adapter)
   - ASP.NET, Blazor (→ `dotnet` adapter)
   - Other / unsure (→ `generic` adapter)
3. **Professionalism tier** — show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Personal** — Side project. Minimal ceremony.
   - **Business** — Production app. Full enforcement.
   - **Enterprise** — Mission-critical. Everything in Business + security.
4. **Automation tier** — show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Manual** — Human approves everything. No worktrees.
   - **Semi-auto** — Each task runs in an isolated worktree. Agents share it. You review diffs and merge.
   - **Full-auto** — Each task runs in an isolated worktree. Agents share it. Auto-merge on green tests.

Create the shadow dir structure, then write config.json to `{shadow}/config.json` per the schema
in `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md`. For greenfield, set `"inRepoPhases": [2, 3, 5, 6]`.

### Brownfield (convert)

1. **Auto-detect framework** by scanning for: `package.json`, `pyproject.toml`, `*.csproj`, `go.mod`, `Cargo.toml`
   - Read the detected config to identify: framework, package manager, existing linter, formatter, test framework
   - Present findings: "Detected: {framework} with {pkg_manager}. Existing tools: {linter}, {formatter}, {test}"
2. Select matching adapter from `${CLAUDE_PLUGIN_ROOT}/references/adapters/`
3. Ask professionalism tier (same as greenfield)
4. Ask automation tier (same as greenfield)

Create the shadow dir structure, then write config.json to `{shadow}/config.json` per the schema
in `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md`. Include `inRepoPhases` based on user selection.

### Resume

Read `{shadow}/config.json`. Find last completed phase from `{shadow}/phase-{NN}.md`. Skip to Step 3.

## Step 3: Phase Dispatch

Read `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md` for the full phase dispatch loop,
subagent prompt template, and reference file locations. Execute it.

Before launching the loop, follow the **Task Tracking** section of `phase-dispatch.md` —
emit one `TaskCreate` per eligible phase so the user sees checkbox-level progress, and
update each to `in_progress`/`completed` as the loop runs.
