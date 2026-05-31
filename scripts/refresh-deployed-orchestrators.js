#!/usr/bin/env node

/**
 * One-time batch fix: regenerates all deployed _aidp-orchestrator.md files
 * and patches any stale inline CLAUDE.md workflow sections.
 *
 * Usage:
 *   node refresh-deployed-orchestrators.js [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const {
  SHADOW_BASE,
  SHADOW_BASE_LEGACY,
  resolveConfigPath,
  resolveManifestPath,
  resolveProjectMemoryDir,
  syncMemoryIndex,
  encodeCwd,
} = require('./lib/config');
const {
  patchStackMapForProject,
  generateOrchestrator,
  generateInlineRules,
} = require('./lib/orchestrator-generator');

const DRY_RUN = process.argv.includes('--dry-run');

function main() {
  console.log(`\nRefreshing deployed orchestrators${DRY_RUN ? ' [DRY RUN]' : ''}\n`);

  // Collect projects from both managed and legacy shadow base paths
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
    const manifestPath = resolveManifestPath(shadow);

    if (!fs.existsSync(configPath)) {
      console.log(`  Skip ${project.name} (no config.json)`);
      skipped++;
      continue;
    }

    let config, manifest;
    try {
      config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (err) {
      console.log(`  Skip ${project.name} (parse error: ${err.message})`);
      skipped++;
      continue;
    }

    // Only relevant for semi-auto and full-auto
    if (!manifest.automation || manifest.automation === 'manual') {
      console.log(`  Skip ${config.projectName} (manual tier)`);
      skipped++;
      continue;
    }

    console.log(`  Processing: ${config.projectName} (${manifest.automation})`);

    // Patch stack map for project-specific overrides
    patchStackMapForProject(config);

    // 1. Regenerate _aidp-orchestrator.md
    const memoryDir = resolveProjectMemoryDirFromEncoded(project.name);
    if (memoryDir) {
      const orchestratorPath = path.join(memoryDir, '_aidp-orchestrator.md');
      const newContent = generateOrchestrator(config, manifest, shadow);

      if (DRY_RUN) {
        console.log(`    [dry-run] Would write ${orchestratorPath}`);
      } else {
        fs.mkdirSync(path.dirname(orchestratorPath), { recursive: true });
        fs.writeFileSync(orchestratorPath, newContent);
        console.log(`    Updated _aidp-orchestrator.md`);
      }
      // Also sync MEMORY.md index
      const memAction = syncMemoryIndex(memoryDir, { dryRun: DRY_RUN });
      if (DRY_RUN) {
        if (memAction !== 'exists') {
          console.log(`    [dry-run] Would ${memAction} MEMORY.md orchestrator reference`);
        }
      } else if (memAction === 'created' || memAction === 'updated') {
        console.log(`    ${memAction} MEMORY.md orchestrator reference`);
      }
    } else {
      console.log(`    WARNING: Could not resolve project memory dir for ${project.name}`);
    }

    // 2. Check for stale inline CLAUDE.md
    const projectCwd = resolveProjectCwd(project.name);
    if (projectCwd) {
      patchInlineClaudeMd(projectCwd);
      patchInlineSentinelRules(projectCwd, config, manifest);
    } else {
      console.log(`    WARNING: Could not resolve project CWD for ${project.name} (CLAUDE.md patch skipped)`);
    }

    updated++;
  }

  console.log(`\nDone. Updated: ${updated}, Skipped: ${skipped}\n`);
}

/**
 * Resolve project memory dir from the encoded shadow dir name.
 */
function resolveProjectMemoryDirFromEncoded(encodedName) {
  const os = require('os');
  const candidate = path.join(os.homedir(), '.claude', 'projects', encodedName, 'memory');
  if (fs.existsSync(candidate)) return candidate;

  // Try lowercase variant
  const lower = encodedName.toLowerCase();
  const claudeDir = path.join(os.homedir(), '.claude', 'projects');
  if (fs.existsSync(claudeDir)) {
    try {
      const dirs = fs.readdirSync(claudeDir);
      for (const dir of dirs) {
        if (dir.toLowerCase() === lower) {
          const memDir = path.join(claudeDir, dir, 'memory');
          if (fs.existsSync(memDir)) return memDir;
        }
      }
    } catch { /* ignore */ }
  }

  return null;
}

