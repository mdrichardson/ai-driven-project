const fs = require('fs');
const path = require('path');
const { resolveShadowDir, resolveManifestPath, isScaffoldedProject } = require('./config');

/**
 * Determine whether enforcement should apply for the current project context.
 * Returns a structured result so callers can decide allow/block with full context.
 *
 * After this returns { enforce: true }, callers MUST treat any error as a BLOCK.
 * Only returns { enforce: false } for non-scaffolded or manual-tier projects.
 */
function checkEnforcementContext() {
  // Fast-path: env var from userConfig says manual tier — skip all filesystem reads
  const envAutoTier = process.env.CLAUDE_PLUGIN_OPTION_AUTOMATION;
  if (envAutoTier === 'manual') {
    return { enforce: false, reason: 'manual-tier-env' };
  }

  if (!isScaffoldedProject()) {
    return { enforce: false, reason: 'not-scaffolded' };
  }

  const shadow = resolveShadowDir();
  const manifestPath = resolveManifestPath(shadow);

  if (!fs.existsSync(manifestPath)) {
    return { enforce: false, reason: 'no-manifest' };
  }

  let manifest;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    if (!raw.trim()) {
      return { enforce: true, reason: 'manifest-empty', error: true };
    }
    manifest = JSON.parse(raw);
  } catch (err) {
    return { enforce: true, reason: 'manifest-parse-error', error: true, errorMsg: err.message };
  }

  // Warn if env var and manifest disagree on tier
  if (envAutoTier && manifest.automation && envAutoTier !== manifest.automation) {
    process.stderr.write(`[aidp-enforce] WARNING: env AUTOMATION=${envAutoTier} differs from manifest=${manifest.automation}. Using manifest.\n`);
  }

  if (!manifest.automation || manifest.automation === 'manual') {
    return { enforce: false, reason: 'manual-tier', manifest };
  }

  // Check worktree status via .git
  const gitPath = path.resolve('.git');
  let inWorktree = false;
  let gitDetected = false;

  try {
    const stat = fs.statSync(gitPath);
    gitDetected = true;
    inWorktree = stat.isFile(); // .git is a file in worktrees
  } catch {
    gitDetected = false;
  }

  return {
    enforce: true,
    reason: 'enforced',
    manifest,
    inWorktree,
    gitDetected,
    shadow,
  };
}

/**
 * Structured log for hook decisions. Writes JSON to stderr.
 */
function logDecision(hookName, decision, details = {}) {
  const entry = {
    hook: hookName,
    decision,
    ...details,
    cwd: process.cwd(),
    ts: new Date().toISOString(),
  };
  process.stderr.write(`[aidp-enforce] ${JSON.stringify(entry)}\n`);
}

/**
 * Output allow decision to stdout (hook protocol).
 */
function allow() {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
    },
  }));
}

/**
 * Output block decision to stdout (hook protocol).
 */
function block(reason) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'block',
      reason,
    },
  }));
}

/**
 * Fail-closed top-level error handler for enforcement hooks.
 * Allows only if we can confirm the project is not scaffolded.
 */
function handleUncaughtError(hookName, err) {
  logDecision(hookName, 'error', { reason: 'uncaught-exception', error: err.message });
  try {
    if (!isScaffoldedProject()) {
      allow();
      return;
    }
  } catch { /* can't even check — block */ }
  // stdin/JSON parse errors mean we couldn't read the tool input — can't enforce
  // anything meaningful. Allow and let other hooks (protected files, secrets) handle safety.
  if (err.message.includes('JSON') || err.message.includes('stdin') || err.message.includes('EAGAIN')) {
    logDecision(hookName, 'allow', { reason: 'stdin-error-fallback', error: err.message });
    allow();
    return;
  }
  block(`Enforcement hook error: ${err.message}. Cannot verify permissions.`);
}

module.exports = {
  checkEnforcementContext,
  logDecision,
  allow,
  block,
  handleUncaughtError,
};
