# Phase Dispatch (Shared)

This file contains the shared phase dispatch logic used by all ai-driven-project commands.

## External Dependencies

- **find-skills** — used in Phase 4 to discover skills for agents. No other skill dependencies.

## State Directory (Shadow Dir — External)

All AI state lives **outside the repo** in the shadow directory:

```
~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/
  config.json              # Tier selections, adapter, project name, framework
  delegation-manifest.json # Agent scopes, automation tier, assigned agents
  phase-01.md ... phase-08.md  # Phase checkpoints
  agent-memory/
    {agent-name}/MEMORY.md # Project-specific agent knowledge
    .recall-index/         # Vectra semantic index
  docs/
    CONSTITUTION.md        # Design principles
    orchestrator.md        # Delegation strategy + agent roster
    STRUCTURE.md           # Auto-generated codebase map
```

The shadow dir path is resolved by `config.js:resolveShadowDir()` — uses the same encoding
as Claude Code project memory paths. No files are written to the repo by default.

**Before writing config.json**, ensure the shadow dir exists:
```bash
mkdir -p {shadow_dir}
mkdir -p {shadow_dir}/docs
mkdir -p {shadow_dir}/agent-memory
```

---

## Task Tracking (progress visibility)

**Before entering the dispatch loop**, emit one `TaskCreate` per phase the scaffolder will run so the user sees checkbox-level progress. The skill owns these tasks — delegated phase subagents do NOT touch them.

**Create tasks** (skip any phase already checkpointed in `{shadow}/phase-{NN}.md` — mark those `completed` at creation, or omit):

| Phase | Subject | activeForm | Condition |
|-------|---------|-----------|-----------|
| 1 | `Phase 1: Constitution` | `Writing constitution` | always |
| 2 | `Phase 2: Directory scaffold` | `Scaffolding directories` | `inRepoPhases` includes 2 |
| 3 | `Phase 3: Enforcement` | `Setting up enforcement` | `inRepoPhases` includes 3 |
| 4 | `Phase 4: Agents` | `Building agent roster` | always |
| 5 | `Phase 5: CLAUDE.md` | `Writing CLAUDE.md` | `inRepoPhases` includes 5 |
| 6 | `Phase 6: Git hooks` | `Installing git hooks` | `inRepoPhases` includes 6 |
| 7 | `Phase 7: STRUCTURE.md` | `Generating STRUCTURE.md` | always |
| 8 | `Phase 8: Final review` | `Running final review` | always |

Use `addBlockedBy` to chain each phase on the previous one so the dependency graph reflects execution order.

**Transitions**:
- `in_progress` immediately before launching the phase subagent
- `completed` only after the subagent returns a summary AND the checkpoint `{shadow}/phase-{NN}.md` is written
- On phase failure, keep the task `in_progress` and escalate — never mark complete on failure

For **resume mode**, set already-checkpointed phases to `completed` at creation so the checklist accurately reflects prior progress.

---

## Phase Dispatch Loop (Phases 1-8)

After Phase 0 completes, iterate through phases 1-8:

For each phase:

1. **Check checkpoint** — if `{shadow}/phase-{NN}.md` exists, skip (already completed)
2. **Check phase eligibility** — if `config.mode === "convert"` and this phase is an in-repo phase (2, 3, 5, 6), check `config.inRepoPhases`. If this phase number is NOT in the array, skip it.
3. **Read references** — load the phase file, adapter, tiers, and relevant templates
4. **Launch subagent** — use the Agent tool with `subagent_type: "general-purpose"`. The subagent prompt MUST include:
   - The full content of the phase file from `${CLAUDE_PLUGIN_ROOT}/references/phases/{NN}-*.md`
   - The content of `{shadow}/config.json`
   - The shadow directory absolute path
   - Checkpoint summaries from all prior completed phases (read from `{shadow}/phase-{NN}.md`)
   - The content of the matching adapter from `${CLAUDE_PLUGIN_ROOT}/references/adapters/{adapter}.md`
   - The content of any templates referenced by the phase file
   - Explicit instruction: "You MUST use AskUserQuestion when the phase instructions say to ask the user"
   - Explicit instruction: "When done, write a checkpoint to `{shadow}/phase-{NN}.md` summarizing what was created and key decisions"
5. **Report summary** — show the subagent's returned summary to the user
6. **Proceed** to next phase

### Subagent Prompt Template

