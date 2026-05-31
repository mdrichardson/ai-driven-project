# Phase 5: CLAUDE.md + Orchestrator Config

Generate orchestrator instructions. This phase always writes `_aidp-orchestrator.md` to project
memory (self-sufficient, contains the full workflow). Optionally writes CLAUDE.md to the repo
if Phase 5 is included in `config.inRepoPhases`.

This phase runs AFTER agents because it references the agent roster.

## Both Flows

### 0. Write `_aidp-orchestrator.md` to Project Memory (ALWAYS)

This step runs regardless of whether Phase 5 is in `inRepoPhases`. The orchestrator config
is the **self-sufficient** source of truth for the AI workflow.

Write to `~/.claude/projects/{encoded-cwd}/memory/_aidp-orchestrator.md`:

```markdown
---
name: aidp-orchestrator
description: AI-driven project orchestrator config — shadow dir, agent roster, delegation workflow
type: reference
---

## Shadow Directory
{absolute path to shadow dir}

## Assigned Agents
{list from delegation-manifest.json with roles}

## Agent Memory
Read your project-specific memory from: {shadow}/agent-memory/{your-name}/MEMORY.md

## Project Docs
- CONSTITUTION.md: {shadow}/docs/CONSTITUTION.md
- STRUCTURE.md: {shadow}/docs/STRUCTURE.md
- Orchestrator strategy: {shadow}/docs/orchestrator.md

## Orchestrator Workflow
{Full classify → research → plan → delegate → validate → ship workflow,
 adapted to this project's automation tier. Same content that goes into CLAUDE.md.}
```

Also update `MEMORY.md` in the same directory to include a pointer:
```markdown
## AI-Driven Project
- [_aidp-orchestrator.md](_aidp-orchestrator.md) — orchestrator config, shadow dir, agent roster, workflow
```

Also write the orchestrator strategy details to `{shadow}/docs/orchestrator.md`.

### 1. Generate CLAUDE.md (only if Phase 5 in `inRepoPhases`)

**If Phase 5 is NOT in `inRepoPhases`**: skip CLAUDE.md generation entirely. The orchestrator
workflow is fully covered by `_aidp-orchestrator.md` in project memory. Proceed to checkpoint.

Use the CLAUDE.md template from `references/templates/claude-md-template.md`.

Fill in:
- **Project name** and brief description from config
- **CONSTITUTION.md pointer** — "See _aidp-orchestrator.md in project memory for design doc path"
- **Architecture rules summary** — the 5-6 most important rules from the constitution
  - Feature-based structure
  - Barrel export rule
  - Shared independence (one-way dependency flow)
  - Server/client boundary (if applicable)
  - State management rule (if applicable)
  - Type safety requirements
- **Agent roster** — list each agent by its globally-shared name (e.g., `frontend-react` not `frontend`), role, when to delegate
- **Delegation strategy** — from the automation tier variant (see below)
- **Code navigation guidance** — only if `config.lspPlugins` is non-empty, add the `## Code Navigation` section from the template listing detected LSP plugins. Omit entirely when no LSP plugins detected.
- **Tech stack summary** — framework, key libraries, tooling
- **Task worktree conventions** (semi-auto and full-auto only) — orchestrator enters worktree, agents inherit CWD, cleanup after merge
- **Ship step** — based on automation tier and whether `gh` CLI is available (see template item 8)

**Research phase note:** The workflow now includes an Explore-agent research step. These are
ad-hoc Agent tool calls with `subagent_type: "Explore"` and `model: "sonnet"` — NOT new
persistent agent definitions. The orchestrator constructs prompts inline. No agent file needed.

### 2. Automation Tier Variants

All tiers now follow the enriched pipeline: classify → research → plan → delegate → validate → ship.
Trivial tasks short-circuit (skip research/plan). See `references/templates/claude-md-template.md`
for the full workflow sections — the template is the source of truth.

**Key differences by tier:**

| Step | Manual | Semi-auto | Full-auto |
|------|--------|-----------|-----------|
| Classify | All tiers | All tiers | All tiers |
| Research | Present findings to user | Internal | Internal |
| Plan | Always present to user | Internal (standard) / EnterPlanMode (complex) | Always internal |
| Delegate | On user approval | Autonomous | Autonomous |
| Quality gate | Report results to user | Auto-fix loop, 3 failures → escalate | Auto-fix loop, 3 failures → escalate |
| Ship | User decides | Merge + optional PR | Auto-merge to main |

**Model assignments for research Explore agents:** Always `model: "sonnet"` — fast enough for
read-only codebase exploration, cheaper than opus. Implementation agents remain sonnet,
reviewers remain opus, per agent template definitions.

The delegation workflow now uses task-scoped worktrees — see `references/templates/claude-md-template.md` for the full workflow.

### 3. Target Length

Keep CLAUDE.md under ~200 lines. It loads into every conversation — bloat costs tokens.

### 4. Show to User

Present the generated CLAUDE.md to the user for review:
"Here's the generated CLAUDE.md. Review and let me know if you'd like to adjust anything."

## Brownfield Additional

If an existing CLAUDE.md is found (check both project root and `.claude/CLAUDE.md`):
1. Read the existing file
2. Show a diff of what would change
3. Ask: "Merge these changes into your existing CLAUDE.md, replace it, or skip?"
4. If merge: combine the existing content with the new orchestrator framing
5. Write to whichever location the existing file was found (preserve project convention)

## CLAUDE.md Location

Write CLAUDE.md to the **project root** — this is Claude Code's standard auto-loaded location.
Do NOT place it in `.claude/CLAUDE.md` unless the project already uses that convention.

## Commit

```bash
git add CLAUDE.md
git commit -m "docs: add orchestrator CLAUDE.md with delegation strategy"
```

## Checkpoint

Write `{shadow}/phase-05.md`:
```
Phase 5 complete.
- _aidp-orchestrator.md written to project memory (always)
- orchestrator.md written to {shadow}/docs/orchestrator.md
- CLAUDE.md: {written at project root | skipped (not in inRepoPhases)}
- Automation framing: {manual|semi-auto|full-auto}
- Architecture rules included: {list top rules}
- Brownfield merge: {yes/no/skipped, what was preserved}
```
