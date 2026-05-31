#!/usr/bin/env node

/**
 * PreToolUse hook on Agent: blocks ALL agent delegation from the main repo
 * when not inside a task worktree. Default-block with narrow exemptions.
 *
 * Detection: in a git worktree, .git is a file (not a directory).
 * If .git is a directory, we're in the main repo = root orchestrator.
 * If .git is a file, we're in a worktree = allow.
 *
 * Exemptions:
 *   - Explore and Plan subagent types (read-only)
 *   - Reviewer agents (read-only, run on git diff from main)
 *   - Plan-reviewer agents (read-only, run before worktree entry)
 *   - Manual automation tier
 *   - Non-scaffolded projects (no config.json in shadow dir)
 *
 * Only enforces for semi-auto and full-auto automation tiers.
 * Fail-closed: errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');

const HOOK = 'enforce-worktree';

// Subagent types that are read-only and exempt from worktree requirement
const EXEMPT_SUBAGENT_TYPES = new Set(['Explore', 'Plan']);

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};

  // Read-only subagent types pass through
  const subagentType = toolInput.subagent_type || '';
  if (EXEMPT_SUBAGENT_TYPES.has(subagentType)) {
    logDecision(HOOK, 'allow', { reason: 'read-only-subagent', subagentType });
    allow();
    return;
  }

  const ctx = checkEnforcementContext();

  if (!ctx.enforce) {
    logDecision(HOOK, 'allow', { reason: ctx.reason });
    allow();
    return;
  }

  // Enforced but context error (corrupt/empty manifest) — fail-closed
  if (ctx.error) {
    logDecision(HOOK, 'block', { reason: ctx.reason, error: ctx.errorMsg });
    block(`Enforcement error: ${ctx.reason}. Fix the delegation manifest before spawning agents.`);
    return;
  }

  // In a worktree — all agents allowed
  if (ctx.inWorktree) {
    logDecision(HOOK, 'allow', { reason: 'in-worktree' });
    allow();
    return;
  }

  // No .git on an enforced project — ambiguous state, fail-closed
  if (!ctx.gitDetected) {
    logDecision(HOOK, 'block', { reason: 'no-git-detected' });
    block('Cannot determine git state. Ensure you are in the project root directory.');
    return;
  }

  // We're in the main repo. Only read-only agents pass through.
  const description = (toolInput.description || '').toLowerCase();

  // Reviewer is read-only — allowed from main repo (ad-hoc reviews) or worktree (standard workflow)
  if (description.startsWith('reviewer:') || description.startsWith('reviewer ')) {
    logDecision(HOOK, 'allow', { reason: 'reviewer-agent', description });
    allow();
    return;
  }

  // Plan-reviewer is read-only — runs from main repo before worktree entry
  if (description.startsWith('plan-reviewer:')) {
    logDecision(HOOK, 'allow', { reason: 'plan-reviewer-agent', description });
    allow();
    return;
  }

  // Block all other Agent() calls — enter a worktree first
  logDecision(HOOK, 'block', { reason: 'not-in-worktree', description: toolInput.description, subagentType });
  block(
    `Enter a worktree before delegating agents:\n\n` +
    `  1. git checkout -b work/<task-description>\n` +
    `  2. git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>\n` +
    `  3. EnterWorktree(path: ".claude/worktrees/<task-slug>")\n` +
    `  4. Agent({ description: "...", prompt: "..." })\n\n` +
    `All agent delegation (except Explore, Plan, reviewer, plan-reviewer) requires an active worktree.\n` +
    `Use git worktree add (not EnterWorktree(name:...)) so the branch is based on local HEAD, not origin/<default>.`
  );
}

try {
  main();
} catch (err) {
  handleUncaughtError(HOOK, err);
}
