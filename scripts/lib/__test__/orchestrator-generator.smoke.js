/**
 * Smoke test for the split orchestrator-generator module.
 * Verifies: public API intact, generators produce expected snippet patterns,
 * isStale() round-trip works, all 8 consumer import patterns succeed.
 *
 * Run: node scripts/lib/__test__/orchestrator-generator.smoke.js
 */

const path = require('path');
const assert = require('assert');

const GEN = require('../orchestrator-generator');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ok  ${name}`);
    passed++;
  } catch (e) {
    console.log(`  FAIL ${name}\n    ${e.message}`);
    if (e.stack) console.log(e.stack.split('\n').slice(1, 4).join('\n'));
    failed++;
  }
}

// ── Public API surface ──────────────────────────────────────────────────────
test('exports all documented symbols', () => {
  const expected = [
    'STACK_MAP', 'SKILLS_MAP',
    'getAllAgentNames', 'getSkillsForAgent', 'patchStackMapForProject',
    'resolvePackageManager', 'scriptCmd', 'normalizeCmd',
    'buildVerifyConfig', 'formatVerifyCommands', 'formatVerifyCommandsCompact',
    'generateOrchestrator', 'generateInlineRules', 'isStale',
  ];
  for (const key of expected) {
    assert.ok(GEN[key] !== undefined, `missing export: ${key}`);
  }
});

test('STACK_MAP contains known frameworks', () => {
  assert.ok(GEN.STACK_MAP.nextjs);
  assert.ok(GEN.STACK_MAP.express);
  assert.ok(GEN.STACK_MAP['android-kotlin']);
});

// ── Consumer import patterns ────────────────────────────────────────────────
test('consumer import patterns all destructure successfully', () => {
  // enforce-verify-gate.js
  const { buildVerifyConfig: b1 } = GEN;
  assert.strictEqual(typeof b1, 'function');

  // migrate-to-shadow.js
  const {
    STACK_MAP: sm, SKILLS_MAP: skm,
    getAllAgentNames: gan, getSkillsForAgent: gsfa,
    patchStackMapForProject: psmp, generateOrchestrator: go,
  } = GEN;
  assert.ok(sm && skm);
  assert.strictEqual(typeof gan, 'function');
  assert.strictEqual(typeof gsfa, 'function');
  assert.strictEqual(typeof psmp, 'function');
  assert.strictEqual(typeof go, 'function');

  // refresh-deployed-orchestrators.js
  const {
    patchStackMapForProject: p2, generateOrchestrator: g2, generateInlineRules: gir,
  } = GEN;
  assert.strictEqual(typeof p2, 'function');
  assert.strictEqual(typeof g2, 'function');
  assert.strictEqual(typeof gir, 'function');

  // hook-scaffolder.js
  const { resolvePackageManager: rpm, scriptCmd: sc, normalizeCmd: nc } = GEN;
  assert.strictEqual(typeof rpm, 'function');
  assert.strictEqual(typeof sc, 'function');
  assert.strictEqual(typeof nc, 'function');

  // sync-orchestrator.js
  const { isStale } = GEN;
  assert.strictEqual(typeof isStale, 'function');

  // migration-handlers.js
  const { SKILLS_MAP: s2, generateOrchestrator: g3, generateInlineRules: gir2 } = GEN;
  assert.ok(s2);
  assert.strictEqual(typeof g3, 'function');
  assert.strictEqual(typeof gir2, 'function');

  // update-audit.js
  const { STACK_MAP: s3, getAllAgentNames: gan2, patchStackMapForProject: psmp2 } = GEN;
  assert.ok(s3);
  assert.strictEqual(typeof gan2, 'function');
  assert.strictEqual(typeof psmp2, 'function');
});

// ── Fixtures ────────────────────────────────────────────────────────────────
function baseConfig(overrides = {}) {
  return {
    projectName: 'test-project',
    automation: 'auto',
    professionalism: 'business',
    framework: 'nextjs',
    detectedTools: { packageManager: 'pnpm', linter: 'eslint', testFramework: 'vitest' },
    ...overrides,
  };
}
function baseManifest(overrides = {}) {
  return {
    scopes: {
      frontend: { paths: ['frontend/app/'] },
      backend: { paths: ['src/app/api/'] },
      tester: { paths: [] },
    },
    ...overrides,
  };
}

// ── Helper functions ────────────────────────────────────────────────────────
test('scriptCmd distinguishes npm from others', () => {
  assert.strictEqual(GEN.scriptCmd('npm', 'test'), 'npm run test');
  assert.strictEqual(GEN.scriptCmd('pnpm', 'test'), 'pnpm test');
  assert.strictEqual(GEN.scriptCmd('bun', 'test'), 'bun test');
});

test('normalizeCmd rewrites npx vitest', () => {
  assert.strictEqual(GEN.normalizeCmd('npx vitest run', 'pnpm'), 'pnpm test');
  assert.strictEqual(GEN.normalizeCmd('cargo check', 'pnpm'), 'cargo check');
});

test('getAllAgentNames includes reviewer, tester for business tier', () => {
  const names = GEN.getAllAgentNames(baseConfig(), baseManifest());
  assert.ok(names.includes('reviewer'));
  assert.ok(names.includes('tester'));
  assert.ok(names.includes('frontend'));
  assert.ok(names.includes('backend'));
});

test('getAllAgentNames includes browser-verifier when enabled', () => {
  const names = GEN.getAllAgentNames(
    baseConfig({ browserVerification: { enabled: true } }),
    baseManifest()
  );
  assert.ok(names.includes('browser-verifier'));
});

test('patchStackMapForProject swaps backend for rust', () => {
  // Work on a copy to avoid polluting global for later tests
  const before = GEN.STACK_MAP.nextjs.backend;
  GEN.patchStackMapForProject(baseConfig({ detectedTools: { backendLanguage: 'rust' } }));
  assert.strictEqual(GEN.STACK_MAP.nextjs.backend, 'backend-rust');
  // Restore for idempotence of repeated runs
  GEN.STACK_MAP.nextjs.backend = before;
});

test('buildVerifyConfig produces normalized commands', () => {
  const cfg = baseConfig({ verifyConfig: { commands: [{ name: 'typecheck', cmd: 'npx tsc' }] } });
  const result = GEN.buildVerifyConfig(cfg);
  assert.strictEqual(result.commands[0].cmd, 'pnpm typecheck');
});

// ── generateOrchestrator: shape + snippet markers ──────────────────────────
test('generateOrchestrator produces expected section headers', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  assert.ok(out.includes('## Shadow Directory'));
  assert.ok(out.includes('## Assigned Agents'));
  assert.ok(out.includes('## Agent Boot'));
  assert.ok(out.includes('## Project Docs'));
  assert.ok(out.includes('## Delegation Enforcement'));
  assert.ok(out.includes('## Orchestrator Workflow'));
  assert.ok(out.includes('## Memory Maintenance'));
});

test('generateOrchestrator includes snippet-injection guidance', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  assert.ok(out.includes('## Delegation Prompt Construction'), 'must have the new section');
  assert.ok(out.includes('## Constitution Rules'), 'must reference the Constitution Rules header');
  assert.ok(out.includes('## Structure Snippet'), 'must reference the Structure Snippet header');
  assert.ok(out.includes('Orchestrator session cache'), 'must explain the boot cache');
});

test('generateOrchestrator references DESIGN.md only when UI agent present', () => {
  const withUI = GEN.generateOrchestrator(
    baseConfig(),
    baseManifest({ scopes: { 'ui-compose': { paths: ['shared/ui/'] }, tester: { paths: [] } } }),
    '/tmp/shadow'
  );
  assert.ok(withUI.includes('DESIGN.md'), 'UI roster must mention DESIGN.md');
  assert.ok(withUI.includes('## Design Snippet'), 'UI roster must reference Design Snippet');

  const noUI = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  assert.ok(!noUI.includes('## Design Snippet'), 'non-UI roster must not mention Design Snippet');
});

test('generateOrchestrator step 6 template includes snippet blocks', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  // step 6 delegation template — snippet blocks should be in the prompt template
  const step6Idx = out.indexOf('6. **Delegate**');
  assert.ok(step6Idx > 0, 'step 6 must exist');
  const step6Section = out.slice(step6Idx, step6Idx + 2000);
  assert.ok(step6Section.includes('## Constitution Rules'), 'step 6 template must include Constitution Rules block');
  assert.ok(step6Section.includes('## Structure Snippet'), 'step 6 template must include Structure Snippet block');
});

test('generateOrchestrator tester/reviewer/browser-verifier templates include snippet blocks', () => {
  const out = GEN.generateOrchestrator(
    baseConfig({ browserVerification: { enabled: true, triggerPaths: ['frontend/'] } }),
    baseManifest(),
    '/tmp/shadow'
  );
  // tester step 8
  const testerIdx = out.indexOf('8. **Delegate tester**');
  assert.ok(testerIdx > 0, 'tester step must exist for business tier');
  const testerSection = out.slice(testerIdx, testerIdx + 1000);
  assert.ok(testerSection.includes('## Constitution Rules'), 'tester template must include Constitution Rules');

  // browser-verifier step (10 for business+bv)
  const bvIdx = out.indexOf('**Browser verification**');
  assert.ok(bvIdx > 0, 'browser-verify step must exist when enabled');
  const bvSection = out.slice(bvIdx, bvIdx + 1500);
  assert.ok(bvSection.includes('## Constitution Rules'), 'browser-verifier template must include Constitution Rules');

  // reviewer step
  const reviewIdx = out.indexOf('**Review**');
  assert.ok(reviewIdx > 0, 'review step must exist');
  const reviewSection = out.slice(reviewIdx, reviewIdx + 1000);
  assert.ok(reviewSection.includes('## Constitution Rules'), 'reviewer template must include Constitution Rules');
});

// ── generateInlineRules ─────────────────────────────────────────────────────
test('generateInlineRules wraps in sentinel comments', () => {
  const out = GEN.generateInlineRules(baseConfig(), baseManifest());
  assert.ok(out.startsWith('<!-- aidp-orchestrator-start -->'));
  assert.ok(out.endsWith('<!-- aidp-orchestrator-end -->'));
});

test('generateInlineRules mentions snippet injection requirement', () => {
  const out = GEN.generateInlineRules(baseConfig(), baseManifest());
  assert.ok(out.includes('## Constitution Rules'), 'inline rules should reference snippet header');
  assert.ok(out.includes('## Structure Snippet'), 'inline rules should reference snippet header');
});

// ── isStale: round-trip ─────────────────────────────────────────────────────
test('isStale returns false for freshly generated content', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  const stale = GEN.isStale(out, baseConfig());
  assert.strictEqual(stale, false, 'freshly generated content must not be stale');
});

test('isStale returns true when Delegation Prompt Construction guidance is missing', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  const stripped = out.split('Delegation Prompt Construction').join('Old Delegation Guidance');
  assert.strictEqual(GEN.isStale(stripped, baseConfig()), true);
});

test('isStale returns true when Constitution Rules marker is missing', () => {
  const out = GEN.generateOrchestrator(baseConfig(), baseManifest(), '/tmp/shadow');
  const stripped = out.split('## Constitution Rules').join('## Old Rules');
  assert.strictEqual(GEN.isStale(stripped, baseConfig()), true);
});

test('isStale flags old isolation: "worktree" syntax', () => {
  assert.strictEqual(GEN.isStale('isolation: "worktree"', baseConfig()), true);
});

// ── Cross-module integrity: consumer scripts can be required ────────────────
test('downstream scripts that import from the facade parse without error', () => {
  // Touch the module graph for each consumer — purely a parse check.
  // We only require() the files that don't execute on import.
  // (CLI scripts check process.argv eagerly, so we can't require those safely.)
  const hookScaffolder = require(path.resolve(__dirname, '../hook-scaffolder.js'));
  assert.ok(hookScaffolder);
  const migrationHandlers = require(path.resolve(__dirname, '../migration-handlers.js'));
  assert.ok(migrationHandlers);
});

// ── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
