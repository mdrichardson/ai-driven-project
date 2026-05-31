/**
 * Generates the compact inline orchestrator rules for CLAUDE.md.
 * Contains only what the agent MUST have in context to follow the workflow.
 * Full details remain in _aidp-orchestrator.md.
 */

const {
  STACK_MAP,
  getAllAgentNames,
  buildVerifyConfig,
  formatVerifyCommandsCompact,
} = require('./orchestrator-config');

function generateInlineRules(config, manifest) {
  const agentNames = getAllAgentNames(config, manifest);
  // eslint-disable-next-line no-unused-vars
  const stackMap = STACK_MAP[config.framework] || {};

  const agentRows = agentNames.map(name => {
    const scope = manifest.scopes[name];
    const model = name === 'reviewer' ? 'opus' : 'sonnet';
    const scopeDesc = scope ? scope.paths.join(', ') : '(read-only)';
    return `| ${name} | ${scopeDesc} | ${model} |`;
  }).join('\n');

  const scopeNames = Object.keys(manifest.scopes || {}).filter(n => n !== 'tester');
  let parallelNote = '';
  if (scopeNames.length > 1) {
    parallelNote = `\n${scopeNames.join(' + ')} can run in parallel. Merge ALL before delegating tester.`;
    const hasFrontend = scopeNames.some(n => /frontend|wear/.test(n));
    const hasBackend = scopeNames.some(n => /backend|phone/.test(n));
    if (hasFrontend && hasBackend) {
      parallelNote += '\nCross-layer: (1) type-first: write shared types → delegate both → type checker validates; (2) discovery: backend first → export types → frontend; (3) contract-first: write full API contract → delegate both.';
    }
  }

  const verifyConfig = buildVerifyConfig(config);
  const verifyCompact = formatVerifyCommandsCompact(verifyConfig);

  const hasTester = config.professionalism === 'business' || config.professionalism === 'enterprise';
  const hasBV = !!(config.browserVerification?.enabled);
  const iGate = (hasTester ? 10 : 8) + (hasBV ? 1 : 0);
  const iReview = iGate + 1;
  const iExit = iReview + 1;
  const iMerge = iExit + 1;
  const iEscalate = iMerge + 1;
  const inlineTesterSteps = hasTester
    ? `\n8. **Delegate tester** — in the SAME worktree, AFTER committing implementation\n9. **Commit tests** — \`git add\` + \`git commit\``
    : '';
  const iBV = hasTester ? 10 : 8;
  const inlineBrowserVerify = hasBV
    ? `\n${iBV}. **Browser verify** (if UI files changed + changes are substantial) — delegate browser-verifier, commit generated E2E tests. Skip for cosmetic/trivial UI changes (<20 lines in 1-2 files).`
    : '';

  return `<!-- aidp-orchestrator-start -->
## AI-Driven Project Orchestrator

**Session agent active** — read \`_aidp-orchestrator.md\` from project memory for project-specific config (shadow dir, verify commands, docs).

### Assigned Agents
| Agent | Scope | Model |
|-------|-------|-------|
${agentRows}

### Workflow (mandatory for ALL implementation)
1. **Classify** — trivial (skip to 4) | standard | vague/complex (\`EnterPlanMode\`)
2. **Research** — Explore agent(s) to understand affected areas
3. **Plan** — decompose into agent-scoped subtasks
4. **Sync main and branch** — \`git checkout main && git pull --ff-only\` (skip pull if no remote; on divergence, escalate — do NOT auto-merge/rebase) then \`git checkout -b work/<task-description>\`
5. **Create and enter worktree** — \`git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>\` then \`EnterWorktree(path: ".claude/worktrees/<task-slug>")\` (use \`worktree add\` so the branch is based on local HEAD, not origin/<default>)
6. **Delegate** — Agent() calls WITHOUT \`isolation\` (agents inherit worktree CWD). Prompts MUST include \`## Constitution Rules\` and \`## Structure Snippet\` sections (paste from session-cached docs) so agents can skip their own file reads. Add \`## Design Snippet\` when delegating to ui-compose/ux-reviewer.${parallelNote}
7. **Commit** — after ALL agents return: \`git add\` + \`git commit\`${inlineTesterSteps}${inlineBrowserVerify}
${iGate}. **Quality gate** — ${verifyCompact}. ALL must pass (zero errors, including pre-existing). 3 failures → escalate
${iReview}. **Review** — reviewer agent on \`git diff main...HEAD\`. Review-fix loop: Critical → fix → re-commit → re-gate → re-review (max 2 cycles)
${iExit}. **Exit worktree** — \`ExitWorktree(action: "keep")\`
${iMerge}. **Merge and ship** — merge worktree → integration branch → main. Conflict check at each merge, verify after each, revert main on failure. Worktree cleanup (unlock + remove + branch -d) then integration branch cleanup. See Merge Protocol in \`_aidp-orchestrator.md\`
${iEscalate}. **Escalate** — user only for architectural decisions or merge conflicts

### Enforcement (hooks auto-enforce — these WILL block you)
- Agent() calls blocked without active worktree (except Explore, Plan, reviewer, plan-reviewer)
- Write/Edit blocked on subdirectory files without active worktree
- Bash file writes blocked without active worktree
- Branch must be main/master/work/* before worktree creation
- Plan review offered via AskUserQuestion before ExitPlanMode (user chooses: finalize or review first)
- ExitWorktree blocked until reviewer has run (commit-hash verified — new commits require re-review)
- ExitWorktree blocked until ALL verify commands pass (zero errors — pre-existing included)

### Direct-Edit Scope (orchestrator only, no worktree needed)
Root config: CLAUDE.md, README.md, .gitignore, package.json | .claude/ | memory/ | git ops

**All other files: Branch → EnterWorktree → Delegate → Commit → Gate → Review → ExitWorktree**
Every source file change — including one-line fixes — goes through an agent in a worktree.

### Agent Lifecycle
Agents are one-shot. Always spawn fresh Agent() for remaining work. No \`isolation\` param — agents inherit worktree CWD.

### Task Tracking
Emit \`TaskCreate\` at step 3 (Plan), one per phase: Implement (one per parallel agent)${hasTester ? ', Test' : ''}${hasBV ? ', Browser verify' : ''}, Quality gate, Review, Merge. Use \`addBlockedBy\` for ordering. Update to \`in_progress\` when entering each step, \`completed\` on pass. Never \`completed\` while tests fail or reviewer flagged Critical. Orchestrator owns tasks — agents don't touch them. Skip for orchestrator-direct edits.

**Before your first task each session**, read \`_aidp-orchestrator.md\` from project memory — it is the authoritative workflow source and may be more current than these inline rules.
<!-- aidp-orchestrator-end -->`;
}

module.exports = { generateInlineRules };
