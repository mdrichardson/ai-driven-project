#!/usr/bin/env node

/**
 * Batch fix: regenerates scaffolded hooks in every deployed consumer.
 *
 * For each scaffolded project found under SHADOW_BASE(_LEGACY):
 *   1. Resolve the consumer's project CWD (via reverse encodeCwd lookup).
 *   2. Verify .claude/settings.json exists — skip if not.
 *   3. Emit .claude/scripts/*.js hook scripts (overwritten each run).
 *   4. Regenerate settings.hooks, preserving any custom consumer-added hooks.
 *
 * Usage:
 *   node refresh-deployed-hooks.js [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  SHADOW_BASE,
  SHADOW_BASE_LEGACY,
  resolveConfigPath,
  encodeCwd,
} = require('./lib/config');
const {
  generateTemplateHooks,
  mergeHooks,
  emitConsumerHookScripts,
} = require('./lib/hook-scaffolder');

const DRY_RUN = process.argv.includes('--dry-run');

function main() {
  console.log(`\nRefreshing deployed hooks${DRY_RUN ? ' [DRY RUN]' : ''}\n`);

  const seen = new Set();
  const projects = [];

  for (const base of [SHADOW_BASE, SHADOW_BASE_LEGACY]) {
    if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base, { withFileTypes: true })) {
      if (!d.isDirectory() || seen.has(d.name)) continue;
      seen.add(d.name);
      projects.push({ name: d.name, base });
    }
  }

  if (projects.length === 0) {
    console.log('No deployed projects found.');
    return;
  }

  let updated = 0;
  let skipped = 0;

  for (const project of projects) {
    const shadow = path.join(project.base, project.name);
    const configPath = resolveConfigPath(shadow);

    if (!fs.existsSync(configPath)) {
      console.log(`  Skip ${project.name} (no config.json)`);
      skipped++;
      continue;
    }

    let config;
    try {
      config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch (err) {
      console.log(`  Skip ${project.name} (config parse error: ${err.message})`);
      skipped++;
      continue;
    }

    const projectCwd = resolveProjectCwd(project.name);
    if (!projectCwd) {
      console.log(`  Skip ${project.name} (could not resolve consumer CWD)`);
      skipped++;
      continue;
    }

    const settingsPath = path.join(projectCwd, '.claude', 'settings.json');
    if (!fs.existsSync(settingsPath)) {
      console.log(`  Skip ${config.projectName || project.name} (no .claude/settings.json)`);
      skipped++;
      continue;
    }

    let settings;
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch (err) {
      console.log(`  Skip ${config.projectName} (settings parse error: ${err.message})`);
      skipped++;
      continue;
    }

    if (!settings.hooks) {
      console.log(`  Skip ${config.projectName} (no hooks section in settings.json)`);
      skipped++;
      continue;
    }

    const tier = config.professionalism || 'personal';
    console.log(`  Processing: ${config.projectName} (${tier}) at ${projectCwd}`);

    if (DRY_RUN) {
      console.log(`    [dry-run] Would write .claude/scripts/{pre-tool-use-bash,pre-tool-use-write-edit,post-tool-use-write-edit}.js`);
      console.log(`    [dry-run] Would regenerate .claude/settings.json hooks`);
    } else {
      const scriptsWritten = emitConsumerHookScripts(tier, projectCwd);
      const templateHooks = generateTemplateHooks(tier, config);
      settings.hooks = mergeHooks(settings.hooks, templateHooks);
      fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
      console.log(`    Wrote ${scriptsWritten.length} scripts + updated settings.json`);
    }

    updated++;
  }

  console.log(`\nDone. Updated: ${updated}, Skipped: ${skipped}\n`);
}

/**
 * Resolve the actual project CWD from an encoded shadow dir name.
 * The encoding is lossy (dashes in dir names vs path separators are ambiguous),
 * so we scan known parent directories and match by re-encoding.
 * Copied verbatim from refresh-deployed-orchestrators.js to keep the fallback consistent.
 */
function resolveProjectCwd(encoded) {
  const drive = os.homedir().split(path.sep)[0];
  const searchRoots = [
    path.join(drive, path.sep, 'Code', 'Personal'),
    path.join(os.homedir(), 'projects'),
  ];

  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(root, entry.name);
        if (encodeCwd(candidate) === encoded) return candidate;

        // Also check one level deeper (e.g., orderflow-trader/orderflow-trader)
        try {
          const subEntries = fs.readdirSync(candidate, { withFileTypes: true });
          for (const sub of subEntries) {
            if (!sub.isDirectory()) continue;
            const subCandidate = path.join(candidate, sub.name);
            if (encodeCwd(subCandidate) === encoded) return subCandidate;
          }
        } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }

  return null;
}

try {
  main();
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
}
