#!/usr/bin/env node

/**
 * SessionStart hook: auto-regenerates stale _aidp-orchestrator.md files.
 *
 * Detects staleness by checking for:
 *   1. Old agent-scoped worktree syntax (`isolation: "worktree"`)
 *   2. Missing task-scoped worktree syntax (`EnterWorktree`) for semi-auto/full-auto tiers
 *
 * Also checks the project's CLAUDE.md for inline stale workflow sections
 * (e.g., interior-design-images has the full old workflow baked into CLAUDE.md).
 *
 * Only runs for scaffolded projects (config.json exists in shadow dir).
 */

const fs = require('fs');
const path = require('path');
const {
  resolveShadowDir,
  resolveManifestPath,
  resolveConfigPath,
  resolveProjectMemoryDir,
  resolveMainRepoCwd,
  isScaffoldedProject,
  syncMemoryIndex,
} = require('./lib/config');
const {
  patchStackMapForProject,
  generateOrchestrator,
  generateInlineRules,
  isStale,
} = require('./lib/orchestrator-generator');

function main() {
  if (!isScaffoldedProject()) return;

  const shadow = resolveShadowDir();
  const configPath = resolveConfigPath(shadow);
  const manifestPath = resolveManifestPath(shadow);

  if (!fs.existsSync(configPath) || !fs.existsSync(manifestPath)) return;

  let config, manifest;
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return;
  }

  // Only relevant for semi-auto and full-auto
  if (!manifest.automation || manifest.automation === 'manual') return;

  // Patch stack map for project-specific overrides
  patchStackMapForProject(config);

  // Check and fix _aidp-orchestrator.md
  syncOrchestratorMemory(config, manifest, shadow);

  // Check and fix inline CLAUDE.md workflow (legacy stale detection)
  syncInlineClaudeMd(config, manifest, shadow);

  // Inline orchestrator rules into CLAUDE.md (always in context)
  syncInlineOrchestrator(config, manifest);

  // Verify enforcement pipeline is healthy
  verifyEnforcementHealth(manifest, shadow);
}

/**
 * Regenerate _aidp-orchestrator.md if stale.
 */
function syncOrchestratorMemory(config, manifest, shadow) {
  const memoryDir = resolveProjectMemoryDir();
  if (!memoryDir) return;

  const orchestratorPath = path.join(memoryDir, '_aidp-orchestrator.md');

  if (fs.existsSync(orchestratorPath)) {
    const content = fs.readFileSync(orchestratorPath, 'utf8');
    if (!isStale(content, config)) {
      // Orchestrator is current — still ensure MEMORY.md references it
      const result = syncMemoryIndex(memoryDir);
      if (result === 'created' || result === 'updated') {
        process.stderr.write(`[ai-driven-project] ${result} MEMORY.md orchestrator reference\n`);
      }
      return;
    }
  }

  // Regenerate
  const newContent = generateOrchestrator(config, manifest, shadow);
  fs.mkdirSync(path.dirname(orchestratorPath), { recursive: true });
  fs.writeFileSync(orchestratorPath, newContent);
  process.stderr.write(`[ai-driven-project] Synced _aidp-orchestrator.md (stale worktree syntax updated)\n`);

  // Ensure MEMORY.md references the orchestrator
  const indexResult = syncMemoryIndex(memoryDir);
  if (indexResult === 'created' || indexResult === 'updated') {
    process.stderr.write(`[ai-driven-project] ${indexResult} MEMORY.md orchestrator reference\n`);
  }
}

/**
 * Patch project CLAUDE.md if it has an inline stale workflow section.
 * Only applies to projects that have the full workflow baked into CLAUDE.md
 * (detected by presence of `isolation: "worktree"` in the file).
 * Projects with reference-only sections are left untouched.
 */
function syncInlineClaudeMd(config, manifest, shadow) {
  const cwd = resolveMainRepoCwd();

  // Check both root and .claude/ locations — both may exist
  const candidates = [
    path.join(cwd, 'CLAUDE.md'),
    path.join(cwd, '.claude', 'CLAUDE.md'),
  ];

  for (const claudeMdPath of candidates) {
    if (!fs.existsSync(claudeMdPath)) continue;

    const content = fs.readFileSync(claudeMdPath, 'utf8');

    // Only patch if the file has inline stale workflow (not just a reference)
    if (!content.includes('isolation: "worktree"')) continue;

    const workflowStart = content.indexOf('## Development Workflow');
    if (workflowStart === -1) continue;

    // Replace from "## Development Workflow" to end of file with a reference
    let kept = content.substring(0, workflowStart).trimEnd();
    kept += '\n\n## Development Workflow\n\n';
    kept += 'See `_aidp-orchestrator.md` in project memory for the full orchestrator workflow, ';
    kept += 'agent roster, delegation scopes, and shadow directory paths.\n';

    fs.writeFileSync(claudeMdPath, kept);
    process.stderr.write(`[ai-driven-project] Patched stale inline workflow in ${claudeMdPath}\n`);
  }
}

const SENTINEL_START = '<!-- aidp-orchestrator-start -->';
const SENTINEL_END = '<!-- aidp-orchestrator-end -->';
const OLD_REFERENCE = 'See `_aidp-orchestrator.md` in project memory';

