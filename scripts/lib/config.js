const path = require('path');
const os = require('os');
const fs = require('fs');

// Constants
const TOP_K = 3;
const EMBEDDING_DIM = 256;
const MODEL_NAME = 'nomic-ai/nomic-embed-text-v1.5';

// Paths from plugin environment
const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '../..');
const PLUGIN_DATA = process.env.CLAUDE_PLUGIN_DATA || path.join(os.homedir(), '.claude', 'plugin-data', 'ai-driven-project');
const NODE_MODULES = path.join(PLUGIN_DATA, 'node_modules');
const HF_CACHE = path.join(PLUGIN_DATA, '.hf-cache');

// Shadow directory base for per-project external storage
// Uses PLUGIN_DATA (managed by Claude Code) with legacy fallback for existing projects
const SHADOW_BASE = path.join(PLUGIN_DATA, 'projects');
const SHADOW_BASE_LEGACY = path.join(os.homedir(), '.claude', 'plugin-data', 'ai-driven-project', 'projects');

/**
 * Encode a cwd path for use as a directory name.
 * Same encoding used by Claude Code for project memory paths.
 */
function encodeCwd(cwd) {
  return cwd.replace(/:\\/g, '--').replace(/\\/g, '-').replace(/\//g, '-');
}

/**
 * Resolve the main repo CWD even when running inside a git worktree.
 * In worktrees, .git is a file (not a directory) containing "gitdir: /path/to/main/.git/worktrees/name".
 * We parse that to walk back to the main repo root.
 */
function resolveMainRepoCwd() {
  const gitPath = path.resolve('.git');
  try {
    if (fs.existsSync(gitPath) && fs.statSync(gitPath).isFile()) {
      const content = fs.readFileSync(gitPath, 'utf8').trim();
      const gitdir = content.replace('gitdir: ', '');
      // gitdir points to .git/worktrees/<name> — walk up 3 levels to main repo
      return path.resolve(gitdir, '..', '..', '..');
    }
  } catch (e) { /* not a git repo or can't read, fall through */ }
  return process.cwd();
}

/**
 * Resolve the shadow directory for a project's external AI artifacts.
 * All AI artifacts live here instead of in the repo.
 */
function resolveShadowDir(cwd = resolveMainRepoCwd()) {
  const encoded = encodeCwd(cwd);
  const primary = path.join(SHADOW_BASE, encoded);

  // Primary path has config → use it
  if (fs.existsSync(path.join(primary, 'config.json'))) {
    return primary;
  }

  // Check legacy path if different from primary
  if (SHADOW_BASE !== SHADOW_BASE_LEGACY) {
    const legacy = path.join(SHADOW_BASE_LEGACY, encoded);
    if (fs.existsSync(path.join(legacy, 'config.json'))) {
      return legacy;
    }
  }

  // New project → use primary (managed) path
  return primary;
}

/**
 * Resolve agent memory base directory within the shadow dir.
 */
function resolveAgentMemoryDir(shadow = resolveShadowDir()) {
  return path.join(shadow, 'agent-memory');
}

/**
 * Resolve the Vectra recall index directory within the shadow dir.
 */
function resolveRecallIndexDir(shadow = resolveShadowDir()) {
  return path.join(shadow, 'agent-memory', '.recall-index');
}

/**
 * Resolve the timestamps file for recall index staleness tracking.
 */
function resolveTimestampsFile(shadow = resolveShadowDir()) {
  return path.join(shadow, 'agent-memory', '.recall-index', 'timestamps.json');
}

/**
 * Resolve the delegation manifest path within the shadow dir.
 */
function resolveManifestPath(shadow = resolveShadowDir()) {
  return path.join(shadow, 'delegation-manifest.json');
}

/**
 * Resolve the docs directory within the shadow dir (CONSTITUTION.md, STRUCTURE.md, orchestrator.md).
 */
function resolveDocsDir(shadow = resolveShadowDir()) {
  return path.join(shadow, 'docs');
}

/**
 * Resolve the project config.json path within the shadow dir.
 */
function resolveConfigPath(shadow = resolveShadowDir()) {
  return path.join(shadow, 'config.json');
}

/**
 * Check if the current project has been scaffolded with ai-driven-project.
 * Detection is based on the existence of config.json in the shadow dir.
 */
function isScaffoldedProject(cwd = resolveMainRepoCwd()) {
  const shadow = resolveShadowDir(cwd);
  return fs.existsSync(resolveConfigPath(shadow));
}

/**
 * Resolve project memory directory from ~/.claude/projects/{encoded-path}/memory/
 */
function resolveProjectMemoryDir(cwd = resolveMainRepoCwd()) {
  const claudeDir = path.join(os.homedir(), '.claude', 'projects');

  if (!fs.existsSync(claudeDir)) return null;

  // Primary strategy: encode cwd using observed transformation
  const encoded = encodeCwd(cwd);
  const candidate = path.join(claudeDir, encoded, 'memory');
  if (fs.existsSync(candidate)) return candidate;

  // Fallback: glob through projects dirs and match against cwd
  try {
    const dirs = fs.readdirSync(claudeDir);
    for (const dir of dirs) {
      const memDir = path.join(claudeDir, dir, 'memory');
      if (fs.existsSync(memDir)) {
        // Check if the dir name decodes to something matching cwd
        const decoded = dir.replace(/--/g, ':\\').replace(/-/g, '\\');
        if (decoded.toLowerCase() === cwd.toLowerCase()) return memDir;
      }
    }
  } catch { /* ignore */ }

  return null;
}

/**
 * Ensure MEMORY.md in the project memory directory references _aidp-orchestrator.md.
 * Idempotent — returns early if already indexed.
 *
 * @returns {'created'|'exists'|'updated'|'create'|'update'} action taken (dry-run returns future tense)
 */
function syncMemoryIndex(memoryDir, { dryRun = false } = {}) {
  const memoryMdPath = path.join(memoryDir, 'MEMORY.md');
  const REF = '- [_aidp-orchestrator.md](_aidp-orchestrator.md) — Orchestrator workflow, agent roster, delegation scopes, worktree enforcement';

  if (!fs.existsSync(memoryMdPath)) {
    if (dryRun) return 'create';
    fs.writeFileSync(memoryMdPath, `# Memory Index\n\n${REF}\n`);
    return 'created';
  }

  const content = fs.readFileSync(memoryMdPath, 'utf8');
  if (content.includes('_aidp-orchestrator.md')) return 'exists';

  if (dryRun) return 'update';

  // Insert after first heading
  const lines = content.split('\n');
  let insertIdx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('# ')) {
      insertIdx = i + 1;
      while (insertIdx < lines.length && lines[insertIdx].trim() === '') insertIdx++;
      break;
    }
  }
  lines.splice(insertIdx, 0, REF, '');
  fs.writeFileSync(memoryMdPath, lines.join('\n'));
  return 'updated';
}

