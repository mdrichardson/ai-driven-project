---
name: ai-driven-project:convert
description: "Brownfield: add AI-driven scaffolding to an existing project. /ai-driven-project:convert"
allowed-tools: [Agent, Read, Write, Edit, Glob, Grep, Bash, AskUserQuestion]
disable-model-invocation: true
---

# AI-Driven Project — Convert (Brownfield)

Adds AI-driven scaffolding to an existing project in 8 phases.
Each phase runs as a subagent with fresh context to prevent bloat.

## Phase 0: Configuration (runs directly — NOT as subagent)

1. **Auto-detect framework** by scanning for: `package.json`, `pyproject.toml`, `*.csproj`, `go.mod`, `Cargo.toml`
   - Read the detected config to identify: framework, package manager, existing linter, formatter, test framework
   - Present findings: "Detected: {framework} with {pkg_manager}. Existing tools: {linter}, {formatter}, {test}"
2. Select matching adapter from `${CLAUDE_PLUGIN_ROOT}/references/adapters/`
3. **Brownfield tool discovery** — Scan the project to populate `detectedTools` in config.json.
   Follow the detection instructions in `${CLAUDE_PLUGIN_ROOT}/references/phases/00-config.md`.
   Present findings to the user and ask for confirmation before proceeding.
   **LSP enablement** — Also follow the "LSP Plugin Detection & Enablement" section in 00-config.md.
   Probe for LSP, and if not active, enable the adapter's recommended plugin. For brownfield work
   projects, ask the user whether to enable in project (`.claude/settings.local.json`) or global
   (`~/.claude/settings.json`) settings.
4. **Styling approach auto-detection** (UI projects only — when framework is JS/TS with frontend):
   - Scan for: `tailwind.config.*` or `@tailwind` directives → `"tailwind"`
   - Scan for: `*.module.css` files → `"css-modules"`
   - Scan for: `styled-components` or `@emotion` in deps → `"css-in-js"`
   - Scan for: large `globals.css` or custom theme files → `"raw-css"`
   - Scan deps for UI libraries: `@radix-ui`, `@shadcn/ui`, `@mui/material`, `antd` → record as `uiLibrary`
   - Present: "Detected styling: {approach}. UI library: {library or 'none'}. Correct?"
   - Ask: "What accessibility level?" (WCAG 2.1 AA — standard, WCAG 2.1 AAA — strict, basic — minimal)
   - Store as `stylingApproach`, `uiLibrary`, `accessibilityTarget` in config.json
5. **Professionalism tier** — check env var `CLAUDE_PLUGIN_OPTION_PROFESSIONALISM` for a pre-configured default. Show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Personal** — Side project. Minimal ceremony: basic linting, 2 agents, no commit enforcement.
   - **Business** — Production app. Full enforcement: boundary linting + architecture validation + conventional commits, 5 agents (frontend + backend + tester + ux-reviewer + reviewer), all Claude Code hooks.
   - **Enterprise** — Mission-critical. Everything in Business + security-reviewer agent, pre-push test gate, security hooks, stricter rules.
6. **Automation tier** — check env var `CLAUDE_PLUGIN_OPTION_AUTOMATION` for a pre-configured default. Show descriptions from `${CLAUDE_PLUGIN_ROOT}/references/tiers.md`:
   - **Manual** — Human approves everything. No worktrees. Best for learning or high-stakes code.
   - **Semi-auto** — Each task runs in an isolated worktree. Agents share it. You review diffs and merge. Good balance.
   - **Full-auto** — Each task runs in an isolated worktree. Agents share it. Auto-merge on green tests. Maximum throughput.

7. **In-repo phase selection** — Follow the instructions in `${CLAUDE_PLUGIN_ROOT}/references/phases/00-config.md`
   (section: "In-Repo Phase Selection"). Present the checklist of in-repo phases (2, 3, 5, 6).
   The user unchecks phases they don't want applied to the repo (e.g., work repos uncheck all).
   Store as `"inRepoPhases"` in config.json.

Create the shadow dir structure (`~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/`),
then write config.json (with `"mode": "convert"`) to `{shadow}/config.json` per the schema in
`${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md`.

## Phase Dispatch

Read `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md` for the full phase dispatch loop,
subagent prompt template, and reference file locations. Execute it starting from Phase 1.

Before launching the loop, follow the **Task Tracking** section of `phase-dispatch.md` —
emit one `TaskCreate` per eligible phase so the user sees checkbox-level progress, and
update each to `in_progress`/`completed` as the loop runs. Phases excluded by `inRepoPhases`
should be omitted from the task list.

**Important:** The phase dispatch checks `config.inRepoPhases` and skips in-repo phases (2, 3, 5, 6)
that are not in the array. Phases 0, 1, 4, 7, 8 always run (they write to shadow dir only).