/**
 * Inline compact orchestrator rules into CLAUDE.md so they're always in context.
 * Uses sentinel markers for idempotent replacement on each session start.
 */
function syncInlineOrchestrator(config, manifest) {
  const cwd = resolveMainRepoCwd();

  // Find the CLAUDE.md file — prefer .claude/CLAUDE.md, fall back to root
  const candidates = [
    path.join(cwd, '.claude', 'CLAUDE.md'),
    path.join(cwd, 'CLAUDE.md'),
  ];

  let claudeMdPath = null;
  for (const c of candidates) {
    if (fs.existsSync(c)) { claudeMdPath = c; break; }
  }
  if (!claudeMdPath) return;

  const content = fs.readFileSync(claudeMdPath, 'utf8');
  const inlineBlock = generateInlineRules(config, manifest);

  let newContent;

  if (content.includes(SENTINEL_START) && content.includes(SENTINEL_END)) {
    // Replace existing sentinel block
    const startIdx = content.indexOf(SENTINEL_START);
    const endIdx = content.indexOf(SENTINEL_END) + SENTINEL_END.length;
    const existing = content.substring(startIdx, endIdx);
    if (existing === inlineBlock) return; // Already current
    newContent = content.substring(0, startIdx) + inlineBlock + content.substring(endIdx);
  } else if (content.includes(OLD_REFERENCE)) {
    // Replace the old reference line/section with the inline block
    const lines = content.split('\n');
    const refIdx = lines.findIndex(l => l.includes(OLD_REFERENCE));
    if (refIdx === -1) return;

    // Find the section heading above the reference (## Development Workflow or similar)
    let sectionStart = refIdx;
    for (let i = refIdx - 1; i >= 0; i--) {
      if (lines[i].startsWith('## ') && lines[i].toLowerCase().includes('workflow')) {
        sectionStart = i;
        break;
      }
    }

    // Replace from section heading through reference line
    const before = lines.slice(0, sectionStart).join('\n').trimEnd();
    const after = lines.slice(refIdx + 1).join('\n').trimStart();
    newContent = before + '\n\n' + inlineBlock + (after ? '\n' + after : '\n');
  } else {
    // No existing content — append
    newContent = content.trimEnd() + '\n\n' + inlineBlock + '\n';
  }

  fs.writeFileSync(claudeMdPath, newContent);
  process.stderr.write(`[ai-driven-project] Synced inline orchestrator rules in ${claudeMdPath}\n`);
}

/**
 * Verify enforcement hooks are functional for this project.
 * Logs issues to stderr so they surface in session start output.
 */
function verifyEnforcementHealth(manifest, shadow) {
  const issues = [];

  // 1. Manifest has required fields
  if (!manifest.automation) {
    issues.push('manifest missing "automation" field');
  }
  if (!manifest.scopes || Object.keys(manifest.scopes).length === 0) {
    issues.push('manifest missing "scopes" — no delegation boundaries defined');
  }

  // 2. Enforcement scripts exist
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '..');
  const scripts = ['enforce-worktree.js', 'enforce-delegation.js', 'enforce-bash-writes.js', 'enforce-branch.js', 'enforce-verify-gate.js'];
  for (const script of scripts) {
    const scriptPath = path.join(pluginRoot, 'scripts', script);
    if (!fs.existsSync(scriptPath)) {
      issues.push(`missing enforcement script: ${script}`);
    }
  }

  // 3. Shared enforcement module loads
  try {
    require('./lib/enforcement');
  } catch (err) {
    issues.push(`enforcement.js failed to load: ${err.message}`);
  }

  // 4. .git detection works
  const gitPath = path.resolve('.git');
  try {
    const stat = fs.statSync(gitPath);
    const gitType = stat.isFile() ? 'worktree' : 'directory';
    process.stderr.write(`[ai-driven-project] .git detected as ${gitType}\n`);
  } catch {
    issues.push('.git not found in cwd — enforcement hooks will fail-closed');
  }

  // 5. Shadow dir resolves correctly
  const resolvedShadow = resolveShadowDir();
  if (path.resolve(resolvedShadow) !== path.resolve(shadow)) {
    issues.push(`shadow dir mismatch: expected ${shadow}, got ${resolvedShadow}`);
  }

  if (issues.length > 0) {
    process.stderr.write(`[ai-driven-project] ENFORCEMENT HEALTH CHECK FAILED:\n`);
    for (const issue of issues) {
      process.stderr.write(`[ai-driven-project]   - ${issue}\n`);
    }
    process.stderr.write(`[ai-driven-project] Hooks will fail-closed — fix issues above to enable normal operation.\n`);
  } else {
    const scopeCount = Object.keys(manifest.scopes || {}).length;
    process.stderr.write(`[ai-driven-project] Enforcement health: OK (${manifest.automation} tier, ${scopeCount} scopes)\n`);
  }
}

try {
  main();
} catch (err) {
  process.stderr.write(`[ai-driven-project] sync-orchestrator error: ${err.message}\n`);
  // Non-fatal — don't block session start
}
