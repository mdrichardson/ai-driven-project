#!/usr/bin/env node

/**
 * SessionStart hook: install npm deps to CLAUDE_PLUGIN_DATA and pre-download embedding model.
 * Runs on every session start — skips if deps already installed and model cached.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const { isScaffoldedProject } = require('./lib/config');

const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '..');
const PLUGIN_DATA = process.env.CLAUDE_PLUGIN_DATA || path.join(require('os').homedir(), '.claude', 'plugin-data', 'ai-driven-project');

const PKG_SRC = path.join(PLUGIN_ROOT, 'package.json');
const PKG_DEST = path.join(PLUGIN_DATA, 'package.json');
const HASH_FILE = path.join(PLUGIN_DATA, '.pkg-hash');

async function main() {
  // Self-update: sync cache from marketplace source if version is newer
  syncCacheFromSource();

  // Non-scaffolded projects skip entirely — no npm install, no model download
  if (!isScaffoldedProject()) return;

  // Ensure plugin data dir exists
  fs.mkdirSync(PLUGIN_DATA, { recursive: true });

  // Check if deps need installing by comparing package.json hash
  const srcContent = fs.readFileSync(PKG_SRC, 'utf8');
  const srcHash = simpleHash(srcContent);

  let needsInstall = true;
  if (fs.existsSync(HASH_FILE)) {
    const cachedHash = fs.readFileSync(HASH_FILE, 'utf8').trim();
    if (cachedHash === srcHash && fs.existsSync(path.join(PLUGIN_DATA, 'node_modules'))) {
      needsInstall = false;
    }
  }

  if (needsInstall) {
    process.stderr.write('[ai-driven-project] Installing dependencies...\n');
    fs.copyFileSync(PKG_SRC, PKG_DEST);

    execSync('npm install --omit=dev --no-fund --no-audit', {
      cwd: PLUGIN_DATA,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 90000,
    });

    fs.writeFileSync(HASH_FILE, srcHash);
    process.stderr.write('[ai-driven-project] Dependencies installed.\n');
  }

  // Pre-download embedding model (warm up)
  // This ensures the ~130MB model is cached before any PreToolUse hook fires
  try {
    const { warmup } = require('./lib/embedder');
    process.stderr.write('[ai-driven-project] Warming up embedding model...\n');
    await warmup();
    process.stderr.write('[ai-driven-project] Embedding model ready.\n');
  } catch (err) {
    // Non-fatal — model will download on first recall if warmup fails
    process.stderr.write(`[ai-driven-project] Model warmup skipped: ${err.message}\n`);
  }

  // Auto-detect scaffolded project and refresh STRUCTURE.md if stale
  try {
    const { isScaffoldedProject, resolveShadowDir, resolveDocsDir, resolveConfigPath } = require('./lib/config');
    if (isScaffoldedProject()) {
      const shadow = resolveShadowDir();
      let projectName = 'unknown';
      try {
        const config = JSON.parse(fs.readFileSync(resolveConfigPath(shadow), 'utf8'));
        projectName = config.projectName || config.framework || path.basename(process.cwd());
      } catch { /* use fallback name */ }

      process.stderr.write(`[ai-driven-project] Active for ${projectName}\n`);

      // Regen STRUCTURE.md if missing or >24h stale
      const docsDir = resolveDocsDir(shadow);
      const structurePath = path.join(docsDir, 'STRUCTURE.md');
      let needsRegen = !fs.existsSync(structurePath);
      if (!needsRegen) {
        const stat = fs.statSync(structurePath);
        const ageMs = Date.now() - stat.mtimeMs;
        needsRegen = ageMs > 24 * 60 * 60 * 1000;
      }

      if (needsRegen) {
        // Generate STRUCTURE.md using a simple directory tree scan
        fs.mkdirSync(docsDir, { recursive: true });
        const generateScript = path.join(PLUGIN_ROOT, 'scripts', 'generate-structure.js');
        if (fs.existsSync(generateScript)) {
          execSync(`node "${generateScript}" "${structurePath}"`, {
            cwd: process.cwd(),
            stdio: ['pipe', 'pipe', 'pipe'],
            timeout: 30000,
          });
          process.stderr.write('[ai-driven-project] STRUCTURE.md refreshed.\n');
        }
      }
    }
  } catch (err) {
    // Non-fatal — project detection is optional
    process.stderr.write(`[ai-driven-project] Auto-detect skipped: ${err.message}\n`);
  }
}