```
You are executing Phase {N}: {phase_name} of the ai-driven-project plugin.

## Shadow Directory
{shadow_dir_absolute_path}

All AI artifacts (config, memory, docs, checkpoints) live here — NOT in the repo.

## Config
{shadow}/config.json content}

## Prior Phase Summaries
{shadow}/phase-01.md content (if exists)}
{shadow}/phase-02.md content (if exists)}
...

## Adapter: {adapter_name}
{adapter file content}

## Phase Instructions
{phase file content}

## Templates
{relevant template content}

## Rules
- You MUST use AskUserQuestion to interact with the user when the phase instructions require user input
- AI artifacts (constitution, agent memory, delegation manifest, STRUCTURE.md) write to the shadow directory
- Only project infrastructure (scaffolded code, linting config, git hooks) writes to the repo
- When complete, write a checkpoint file to `{shadow}/phase-{NN}.md` with a summary of:
  - What artifacts were created (file paths)
  - Key decisions made
  - Any warnings or notes for subsequent phases
- Return a short summary (5-10 lines) of what was accomplished
```

---

## Brownfield Tool Precedence

When `config.mode === "convert"` and `config.detectedTools` contains a value for a given tool category,
phases **MUST** use the detected tool instead of the adapter default.

**Precedence rule:** `config.detectedTools.*` > adapter defaults.

| Scenario | What to use |
|----------|------------|
| `detectedTools.linter` exists | Use detected linter, not `{adapter.linter}` |
| `detectedTools.linter` absent | Fall back to adapter default |
| `config.mode === "new"` | Always use adapter defaults (no detection) |

### How to apply in subagent prompts

When building the subagent prompt for each phase, include this instruction:

> **Tool precedence**: This is a brownfield conversion. Before using any adapter-specified tool,
> check `config.detectedTools` for an override. If `detectedTools.{category}` exists, use it.
> If `detectedTools.{category}Cmd` exists, use that command instead of constructing one from the adapter.
> Only fall back to adapter defaults for categories not present in `detectedTools`.

This instruction should be included in the `## Rules` section of the subagent prompt template
(only when `config.mode === "convert"`).

---

## Reference Files

- `${CLAUDE_PLUGIN_ROOT}/references/tiers.md` — professionalism x automation tier matrix
- `${CLAUDE_PLUGIN_ROOT}/references/adapters/` — framework-specific tooling details
- `${CLAUDE_PLUGIN_ROOT}/references/phases/` — phase execution instructions
- `${CLAUDE_PLUGIN_ROOT}/references/templates/` — parameterized templates for artifacts

## Phase 0 Output Schema

Write `{shadow}/config.json`:
```json
{
  "mode": "new|convert",
  "projectName": "my-app",
  "description": "Brief description",
  "framework": "nextjs|vite-react|express|fastapi|dotnet|generic",
  "adapter": "javascript|python|dotnet|generic",
  "professionalism": "personal|business|enterprise",
  "automation": "manual|semi-auto|full-auto",
  "inRepoPhases": [2, 3, 5, 6],
  "detectedTools": {
    "linter": "tool name (omit if not detected)",
    "linterCmd": "run command (omit if not detected)",
    "formatter": "tool name",
    "formatCmd": "run command",
    "testFramework": "tool name",
    "testCmd": "run command",
    "typeChecker": "tool name",
    "typeCheckCmd": "run command",
    "gitHookManager": "tool name",
    "packageManager": "tool name",
    "architectureValidator": "tool name",
    "commitEnforcement": "tool name",
    "secretScanning": "tool name"
  },
  "lspPlugins": ["typescript-lsp"],
  "stylingApproach": "tailwind|css-modules|css-in-js|raw-css|none",
  "uiLibrary": "shadcn|radix-ui|material-ui|none",
  "accessibilityTarget": "AA|AAA|none",
  "designTokens": {
    "colors": { "primary": "#hex", "secondary": "#hex", "accent": "#hex", "background": "#hex", "foreground": "#hex" },
    "typography": { "headingFont": "sans-serif", "bodyFont": "sans-serif", "scale": "default" },
    "spacing": { "density": "default" },
    "borders": { "radius": "md" },
    "style": { "contrast": "medium", "colorTemperature": "neutral", "mood": "minimal" }
  }
}
```

**`inRepoPhases`**: Controls which phases write to the repo.
- For `mode === "new"`: always `[2, 3, 5, 6]` (all in-repo phases included)
- For `mode === "convert"`: user chooses during Phase 0 config. Empty array = zero repo footprint.
- Phases 0, 1, 4, 7, 8 always run (they write to shadow dir only)

Note: `detectedTools` is only populated when `mode === "convert"`. For `mode === "new"`, it remains `{}`.
Only include keys where a tool was actually detected.

`lspPlugins` is populated for both modes — it reflects Claude Code environment capabilities, not project tools. Empty `[]` when none detected/recommended.

`stylingApproach`, `uiLibrary`, `accessibilityTarget`, and `designTokens` are populated during Phase 0 (greenfield: user question, brownfield: auto-detection). Omit all four for non-UI projects (backend-only, CLI). `designTokens` is populated in Phase 1 via the visual design walkthrough (reference image extraction or guided questionnaire).
