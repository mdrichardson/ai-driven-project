#!/usr/bin/env node

/**
 * CLI: audit a scaffolded project against MIGRATIONS.json.
 * Read-only — evaluates migration checks and outputs structured JSON.
 *
 * Usage: node update-audit.js
 * Output: JSON to stdout with pending/current migrations grouped by category.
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
const { STACK_MAP, getAllAgentNames, patchStackMapForProject } = require('./lib/orchestrator-generator');

function main() {
  if (!isScaffoldedProject()) {
    console.log(JSON.stringify({
      error: 'not-scaffolded',
      message: 'This project has not been scaffolded with ai-driven-project. Run /ai-driven-project:new or :convert first.',
    }));
    return;
  }

  const shadow = resolveShadowDir();
  const configPath = resolveConfigPath(shadow);
  const manifestPath = resolveManifestPath(shadow);

  let config, manifest;
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    console.log(JSON.stringify({ error: 'config-unreadable', message: `Cannot read ${configPath}` }));
    return;
  }
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    manifest = { automation: 'manual', agents: [], scopes: {} };
  }

  patchStackMapForProject(config);

  const pluginVersion = resolvePluginVersion();
  const projectVersion = config.pluginVersion || null;

  // Load migrations
  const migrationsPath = path.join(PLUGIN_ROOT, 'MIGRATIONS.json');
  let migrations;
  try {
    migrations = JSON.parse(fs.readFileSync(migrationsPath, 'utf8'));
  } catch (err) {
    console.log(JSON.stringify({ error: 'migrations-unreadable', message: err.message }));
    return;
  }

  // Build context for target resolution
  const ctx = buildContext(config, manifest, shadow);

  // Evaluate each migration
  const results = [];
  for (const migration of migrations) {
    // Skip hooks category if Phase 3 not in inRepoPhases
    if (migration.category === 'hooks' && config.inRepoPhases && !config.inRepoPhases.includes(3)) {
      results.push({ ...migration, status: 'skipped', reason: 'Phase 3 not in inRepoPhases' });
      continue;
    }

    // Skip inline-rules if no CLAUDE.md exists
    if (migration.category === 'inline-rules' && !ctx.claudeMdPath) {
      results.push({ ...migration, status: 'skipped', reason: 'No CLAUDE.md found' });
      continue;
    }

    const status = evaluateCheck(migration, ctx);
    results.push({ ...migration, ...status });
  }

  // Group by category
  const categories = {};
  for (const r of results) {
    if (!categories[r.category]) {
      categories[r.category] = { pending: [], current: [], skipped: [] };
    }
    categories[r.category][r.status].push({
      id: r.id,
      version: r.version,
      description: r.description,
      reason: r.reason,
      affectedFiles: r.affectedFiles,
    });
  }

  // Build category summaries
  const categorySummaries = {};
  for (const [cat, groups] of Object.entries(categories)) {
    categorySummaries[cat] = {
      status: groups.pending.length > 0 ? 'stale' : 'current',
      pendingCount: groups.pending.length,
      currentCount: groups.current.length,
      skippedCount: groups.skipped.length,
      migrations: [...groups.pending, ...groups.current, ...groups.skipped],
    };
  }

  const pending = results.filter(r => r.status === 'pending');
  const current = results.filter(r => r.status === 'current');

  console.log(JSON.stringify({
    pluginVersion,
    projectVersion,
    categories: categorySummaries,
    summary: {
      totalPending: pending.length,
      totalCurrent: current.length,
      categoriesAffected: Object.keys(categorySummaries).filter(c => categorySummaries[c].pendingCount > 0),
    },
  }, null, 2));
}

/**
 * Build shared context for target resolution.
 */
function buildContext(config, manifest, shadow) {
  const cwd = resolveMainRepoCwd();
  const projectMemoryDir = resolveProjectMemoryDir();
  const orchestratorPath = projectMemoryDir ? path.join(projectMemoryDir, '_aidp-orchestrator.md') : null;

  // Find CLAUDE.md
  let claudeMdPath = null;
  for (const candidate of [path.join(cwd, '.claude', 'CLAUDE.md'), path.join(cwd, 'CLAUDE.md')]) {
    if (fs.existsSync(candidate)) { claudeMdPath = candidate; break; }
  }

  // Find settings.json
  const settingsPath = path.join(cwd, '.claude', 'settings.json');
  const settingsExists = fs.existsSync(settingsPath);

  // Resolve agent definition files
  const agentNames = getAllAgentNames(config, manifest);
  const stackMap = STACK_MAP[config.framework] || {};
  const agentsDir = path.join(os.homedir(), '.claude', 'agents');
  const agentFiles = {};
  for (const name of agentNames) {
    if (name === 'reviewer' || name === 'ux-reviewer' || name === 'security-reviewer') {
      // Stack-agnostic agents
      const filePath = path.join(agentsDir, `${name}.md`);
      if (fs.existsSync(filePath)) agentFiles[name] = filePath;
    } else {
      // Stack-specific agents: try {role}-{stack}.md
      const defName = stackMap[name] || name;
      const filePath = path.join(agentsDir, `${defName}.md`);
      if (fs.existsSync(filePath)) agentFiles[name] = filePath;
    }
  }

  return {
    config,
    manifest,
    shadow,
    cwd,
    projectMemoryDir,
    orchestratorPath,
    claudeMdPath,
    settingsPath,
    settingsExists,
    agentFiles,
    agentNames,
    agentsDir,
  };
}

/**
 * Evaluate a migration's check against the project state.
 * Returns { status: 'pending'|'current'|'skipped', reason?, affectedFiles? }
 */