/**
 * Check if the marketplace source has a newer plugin version than the cache.
 * If so, copy source files to a new cache dir and update the registry.
 * This makes the plugin self-updating — no external git hooks needed.
 */
function syncCacheFromSource() {
  try {
    const os = require('os');
    const marketplacesPath = path.join(os.homedir(), '.claude', 'plugins', 'known_marketplaces.json');
    if (!fs.existsSync(marketplacesPath)) return;

    const marketplaces = JSON.parse(fs.readFileSync(marketplacesPath, 'utf8'));
    const mp = marketplaces['claude-bootstrap'];
    if (!mp || !mp.installLocation) return;

    // Read source version
    const sourcePluginJson = path.join(mp.installLocation, 'ai-driven-project', '.claude-plugin', 'plugin.json');
    if (!fs.existsSync(sourcePluginJson)) return;
    const sourceVersion = JSON.parse(fs.readFileSync(sourcePluginJson, 'utf8')).version;
    if (!sourceVersion) return;

    // Read cached version
    const cachedPluginJson = path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json');
    if (!fs.existsSync(cachedPluginJson)) return;
    const cachedVersion = JSON.parse(fs.readFileSync(cachedPluginJson, 'utf8')).version;

    if (sourceVersion === cachedVersion) return;

    // Source is different — sync to cache
    const sourceDir = path.join(mp.installLocation, 'ai-driven-project');
    const cacheBase = path.join(os.homedir(), '.claude', 'plugins', 'cache', 'claude-bootstrap', 'ai-driven-project');
    const cacheDir = path.join(cacheBase, sourceVersion);

    process.stderr.write(`[ai-driven-project] Updating cache: v${cachedVersion} → v${sourceVersion}\n`);

    // Copy source to new cache version dir
    if (fs.existsSync(cacheDir)) fs.rmSync(cacheDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });

    const dirs = ['.claude-plugin', 'hooks', 'scripts', 'skills', 'agents', 'references'];
    for (const dir of dirs) {
      const src = path.join(sourceDir, dir);
      if (fs.existsSync(src)) {
        fs.cpSync(src, path.join(cacheDir, dir), { recursive: true });
      }
    }
    for (const file of ['package.json', 'README.md']) {
      const src = path.join(sourceDir, file);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(cacheDir, file));
    }

    // Update registry
    const registryPath = path.join(os.homedir(), '.claude', 'plugins', 'installed_plugins.json');
    if (fs.existsSync(registryPath)) {
      const reg = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
      const entries = reg.plugins && reg.plugins['ai-driven-project@claude-bootstrap'];
      if (entries && entries.length > 0) {
        entries[0].installPath = cacheDir;
        entries[0].version = sourceVersion;
        entries[0].lastUpdated = new Date().toISOString();
        fs.writeFileSync(registryPath, JSON.stringify(reg, null, 2));
      }
    }

    process.stderr.write(`[ai-driven-project] Cache updated to v${sourceVersion}. Restart session to use new version.\n`);
  } catch (err) {
    // Non-fatal — stale cache is better than broken session
    process.stderr.write(`[ai-driven-project] Cache sync skipped: ${err.message}\n`);
  }
}

function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + chr;
    hash |= 0;
  }
  return hash.toString(36);
}

main().catch(err => {
  process.stderr.write(`[ai-driven-project] Setup error: ${err.message}\n`);
  // Don't fail the session — plugin is optional
});
