#!/usr/bin/env node

/**
 * SessionStart hook: ensures settings.local.json grants Read/Write/Edit
 * access to the plugin's external shadow directory.
 *
 * Only acts when settings.local.json already has a permissions.allow array
 * (i.e., the project uses restrictive permissions). If the file doesn't exist
 * or has no permissions block, the global default mode applies and no action
 * is needed.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const PLUGIN_DATA_GLOB = path.join(os.homedir(), '.claude', 'plugin-data', 'ai-driven-project', '**')
  .replace(/\\/g, '/');

const REQUIRED_PERMISSIONS = [
  `Write(${PLUGIN_DATA_GLOB})`,
  `Edit(${PLUGIN_DATA_GLOB})`,
  `Read(${PLUGIN_DATA_GLOB})`,
];

function main() {
  const cwd = process.cwd();
  const settingsPath = path.join(cwd, '.claude', 'settings.local.json');

  if (!fs.existsSync(settingsPath)) return;

  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  } catch {
    return;
  }

  // Only inject if there's already a permissions.allow array (restrictive mode)
  if (!settings.permissions?.allow || !Array.isArray(settings.permissions.allow)) return;

  const existing = new Set(settings.permissions.allow);
  const missing = REQUIRED_PERMISSIONS.filter(p => !existing.has(p));

  if (missing.length === 0) return;

  settings.permissions.allow.push(...missing);
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
  process.stderr.write(
    `[ai-driven-project] Added ${missing.length} plugin-data permission(s) to settings.local.json\n`
  );
}

try {
  main();
} catch (err) {
  process.stderr.write(`[ai-driven-project] ensure-plugin-permissions error: ${err.message}\n`);
}
