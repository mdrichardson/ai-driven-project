#!/usr/bin/env node

/**
 * PreToolUse hook on ExitWorktree: blocks exit unless the reviewer agent has run
 * and no new commits were made after the review.
 *
 * Short-circuit: if there are no commits ahead of the base branch (main/master),
 * there is nothing to review — allow exit immediately.
 *
 * Detection: looks for .aidp-reviewed marker file written by track-reviewer.js.
 * The marker contains the HEAD commit hash at review time. If HEAD has advanced
 * since review (fix commits), the marker is stale and re-review is required.
 *
 * Fail-closed: parse errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');

const HOOK = 'enforce-review-gate';
const MARKER_FILE = '.aidp-reviewed';

function main() {
  // Parse stdin (hook protocol)
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    input = {};
  }

  // Skip on remove — worktree is being discarded/deleted, nothing to review
  if (input?.tool_input?.action === 'remove') {
    logDecision(HOOK, 'allow', { reason: 'remove-action' });
    allow();
    return;
  }

  const ctx = checkEnforcementContext();

  if (!ctx.enforce) {
    logDecision(HOOK, 'allow', { reason: ctx.reason });
    allow();
    return;
  }

  // Enforced but context error — fail-closed
  if (ctx.error) {
    logDecision(HOOK, 'block', { reason: ctx.reason, error: ctx.errorMsg });
    block(`Enforcement error: ${ctx.reason}. Fix the delegation manifest before exiting worktree.`);
    return;
  }

  // Not in a worktree — nothing to enforce (ExitWorktree would fail anyway)
  if (!ctx.inWorktree) {
    logDecision(HOOK, 'allow', { reason: 'not-in-worktree' });
    allow();
    return;
  }

  // No commits ahead of base branch — nothing to review, allow exit
  // Covers: read-only exploration, accidental worktree entry, config-only edits
  const baseBranch = detectBaseBranch();
  if (baseBranch) {
    try {
      const count = execSync(`git rev-list --count ${baseBranch}..HEAD`, {
        encoding: 'utf8',
        timeout: 5000,
      }).trim();
      if (count === '0') {
        logDecision(HOOK, 'allow', { reason: 'no-commits-ahead', baseBranch });
        allow();
        return;
      }
    } catch (err) {
      // Can't determine commit count — fall through to marker check (fail-closed)
      logDecision(HOOK, 'warn', { reason: 'rev-list-failed', baseBranch, error: err.message });
    }
  } else {
    logDecision(HOOK, 'warn', { reason: 'no-base-branch-detected' });
  }

  // Check for review marker
  const markerPath = path.resolve(MARKER_FILE);

  if (!fs.existsSync(markerPath)) {
    logDecision(HOOK, 'block', { reason: 'no-review-marker' });
    block(
      `Review required before exiting worktree.\n\n` +
      `Run the reviewer agent first:\n` +
      `  Agent({ description: "reviewer: <task>",\n` +
      `    prompt: "Review git diff main...HEAD for code quality, architecture, and security." })\n\n` +
      `If the reviewer finds Critical issues, fix them (re-commit → re-gate → re-review) before exiting.`
    );
    return;
  }

  // Parse marker
  let marker;
  try {
    marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  } catch (err) {
    logDecision(HOOK, 'block', { reason: 'marker-parse-error', error: err.message });
    block(`Review marker is corrupt. Delete .aidp-reviewed and re-run the reviewer agent.`);
    return;
  }

  if (!marker.head) {
    logDecision(HOOK, 'block', { reason: 'marker-missing-head' });
    block(`Review marker is invalid (no commit hash). Delete .aidp-reviewed and re-run the reviewer agent.`);
    return;
  }

  // Compare marker HEAD to current HEAD
  let currentHead;
  try {
    currentHead = execSync('git rev-parse HEAD', { encoding: 'utf8', timeout: 5000 }).trim();
  } catch (err) {
    logDecision(HOOK, 'block', { reason: 'git-rev-parse-failed', error: err.message });
    block(`Cannot determine current HEAD. Ensure you are in a git repository.`);
    return;
  }

  if (marker.head !== currentHead) {
    logDecision(HOOK, 'block', { reason: 'head-mismatch', reviewedHead: marker.head, currentHead });
    block(
      `Code changed since last review (HEAD advanced).\n\n` +
      `Reviewed: ${marker.head.slice(0, 8)}\n` +
      `Current:  ${currentHead.slice(0, 8)}\n\n` +
      `Re-run the reviewer agent to review the latest changes:\n` +
      `  Agent({ description: "reviewer: <task>",\n` +
      `    prompt: "Review git diff main...HEAD for code quality, architecture, and security." })`
    );
    return;
  }

  logDecision(HOOK, 'allow', { reason: 'review-verified', head: currentHead });
  allow();
}

/**
 * Detect the base branch (main or master) by checking which ref exists.
 * Returns the branch name or null if neither is found.
 */
function detectBaseBranch() {
  for (const branch of ['main', 'master']) {
    try {
      execSync(`git rev-parse --verify ${branch}`, { encoding: 'utf8', timeout: 5000, stdio: 'pipe' });
      return branch;
    } catch { /* branch doesn't exist, try next */ }
  }
  return null;
}

try {
  main();
} catch (err) {
  handleUncaughtError(HOOK, err);
}
