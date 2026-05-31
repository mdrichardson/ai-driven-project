# Phase 4: Create Agents

Create or assign specialized AI agents with clear ownership boundaries, appropriate models, and
curated skills. Agents are stored globally in `~/.claude/agents/` and shared across projects.
Project-specific memory lives in the shadow dir.

Read tiers.md to determine agent roster based on professionalism tier.
Read the automation tier to determine agent authority and worktree usage.

## Agent Roster by Professionalism Tier

### Personal (2 agents)

| Role | Description | Model | Write Access | maxTurns |
|------|-------------|-------|-------------|----------|
| implementer | Full-stack — owns all source code | sonnet | Full | 30 |
| reviewer | Code review + boundary enforcement | opus | Read-only | 15 |

### Business (5 agents)

| Role | Description | Model | Write Access | maxTurns |
|------|-------------|-------|-------------|----------|
| frontend | Components, hooks, state, styling | sonnet | Full | 30 |
| backend | API routes, services, data layer | sonnet | Full | 30 |
| tester | Writes tests, reports bugs, does NOT fix | sonnet | Full | 25 |
| ux-reviewer | Design consistency, a11y, UX quality (UI projects only) | sonnet | Read-only | 15 |
| reviewer | Reviews boundaries + quality + security | opus | Read-only | 15 |

**Note:** `ux-reviewer` is only created for UI projects (when `config.stylingApproach` is set and not `"none"`). `browser-verifier` is only created when `config.browserVerification.enabled` is true (UI projects with a dev server). For backend-only projects, Business tier has 4 agents.

#### Optional Agents (Business/Enterprise)

| Role | Description | Model | Write Access | maxTurns | Condition |
|------|-------------|-------|-------------|----------|-----------|
| browser-verifier | Browser smoke tests, E2E test generation | sonnet | Full (`{e2eDir}/` only) | 20 | `browserVerification.enabled` |

### Enterprise (6 agents)

Business roster + :

| Role | Description | Model | Write Access | maxTurns |
|------|-------------|-------|-------------|----------|
| security-reviewer | Auth, secrets, injection, OWASP review | opus | Read-only | 15 |

## Agent Naming Convention

Agents use a `{role}-{stack}` naming pattern for cross-project reuse:
- Stack-specific: `frontend-react`, `frontend-vue`, `backend-node`, `backend-fastapi`, `tester-jest`, `tester-playwright`, `implementer-nextjs`
- Stack-agnostic: `reviewer`, `ux-reviewer`, `security-reviewer`

This means two React projects share the same `frontend-react` agent definition — only their
project-specific memory differs.

## Agent Creation Process

### 1. Scan Existing Agents

Before creating anything, scan `~/.claude/agents/` for all existing agent definitions:

```
1. List all .md files in ~/.claude/agents/
2. For each, read: name, description, skills, scope, identity section
3. Build a roster of available agents
```

### 2. For Each Role Needed (per professionalism tier):

```
a) Search the existing agent roster for agents matching this role
   - Match by role keyword in name or description (e.g., "frontend", "backend", "tester")
   - Consider stack compatibility (a frontend-react agent fits a React project)

b) Present candidates to the user:
   "For the {role} role, I found these existing agents:
    - frontend-react: React UI specialist, skills: [nextjs-app-router-patterns, tailwindcss]
    - frontend-vue: Vue UI specialist, skills: [vue-composition-api]
    Which should we use, or should I create a new one?"

c) User chooses:
   - "Use this existing agent" → record in manifest, create project memory dir, skip to step 3
   - "Not specific enough, create a variant" → fork the existing agent, customize for this stack
   - "Need a new one" → full creation flow (below)

d) For new/variant agents:
   - Suggest name: {role}-{stack} pattern
   - Use the agent templates from references/templates/agent-templates.md
   - Run find-skills (step 2.1)
   - Get user approval on the full agent definition
   - Write to ~/.claude/agents/{name}.md
```

