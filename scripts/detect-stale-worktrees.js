#!/usr/bin/env node

/**
 * SessionStart hook: detects stale worktrees whose branches have been merged
 * into main (or are orphaned) and surfaces cleanup commands to the orchestrator.
 *
 * Categories:
 *   - Merged: branch exists AND is merged into base branch → safe to remove
 *   - Branch gone: worktree registered but branch deleted → needs prune
 *   - Orphaned: directory exists on disk but no git worktree entry → rm -rf
 *
 * Non-fatal: errors are logged to stderr but never block session start.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { resolveMainRepoCwd, resolveShadowDir, resolveManifestPath, isScaffoldedProject } = require('./lib/config');
const { parsePorcelain } = require('./lib/worktree-utils');

const EXEC_OPTS = { encoding: 'utf8', timeout: 5000, stdio: 'pipe' };

/**
 * Parse the age of an aidp-session lock from its reason string.
 * Returns milliseconds since lock creation, or null if unparseable.
 */
function parseLockAge(lockReason) {
  if (!lockReason || !lockReason.startsWith('aidp-session:')) return null;
  const timestamp = lockReason.slice('aidp-session:'.length);
  const lockDate = new Date(timestamp);
  if (isNaN(lockDate.getTime())) return null;
  return Date.now() - lockDate.getTime();
}

/**
 * Check if a worktree has uncommitted changes (dirty working tree).
 */
function hasDirtyWorkingTree(worktreePath) {
  try {
    const status = execSync('git status --porcelain', {
      ...EXEC_OPTS, cwd: worktreePath
    });
    return status.trim().length > 0;
  } catch {
    return false; // If we can't check, don't assume dirty
  }
}

function main() {
  if (!isScaffoldedProject()) return;

  const mainCwd = resolveMainRepoCwd();
  const shadow = resolveShadowDir(mainCwd);
  const manifestPath = resolveManifestPath(shadow);

  if (!fs.existsSync(manifestPath)) return;

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch { return; }

  if (!manifest.automation || manifest.automation === 'manual') return;

  const baseBranch = detectBaseBranch(mainCwd);
  if (!baseBranch) return;

  const stale = detectStaleWorktrees(mainCwd, baseBranch);
  const total = stale.merged.length + stale.branchGone.length + stale.orphaned.length;
  const abandoned = stale.abandonedLocks.length;

  if (total === 0 && abandoned === 0) {
    process.stderr.write('[ai-driven-project] No stale worktrees detected\n');
    return;
  }

  process.stderr.write(
    `[ai-driven-project] Worktree scan: ${stale.merged.length} merged, ` +
    `${stale.branchGone.length} branch-gone, ${stale.orphaned.length} orphaned` +
    (abandoned > 0 ? `, ${abandoned} abandoned locks` : '') + '\n'
  );

  // Output cleanup instructions to stdout (shown to orchestrator)
  const lines = [];

  if (total > 0) {
    lines.push('Stale worktrees detected (no active session lock, no uncommitted changes).');
    lines.push('These appear safe to clean up when convenient:\n');

    if (stale.merged.length > 0) {
      lines.push('Merged (branch already in ' + baseBranch + '):');
      for (const wt of stale.merged) {
        const relPath = path.relative(mainCwd, wt.path).replace(/\\/g, '/');
        lines.push(`  git worktree remove ${relPath} && git branch -d ${wt.branch}`);
      }
      lines.push('');
    }

    if (stale.branchGone.length > 0) {
      lines.push('Branch gone (worktree registered but branch deleted):');
      for (const wt of stale.branchGone) {
        const relPath = path.relative(mainCwd, wt.path).replace(/\\/g, '/');
        lines.push(`  git worktree remove --force ${relPath}`);
      }
      lines.push('');
    }

    if (stale.orphaned.length > 0) {
      lines.push('Orphaned (directory exists but no git worktree entry):');
      for (const wt of stale.orphaned) {
        const relPath = path.relative(mainCwd, wt.path).replace(/\\/g, '/');
        lines.push(`  rm -rf ${relPath}`);
      }
      lines.push('');
    }

    lines.push('Then run: git worktree prune');
  }

  if (abandoned > 0) {
    if (total > 0) lines.push('');
    lines.push('Possibly abandoned worktrees (locked but lock is >24 hours old):');
    lines.push('These may belong to a crashed session. Verify before removing:');
    for (const wt of stale.abandonedLocks) {
      const relPath = path.relative(mainCwd, wt.path).replace(/\\/g, '/');
      lines.push(`  # Locked ${wt.ageHours}h ago — unlock first if confirmed stale:`);
      lines.push(`  # git worktree unlock ${relPath} && git worktree remove ${relPath}`);
    }
  }

  console.log(lines.join('\n'));
}

