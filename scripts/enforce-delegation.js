#!/usr/bin/env node

/**
 * PreToolUse hook on Write|Edit: blocks ALL file edits from the main repo
 * when not inside a task worktree. Default-block with narrow exemptions.
 *
 * Detection: in a git worktree, .git is a file (not a directory).
 * If .git is a directory, we're in the main repo = root orchestrator.
 * If .git is a file, we're in a worktree = allow.
 *
 * Exemptions (orchestrator direct-edit scope):
 *   - Files outside the repo (shadow dir, global config)
 *   - .claude/ directory contents (settings, memory, plugin config)
 *   - memory/ directory contents
 *   - Root-level files (no path separator — config/docs by convention)
 *   - Optional orchestratorExempt patterns from delegation manifest
 *
 * Only enforces for semi-auto and full-auto automation tiers.
 * Fail-closed: errors on enforced projects result in BLOCK.
 */

const fs = require('fs');
const path = require('path');
const { checkEnforcementContext, logDecision, allow, block, handleUncaughtError } = require('./lib/enforcement');
const { PLUGIN_DATA } = require('./lib/config');

const HOOK = 'enforce-delegation';

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};

  const filePath = toolInput.file_path || toolInput.path || '';
  if (!filePath) {
    logDecision(HOOK, 'allow', { reason: 'no-file-path' });
    allow();
    return;
  }

  // Plugin-data directory is always writable — it's the plugin's own managed storage.
  // Check this BEFORE enforcement context to avoid fail-closed on transient errors.
  const pluginDataNorm = path.resolve(PLUGIN_DATA);
  const earlyNormalized = path.resolve(filePath);
  if (earlyNormalized.startsWith(pluginDataNorm + path.sep) || earlyNormalized === pluginDataNorm) {
    logDecision(HOOK, 'allow', { reason: 'plugin-data-exempt', file: filePath });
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
    block(`Enforcement error: ${ctx.reason}. Fix the delegation manifest before editing files.`);
    return;
  }

  // In a worktree — all edits allowed
  if (ctx.inWorktree) {
    logDecision(HOOK, 'allow', { reason: 'in-worktree', file: filePath });
    allow();
    return;
  }

  // No .git on an enforced project — ambiguous state, fail-closed
  if (!ctx.gitDetected) {
    logDecision(HOOK, 'block', { reason: 'no-git-detected', file: filePath });
    block('Cannot determine git state. Ensure you are in the project root directory.');
    return;
  }

  // We're in the main repo (not a worktree). Apply exemption checks.
  const cwd = process.cwd();
  const normalized = path.resolve(filePath);
  const relativePath = toRelative(filePath, cwd);

  // Files outside the repo are exempt (shadow dir, global config)
  if (!normalized.startsWith(cwd + path.sep) && normalized !== cwd) {
    logDecision(HOOK, 'allow', { reason: 'outside-repo', file: filePath });
    allow();
    return;
  }

  // .claude/ directory contents are exempt (settings, memory, plugin config)
  if (relativePath.startsWith('.claude/')) {
    logDecision(HOOK, 'allow', { reason: 'claude-dir-exempt', file: relativePath });
    allow();
    return;
  }

  // memory/ directory contents are exempt
  if (relativePath.startsWith('memory/')) {
    logDecision(HOOK, 'allow', { reason: 'memory-dir-exempt', file: relativePath });
    allow();
    return;
  }

  // Root-level files are exempt (no path separator = config/docs by convention)
  if (!relativePath.includes('/')) {
    logDecision(HOOK, 'allow', { reason: 'root-level-exempt', file: relativePath });
    allow();
    return;
  }

  // Optional orchestratorExempt patterns from manifest
  const exemptPatterns = ctx.manifest.orchestratorExempt || [];
  for (const pattern of exemptPatterns) {
    if (matchesExempt(relativePath, pattern)) {
      logDecision(HOOK, 'allow', { reason: 'orchestrator-exempt', file: relativePath, pattern });
      allow();
      return;
    }
  }

  // Check if file is in a specific agent's scope — give a targeted delegation message
  const scopes = ctx.manifest.scopes || {};
  for (const [agentName, agentScope] of Object.entries(scopes)) {
    const paths = Array.isArray(agentScope) ? agentScope : (agentScope.paths || []);
    for (const scopePath of paths) {
      if (matchesScope(relativePath, scopePath)) {
        logDecision(HOOK, 'block', { reason: 'agent-scope', file: relativePath, agent: agentName, scope: scopePath });
        block(
          `The "${agentName}" agent owns "${scopePath}" — delegate this change:\n\n` +
          `  1. git checkout -b work/<task-description>\n` +
          `  2. git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>\n` +
          `  3. EnterWorktree(path: ".claude/worktrees/<task-slug>")\n` +
          `  4. Agent({ description: "${agentName}: <task>", prompt: "..." })\n\n` +
          `Enter a worktree (via worktree add, not EnterWorktree(name:...)) and delegate to the responsible agent.`
        );
        return;
      }
    }
  }

  // File is in a subdirectory but not in any agent's scope — still requires worktree
  logDecision(HOOK, 'block', { reason: 'subdirectory-no-worktree', file: relativePath });
  block(
    `Enter a worktree before editing "${relativePath}":\n\n` +
    `  1. git checkout -b work/<task-description>\n` +
    `  2. git worktree add -b worktree-<task-slug> .claude/worktrees/<task-slug>\n` +
    `  3. EnterWorktree(path: ".claude/worktrees/<task-slug>")\n` +
    `  4. Edit the file (or delegate to an agent)\n\n` +
    `All subdirectory file edits require an active worktree.\n` +
    `Use git worktree add (not EnterWorktree(name:...)) so the branch is based on local HEAD, not origin/<default>.`
  );
}

/**
 * Convert an absolute path to a path relative to CWD, using forward slashes.
 */
function toRelative(filePath, cwd) {
  cwd = cwd || process.cwd();
  const normalized = path.resolve(filePath);
  if (normalized.startsWith(cwd + path.sep)) {
    return normalized.slice(cwd.length + 1).replace(/\\/g, '/');
  }
  if (normalized === cwd) {
    return '';
  }
  return filePath.replace(/\\/g, '/');
}

/**
 * Check if a relative file path matches an orchestratorExempt pattern.
 */
function matchesExempt(filePath, pattern) {
  if (pattern.endsWith('/')) {
    return filePath.startsWith(pattern);
  }
  if (pattern.includes('*')) {
    const stripped = pattern.replace(/^\*\*\//, '');
    const fileName = path.basename(filePath);
    return simpleGlobMatch(fileName, stripped);
  }
  return filePath === pattern;
}

/**
 * Check if a relative file path falls within a scope pattern.
 */
function matchesScope(filePath, scopePattern) {
  if (scopePattern.endsWith('/')) {
    return filePath.startsWith(scopePattern) || filePath.startsWith(scopePattern.slice(0, -1) + '/');
  }
  if (scopePattern.includes('*')) {
    const pattern = scopePattern.replace(/^\*\*\//, '');
    const fileName = path.basename(filePath);
    return simpleGlobMatch(fileName, pattern);
  }
  return filePath === scopePattern;
}

/**
 * Minimal glob match for file names. Supports * as wildcard.
 */
function simpleGlobMatch(str, pattern) {
  const regex = new RegExp(
    '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'
  );
  return regex.test(str);
}

try {
  main();
} catch (err) {
  handleUncaughtError(HOOK, err);
}