### 2.1. Discover Skills (for new/variant agents)

Use `find-skills` to search for relevant skills for each agent:

1. Generate 2-3 search queries based on the agent's role and tech stack
2. Run `find-skills` for each query
3. Evaluate results by install count and source quality
4. Present candidates to user: "For the {agent} agent, I found these relevant skills: {list with install counts}. Which should I attach?"

**Selection criteria:**
- Only attach skills the agent will use on most invocations
- Prefer high install count + reputable source
- Don't bloat agent context with low-value skills
- It's OK for an agent to have zero skills if none meet quality threshold

**UX reviewer skill discovery** (UI projects only): Search for `frontend-design`, `web-design-guidelines`, and `accessibility` skills. These provide design system rules, web best practices, and WCAG compliance guidance respectively.

**Browser verifier** (UI projects, optional): The browser-verifier agent uses the `playwright-cli` skill (CLI, not MCP — 4x fewer tokens). Install the skill globally: `npx skills add https://github.com/microsoft/playwright-cli --skill playwright-cli -g -y`. Also install the CLI itself: `npm install -g @playwright/cli@latest`. Agents invoke via `npx playwright-cli` for reliable PATH resolution in worktrees. No per-project install needed.

### 3. Create Project-Specific Memory

For each assigned agent (whether existing or newly created):

```bash
mkdir -p {shadow}/agent-memory/{agent-name}
```

Write initial `{shadow}/agent-memory/{agent-name}/MEMORY.md`:
```markdown
# {Agent Name} Memory — {project_name}

## Conventions
(Project patterns this agent has learned — naming, structure, imports)

## Gotchas
(Non-obvious things that caused problems — workarounds, environment quirks)

## Decisions
(Architectural decisions and their rationale — why X over Y)

## Patterns
(Recurring successful approaches — reusable solutions)
```

### 4. Agent Definition Details

Each agent definition must include:

**Frontmatter:**
- `name` — lowercase with hyphens, `{role}-{stack}` pattern
- `description` — WHEN to delegate (trigger mechanism), not just what it does
- `tools` — minimally scoped (read-only agents: `Read, Grep, Glob, Bash`; impl agents: all). Include `LSP` when `config.lspPlugins` is non-empty.
- `model` — based on role (see roster above)
- `memory: project` — all agents use project-scoped memory
- `skills` — curated list from find-skills
- Do NOT include `isolation: worktree` — orchestrator manages worktrees (semi-auto/full-auto)
- `maxTurns` — hard turn limit (safety guardrail): implementation agents 30, tester 25, reviewers 15, browser-verifier 20
- `effort` — reasoning effort for opus agents only: `high` for reviewer and security-reviewer. Do not add to sonnet agents.
- `background` — `true` for parallel-safe agents (ux-reviewer, security-reviewer, browser-verifier). Do NOT set for implementation agents, tester, or main reviewer.
- `allowed-tools` — when an agent uses a CLI tool from a skill (not a project devDependency), it must invoke via `npx <tool>` rather than bare `<tool>`. npx resolves from `node_modules/.bin` → global PATH → npm cache, providing reliable resolution in worktree contexts where PATH may differ.

**Body sections:**
1. **Identity** — 1-2 sentences: who the agent is
2. **On Every Invocation** (boot sequence) — see agent-templates.md for the updated boot sequence
   that reads from `_aidp-orchestrator.md` project memory with fallback to in-repo paths
3. **Architecture Rules** — from CONSTITUTION.md
4. **Scope** — explicit "you own" and "you do NOT touch" directory lists
5. **Standards** — what "good" looks like for this agent's output
6. **UI Consistency** (frontend agents, UI projects only) — populate from config:
   - `{styling_approach}` from `config.stylingApproach` (e.g., "Use Tailwind utility classes; no custom CSS unless Tailwind can't express it")
   - `{design_tokens_location}` from Phase 2 checkpoint (e.g., `tailwind.config.ts`, `src/shared/styles/tokens.css`)
   - `{ui_library_instruction}` from `config.uiLibrary` (e.g., "Use Radix UI primitives for interactive components" or omit if none)
