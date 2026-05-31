#!/usr/bin/env node

/**
 * PreToolUse(Bash) — blocks destructive shell commands.
 * Scaffolded into consumer projects by update-apply.js on every regenerate-hooks run.
 * Portable: reads stdin via fs.readFileSync(0, 'utf8') (works on Windows).
 * Never duplicates the main-branch git block — the plugin-level
 * enforce-bash-writes.js handles that, with a correct git-merge exception.
 */

const fs = require('fs');

const DESTRUCTIVE = [
  /rm\s+-rf\s+[\/\.]/,
  /git\s+push\s+.*--force/,
  /git\s+push\s+--force/,
  /git\s+reset\s+--hard/,
  /git\s+checkout\s+--\s+\./,
  /git\s+clean\s+-[a-zA-Z]*f/,
];

function block(reason) {
  console.log(JSON.stringify({ decision: 'block', reason }));
  process.exit(0);
}

function approve() {
  console.log(JSON.stringify({ decision: 'approve' }));
  process.exit(0);
}

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const cmd = (input.tool_input && input.tool_input.command) || '';

  for (const d of DESTRUCTIVE) {
    if (d.test(cmd)) block('Destructive command blocked');
  }

  approve();
} catch {
  // Fail open: never crash the hook — a broken enforcement script
  // should not block legitimate work.
  approve();
}
