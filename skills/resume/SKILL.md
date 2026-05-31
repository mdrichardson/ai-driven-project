---
name: ai-driven-project:resume
description: "Resume an in-progress AI-driven project scaffolding from the last completed phase. /ai-driven-project:resume"
allowed-tools: [Agent, Read, Write, Edit, Glob, Grep, Bash, AskUserQuestion]
disable-model-invocation: true
---

# AI-Driven Project — Resume

Picks up scaffolding from the last completed phase.

## Step 1: Load State

Resolve the shadow directory: `~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/`.

1. Read `{shadow}/config.json` — if missing, error:
   "No ai-driven-project state found. Use `/ai-driven-project:new` or `/ai-driven-project:convert` first."
2. Scan for `{shadow}/phase-{NN}.md` files to find the last completed phase
3. Report: "Found state: {projectName}, last completed phase: {N}. Resuming from phase {N+1}."

## Step 2: Phase Dispatch

Read `${CLAUDE_PLUGIN_ROOT}/references/phase-dispatch.md` for the full phase dispatch loop,
subagent prompt template, and reference file locations. Execute it starting from the next
incomplete phase.

Before launching the loop, follow the **Task Tracking** section of `phase-dispatch.md` —
emit one `TaskCreate` per phase so the user sees checkbox-level progress. Mark
already-checkpointed phases `completed` at creation time, and start the next incomplete
phase as `in_progress`.
