#!/usr/bin/env node

/**
 * PreToolUse(Write|Edit) — secret detection (all tiers) + protected-files check
 * (Business/Enterprise tiers). Scaffolded into consumer projects by update-apply.js.
 * Portable: reads stdin via fs.readFileSync(0, 'utf8') (works on Windows).
 *
 * TIER is replaced at scaffold time with 'personal', 'business', or 'enterprise'.
 */

const fs = require('fs');

const TIER = '__AIDP_TIER__';

const PROTECTED_PATTERNS = ['.env', '.env.local', '.env.production', 'CONSTITUTION.md'];

const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9]{20,}/,
  /pk_[a-zA-Z0-9]{20,}/,
  /['"](?:api_key|apiKey|API_KEY|secret_key|secretKey)['"]\s*[:=]\s*['"][^'"]{10,}['"]/,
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
  const toolInput = input.tool_input || {};
  const fp = toolInput.file_path || toolInput.path || '';
  const content = JSON.stringify(toolInput);

  if (TIER === 'business' || TIER === 'enterprise') {
    for (const p of PROTECTED_PATTERNS) {
      if (fp.endsWith(p) || fp.includes(p)) block('Protected file: ' + p);
    }
  }

  for (const s of SECRET_PATTERNS) {
    if (s.test(content)) block('Possible secret detected');
  }

  approve();
} catch {
  approve();
}
