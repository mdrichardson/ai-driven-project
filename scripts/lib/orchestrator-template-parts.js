/**
 * Dynamic section builders for the orchestrator template.
 * Pure functions — take config/flags, return markdown strings.
 */

const TIER_GUIDANCE = {
  personal: {
    label: 'quick clarification',
    items: 'Clarify 1-2 open questions about scope and acceptance criteria.',
  },
  business: {
    label: 'structured gathering',
    items: 'Interview: scope boundaries (in/out), approach preferences, acceptance criteria, risks, testing strategy.',
  },
  enterprise: {
    label: 'thorough analysis',
    items: 'Thorough interview: scope, approach, acceptance criteria, risks, testing strategy, security implications, cross-boundary dependencies, migration path, rollback considerations.',
  },
};

function getTierGuidance(professionalism) {
  return TIER_GUIDANCE[professionalism] || TIER_GUIDANCE.business;
}

function buildParallelRules(scopeNames) {
  if (scopeNames.length <= 1) {
    return 'Single implementation agent handles all work sequentially.';
  }
  let rules = `${scopeNames.join(' + ')} can run in parallel on different features. Merge ALL implementation worktrees BEFORE delegating tester.`;
  const hasFrontend = scopeNames.some(n => /frontend|wear/.test(n));
  const hasBackend = scopeNames.some(n => /backend|phone/.test(n));
  if (hasFrontend && hasBackend) {
    rules += `
   **Cross-layer tasks** (new/changed API endpoints or shared types):
   1. **Type-first** (preferred — API shape known or designable): create/update shared types as orchestrator direct-edit → delegate frontend + backend in parallel referencing those types → type checker catches mismatches
   2. **Discovery** (API shape unknown): delegate backend first with instruction "export request/response types in shared/types/" → read exported types → delegate frontend referencing them
   3. **Contract-first** (complex — multiple endpoints): create API contract file in shared/types/ with all endpoint signatures → delegate both agents against the contract → type checker enforces conformance`;
  }
  return rules;
}

function buildTesterSteps(hasTester) {
  if (!hasTester) return '';
  return `
8. **Delegate tester** — in the SAME worktree, AFTER committing implementation. Include snippet blocks per **Delegation Prompt Construction**:
   \`\`\`
   Agent({ description: "tester: <task-slug>",
     prompt: "Write tests for the committed implementation.\\n\\n## Constitution Rules\\n{excerpt}\\n\\n## Structure Snippet\\n{excerpt}\\n\\n## Rules\\n- The orchestrator handles all git operations — focus only on test code\\n- Work in the current directory\\n- Run tests locally to verify they pass before returning" })
   \`\`\`

9. **Commit tests** — \`git add\` + \`git commit -m "test: {task description}"\``;
}

function buildBrowserVerifySteps(hasTester, hasBrowserVerify, hasUIAgent, config) {
  if (!hasBrowserVerify) return '';
  const bvStep = hasTester ? 10 : 8;
  const bv = config.browserVerification || {};
  const triggerPaths = (bv.triggerPaths || []).map(p => '`' + p + '`').join(', ');
  const smokeRoutes = (bv.smokeRoutes || ['/']).join(', ');
  const designBlock = hasUIAgent ? '\\\\n\\\\n## Design Snippet\\\\n{excerpt}' : '';
  return `
${bvStep}. **Browser verification** (conditional — only when UI changes are substantial):
   **Gate 1:** Check \`git diff --name-only main...HEAD\` against trigger paths: ${triggerPaths}.
   If no UI files changed → skip entirely.
   **Gate 2:** Assess change scope — **SKIP** for cosmetic-only changes (color/spacing tweaks, copy changes, <20 lines in 1-2 files). **RUN** for structural changes (new components, layout refactors, routing), interaction changes (form logic, event handlers, state), dependency changes (UI lib upgrades), or cross-cutting changes (3+ UI files, shared layout/nav).
   State your reasoning when skipping. When uncertain, run — false positive cost < false negative cost.
   If running, include snippet blocks per **Delegation Prompt Construction**:
   \`\`\`
   Agent({ description: "browser-verifier: <task-slug>",
     prompt: "Verify UI changes render correctly in browser.\\n\\n## Constitution Rules\\n{excerpt}\\n\\n## Structure Snippet\\n{excerpt}${designBlock}\\n\\nChanged UI files:\\n{list}\\n\\n## Config\\ndevServerCmd: ${bv.devServerCmd || '(none)'}\\ndevServerCwd: ${bv.devServerCwd || '(root)'}\\ndevServerUrl: ${bv.devServerUrl || 'http://localhost:3000'} (configured — detect actual port from dev server stdout)\\nsmokeRoutes: ${smokeRoutes}\\ne2eDir: ${bv.e2eDir || 'e2e'}" })
   \`\`\`
   Commit any generated E2E test files: \`git add ${bv.e2eDir || 'e2e'}/ && git commit -m "test(e2e): browser verification for {task}"\``;
}

