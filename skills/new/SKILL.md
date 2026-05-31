---
name: ai-driven-project:new
description: "Greenfield: scaffold a new AI-driven project from scratch. /ai-driven-project:new"
allowed-tools: [Agent, Read, Write, Edit, Glob, Grep, Bash, AskUserQuestion]
disable-model-invocation: true
---

# AI-Driven Project — New (Greenfield)

Sets up a complete AI-driven development environment in 8 phases.
Each phase runs as a subagent with fresh context to prevent bloat.

## Phase 0: Configuration (runs directly — NOT as subagent)

Ask the user (batch into 1-2 AskUserQuestion calls):

1. **Project name** + brief description
2. **Tech stack / framework** — present options:
   - Next.js (App Router), Vite + React, Express, Fastify (→ `javascript` adapter)
   - FastAPI, Django, Flask (→ `python` adapter)
   - ASP.NET, Blazor (→ `dotnet` adapter)
   - Other / unsure (→ `generic` adapter)
3. **Professionalism tier** — check env var `CLAUDE_PLUGIN_OPTION_PROFESSIONALISM` for a pre-configured default. Show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Personal** — Side project. Minimal ceremony: basic linting, 2 agents, no commit enforcement.
   - **Business** — Production app. Full enforcement: boundary linting + architecture validation + conventional commits, 5 agents (frontend + backend + tester + ux-reviewer + reviewer), all Claude Code hooks.
   - **Enterprise** — Mission-critical. Everything in Business + security-reviewer agent, pre-push test gate, security hooks, stricter rules.
4. **Automation tier** — check env var `CLAUDE_PLUGIN_OPTION_AUTOMATION` for a pre-configured default. Show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Manual** — Human approves everything. No worktrees. Best for learning or high-stakes code.
   - **Semi-auto** — Each task runs in an isolated worktree. Agents share it. You review diffs and merge. Good balance.
   - **Full-auto** — Each task runs in an isolated worktree. Agents share it. Auto-merge on green tests. Maximum throughput.
5. **Styling approach** (UI projects only — ask when framework is Next.js, Vite+React, or Blazor):
   - "How will you handle styling?"
     - Tailwind CSS (utility classes in markup)
     - CSS Modules (scoped .module.css files)
     - CSS-in-JS (styled-components, Emotion)
     - Raw CSS (global stylesheet)
     - Other / unsure
   - If a component library is desired, ask: "Which component library?" (shadcn/ui, Radix UI, Material UI, none)
   - "What accessibility level?" (WCAG 2.1 AA — standard, WCAG 2.1 AAA — strict, basic — minimal)
   - Store as `stylingApproach`, `uiLibrary`, `accessibilityTarget` in config.json. Set to `"none"` for non-UI projects.

6. **LSP enablement** — Look up the adapter's `## LSP Plugin` section for recommended plugins.
   Enable them in `.claude/settings.local.json` following the instructions in
   `${CLAUDE_PLUGIN_ROOT}/references/phases/00-config.md` (section: "LSP Plugin Detection & Enablement").
   Store enabled plugin names in `config.lspPlugins`.

Create the shadow dir structure (`~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/`),
then write config.json (with `"mode": "new"`, `"inRepoPhases": [2, 3, 5, 6]`) to `{shadow}/config.json`
per the schema in `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md`.

## Phase Dispatch

Read `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md` for the full phase dispatch loop,
subagent prompt template, and reference file locations. Execute it starting from Phase 1.

Before launching the loop, follow the **Task Tracking** section of `phase-dispatch.md` —
emit one `TaskCreate` per eligible phase so the user sees checkbox-level progress, and
update each to `in_progress`/`completed` as the loop runs.
