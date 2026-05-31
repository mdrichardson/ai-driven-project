#!/usr/bin/env node

/**
 * PostToolUse(Write|Edit) — file-size enforcement. Scaffolded into consumer
 * projects by update-apply.js. Blocks if a source file exceeds MAX_LINES
 * (tier-specific: Personal 500, Business 300, Enterprise 250).
 * Portable: reads stdin via fs.readFileSync(0, 'utf8') (works on Windows).
 *
 * MAX_LINES is replaced at scaffold time with the tier threshold.
 */

const fs = require('fs');

const MAX_LINES = /* __AIDP_MAX_LINES__ */ 500;
const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|cs|go|rs|java|kt|rb|php|swift|vue|svelte)$/;

function block(reason) {
  console.log(JSON.stringify({ decision: 'block', reason }));
  process.exit(0);
}

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};
  const fp = toolInput.file_path || toolInput.path || '';

  if (!fp || !SOURCE_EXT.test(fp)) process.exit(0);

  try {
    const lines = fs.readFileSync(fp, 'utf8').split('\n').length;
    if (lines > MAX_LINES) {
      block('File has ' + lines + ' lines (max ' + MAX_LINES + '). Split into smaller, focused modules before continuing.');
    }
  } catch {
    // File doesn't exist yet or can't be read — skip size check
  }

  process.exit(0);
} catch {
  process.exit(0);
}
