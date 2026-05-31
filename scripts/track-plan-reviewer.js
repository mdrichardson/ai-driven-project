#!/usr/bin/env node

/**
 * PostToolUse hook on Agent: writes a plan-review marker when plan-reviewer agents complete.
 *
 * The marker tracks which reviewer models have completed so that
 * enforce-plan-review-gate.js can verify all tier-required reviewers ran.
 *
 * Fast path: if the agent description doesn't start with "plan-reviewer:", exits immediately.
 */

const fs = require('fs');
const path = require('path');
const { MARKER_FILE } = require('./lib/plan-utils');
const { checkEnforcementContext, logDecision } = require('./lib/enforcement');

const HOOK = 'track-plan-reviewer';

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};
  const description = (toolInput.description || '').toLowerCase();

  // Fast path: not a plan-reviewer agent
  if (!description.startsWith('plan-reviewer:')) {
    return;
  }

  const ctx = checkEnforcementContext();
  if (!ctx.enforce) {
    logDecision(HOOK, 'skip', { reason: ctx.reason });
    return;
  }

  // Extract model from description: "plan-reviewer:haiku: task-slug" → "haiku"
  const parts = description.split(':');
  const model = (parts[1] || '').trim();
  if (!model) {
    logDecision(HOOK, 'error', { reason: 'no-model-in-description', description });
    return;
  }

  // Read existing marker or create new
  const markerPath = path.resolve(MARKER_FILE);
  let marker = { reviewers: [], ts: null };

  try {
    if (fs.existsSync(markerPath)) {
      marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
      if (!Array.isArray(marker.reviewers)) marker.reviewers = [];
    }
  } catch {
    // Corrupt marker — reset
    marker = { reviewers: [], ts: null };
  }

  // Deduplicate: skip if this model already recorded
  if (marker.reviewers.some(r => r.model === model)) {
    logDecision(HOOK, 'skip', { reason: 'already-recorded', model });
    return;
  }

  // Append reviewer
  marker.reviewers.push({ model, ts: new Date().toISOString() });
  marker.ts = new Date().toISOString();

  try {
    fs.writeFileSync(markerPath, JSON.stringify(marker, null, 2) + '\n', 'utf8');
    logDecision(HOOK, 'marker-written', { model, path: markerPath, reviewers: marker.reviewers.map(r => r.model) });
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