/**
 * Get all agent memory directories for a project (from shadow dir).
 */
function getAgentMemoryDirs(shadow = resolveShadowDir()) {
  const base = resolveAgentMemoryDir(shadow);
  if (!fs.existsSync(base)) return {};

  const dirs = {};
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      dirs[entry.name] = path.join(base, entry.name);
    }
  }
  return dirs;
}

/**
 * Read the current plugin version from .claude-plugin/plugin.json.
 */
function resolvePluginVersion() {
  const pluginJsonPath = path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json');
  try {
    return JSON.parse(fs.readFileSync(pluginJsonPath, 'utf8')).version || null;
  } catch { return null; }
}

module.exports = {
  TOP_K,
  EMBEDDING_DIM,
  MODEL_NAME,
  PLUGIN_ROOT,
  PLUGIN_DATA,
  NODE_MODULES,
  HF_CACHE,
  SHADOW_BASE,
  SHADOW_BASE_LEGACY,
  encodeCwd,
  resolveMainRepoCwd,
  resolveShadowDir,
  resolveAgentMemoryDir,
  resolveRecallIndexDir,
  resolveTimestampsFile,
  resolveManifestPath,
  resolveDocsDir,
  resolveConfigPath,
  isScaffoldedProject,
  resolveProjectMemoryDir,
  resolvePluginVersion,
  syncMemoryIndex,
  getAgentMemoryDirs,
};
