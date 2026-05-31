#!/usr/bin/env node

/**
 * CLI: apply pending migrations to a scaffolded project.
 * Reads MIGRATIONS.json, re-evaluates checks, applies only pending migrations.
 *
 * Usage:
 *   node update-apply.js --all
 *   node update-apply.js --categories orchestrator,agents,hooks
 *   node update-apply.js --ids task-scoped-worktrees,agent-wisdom-step
 *
 * Output: JSON to stdout with applied/deferred/failed arrays.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  PLUGIN_ROOT,
  resolveShadowDir,
  resolveConfigPath,
  resolveManifestPath,
  resolveProjectMemoryDir,
  isScaffoldedProject,
  resolvePluginVersion,
  resolveMainRepoCwd,
} = require('./lib/config');
const {
  STACK_MAP,
  getAllAgentNames,
  patchStackMapForProject,
} = require('./lib/orchestrator-generator');
const { isPending } = require('./lib/migration-helpers');
const { applyMigration } = require('./lib/migration-handlers');

// ── Argument parsing ───────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const result = { mode: null, values: [] };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--all') {
      result.mode = 'all';
    } else if (args[i] === '--categories' && args[i + 1]) {
      result.mode = 'categories';
      result.values = args[++i].split(',').map(s => s.trim());
    } else if (args[i] === '--ids' && args[i + 1]) {
      result.mode = 'ids';
      result.values = args[++i].split(',').map(s => s.trim());
    }
  }

  if (!result.mode) result.mode = 'all';
  return result;
}

// ── Context builder ────────────────────────────────────────────────────────

function buildContext(config, manifest, shadow) {
  const cwd = resolveMainRepoCwd();
  const projectMemoryDir = resolveProjectMemoryDir();
  const orchestratorPath = projectMemoryDir ? path.join(projectMemoryDir, '_aidp-orchestrator.md') : null;

  let claudeMdPath = null;
  for (const c of [path.join(cwd, '.claude', 'CLAUDE.md'), path.join(cwd, 'CLAUDE.md')]) {
    if (fs.existsSync(c)) { claudeMdPath = c; break; }
  }

  const settingsPath = path.join(cwd, '.claude', 'settings.json');
  const agentNames = getAllAgentNames(config, manifest);
  const stackMap = STACK_MAP[config.framework] || {};
  const agentsDir = path.join(os.homedir(), '.claude', 'agents');

  const agentFiles = {};
  for (const name of agentNames) {
    const defName = (name === 'reviewer' || name === 'ux-reviewer' || name === 'security-reviewer')
      ? name
      : (stackMap[name] || name);
    const filePath = path.join(agentsDir, `${defName}.md`);
    if (fs.existsSync(filePath)) agentFiles[name] = filePath;
  }

  return {
    config, manifest, shadow, cwd, projectMemoryDir, orchestratorPath,
    claudeMdPath, settingsPath, agentFiles, agentNames, agentsDir,
  };
}

// ── Main ───────────────────────────────────────────────────────────────────

function main() {
  if (!isScaffoldedProject()) {
    console.log(JSON.stringify({ error: 'not-scaffolded' }));
    return;
  }

  const args = parseArgs();
  const shadow = resolveShadowDir();
  const configPath = resolveConfigPath(shadow);
  const manifestPath = resolveManifestPath(shadow);

  let config;
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (err) {
    console.log(JSON.stringify({ error: 'config-unreadable', message: err.message }));
    return;
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    manifest = { automation: 'manual', agents: [], scopes: {} };
  }

  patchStackMapForProject(config);

  let migrations;
  try {
    migrations = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'MIGRATIONS.json'), 'utf8'));
  } catch (err) {
    console.log(JSON.stringify({ error: 'migrations-unreadable', message: err.message }));
    return;
  }

  const ctx = buildContext(config, manifest, shadow);

  const filtered = migrations.filter(m => {
    if (args.mode === 'all') return true;
    if (args.mode === 'categories') return args.values.includes(m.category);
    if (args.mode === 'ids') return args.values.includes(m.id);
    return false;
  });

  const pending = [];
  for (const m of filtered) {
    if (isPending(m, ctx)) pending.push(m);
  }

  // Deduplicate regenerate targets — only run generator once per target
  const regenerateTargets = new Set();
  const deduped = [];
  for (const m of pending) {
    if (m.apply.type === 'regenerate' && m.apply.target) {
      if (regenerateTargets.has(m.apply.target)) {
        deduped.push({ ...m, _deduped: true });
        continue;
      }
      regenerateTargets.add(m.apply.target);
    }
    deduped.push(m);
  }

  const results = { applied: [], deferred: [], failed: [] };

  for (const m of deduped) {
    if (m._deduped) {
      results.applied.push({ id: m.id, status: 'applied', note: 'covered by regenerate' });
      continue;
    }

    try {
      const result = applyMigration(m, ctx);
      if (result.status === 'deferred') {
        results.deferred.push({ id: m.id, ...result });
      } else {
        results.applied.push({ id: m.id, ...result });
      }
    } catch (err) {
      results.failed.push({ id: m.id, status: 'failed', error: err.message });
    }
  }

  try {
    const pluginVersion = resolvePluginVersion();
    if (pluginVersion) {
      config.pluginVersion = pluginVersion;
      config.lastUpdated = new Date().toISOString();
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
      results.versionStamped = true;
    }
  } catch {
    results.versionStamped = false;
  }

  console.log(JSON.stringify(results, null, 2));
}

main();