/**
 * Resolve the actual project CWD from an encoded shadow dir name.
 * The encoding is lossy (dashes in dir names vs path separators are ambiguous),
 * so we scan known parent directories and match by re-encoding.
 */
function resolveProjectCwd(encoded) {
  const { encodeCwd } = require('./lib/config');
  const os = require('os');

  // Common parent directories to scan
  const drive = os.homedir().split(path.sep)[0];
  const searchRoots = [
    path.join(drive, path.sep, 'Code', 'Personal'),
    path.join(os.homedir(), 'projects'),
  ];

  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      // Check immediate children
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

/**
 * Patch stale inline workflow in a project's CLAUDE.md.
 * Checks both root and .claude/ locations — both may exist.
 */
function patchInlineClaudeMd(projectCwd) {
  const candidates = [
    path.join(projectCwd, 'CLAUDE.md'),
    path.join(projectCwd, '.claude', 'CLAUDE.md'),
  ];

  for (const claudeMdPath of candidates) {
    if (!fs.existsSync(claudeMdPath)) continue;

    const content = fs.readFileSync(claudeMdPath, 'utf8');

    // Only patch if file has inline stale workflow
    if (!content.includes('isolation: "worktree"')) continue;

    const workflowStart = content.indexOf('## Development Workflow');
    if (workflowStart === -1) continue;

    let kept = content.substring(0, workflowStart).trimEnd();
    kept += '\n\n## Development Workflow\n\n';
    kept += 'See `_aidp-orchestrator.md` in project memory for the full orchestrator workflow, ';
    kept += 'agent roster, delegation scopes, and shadow directory paths.\n';

    if (DRY_RUN) {
      console.log(`    [dry-run] Would patch inline CLAUDE.md at ${claudeMdPath}`);
    } else {
      fs.writeFileSync(claudeMdPath, kept);
      console.log(`    Patched stale inline CLAUDE.md workflow at ${claudeMdPath}`);
    }
  }
}

const SENTINEL_START = '<!-- aidp-orchestrator-start -->';
const SENTINEL_END = '<!-- aidp-orchestrator-end -->';

/**
 * Patch sentinel-based inline orchestrator rules in CLAUDE.md.
 * Replaces content between <!-- aidp-orchestrator-start --> and <!-- aidp-orchestrator-end -->
 * with freshly generated inline rules.
 */
function patchInlineSentinelRules(projectCwd, config, manifest) {
  const candidates = [
    path.join(projectCwd, '.claude', 'CLAUDE.md'),
    path.join(projectCwd, 'CLAUDE.md'),
  ];

  for (const claudeMdPath of candidates) {
    if (!fs.existsSync(claudeMdPath)) continue;

    const content = fs.readFileSync(claudeMdPath, 'utf8');
    if (!content.includes(SENTINEL_START) || !content.includes(SENTINEL_END)) continue;

    const startIdx = content.indexOf(SENTINEL_START);
    const endIdx = content.indexOf(SENTINEL_END) + SENTINEL_END.length;
    const existing = content.substring(startIdx, endIdx);
    const inlineBlock = generateInlineRules(config, manifest);

    if (existing === inlineBlock) {
      console.log(`    Inline rules already current in ${claudeMdPath}`);
      continue;
    }

    if (DRY_RUN) {
      console.log(`    [dry-run] Would patch inline sentinel rules in ${claudeMdPath}`);
    } else {
      const newContent = content.substring(0, startIdx) + inlineBlock + content.substring(endIdx);
      fs.writeFileSync(claudeMdPath, newContent);
      console.log(`    Patched inline sentinel rules in ${claudeMdPath}`);
    }
  }
}

try {
  main();
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
