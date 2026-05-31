#!/usr/bin/env node

/**
 * PostToolUse hook on ExitWorktree: removes dependency symlinks/junctions
 * created by worktree-setup.js and unlocks the worktree so that
 * `git worktree remove` succeeds in the merge protocol.
 *
 * Runs AFTER ExitWorktree (CWD is back in main repo).
 * Idempotent — safe to run multiple times.
 * Non-fatal — errors logged but never block.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const {
  isScaffoldedProject,
  resolveMainRepoCwd,
} = require('./lib/config');
const { getDepDirs, parsePorcelain } = require('./lib/worktree-utils');

const EXEC_OPTS = { encoding: 'utf8', timeout: 5000, stdio: 'pipe' };

function main() {
  if (!isScaffoldedProject()) return;

  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    input = {};
  }

  // Skip if ExitWorktree already removed the directory
  if (input.tool_input?.action === 'remove') {
    process.stderr.write('[ai-driven-project] Worktree teardown: skipped (action=remove)\n');
    return;
  }

  const worktreePath = resolveWorktreePath(input);
  if (!worktreePath || !fs.existsSync(worktreePath)) {
    process.stderr.write('[ai-driven-project] Worktree teardown: no worktree path found, skipping\n');
    return;
  }

  const mainRepoDir = resolveMainRepoCwd();

  // Remove symlinked dependency directories
  const depDirs = getDepDirs(mainRepoDir);
  let removed = 0;
  for (const dir of depDirs) {
    const dest = path.join(worktreePath, dir);
    try {
      const stat = fs.lstatSync(dest);
      if (stat.isSymbolicLink()) {
        fs.unlinkSync(dest);
        removed++;
        process.stderr.write(`[ai-driven-project] Removed symlink: ${dir}\n`);
      }
    } catch { /* doesn't exist or can't stat — skip */ }
  }

  // Remove enforcement marker files
  for (const marker of ['.aidp-verified', '.aidp-reviewed']) {
    try { fs.unlinkSync(path.join(worktreePath, marker)); } catch { /* doesn't exist */ }
  }

  // Unlock the worktree (only if locked with aidp-session reason)
  try {
    const porcelain = execSync('git worktree list --porcelain', { ...EXEC_OPTS, cwd: mainRepoDir });
    const worktrees = parsePorcelain(porcelain);
    const resolved = path.resolve(worktreePath);
    const wt = worktrees.find(w => path.resolve(w.path) === resolved);

    if (wt?.locked && (wt.lockReason || '').startsWith('aidp-session:')) {
      execSync(`git worktree unlock "${worktreePath}"`, { ...EXEC_OPTS, cwd: mainRepoDir });
      process.stderr.write(`[ai-driven-project] Unlocked worktree: ${path.basename(worktreePath)}\n`);
    }
  } catch (err) {
    // May already be unlocked or worktree may not exist in git — not fatal
    if (!err.message?.includes('not locked')) {
      process.stderr.write(`[ai-driven-project] Worktree unlock warning: ${err.message}\n`);
    }
  }

  if (removed > 0) {
    process.stderr.write(`[ai-driven-project] Worktree teardown complete (${removed} symlink(s) removed)\n`);
  }
}

/**
 * Determine which worktree was just exited.
 * 1. From tool_use_result (ExitWorktree may return the path)
 * 2. Fallback: find the most-recently-locked aidp-session worktree
 */
function resolveWorktreePath(input) {
  // 1. From PostToolUse tool_use_result
  const result = input.tool_use_result || input.result || {};
  if (typeof result === 'object') {
    const p = result.worktree_path || result.path || result.cwd;
    if (p && fs.existsSync(p)) return p;
  }
  if (typeof result === 'string' && fs.existsSync(result)) return result;

  // 2. Fallback: scan git worktree list for aidp-session locked worktrees
  const mainCwd = resolveMainRepoCwd();
  const worktreeBase = path.join(mainCwd, '.claude', 'worktrees');
  try {
    const porcelain = execSync('git worktree list --porcelain', { ...EXEC_OPTS, cwd: mainCwd });
    const worktrees = parsePorcelain(porcelain);

    let bestMatch = null;
    let bestTimestamp = 0;

    for (const wt of worktrees) {
      if (!wt.locked || !wt.lockReason?.startsWith('aidp-session:')) continue;
      if (!path.resolve(wt.path).startsWith(path.resolve(worktreeBase))) continue;

      const timestamp = wt.lockReason.slice('aidp-session:'.length);
      const lockDate = new Date(timestamp);
      if (!isNaN(lockDate.getTime()) && lockDate.getTime() > bestTimestamp) {
        bestTimestamp = lockDate.getTime();
        bestMatch = wt.path;
      }
    }

    if (bestMatch) return bestMatch;
  } catch { /* fallback failed — will return null */ }

  return null;
}

try {
  main();
} catch (err) {
  process.stderr.write(`[ai-driven-project] Worktree teardown error: ${err.message}\n`);
}
