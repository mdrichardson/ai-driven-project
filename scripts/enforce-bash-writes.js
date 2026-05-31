#!/usr/bin/env node

/**
 * PreToolUse hook on Bash: blocks file-writing bash commands from the main repo
 * when not inside a task worktree. Defense-in-depth alongside enforce-delegation.
 *
 * Detection: inspects tool_input.command for file-writing patterns.
 * Only enforces for scaffolded semi-auto/full-auto projects not in a worktree.
 *
 * Patterns detected: redirects (>, >>), sed -i, heredocs (cat <<),
 * tee, git apply, patch. Also blocks git commit on main/master
 * (direct commits bypass the worktree workflow).
 *
 * Fail-closed: errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const path = require('path');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');

const HOOK = 'enforce-bash-writes';

// Patterns that indicate file-writing intent
const WRITE_PATTERNS = [
  /\s>{1,2}\s*\S/,               // > file or >> file (with whitespace before)
  /\bsed\s+(-i|--in-place)\b/,   // sed in-place edit
  /\bcat\s*<</,                   // heredoc writes
  /\btee\s+/,                     // tee to file
  /\bgit\s+apply\b/,             // git apply patch
  /\bpatch\s+/,                  // patch command
];

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};

  const command = toolInput.command || '';
  if (!command) {
    logDecision(HOOK, 'allow', { reason: 'no-command' });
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
    block(`Enforcement error: ${ctx.reason}. Fix the delegation manifest before running commands.`);
    return;
  }

  // In a worktree — all commands allowed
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

  // Block git commit on main/master (direct commits bypass worktree workflow)
  // Allow git merge — that's the orchestrator's merge step (workflow step 12)
  if (/\bgit\s+commit\b/.test(command) && !/\bgit\s+merge\b/.test(command)) {
    try {
      const branch = require('child_process')
        .execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' })
        .trim();
      if (branch === 'main' || branch === 'master') {
        // Safety net: allow git commit when completing an in-progress merge or revert
        try {
          const gitDir = require('child_process')
            .execSync('git rev-parse --git-dir', { encoding: 'utf8' })
            .trim();
          const mergeHead = path.join(gitDir, 'MERGE_HEAD');
          const revertHead = path.join(gitDir, 'REVERT_HEAD');
          if (fs.existsSync(mergeHead) || fs.existsSync(revertHead)) {
            logDecision(HOOK, 'allow', { reason: 'in-progress-merge-or-revert', branch });
            allow();
            return;
          }
        } catch { /* can't check — fall through to block */ }

        logDecision(HOOK, 'block', { reason: 'commit-on-main', branch });
        block(
          `Cannot commit directly on ${branch}. Only direct git commit is blocked — git merge is allowed.\n\n` +
          `Ship completed work:  git merge --no-ff work/<branch> -m "ship: {description}"\n` +
          `Start new work:       git checkout -b work/<task> → worktree → merge back`
        );
        return;
      }
    } catch { /* can't determine branch — fall through to other checks */ }
  }

  // We're in the main repo. Check for file-writing patterns.
  const hasWritePattern = WRITE_PATTERNS.some(pattern => pattern.test(command));
  if (!hasWritePattern) {
    logDecision(HOOK, 'allow', { reason: 'no-write-pattern' });
    allow();
    return;
  }

  // Safe redirect targets are exempt (discarding output, not writing files)
  if (/>\s*\/dev\/null\b/.test(command) || />\s*NUL\b/i.test(command)) {
    const redirectTargets = command.match(/>{1,2}\s*(\S+)/g) || [];
    const allSafe = redirectTargets.every(r => /\/dev\/null|NUL/i.test(r));
    if (allSafe) {
      logDecision(HOOK, 'allow', { reason: 'safe-redirect' });
      allow();
      return;
    }
  }

  logDecision(HOOK, 'block', { reason: 'write-pattern-detected', command: command.slice(0, 100) });
  block(
    `Enter a worktree before running file-writing commands:\n\n` +
    `  1. git checkout -b work/<task-description>\n` +
    `  2. git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>\n` +
    `  3. EnterWorktree(path: ".claude/worktrees/<task-slug>")\n` +
    `  4. Run your command from within the worktree\n\n` +
    `File-modifying bash commands require an active worktree.\n` +
    `Use git worktree add (not EnterWorktree(name:...)) so the branch is based on local HEAD, not origin/<default>.`
  );
}

try {
  main();
} catch (err) {
  handleUncaughtError(HOOK, err);
}
