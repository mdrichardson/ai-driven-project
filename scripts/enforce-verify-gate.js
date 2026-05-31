#!/usr/bin/env node

/**
 * PreToolUse hook on ExitWorktree: blocks exit unless ALL verify commands pass.
 * Runs before enforce-review-gate.js — verify must pass before review matters.
 *
 * Verify commands are resolved via buildVerifyConfig (supports both explicit
 * verifyConfig and legacy detectedTools fallback).
 * Results are cached via .aidp-verified marker file (HEAD hash).
 * If HEAD hasn't changed since last successful verify, skip re-running.
 *
 * Short-circuits for: action="remove", not scaffolded, manual tier,
 * not in worktree, no commits ahead, no verify commands configured.
 *
 * Fail-closed: parse errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');
const { resolveConfigPath } = require('./lib/config');
const { buildVerifyConfig } = require('./lib/orchestrator-generator');

const HOOK = 'enforce-verify-gate';
const MARKER_FILE = '.aidp-verified';
const PER_COMMAND_TIMEOUT = 60_000; // 60s per command

function main() {
  // Parse stdin (hook protocol)
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    input = {};
  }

  // Skip on remove — worktree is being discarded/deleted, nothing to merge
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

  // No commits ahead of base branch — nothing to verify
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
      // Can't determine commit count — fall through to verify (fail-closed)
      logDecision(HOOK, 'warn', { reason: 'rev-list-failed', baseBranch, error: err.message });
    }
  } else {
    logDecision(HOOK, 'warn', { reason: 'no-base-branch-detected' });
  }

  // Load verify config from project config.json
  let config;
  try {
    const configPath = resolveConfigPath(ctx.shadow);
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (err) {
    logDecision(HOOK, 'block', { reason: 'config-read-error', error: err.message });
    block(`Cannot read project config: ${err.message}. Fix the config before exiting worktree.`);
    return;
  }

  // Use buildVerifyConfig for legacy project support (detectedTools fallback)
  const verifyConfig = buildVerifyConfig(config);
  const commands = verifyConfig.commands || [];

  if (commands.length === 0) {
    logDecision(HOOK, 'allow', { reason: 'no-verify-commands' });
    allow();
    return;
  }

  // Get current HEAD
  let currentHead;
  try {
    currentHead = execSync('git rev-parse HEAD', { encoding: 'utf8', timeout: 5000 }).trim();
  } catch (err) {
    logDecision(HOOK, 'block', { reason: 'git-rev-parse-failed', error: err.message });
    block(`Cannot determine current HEAD. Ensure you are in a git repository.`);
    return;
  }

  // Check marker — skip re-run if HEAD unchanged since last successful verify
  const markerPath = path.resolve(MARKER_FILE);
  try {
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    if (marker.head === currentHead) {
      logDecision(HOOK, 'allow', { reason: 'already-verified', head: currentHead });
      allow();
      return;
    }
  } catch { /* no marker or corrupt — run verify */ }

  // Run all verify commands, collect failures
  const failures = [];
  for (const cmd of commands) {
    const execOpts = {
      encoding: 'utf8',
      timeout: PER_COMMAND_TIMEOUT,
      stdio: ['pipe', 'pipe', 'pipe'],
    };
    if (cmd.cwd) {
      execOpts.cwd = path.resolve(cmd.cwd);
    }

    try {
      execSync(cmd.cmd, execOpts);
    } catch (err) {
      const stdout = (err.stdout || '').trim();
      const stderr = (err.stderr || '').trim();
      const output = [stdout, stderr].filter(Boolean).join('\n');
      const timedOut = err.killed || (err.signal === 'SIGTERM');

      failures.push({
        name: cmd.name,
        cmd: cmd.cmd,
        cwd: cmd.cwd || '.',
        scope: cmd.scope || null,
        exitCode: timedOut ? 'timeout' : err.status,
        output,
      });
    }
  }

  if (failures.length > 0) {
    const summary = failures.map(f => {
      const location = f.cwd !== '.' ? ` in ${f.cwd}` : '';
      const scope = f.scope ? ` [scope: ${f.scope}]` : '';
      const exitInfo = f.exitCode === 'timeout' ? `timed out after ${PER_COMMAND_TIMEOUT / 1000}s` : `exit ${f.exitCode}`;
      const lastLines = f.output.split('\n').slice(-5).map(l => `    ${l}`).join('\n');
      return `  ✗ ${f.name} (${f.cmd}${location})${scope} — ${exitInfo}\n${lastLines}`;
    }).join('\n\n');

    logDecision(HOOK, 'block', {
      reason: 'verify-failed',
      failures: failures.map(f => ({ name: f.name, scope: f.scope, exitCode: f.exitCode })),
    });
    block(
      `Verify commands failed — fix ALL errors before exiting worktree.\n\n` +
      `${summary}\n\n` +
      `Pre-existing errors are your responsibility. The branch must have zero errors before merge.\n` +
      `Delegate fixes to the responsible agent, commit, then retry ExitWorktree.`
    );
    return;
  }

  // All passed — write marker (non-fatal if write fails)
  try {
    fs.writeFileSync(markerPath, JSON.stringify({
      head: currentHead,
      ts: new Date().toISOString(),
      commands: commands.map(c => c.name),
    }));
  } catch { /* non-fatal — verify will re-run next time */ }

  logDecision(HOOK, 'allow', { reason: 'verify-passed', head: currentHead });
  allow();
}

/**
 * Detect the base branch (main or master) by checking which ref exists.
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