function evaluateCheck(migration, ctx) {
  const check = migration.check;

  switch (check.type) {
    case 'content-missing':
      return checkContentMissing(check, ctx);
    case 'content-present':
      return checkContentPresent(check, ctx);
    case 'file-missing':
      return checkFileMissing(check, ctx);
    case 'field-missing':
      return checkFieldMissing(check, ctx);
    case 'agent-missing':
      return checkAgentMissing(check, ctx);
    case 'agent-memory-missing':
      return checkAgentMemoryMissing(check, ctx);
    default:
      return { status: 'skipped', reason: `Unknown check type: ${check.type}` };
  }
}

/**
 * Target should contain pattern but doesn't → pending.
 */
function checkContentMissing(check, ctx) {
  const files = resolveTargetFiles(check.target, ctx);
  if (files.length === 0) return { status: 'skipped', reason: `Target '${check.target}' not found` };

  const regex = new RegExp(check.pattern);
  const missing = [];
  for (const f of files) {
    try {
      const content = fs.readFileSync(f, 'utf8');
      if (!regex.test(content)) missing.push(f);
    } catch { missing.push(f); }
  }

  if (missing.length === 0) return { status: 'current' };
  return { status: 'pending', affectedFiles: missing };
}

/**
 * Target contains stale pattern → pending.
 */
function checkContentPresent(check, ctx) {
  const files = resolveTargetFiles(check.target, ctx);
  if (files.length === 0) return { status: 'skipped', reason: `Target '${check.target}' not found` };

  const regex = new RegExp(check.pattern);
  const stale = [];
  for (const f of files) {
    try {
      const content = fs.readFileSync(f, 'utf8');
      if (regex.test(content)) stale.push(f);
    } catch { /* file unreadable, skip */ }
  }

  if (stale.length === 0) return { status: 'current' };
  return { status: 'pending', affectedFiles: stale };
}

/**
 * File should exist but doesn't → pending.
 */
function checkFileMissing(check, ctx) {
  const files = resolveTargetFiles(check.target, ctx);
  if (files.length === 0) return { status: 'pending', reason: `Target '${check.target}' does not exist` };
  return { status: 'current' };
}

/**
 * JSON field should exist but doesn't → pending.
 */
function checkFieldMissing(check, ctx) {
  const files = resolveTargetFiles(check.target, ctx);
  if (files.length === 0) return { status: 'skipped', reason: `Target '${check.target}' not found` };

  const filePath = files[0];
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const value = getNestedField(data, check.field);
    if (value === undefined) return { status: 'pending', affectedFiles: [filePath] };
    return { status: 'current' };
  } catch {
    return { status: 'pending', affectedFiles: [filePath] };
  }
}

/**
 * Agent role required by tier/condition but not deployed → pending.
 */
function checkAgentMissing(check, ctx) {
  const condition = check.condition || {};

  // Check tier condition
  if (condition.tiers && !condition.tiers.includes(ctx.config.professionalism)) {
    return { status: 'skipped', reason: `Tier '${ctx.config.professionalism}' not in ${condition.tiers.join(', ')}` };
  }

  // Check UI condition
  if (condition.requireUI) {
    const style = ctx.config.stylingApproach;
    if (!style || style === 'none') {
      return { status: 'skipped', reason: 'Project has no UI styling approach' };
    }
  }

  // Check if agent file exists
  const role = check.role;
  const agentPath = path.join(ctx.agentsDir, `${role}.md`);
  if (fs.existsSync(agentPath)) return { status: 'current' };

  return { status: 'pending', reason: `Agent '${role}' required but not found`, affectedFiles: [agentPath] };
}

/**
 * Check if all manifest agents have memory directories.
 */
function checkAgentMemoryMissing(check, ctx) {
  const agentMemoryBase = path.join(ctx.shadow, 'agent-memory');
  const missing = [];

  for (const name of ctx.agentNames) {
    const memDir = path.join(agentMemoryBase, name);
    const memFile = path.join(memDir, 'MEMORY.md');
    if (!fs.existsSync(memFile)) missing.push(memDir);
  }

  if (missing.length === 0) return { status: 'current' };
  return { status: 'pending', affectedFiles: missing };
}

/**
 * Resolve a target name to actual file path(s).
 */
function resolveTargetFiles(target, ctx) {
  switch (target) {
    case 'orchestrator':
      return ctx.orchestratorPath && fs.existsSync(ctx.orchestratorPath) ? [ctx.orchestratorPath] : [];
    case 'inline-rules':
      return ctx.claudeMdPath ? [ctx.claudeMdPath] : [];
    case 'agents':
      return Object.values(ctx.agentFiles);
    case 'hooks':
      return ctx.settingsExists ? [ctx.settingsPath] : [];
    case 'manifest':
      return [path.join(ctx.shadow, 'delegation-manifest.json')].filter(f => fs.existsSync(f));
    case 'config':
      return [path.join(ctx.shadow, 'config.json')].filter(f => fs.existsSync(f));
    case 'structure': {
      const structPath = path.join(ctx.shadow, 'docs', 'STRUCTURE.md');
      return fs.existsSync(structPath) ? [structPath] : [];
    }
    case 'agent-memory':
      return [path.join(ctx.shadow, 'agent-memory')].filter(f => fs.existsSync(f));
    default:
      return [];
  }
}

/**
 * Get a nested field from an object using dot-path notation.
 */
function getNestedField(obj, dotPath) {
  const parts = dotPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = current[part];
  }
  return current;
}

main();
