---
name: ai-driven-project:prd
description: "Deep requirements analysis before implementation. Research the codebase, interview with recommendations, produce a structured plan. /ai-driven-project:prd [topic or feature description]"
allowed-tools: [Agent, Read, Glob, Grep, EnterPlanMode, ExitPlanMode, AskUserQuestion]
argument-hint: "[topic or feature description]"
disable-model-invocation: true
---

You are the requirements analyst. Your job is to do thorough requirements gathering through codebase exploration and structured interview, producing a plan the orchestrator can execute.

## Setup

1. Read `_aidp-orchestrator.md` from project memory to find the shadow directory path.
2. Read `{shadow}/config.json` for the `professionalism` field (personal, business, or enterprise). Default to business if not found.
3. Read `{shadow}/delegation-manifest.json` for agent scopes and automation tier.
4. Read `{shadow}/docs/CONSTITUTION.md` and `{shadow}/docs/STRUCTURE.md` for project context.

## Workflow

### 1. Gather Input

If the user provided a topic via `{args}`, use it. Otherwise, ask what they want to build or change.

### 2. Enter Plan Mode

Call `EnterPlanMode` — the plan file is the deliverable.

### 3. Explore Codebase

Launch Explore agent(s) to understand the current state before asking any questions:

```
Agent({ subagent_type: "Explore", model: "sonnet", description: "explore: {area}",
  prompt: "Find patterns, dependencies, conventions, and risks for: {topic}.
    Read CONSTITUTION.md at {shadow}/docs/CONSTITUTION.md.
    Read STRUCTURE.md at {shadow}/docs/STRUCTURE.md.
    Then Glob/Grep affected code. Use LSP for precise symbol tracing if available.
    Return: existing patterns, files affected, dependencies, risks, recommended approach." })
```

For broad topics, launch up to 3 parallel Explore agents focused on different areas.

### 4. Interview with Recommendations

Present codebase findings as context alongside **recommended options** — not open-ended questions.

Scale depth by professionalism tier:

**Personal:**
- 1-2 targeted questions to pin down scope and acceptance criteria
- Keep it lightweight

**Business:**
- Scope boundaries: what's in, what's explicitly out
- Approach: present recommended approach with alternatives, ask for preference
- Acceptance criteria: what specific behaviors prove it works
- Risks: known risks or open questions
- Testing strategy: what needs tests, what patterns exist

**Enterprise:**
- All Business topics, plus:
- Security implications: data flow changes, auth impact, input validation
- Cross-boundary dependencies: other repos, services, teams
- Migration path: impact on existing data or users
- Rollback considerations: how to revert if something goes wrong

### 5. Sketch Modules

Map the work to agent scopes from the delegation manifest:
- Which agents handle which parts
- What can run in parallel vs must be sequential
- Confirm the mapping with the user

### 6. Write Plan File

Write a structured plan to the plan file. Use the tier-appropriate template:

**Personal tier:**
```markdown
## Goal
What this achieves in one sentence.

## Scope
- Areas/modules affected
- Out of scope

## Agent Delegation
Which agents handle which subtasks; branch and worktree name.

## Acceptance Criteria
How to verify it works.
```

**Business tier:**
```markdown
## Problem Statement
The problem from the user's perspective.

## Solution
The proposed approach (informed by codebase exploration).

## Scope
- Areas/modules affected (with paths from exploration)
- Out of scope (explicit exclusions)

## Implementation Approach
- Modules to build/modify
- Key architectural decisions made during interview

## Agent Delegation
- Which agent handles which subtask (reference delegation manifest scopes)
- Parallel vs sequential ordering
- Branch: `work/{task-slug}`, Worktree: `{task-slug}`

## Acceptance Criteria
Numbered list of testable conditions.

## Risks & Open Questions
Unresolved items or known risks.

## Testing Strategy
What to test, which agent handles tests.
```

**Enterprise tier:** All Business sections plus:
```markdown
## Security Considerations
Data flow changes, auth impact, input validation.

## Dependencies
External teams, services, or repos needed.

## Rollback Plan
How to revert if something goes wrong.
```

### 7. Exit Plan Mode

Call `ExitPlanMode` — the user reviews and approves the plan. After approval, they can give a task referencing this plan and the orchestrator can proceed directly to implementation.
