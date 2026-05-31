#!/usr/bin/env node

/**
 * PreToolUse hook on Agent|EnterWorktree: blocks agent delegation and worktree
 * creation when the repo root is not on main/master or a work/* integration branch.
 *
 * Prevents branch drift — worktrees spawning from stale feature branches,
 * leftover worktree-* branches, or detached HEAD.
 *
 * Only enforces for semi-auto and full-auto automation tiers.
 * Fail-closed: errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const { execSync } = require('child_process');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');

const HOOK = 'enforce-branch';

const ALLOWED_BRANCH_PATTERNS = [
  /^main$/,
  /^master$/,
  /^work\/.+$/,
];

function main() {
  // Consume stdin (required by hook protocol)
  fs.readFileSync(0, 'utf8');

  const ctx = checkEnforcementContext();

  if (!ctx.enforce) {
    logDecision(HOOK, 'allow', { reason: ctx.reason });
    allow();
    return;
  }

  // Enforced but context error (corrupt/empty manifest) — fail-closed
  if (ctx.error) {
    logDecision(HOOK, 'block', { reason: ctx.reason, error: ctx.errorMsg });
    block(`Enforcement error: ${ctx.reason}. Fix the delegation manifest before branching.`);
    return;
  }

  // In a worktree — allow (subagent running inside a task worktree)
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

  // Get current branch
  let branch;
  try {
    branch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
  } catch (err) {
    logDecision(HOOK, 'block', { reason: 'cannot-determine-branch', error: err.message });
    block('Cannot determine current branch. Ensure you are in a git repository.');
    return;
  }

  // Check against allowed patterns
  const isAllowed = ALLOWED_BRANCH_PATTERNS.some((pattern) => pattern.test(branch));
  if (isAllowed) {
    logDecision(HOOK, 'allow', { reason: 'allowed-branch', branch });
    allow();
    return;
  }

  logDecision(HOOK, 'block', { reason: 'branch-drift', branch });
  block(
    `Branch drift: repo is on "${branch}", but agents must run from main, master, or a work/* integration branch.\n` +
    `Fix: git checkout main && git checkout -b work/<task-description>`
  );
}

try {
  main();
} catch (err) {
  handleUncaughtError(HOOK, err);
}
