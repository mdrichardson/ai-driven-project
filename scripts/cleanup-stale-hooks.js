#!/usr/bin/env node

/**
 * One-time migration: clean stale Agent Teams-era hooks from deployed projects.
 *
 * Removes:
 *   - env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS
 *   - hooks.TeammateIdle (entire key)
 *   - hooks.PreToolUse entries with matcher "Agent|EnterWorktree" (old inline branch check)
 *
 * Keeps all project-specific hooks (Write|Edit, Bash, PostToolUse, Stop).
 *
 * Usage: node cleanup-stale-hooks.js [--dry-run]
 */

const fs = require('fs');
const path = require('path');

const PROJECTS = [
  'C:/Code/Personal/interior-design-images',
  'C:/Code/Personal/orderflow-trader',
  'C:/Code/Personal/claw-machine',
  'C:/Code/Personal/openclaw-commlink',
];

const dryRun = process.argv.includes('--dry-run');

for (const projectPath of PROJECTS) {
  const settingsPath = path.join(projectPath, '.claude', 'settings.json');

  if (!fs.existsSync(settingsPath)) {
    console.log(`[SKIP] ${projectPath} — no .claude/settings.json`);
    continue;
  }

  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  } catch (err) {
    console.log(`[ERROR] ${projectPath} — failed to parse: ${err.message}`);
    continue;
  }

  const changes = [];

  // Remove AGENT_TEAMS env var
  if (settings.env && settings.env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS) {
    delete settings.env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS;
    if (Object.keys(settings.env).length === 0) {
      delete settings.env;
    }
    changes.push('removed env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS');
  }

  // Remove TeammateIdle hooks
  if (settings.hooks && settings.hooks.TeammateIdle) {
    delete settings.hooks.TeammateIdle;
    changes.push('removed hooks.TeammateIdle');
  }

  // Remove stale Agent|EnterWorktree PreToolUse entries
  if (settings.hooks && Array.isArray(settings.hooks.PreToolUse)) {
    const before = settings.hooks.PreToolUse.length;
    settings.hooks.PreToolUse = settings.hooks.PreToolUse.filter(
      (entry) => entry.matcher !== 'Agent|EnterWorktree'
    );
    const removed = before - settings.hooks.PreToolUse.length;
    if (removed > 0) {
      changes.push(`removed ${removed} stale Agent|EnterWorktree PreToolUse hook(s)`);
    }
    if (settings.hooks.PreToolUse.length === 0) {
      delete settings.hooks.PreToolUse;
    }
  }

  if (changes.length === 0) {
    console.log(`[OK] ${projectPath} — already clean`);
    continue;
  }

  if (dryRun) {
    console.log(`[DRY-RUN] ${projectPath} — would: ${changes.join(', ')}`);
  } else {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
    console.log(`[FIXED] ${projectPath} — ${changes.join(', ')}`);
  }
}

if (dryRun) {
  console.log('\nDry run complete. Run without --dry-run to apply changes.');
}
