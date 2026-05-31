#!/usr/bin/env node

/**
 * PostToolUse hook on EnterWorktree: symlinks dependency directories
 * from the main repo into the worktree so verify commands work without
 * reinstalling.
 *
 * Reads config.verifyConfig.depDirs (populated by agent during scaffolding).
 * Fallback: scans scope paths for node_modules + checks for .venv.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const {
  isScaffoldedProject,
  resolveMainRepoCwd,
} = require('./lib/config');
const { getDepDirs } = require('./lib/worktree-utils');

function main() {
  if (!isScaffoldedProject()) return;

  // Read hook input from stdin
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    input = {};
  }

  // Determine worktree path from multiple sources
  const worktreePath = resolveWorktreePath(input);
  if (!worktreePath) {
    process.stderr.write('[ai-driven-project] Worktree setup: could not determine worktree path\n');
    return;
  }

  // Resolve main repo root
  const mainRepoDir = resolveMainRepoFrom(worktreePath);
  if (!mainRepoDir) {
    process.stderr.write('[ai-driven-project] Worktree setup: could not determine main repo root\n');
    return;
  }

  // Get dependency dirs to symlink
  const depDirs = getDepDirs(mainRepoDir);
  if (depDirs.length === 0) return;

  let linked = 0;
  for (const dir of depDirs) {
    const src = path.join(mainRepoDir, dir);
    const dest = path.join(worktreePath, dir);

    if (!fs.existsSync(src)) continue;
    if (fs.existsSync(dest)) continue;

    // Ensure parent directory exists
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    // junction on Windows (no admin needed), symlink on Unix
    const type = process.platform === 'win32' ? 'junction' : 'dir';
    fs.symlinkSync(src, dest, type);
    linked++;
    process.stderr.write(`[ai-driven-project] Linked ${dir} → worktree\n`);
  }

  // Clean stale enforcement markers in fresh worktrees
  for (const marker of ['.aidp-verified', '.aidp-reviewed']) {
    try { fs.unlinkSync(path.join(worktreePath, marker)); } catch { /* doesn't exist */ }
  }

  // Lock the worktree to protect from parallel-session cleanup
  try {
    const lockReason = `aidp-session:${new Date().toISOString()}`;
    execSync(
      `git worktree lock --reason "${lockReason}" "${worktreePath}"`,
      { encoding: 'utf8', timeout: 5000, stdio: 'pipe', cwd: mainRepoDir }
    );
    process.stderr.write(`[ai-driven-project] Locked worktree: ${path.basename(worktreePath)}\n`);
  } catch (err) {
    // Lock may already exist (re-entering same worktree) — not fatal
    if (!err.stderr?.includes('already locked')) {
      process.stderr.write(`[ai-driven-project] Warning: could not lock worktree: ${err.message}\n`);
    }
  }

  if (linked > 0) {
    process.stderr.write(`[ai-driven-project] Worktree ready (${linked} dep dir(s) linked)\n`);
  }
}

/**
 * Determine worktree path from hook input or CWD.
 */
function resolveWorktreePath(input) {
  // 1. From PostToolUse tool_use_result
  const result = input.tool_use_result || input.result || {};
  if (typeof result === 'object') {
    const p = result.worktree_path || result.path || result.cwd;
    if (p && fs.existsSync(p)) return p;
  }
  if (typeof result === 'string' && fs.existsSync(result)) return result;

  // 2. CWD is already the worktree (PostToolUse fires after CWD change)
  const gitPath = path.resolve('.git');
  if (fs.existsSync(gitPath)) {
    try {
      if (fs.statSync(gitPath).isFile()) return process.cwd();
    } catch {}
  }

  // 3. Construct from tool input name
  if (input.tool_input?.name) {
    const mainCwd = resolveMainRepoCwd();
    const candidate = path.join(mainCwd, '.claude', 'worktrees', input.tool_input.name);
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

/**
 * Resolve main repo root from a worktree path.
 */
function resolveMainRepoFrom(worktreePath) {
  const gitPath = path.join(worktreePath, '.git');
  try {
    if (!fs.existsSync(gitPath)) return null;
    const stat = fs.statSync(gitPath);

    if (stat.isFile()) {
      const content = fs.readFileSync(gitPath, 'utf8').trim();
      const match = content.match(/^gitdir:\s*(.+)/);
      if (!match) return null;
      return path.resolve(match[1].trim(), '..', '..', '..');
    }

    return worktreePath;
  } catch {
    return null;
  }
}

// getDepDirs and fallbackDetectDepDirs moved to lib/worktree-utils.js

try {
  main();
} catch (err) {
  process.stderr.write(`[ai-driven-project] Worktree setup error: ${err.message}\n`);
}