7. **Memory Management** — when to read/write memory (paths resolved from _aidp-orchestrator.md)

## Automation Tier Effects on Agent Instructions

Adjust the agent frontmatter and body text based on automation tier:

### Manual
- **Remove the `isolation: worktree` line** from frontmatter of ALL implementation agents
- **Remove** the "You run in an isolated worktree..." line from each agent body
- **Remove** step 0.5 ("Ensure worktree") from each agent's boot sequence
- **Remove** the "Commit" step from each agent's boot sequence
- Add to each agent: "Present your proposed changes and wait for human approval before implementing."
- Reviewer says: "Report all findings to the user"

### Semi-auto
- **Remove** `isolation: worktree` from implementation agent frontmatter
- **Change** identity line to: "You run in the orchestrator's task worktree. Do NOT commit or run git commands."
- **Remove** step 0.5 ("Ensure worktree") — orchestrator manages worktrees
- **Replace** the "Commit" step with "Report completion" — orchestrator handles git
- Reviewer: "Report findings. Critical issues block merge."

### Full-auto
- Same as semi-auto for agent frontmatter and boot sequence changes
- Reviewer: "Report findings. Critical issues block auto-merge."
- Add: "Only escalate architectural decisions to the user"

## Agent Definition Compatibility

Agent definitions work in two contexts:
- **Subagent** (Agent tool): spawned without `isolation`, inherits orchestrator's worktree CWD
- **Direct CLI** (`--agent name`): boot sequence reads `_aidp-orchestrator.md` for project context

## Confirm with User

Before writing agent files, show the roster to the user:
"Here's the planned agent setup:
- {agent1}: {description}, {model}, skills: {list} {new | existing}
- {agent2}: ...

Approve, or would you like to adjust anything?"

## Delegation Manifest

After assigning/creating all agents, write `{shadow}/delegation-manifest.json`:

```json
{
  "automation": "{manual|semi-auto|full-auto}",
  "agents": ["{agent-name-1}", "{agent-name-2}", "..."],
  "scopes": {
    "{agent-name}": {
      "paths": ["{owned-dir}/", "{other-owned-dir}/"],
      "description": "{agent role}"
    }
  },
  "skills": {
    "{agent-name-1}": ["{skill-1}", "{skill-2}"],
    "{agent-name-2}": ["commit"],
    "reviewer": []
  }
}
```

**Rules:**
- `agents` array lists ALL agents assigned to this project (by their global name)
- `scopes` only includes implementation agents (not reviewer/security-reviewer)
- Include tester ONLY if the tester owns specific test directories
- Paths must end with `/` for directory matching, or use glob patterns
- `automation` must match the project's automation tier from config.json
- `skills` maps each agent to its discovered skills from find-skills (step 2.1). Include ALL agents from the `agents` array — agents with no discovered skills get `[]`

## Semantic Recall Setup

After creating all agents and their memory directories:

1. **Build initial vector index** from agent memory files:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/recall-index.js" --all
   ```
2. Verify the index was created (`{shadow}/agent-memory/.recall-index/index.json` should exist).

## No Git Commit

Nothing from this phase is written to the repo. Agents live in `~/.claude/agents/` (user-scoped),
memory and manifest live in the shadow dir. No `git add` or `git commit` needed.

## Checkpoint

Write `{shadow}/phase-04.md`:
```
Phase 4 complete.
- Agents assigned: {list agent names — note which were existing vs newly created}
- Skills attached: {list which skills per agent}
- Automation level: {manual|semi-auto|full-auto}
- Memory directories: {shadow}/agent-memory/{each agent name}/
- Delegation manifest: {shadow}/delegation-manifest.json (enforcement active: {yes|no})
- Recall index: built at {shadow}/agent-memory/.recall-index/
```
