#!/usr/bin/env node

/**
 * PostToolUse hook on Agent: writes a review marker when the reviewer agent completes.
 *
 * The marker contains the current HEAD commit hash so that enforce-review-gate.js
 * can verify that no new commits were made after the review (which would require
 * re-review).
 *
 * Fast path: if the agent is not a reviewer, exits immediately (no-op).
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { checkEnforcementContext, logDecision } = require('./lib/enforcement');

const HOOK = 'track-reviewer';
const MARKER_FILE = '.aidp-reviewed';

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};
  const description = (toolInput.description || '').toLowerCase();

  // Fast path: not a reviewer agent — exit immediately
  if (!description.startsWith('reviewer:') && !description.startsWith('reviewer ')) {
    return;
  }

  const ctx = checkEnforcementContext();
  if (!ctx.enforce) {
    logDecision(HOOK, 'skip', { reason: ctx.reason });
    return;
  }

  // Get current HEAD hash
  let head;
  try {
    head = execSync('git rev-parse HEAD', { encoding: 'utf8', timeout: 5000 }).trim();
  } catch (err) {
    logDecision(HOOK, 'error', { reason: 'git-rev-parse-failed', error: err.message });
    return;
  }

  // Write marker
  const marker = { head, ts: new Date().toISOString() };
  const markerPath = path.resolve(MARKER_FILE);

  try {
    fs.writeFileSync(markerPath, JSON.stringify(marker, null, 2) + '\n', 'utf8');
    logDecision(HOOK, 'marker-written', { head, path: markerPath });
  } catch (err) {
    logDecision(HOOK, 'error', { reason: 'write-failed', error: err.message });
  }
}

try {
  main();
} catch (err) {
  // PostToolUse — non-fatal, don't block anything
  process.stderr.write(`[aidp-enforce] ${HOOK} uncaught error: ${err.message}\n`);
}
