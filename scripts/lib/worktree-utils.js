const fs = require('fs');
const path = require('path');
const { resolveShadowDir, resolveManifestPath, resolveConfigPath } = require('./config');

/**
 * Get dependency directories to symlink into worktrees.
 * Primary: config.verifyConfig.depDirs (agent-populated).
 * Fallback: scan scope paths for node_modules + common venv dirs.
 */
function getDepDirs(mainRepoDir) {
  try {
    const shadow = resolveShadowDir(mainRepoDir);
    const config = JSON.parse(fs.readFileSync(resolveConfigPath(shadow), 'utf8'));
    if (config.verifyConfig?.depDirs?.length) {
      return config.verifyConfig.depDirs;
    }
  } catch {}

  return fallbackDetectDepDirs(mainRepoDir);
}

/**
 * Fallback: scan manifest scope top-level dirs for node_modules, check for venvs.
 */
function fallbackDetectDepDirs(mainRepoDir) {
  const dirs = [];
  const checked = new Set();

  try {
    const shadow = resolveShadowDir(mainRepoDir);
    const manifest = JSON.parse(fs.readFileSync(resolveManifestPath(shadow), 'utf8'));
    for (const scope of Object.values(manifest.scopes || {})) {
      for (const scopePath of scope.paths || []) {
        const topDir = scopePath.replace(/\/$/, '').split('/')[0];
        if (!topDir || checked.has(topDir)) continue;
        checked.add(topDir);

        const nmPath = path.join(mainRepoDir, topDir, 'node_modules');
        if (fs.existsSync(nmPath)) {
          dirs.push(`${topDir}/node_modules`);
        }
      }
    }
  } catch {}

  if (fs.existsSync(path.join(mainRepoDir, 'node_modules'))) {
    dirs.push('node_modules');
  }

  for (const venv of ['.venv', 'venv']) {
    if (fs.existsSync(path.join(mainRepoDir, venv))) {
      dirs.push(venv);
    }
  }

  return dirs;
}

/**
 * Parse `git worktree list --porcelain` output into structured entries.
 * Format per entry:
 *   worktree <path>
 *   HEAD <sha>
 *   branch refs/heads/<name>
 *   [locked [<reason>]]
 *   <blank line>
 */
function parsePorcelain(output) {
  const entries = [];
  let current = {};

  for (const line of output.split('\n')) {
    if (line.startsWith('worktree ')) {
      current = { path: line.slice('worktree '.length) };
    } else if (line.startsWith('HEAD ')) {
      current.head = line.slice('HEAD '.length);
    } else if (line.startsWith('branch ')) {
      current.branch = line.slice('branch refs/heads/'.length);
    } else if (line === 'detached') {
      current.detached = true;
    } else if (line === 'locked') {
      current.locked = true;
      current.lockReason = '';
    } else if (line.startsWith('locked ')) {
      current.locked = true;
      current.lockReason = line.slice('locked '.length);
    } else if (line.trim() === '' && current.path) {
      entries.push(current);
      current = {};
    }
  }
  if (current.path) entries.push(current);

  return entries;
}

module.exports = { getDepDirs, fallbackDetectDepDirs, parsePorcelain };
