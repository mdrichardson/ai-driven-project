/**
 * Generates the full `_aidp-orchestrator.md` content for a project.
 * Pure template — no file I/O. Dynamic section builders live in orchestrator-template-parts.js.
 */

const {
  STACK_MAP,
  getAllAgentNames,
  getSkillsForAgent,
  buildVerifyConfig,
  formatVerifyCommands,
} = require('./orchestrator-config');
const {
  getTierGuidance,
  buildParallelRules,
  buildTesterSteps,
  buildBrowserVerifySteps,
  buildDelegationPromptSection,
  buildBootCacheNote,
} = require('./orchestrator-template-parts');

function generateOrchestrator(config, manifest, shadow) {
  const agentNames = getAllAgentNames(config, manifest);
  const stackMap = STACK_MAP[config.framework] || {};

  const agentRows = agentNames.map(name => {
    const defName = stackMap[name] || name;
    const scope = manifest.scopes[name];
    const model = name === 'reviewer' ? 'opus' : 'sonnet';
    const skills = getSkillsForAgent(defName, manifest, name);
    const scopeDesc = scope ? scope.paths.join(', ') : '(read-only)';
    return `| ${name} | ${defName}.md | ${model} | ${scopeDesc} | ${skills.join(', ') || '—'} |`;
  }).join('\n');

  const verifyConfig = buildVerifyConfig(config);
  const verifyText = formatVerifyCommands(verifyConfig);

  const scopeNames = Object.keys(manifest.scopes || {}).filter(n => n !== 'tester');
  const parallelRules = buildParallelRules(scopeNames);
  const tier = getTierGuidance(config.professionalism);

  const hasTester = config.professionalism === 'business' || config.professionalism === 'enterprise';
  const hasBrowserVerify = !!(config.browserVerification?.enabled);
  const hasUIAgent = agentNames.includes('ui-compose') || agentNames.includes('ux-reviewer');

  const testerSteps = buildTesterSteps(hasTester);
  const browserVerifySteps = buildBrowserVerifySteps(hasTester, hasBrowserVerify, hasUIAgent, config);
  const delegationPromptSection = buildDelegationPromptSection(hasUIAgent, agentNames);
  const bootCacheNote = buildBootCacheNote(hasUIAgent);

  const sGate = (hasTester ? 10 : 8) + (hasBrowserVerify ? 1 : 0);
  const sReview = sGate + 1;
  const sExit = sReview + 1;
  const sMerge = sExit + 1;
  const sEscalate = sMerge + 1;

  const designBlock = hasUIAgent ? '\\\\n\\\\n## Design Snippet (ui-compose only)\\\\n{excerpt}' : '';
  const designPath = hasUIAgent ? `\n- Design: \`${shadow}/docs/DESIGN.md\`` : '';

  return `---
name: aidp-orchestrator
description: AI-driven project orchestrator — ${config.projectName} (${config.automation} tier)
type: reference
---

## Shadow Directory
${shadow}

## Assigned Agents
| Agent | Definition | Model | Scope | Skills |
|-------|-----------|-------|-------|--------|
${agentRows}

## Agent Boot
All agents read \`_aidp-orchestrator.md\` (this file) on startup to find paths.
Agent memory: \`${shadow}/agent-memory/{name}/MEMORY.md\`

${bootCacheNote}

## Project Docs
- Constitution: \`${shadow}/docs/CONSTITUTION.md\`
- Structure: \`${shadow}/docs/STRUCTURE.md\`${designPath}

${delegationPromptSection}

## Delegation Enforcement
Plugin hooks enforce this workflow automatically:
- Agent() calls require an active worktree (except Explore, Plan, reviewer, plan-reviewer)
- Source file edits require an active worktree (root-level config is exempt)
- Bash file writes require an active worktree
- Branch must be main, master, or work/* before creating worktrees
- Plan review offered via AskUserQuestion before ExitPlanMode (tier-based: personal=haiku, business=haiku+sonnet, enterprise=sonnet+opus)
- ExitWorktree blocked until reviewer has run (commit-hash verified — new commits require re-review)
- ExitWorktree blocked until ALL verify commands pass (zero errors — pre-existing included)
- Manifest: \`${shadow}/delegation-manifest.json\`

To start implementation: branch → EnterWorktree → delegate → commit → gate → review → ExitWorktree.

## Orchestrator Workflow

You are an autonomous orchestrator. ALL implementation work MUST go through task-scoped worktrees — no exceptions. Merge when tests pass.

**Why:** Multiple orchestrator sessions may run concurrently. Each task gets its own worktree, preventing conflicts and lost work. Agents share the worktree within a task because their scopes don't overlap.

### On Receiving Any Task

1. **Classify** — assess complexity and clarity:
   - *Trivial* (exact file/location known, single agent scope): skip to step 4
   - *Standard + detailed* (clear scope, behavior, and acceptance criteria): proceed to step 2
   - *Standard + vague* (area identifiable but scope/behavior unclear): \`EnterPlanMode\` → step 2
   - *Complex* (unclear scope, cross-boundary, architectural): \`EnterPlanMode\` → step 2
   A task is **vague** when you cannot decompose it into agent-scoped subtasks without guessing.
   Vague/complex tasks enter plan mode even in autonomous operation — the human is present and you need their input to resolve ambiguity. After \`ExitPlanMode\`, resume autonomous execution.

2. **Research & Requirements** — explore first, then clarify:
   - Launch read-only sonnet Explore agent(s) to understand affected areas, patterns, and risks:
     \`\`\`
     Agent({ subagent_type: "Explore", model: "sonnet", description: "explore: {area}",
       prompt: "Find patterns, dependencies, conventions, and risks for: {task}.
         Read CONSTITUTION.md, STRUCTURE.md, then Glob/Grep affected code. Use LSP for precise symbol tracing if available.
         Return: existing patterns, files affected, dependencies, risks, recommended approach." })
     \`\`\`
     Standard: 1 focused Explore agent | Complex: up to 3 parallel, one per domain
   - If in plan mode (${tier.label}): present findings with **recommended options** (not open-ended questions).
     ${tier.items}
     Write structured requirements to the plan file.
   - If not in plan mode: synthesize findings internally, proceed to step 3.

3. **Plan** — decompose into agent-scoped subtasks with dependency ordering:
   - Reference the Assigned Agents table above for available agents and their scopes
   - If in plan mode, write the plan file with these sections:
     a. **Scope** — directories/modules affected (reference agent scope paths)
     b. **Approach** — what changes and why
     c. **Agent delegation** — which agent handles which subtask (must match Assigned Agents scopes), parallel vs sequential ordering
     d. **Worktree** — branch name (\`work/{task-slug}\`) and worktree name
     e. **Acceptance criteria** — how to verify (specific commands or behaviors)
   - If not in plan mode: synthesize internally
   - Include research context (≤15 lines) in each agent's delegation prompt.
   - **Plan Review** — before calling \`ExitPlanMode\`, present the user with a choice via \`AskUserQuestion\`:
     - "Finalize plan" → proceed to \`ExitPlanMode\`
     - "Review first" → spawn plan-reviewer agents, then finalize
     If the user picks review, spawn agents **in parallel** based on professionalism tier. Reviewers are read-only — they return findings, they do NOT edit the plan.
     - Personal: haiku | Business: haiku + sonnet | Enterprise: sonnet + opus
     \`\`\`
     Agent({ model: "{model}", description: "plan-reviewer:{model}: {task-slug}",
       prompt: "Review the plan at {path}. Check soundness, intent capture, edge cases.
         Context: user asked for '{original request}'.
         Project docs: ${shadow}/docs/CONSTITUTION.md, ${shadow}/docs/STRUCTURE.md
         Return: Approved | Concerns (list each with severity and suggested fix)" })
     \`\`\`
     After all reviewers return, synthesize findings — update plan where warranted, present unresolved questions with recommended options. Then \`ExitPlanMode\`.

4. **Sync main and branch** — update local main from origin, then create the integration branch:
   \`\`\`
   git checkout main
   git pull --ff-only             # skip if no remote; on divergence, escalate to user (do NOT auto-merge/rebase)
   git checkout -b work/<task-description>
   \`\`\`
   Syncing first guarantees the worktree starts from a base that includes everything on \`origin/main\`. If \`git pull --ff-only\` fails because local main and \`origin/main\` have diverged, stop and escalate — the user decides whether to merge or rebase.

5. **Create and enter worktree** — create from local HEAD, then enter by path:
   \`\`\`
   git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>
   EnterWorktree(path: ".claude/worktrees/<task-slug>")
   \`\`\`
   \`git worktree add\` branches from HEAD (the \`work/<task>\` integration branch, which includes all local-ahead commits). Do **not** use \`EnterWorktree(name: ...)\` — that form bases the new branch on \`origin/<default>\` and silently drops local commits.

6. **Delegate** — implementation agents WITHOUT \`isolation\` (they inherit the worktree CWD). Construct the prompt per **Delegation Prompt Construction** above:
   \`\`\`
   Agent({ description: "{agent-name}: {task-slug}",
     prompt: "{task}\\n\\n## Constitution Rules\\n{excerpt}\\n\\n## Structure Snippet\\n{excerpt}${designBlock}\\n\\n## Research Context\\n{synthesized findings}\\n\\n## Rules\\n- The orchestrator handles all git operations — focus only on code changes\\n- The orchestrator manages worktree lifecycle — work in the current directory\\n- Validate: lint your changed files only" })
   \`\`\`
   ${parallelRules}

### Agent Lifecycle Rules
- Spawned agents are **one-shot** — they execute once, return results, and their agent ID expires.
- Always **spawn a fresh Agent()** for remaining work — pass context from the previous agent's results.
- Break large tasks into **completable chunks** — give each agent a scope it can finish in one pass.

### Task Tracking (progress visibility)
Emit \`TaskCreate\` items per workflow phase so the user sees checkbox-level progress. The orchestrator owns these tasks — do **not** ask delegated agents to touch them.

**Create at step 3 (Plan)** — or at step 4 for trivial tasks that skip planning. One task per phase of the current user request (omit phases your roster doesn't include):
- \`Research & plan: {slug}\` (only if Explore/plan mode ran)
- \`Implement: {slug}\` — one per implementation agent when running in parallel (e.g. ${scopeNames.length > 1 ? scopeNames.slice(0, 2).join(' + ') : 'frontend + backend'})
- \`Test: {slug}\`${hasTester ? ' (tester in roster)' : ' (skip — no tester agent)'}
- \`Browser verify: {slug}\`${hasBrowserVerify ? ' (only when UI changed substantially)' : ' (skip — browser verification not enabled)'}
- \`Quality gate: {slug}\`
- \`Review: {slug}\` — one per reviewer (reviewer${config.professionalism === 'enterprise' ? ', security-reviewer' : ''})
- \`Merge & ship: {slug}\`

Set \`activeForm\` to present-continuous (e.g. \`"Implementing {slug}"\`) so the spinner reads naturally. Use \`addBlockedBy\` to encode ordering: tests block on implement, gate blocks on earlier phases, review blocks on gate, merge blocks on review. Parallel implementation agents are peers — no mutual blockers.

**Transitions**: \`in_progress\` when entering the step, \`completed\` only when it passes on its own terms. On fix loops, re-set the affected task to \`in_progress\` (or create a new \`Fix: {slug}\` task if scope is substantial). Never \`completed\` while tests fail or a reviewer flagged Critical.

**Skip entirely** for pure orchestrator-direct edits (root-level config, single-line fixes handled without delegation) — too short to benefit.

7. **Commit implementation** — after ALL agents return: \`git add\` + \`git commit\`
${testerSteps}${browserVerifySteps}

${sGate}. **Quality gate** — verify: ${verifyText}
   ALL must pass with zero errors — pre-existing errors are your responsibility to fix.
   On failure: delegate fix (include ALL error output, not just new errors) → commit → re-verify. 3 failures → escalate.

${sReview}. **Review** — reviewer agent on \`git diff main...HEAD\`. Include snippet blocks per **Delegation Prompt Construction**:
   \`\`\`
   Agent({ description: "reviewer: <task-slug>",
     prompt: "Review git diff main...HEAD. Check code quality, architecture boundaries, security.\\n\\n## Constitution Rules\\n{excerpt}\\n\\n## Structure Snippet\\n{excerpt}\\n\\nReturn: Critical (must fix) | Warnings (should fix) | Suggestions | Approved" })
   \`\`\`
   **Review-fix loop:** Critical findings → delegate fix to responsible agent → re-commit → re-gate (step ${sGate}) → re-review (step ${sReview}). Max 2 cycles, then escalate.
   Warnings: log and proceed. Clean/Approved: proceed.

${sExit}. **Exit worktree** — \`ExitWorktree(action: "keep")\`

${sMerge}. **Merge and ship** — merge worktree branch to integration branch, then to main (see Merge Protocol)

${sEscalate}. **Escalate** — only involve user for architectural decisions or merge conflicts

### Merge Protocol
1. Exit worktree: \`ExitWorktree(action: "keep")\` — plugin hook auto-removes dep symlinks and unlocks
2. Merge worktree to integration: \`git merge --no-ff <worktree-branch> -m "merge: {task description}"\`
   - If conflicts: \`git merge --abort\` and escalate to user
3. Run verify commands after merge
4. Clean up worktree: \`git worktree remove .claude/worktrees/<task-slug>\`
   - If it fails: \`rm -rf .claude/worktrees/<task-slug> && git worktree prune\`
5. Clean up worktree branch: \`git branch -d <worktree-branch>\`
6. Ship to main: \`git checkout main && git pull --ff-only\` (skip pull if no remote)
7. Merge to main: \`git merge --no-ff work/<task> -m "ship: {task description}"\`
   - If conflicts: \`git merge --abort\`, \`git checkout work/<task>\`, and escalate to user
8. Post-ship verify: run verify commands on main
    - If verify fails: \`git revert --no-edit -m 1 HEAD\` and escalate with failure details
9. Clean up integration branch: \`git branch -d work/<task>\`

### Multi-Root Safety
1. Each orchestrator MUST work on its own integration branch — NOT directly on main
2. Name branches descriptively: \`work/<your-task-description>\`
3. Enter worktree from that branch — the worktree branches off your integration branch
4. Merge to main only when all work is complete and tested

### Orchestrator Direct-Edit Scope
The orchestrator edits these files directly (root-level config and docs):
- CLAUDE.md, README.md, .gitignore, package.json — root config only
- .claude/ and memory/ directory contents
- Git operations (add, commit, merge, branch)

All other files go through: Branch → EnterWorktree → Delegate → Commit → Gate → Review → ExitWorktree.
Every source file change — including one-line fixes — goes through an agent in a worktree.

## Memory Maintenance
- Agents receive auto-injected recalled memories (semantic search of their memory files) when delegated
- Run \`/recall-index --all\` after any session where agents updated memory files (step 8 of multiple tasks)
- Run \`/recall-index {agent-name}\` to re-index a single agent after significant memory updates
- Run \`/compact\` when any agent's MEMORY.md exceeds ~150 lines — consolidates + distills WISDOM.md
- Agent memories live in: \`${shadow}/agent-memory/\`
- Recall index: \`${shadow}/agent-memory/.recall-index/\`
`;
}

module.exports = { generateOrchestrator };
