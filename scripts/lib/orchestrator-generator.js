/**
 * Facade: re-exports the orchestrator generator surface from focused modules.
 * Also owns isStale() — the pattern-matching staleness check for deployed orchestrators.
 *
 * Consumers (migrate-to-shadow.js, sync-orchestrator.js, refresh-deployed-orchestrators.js,
 * update-apply.js, update-audit.js, enforce-verify-gate.js, hook-scaffolder.js,
 * migration-handlers.js) import from here and should continue to do so.
 */

const config = require('./orchestrator-config');
const { generateOrchestrator } = require('./orchestrator-template');
const { generateInlineRules } = require('./inline-rules-template');

/**
 * Check if orchestrator content is stale (uses old syntax or missing current patterns).
 * Shared by sync-orchestrator.js (SessionStart) and update-audit.js.
 */
function isStale(content, projectConfig) {
  // Old syntax: isolation: "worktree" in Agent calls
  if (content.includes('isolation: "worktree"')) return true;
  // Missing task-scoped worktree syntax
  if (!content.includes('EnterWorktree')) return true;
  // Missing current agent lifecycle language
  if (!content.includes('one-shot')) return true;
  // Old section name — renamed to "Orchestrator Direct-Edit Scope"
  if (content.includes('When NOT to Delegate')) return true;
  // Missing hook enforcement description
  if (!content.includes('Plugin hooks enforce')) return true;
  // Missing auto-plan-mode requirements workflow
  if (!content.includes('EnterPlanMode')) return true;
  // Old verify commands (hardcoded npx, not scope-aware)
  if (!content.includes('verify:')) return true;
  // Old review ordering (review after exit/merge instead of before exit)
  if (!content.includes('Review-fix loop')) return true;
  // Old tester format — sub-bullets under commit step instead of numbered steps
  if (content.includes('- Delegate tester in the SAME worktree')) return true;
  // Missing verify gate enforcement (zero-error policy)
  if (!content.includes('zero errors')) return true;
  // Browser verification enabled but not in orchestrator
  if (projectConfig?.browserVerification?.enabled && !content.includes('browser-verifier')) return true;
  // Old cross-layer one-liner (replaced by 3-protocol approach)
  if (content.includes('write the API contract in shared/types/ first') && !content.includes('Type-first')) return true;
  // Old ship step (bare one-liner, not part of Merge Protocol)
  if (content.includes('**Ship**') && !content.includes('Ship to main')) return true;
  // Old merge protocol uses --no-commit dry-run (ambiguity trap for LLM)
  if (content.includes('--no-commit')) return true;
  // Missing plan review gate enforcement
  if (!content.includes('plan-reviewer')) return true;
  // Old hook-based ExitPlanMode gate (replaced by AskUserQuestion flow in v1.22.0)
  if (content.includes('ExitPlanMode blocked')) return true;
  // Missing Task Tracking guidance (added v1.23.0)
  if (!content.includes('Task Tracking')) return true;
  // Old EnterWorktree(name:...) step — silently bases new branch on origin/<default>.
  if (content.includes('EnterWorktree(name:') && !content.includes('git worktree add -b worktree-')) return true;
  // v1.27.0 — step 4 must sync local main with origin before branching.
  if (!content.includes('Sync main and branch')) return true;
  // Missing Delegation Prompt Construction guidance (snippet injection pattern)
  // — the orchestrator must inject CONSTITUTION/STRUCTURE excerpts so agents
  // can skip their own bootup file reads (saves 2–3 turns per dispatched agent).
  if (!content.includes('Delegation Prompt Construction')) return true;
  if (!content.includes('## Constitution Rules')) return true;
  if (!content.includes('## Structure Snippet')) return true;
  return false;
}

module.exports = {
  // Constants + helpers
  STACK_MAP: config.STACK_MAP,
  SKILLS_MAP: config.SKILLS_MAP,
  getAllAgentNames: config.getAllAgentNames,
  getSkillsForAgent: config.getSkillsForAgent,
  patchStackMapForProject: config.patchStackMapForProject,
  resolvePackageManager: config.resolvePackageManager,
  scriptCmd: config.scriptCmd,
  normalizeCmd: config.normalizeCmd,
  buildVerifyConfig: config.buildVerifyConfig,
  formatVerifyCommands: config.formatVerifyCommands,
  formatVerifyCommandsCompact: config.formatVerifyCommandsCompact,
  // Template generators
  generateOrchestrator,
  generateInlineRules,
  // Staleness check
  isStale,
};
