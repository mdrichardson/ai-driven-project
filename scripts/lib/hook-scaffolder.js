/**
 * Hook scaffolding for consumer projects.
 *
 * Emits `.claude/scripts/pre-tool-use-*.js` + `post-tool-use-write-edit.js` into
 * each consumer, then registers hook entries in `.claude/settings.json` that
 * reference those scripts. Externalized (not inline `node -e`) because inline
 * commands break on Windows: `/dev/stdin` resolves as `C:\dev\stdin`, and shell
 * quoting collapses under MSYS bash + Windows cmd handoffs.
 *
 * Source scripts live in `references/scaffold-hook-scripts/` (shipped with the
 * plugin). They use `fs.readFileSync(0, 'utf8')` for stdin, which is portable.
 */

const fs = require('fs');
const path = require('path');
const { PLUGIN_ROOT } = require('./config');
const { resolvePackageManager, scriptCmd, normalizeCmd } = require('./orchestrator-generator');

const SCAFFOLD_SCRIPTS_DIR = path.join(PLUGIN_ROOT, 'references', 'scaffold-hook-scripts');

// ── Hook fingerprinting & merging ──────────────────────────────────────────

// Each entry's patterns array matches BOTH legacy inline-command fragments AND the new
// externalized-script filenames, so fingerprintHook identifies the same logical hook
// across the v1.25.0 transition and mergeHooks replaces (not appends) old entries.
const HOOK_SIGNATURES = [
  { id: 'destructive-block', patterns: ['destructive', 'rm\\s+-rf', 'pre-tool-use-bash.js'], matcher: 'Bash' },
  { id: 'main-branch-block', patterns: ["'main'", "'master'"], matcher: 'Bash' },
  { id: 'secret-detection', patterns: ['secrets', 'sk-[a-zA-Z0-9]', 'pre-tool-use-write-edit.js'], matcher: 'Write|Edit' },
  { id: 'protected-files', patterns: ['protected_patterns', 'PROTECTED_PATTERNS'], matcher: 'Write|Edit' },
  { id: 'file-size', patterns: ['Split into smaller', 'post-tool-use-write-edit.js'], matcher: 'Write|Edit' },
  { id: 'auto-format', patterns: ['prettier --write', 'ruff format', 'biome check', 'dotnet format'], matcher: 'Write|Edit' },
  { id: 'typecheck', patterns: ['tsc --noEmit', 'run typecheck', 'run type-check', 'mypy src/', 'dotnet build --no-restore'], matcher: null },
  { id: 'test-changed', patterns: ['vitest related', 'run test:related', 'pytest', 'dotnet test --no-build'], matcher: null },
];

function fingerprintHook(hookObj) {
  const cmd = hookObj.command || '';
  for (const sig of HOOK_SIGNATURES) {
    if (sig.patterns.some(p => cmd.includes(p))) return sig.id;
  }
  return 'custom';
}

/**
 * Merge template hooks into existing hooks, preserving custom hooks.
 */
function mergeHooks(existing, template) {
  const result = JSON.parse(JSON.stringify(existing));

  for (const [category, entries] of Object.entries(template)) {
    if (!result[category]) {
      result[category] = entries;
      continue;
    }

    for (const templateEntry of entries) {
      const templateMatcher = templateEntry.matcher || null;
      const existingEntry = result[category].find(e => (e.matcher || null) === templateMatcher);

      if (!existingEntry) {
        result[category].push(templateEntry);
        continue;
      }

      // Fingerprint existing hooks: keep custom ones, drop plugin-owned ones (any signature ID
      // except 'custom' — including ids that are no longer present in the template output, such
      // as the dropped 'main-branch-block').
      const customHooks = (existingEntry.hooks || []).filter(h => fingerprintHook(h) === 'custom');
      existingEntry.hooks = [...(templateEntry.hooks || []), ...customHooks];
    }
  }

  return result;
}

// ── Script emission ────────────────────────────────────────────────────────

/**
 * Read a scaffold hook script template from the plugin, interpolate placeholders,
 * and write to the consumer's `.claude/scripts/` directory.
 */
function emitConsumerHookScripts(tier, consumerCwd) {
  const scriptsDir = path.join(consumerCwd, '.claude', 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });

  const maxLines = tier === 'enterprise' ? 250 : tier === 'business' ? 300 : 500;
  const written = [];

  // pre-tool-use-bash.js — no interpolation
  const bashSrc = fs.readFileSync(path.join(SCAFFOLD_SCRIPTS_DIR, 'pre-tool-use-bash.js'), 'utf8');
  const bashOut = path.join(scriptsDir, 'pre-tool-use-bash.js');
  fs.writeFileSync(bashOut, bashSrc);
  written.push(bashOut);

  // pre-tool-use-write-edit.js — interpolate TIER
  const writeEditSrc = fs.readFileSync(path.join(SCAFFOLD_SCRIPTS_DIR, 'pre-tool-use-write-edit.js'), 'utf8');
  const writeEditOut = path.join(scriptsDir, 'pre-tool-use-write-edit.js');
  fs.writeFileSync(writeEditOut, writeEditSrc.replace(/__AIDP_TIER__/g, tier));
  written.push(writeEditOut);

  // post-tool-use-write-edit.js — interpolate MAX_LINES. Source has a sentinel comment
  // (`/* __AIDP_MAX_LINES__ */ <n>`) so the template still parses as valid JS when opened
  // standalone. The regex replaces the whole comment+value with the tier-specific number.
  const postSrc = fs.readFileSync(path.join(SCAFFOLD_SCRIPTS_DIR, 'post-tool-use-write-edit.js'), 'utf8');
  const postOut = path.join(scriptsDir, 'post-tool-use-write-edit.js');
  fs.writeFileSync(postOut, postSrc.replace(/\/\* __AIDP_MAX_LINES__ \*\/ \d+/g, String(maxLines)));
  written.push(postOut);

  return written;
}