function buildDelegationPromptSection(hasUIAgent, agentNames) {
  const designNote = hasUIAgent
    ? `\n- **\`## Design Snippet\`** — include only when delegating to \`ui-compose\` or \`ux-reviewer\`. Excerpt DESIGN.md for the component family being modified (tokens, typography, the relevant component section). Skip for all other agents.`
    : '';
  const extraReviewers = [];
  if (agentNames.includes('security-reviewer')) extraReviewers.push('security-reviewer');
  if (agentNames.includes('ux-reviewer')) extraReviewers.push('ux-reviewer');
  const reviewerList = extraReviewers.length ? ', ' + extraReviewers.join(', ') : '';
  const designHeaders = hasUIAgent ? ', `## Design Snippet`' : '';
  const designReadSuffix = hasUIAgent ? '/DESIGN' : '';

  return `## Delegation Prompt Construction

Every delegation prompt (implementation agents, tester, reviewer, browser-verifier${reviewerList}) must include snippet blocks so the agent can skip its own CONSTITUTION/STRUCTURE${designReadSuffix} reads. Agents check for these exact headers — \`## Constitution Rules\`, \`## Structure Snippet\`${designHeaders} — and skip their file reads when present.

**What to include:**
- **\`## Constitution Rules\`** — full CONSTITUTION.md if <300 lines. Above that, include only the rules relevant to the agent's scope.
- **\`## Structure Snippet\`** — the directory subtree from STRUCTURE.md that covers the agent's scope paths. Trim sibling directories the agent won't touch.${designNote}
- **\`## Research Context\`** — synthesized Explore findings, ≤15 lines.
- **\`## Rules\`** — the existing rules block.

**How to assemble:** you cached the docs at session start. For each delegation, paste the relevant excerpts directly — no need to re-read the files.

**Never omit** \`## Constitution Rules\` or \`## Structure Snippet\` for implementation/tester/reviewer agents. Omitting forces the agent to do the reads itself (2–3 wasted turns).`;
}

function buildBootCacheNote(hasUIAgent) {
  const designCache = hasUIAgent ? ' DESIGN.md,' : '';
  const designHeaders = hasUIAgent ? ', `## Design Snippet`' : '';
  const designReadSuffix = hasUIAgent ? '/DESIGN' : '';
  return `**Orchestrator session cache:** after reading this file, the orchestrator reads CONSTITUTION.md,${designCache} STRUCTURE.md once and keeps them in context for the session. Excerpts get injected into every delegation prompt as \`## Constitution Rules\`, \`## Structure Snippet\`${designHeaders} blocks. Agents check for those headers and skip their own CONSTITUTION/STRUCTURE${designReadSuffix} reads when present — saves 2–3 turns per dispatched agent.`;
}

module.exports = {
  getTierGuidance,
  buildParallelRules,
  buildTesterSteps,
  buildBrowserVerifySteps,
  buildDelegationPromptSection,
  buildBootCacheNote,
};
