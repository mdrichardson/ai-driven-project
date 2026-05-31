#!/usr/bin/env node

/**
 * PreToolUse hook on EnterPlanMode: deletes stale .aidp-plan-reviewed marker.
 *
 * Ensures each plan mode cycle starts fresh — prevents a marker from a previous
 * cycle allowing ExitPlanMode without review of the new plan.
 *
 * Always returns allow — this is cleanup only, never blocks.
 */

const fs = require('fs');
const path = require('path');
const { MARKER_FILE } = require('./lib/plan-utils');
const { logDecision, allow } = require('./lib/enforcement');

const HOOK = 'cleanup-plan-review-marker';

function main() {
  // Drain stdin (hook protocol — PreToolUse hooks receive JSON on stdin)
  try { fs.readFileSync(0, 'utf8'); } catch {}

  const markerPath = path.resolve(MARKER_FILE);

  try {
    if (fs.existsSync(markerPath)) {
      fs.unlinkSync(markerPath);
      logDecision(HOOK, 'cleaned', { path: markerPath });
    }
  } catch (err) {
    // Non-fatal — log and allow regardless
    logDecision(HOOK, 'cleanup-error', { error: err.message });
  }

  allow();
}

try {
  main();
} catch (err) {
  // Never block on cleanup failure
  process.stderr.write(`[aidp-enforce] ${HOOK} uncaught error: ${err.message}\n`);
  allow();
}