// ── Template-hooks generation ──────────────────────────────────────────────

/**
 * Generate fresh template hook entries for `.claude/settings.json` (does NOT write them).
 * Emits hook entries that reference `.claude/scripts/*.js` — the caller must ensure those
 * scripts exist by calling `emitConsumerHookScripts` before writing settings.json.
 */
function generateTemplateHooks(tier, config) {
  const hooks = { PreToolUse: [], PostToolUse: [] };

  hooks.PreToolUse.push({
    matcher: 'Bash',
    hooks: [{ type: 'command', command: 'node .claude/scripts/pre-tool-use-bash.js' }],
  });

  hooks.PreToolUse.push({
    matcher: 'Write|Edit',
    hooks: [{ type: 'command', command: 'node .claude/scripts/pre-tool-use-write-edit.js' }],
  });

  hooks.PostToolUse.push({
    matcher: 'Write|Edit',
    hooks: [{ type: 'command', command: 'node .claude/scripts/post-tool-use-write-edit.js' }],
  });

  // Stop hooks: type-check + test-changed (Business/Enterprise tiers).
  // These remain inline node -e since they invoke subprocesses and don't read stdin.
  // If they later need externalization too, add here.
  if (tier === 'business' || tier === 'enterprise') {
    const pm = resolvePackageManager(config);
    const typecheckCmd = resolveTypecheckCmd(config, pm);
    const testRelatedCmd = resolveTestRelatedCmd(config, pm);
    const stopHooks = [];

    if (typecheckCmd) {
      const escaped = typecheckCmd.replace(/"/g, '\\"');
      stopHooks.push({
        type: 'command',
        command: `node -e "try{require('child_process').execSync('${escaped}',{stdio:'inherit'});}catch(e){process.exit(1);}"`,
      });
    }

    if (testRelatedCmd) {
      const escaped = testRelatedCmd.replace(/"/g, '\\"');
      stopHooks.push({
        type: 'command',
        command: `node -e "const files=require('child_process').execSync('git diff --name-only HEAD',{encoding:'utf8'}).trim().split('\\n').filter(f=>/\\.(ts|tsx|js|jsx|py|cs)$/.test(f)); if(files.length&&files[0]){try{require('child_process').execSync('${escaped} '+files.join(' '),{stdio:'inherit'});}catch(e){process.exit(1);}}"`,
      });
    }

    if (stopHooks.length) hooks.Stop = [{ hooks: stopHooks }];
  }

  return hooks;
}

/**
 * Resolve type-check command from config, normalizing legacy npx patterns.
 */
function resolveTypecheckCmd(config, pm) {
  const vc = config.verifyConfig?.commands || [];
  const typecheckEntry = vc.find(c => c.name === 'typecheck');
  if (typecheckEntry) return normalizeCmd(typecheckEntry.cmd, pm);

  const dt = config.detectedTools || {};
  if (dt.typeCheckCmd) return normalizeCmd(dt.typeCheckCmd, pm);
  if (dt.typeChecker === 'tsc' || dt.buildTool === 'tsc') return scriptCmd(pm, 'typecheck');
  if (dt.typeChecker === 'mypy') return 'uv run mypy src/';
  if (dt.adapter === 'dotnet') return 'dotnet build --no-restore';
  return null;
}

/**
 * Resolve test-related command from config, normalizing legacy npx patterns.
 */
function resolveTestRelatedCmd(config, pm) {
  const vc = config.verifyConfig?.commands || [];
  const relatedEntry = vc.find(c => c.name === 'test:related' || c.name === 'test-related');
  if (relatedEntry) return normalizeCmd(relatedEntry.cmd, pm);

  const dt = config.detectedTools || {};
  const adapter = config.adapter || '';
  if (adapter === 'javascript' || dt.testFramework === 'vitest') return scriptCmd(pm, 'test:related') + ' --';
  if (adapter === 'python' || dt.testFramework === 'pytest') return 'uv run pytest';
  if (adapter === 'dotnet') return 'dotnet test --no-build';
  return null;
}

module.exports = {
  HOOK_SIGNATURES,
  fingerprintHook,
  mergeHooks,
  generateTemplateHooks,
  emitConsumerHookScripts,
  resolveTypecheckCmd,
  resolveTestRelatedCmd,
};