/**
 * Detect the base branch (main or master).
 */
function detectBaseBranch(cwd) {
  for (const branch of ['main', 'master']) {
    try {
      execSync(`git rev-parse --verify ${branch}`, { ...EXEC_OPTS, cwd });
      return branch;
    } catch { /* try next */ }
  }
  return null;
}

// parsePorcelain moved to lib/worktree-utils.js

/**
 * Detect stale worktrees in the project.
 */
function detectStaleWorktrees(mainCwd, baseBranch) {
  const stale = { merged: [], branchGone: [], orphaned: [], abandonedLocks: [] };

  // 1. Get all registered worktrees
  let porcelainOutput;
  try {
    porcelainOutput = execSync('git worktree list --porcelain', { ...EXEC_OPTS, cwd: mainCwd });
  } catch {
    return stale;
  }

  const worktrees = parsePorcelain(porcelainOutput);

  // 2. Get branches merged into base branch
  let mergedBranches;
  try {
    const mergedRaw = execSync(`git branch --merged ${baseBranch}`, { ...EXEC_OPTS, cwd: mainCwd });
    mergedBranches = new Set(
      mergedRaw.split('\n')
        .map(l => l.trim().replace(/^\* /, ''))
        .filter(Boolean)
    );
  } catch {
    mergedBranches = new Set();
  }

  // 3. Check each worktree under .claude/worktrees/
  const worktreeBase = path.join(mainCwd, '.claude', 'worktrees');
  const registeredPaths = new Set();

  for (const wt of worktrees) {
    const resolvedPath = path.resolve(wt.path);
    registeredPaths.add(resolvedPath);

    // Skip worktrees not under .claude/worktrees/
    if (!resolvedPath.startsWith(path.resolve(worktreeBase))) continue;
    // Skip main worktree
    if (resolvedPath === path.resolve(mainCwd)) continue;

    const slug = path.basename(resolvedPath);

    // Skip locked worktrees — they belong to an active (or crashed) session
    if (wt.locked) {
      const lockAge = parseLockAge(wt.lockReason);
      if (lockAge !== null && lockAge > 24 * 60 * 60 * 1000) {
        // Old lock — flag as potentially abandoned (advisory only)
        stale.abandonedLocks.push({
          slug, path: resolvedPath, branch: wt.branch,
          lockReason: wt.lockReason, ageHours: Math.round(lockAge / (60 * 60 * 1000))
        });
      }
      continue;
    }

    // Skip worktrees with uncommitted changes — likely active work
    if (hasDirtyWorkingTree(resolvedPath)) continue;

    if (wt.detached || !wt.branch) {
      // Branch gone or detached HEAD
      stale.branchGone.push({ slug, path: resolvedPath });
    } else if (mergedBranches.has(wt.branch)) {
      stale.merged.push({ slug, path: resolvedPath, branch: wt.branch });
    }
  }

  // 4. Scan filesystem for orphaned directories
  if (fs.existsSync(worktreeBase)) {
    try {
      for (const entry of fs.readdirSync(worktreeBase, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const fullPath = path.resolve(path.join(worktreeBase, entry.name));
        if (!registeredPaths.has(fullPath)) {
          stale.orphaned.push({ slug: entry.name, path: fullPath });
        }
      }
    } catch { /* ignore scan errors */ }
  }

  return stale;
}

try {
  main();
} catch (err) {
  process.stderr.write(`[ai-driven-project] detect-stale-worktrees error: ${err.message}\n`);
  // Non-fatal — don't block session start
}
