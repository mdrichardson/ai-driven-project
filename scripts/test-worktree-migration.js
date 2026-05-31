#!/usr/bin/env node

/**
 * Verification tests for the task-scoped worktree migration.
 *
 * Tests:
 * 1. enforce-delegation.js — blocks in main repo, allows in worktree
 * 2. enforce-branch.js — allows from work/*, blocks from stale branches, allows in worktree
 * 3. Template consistency — no stale isolation: worktree in agent frontmatter
 * 4. Deployed agents — no stale isolation: worktree
 * 5. migrate-to-shadow.js — generated agents don't have isolation or commit
 */

const fs = require('fs');
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const os = require('os');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const AGENTS_DIR = path.join(os.homedir(), '.claude', 'agents');

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (e) {
    failed++;
    failures.push({ name, error: e.message });
    console.log(`  \x1b[31m✗\x1b[0m ${name}`);
    console.log(`    ${e.message}`);
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg);
}

// ─────────────────────────────────────────────────────────
// 1. enforce-delegation.js logic tests
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m1. enforce-delegation.js logic\x1b[0m');

const enforceDelegation = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'scripts', 'enforce-delegation.js'), 'utf8'
);

test('block message references EnterWorktree (not isolation: worktree)', () => {
  assert(
    enforceDelegation.includes('EnterWorktree'),
    'Block message should reference EnterWorktree'
  );
  assert(
    !enforceDelegation.includes('isolation="worktree"'),
    'Block message should NOT reference isolation="worktree"'
  );
});

test('allows writes when .git is a file (worktree)', () => {
  // The logic: if stat.isFile() → allow()
  assert(
    enforceDelegation.includes('if (stat.isFile())'),
    'Should check if .git is a file'
  );
  // After isFile check, next meaningful line should be allow()
  const isFileIdx = enforceDelegation.indexOf('if (stat.isFile())');
  const afterIsFile = enforceDelegation.slice(isFileIdx, isFileIdx + 200);
  assert(
    afterIsFile.includes('allow()'),
    'Should call allow() when .git is a file'
  );
});

test('blocks writes when in main repo and file is in agent scope', () => {
  assert(
    enforceDelegation.includes('block('),
    'Should have block() call for agent-scoped files in main repo'
  );
});

test('only enforces for semi-auto and full-auto', () => {
  assert(
    enforceDelegation.includes("manifest.automation === 'manual'"),
    'Should skip enforcement for manual tier'
  );
});

// ─────────────────────────────────────────────────────────
// 2. enforce-branch.js logic tests
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m2. enforce-branch.js logic\x1b[0m');

const enforceBranch = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'scripts', 'enforce-branch.js'), 'utf8'
);

test('allows from main, master, or work/* branches', () => {
  assert(enforceBranch.includes('/^main$/'), 'Should allow main');
  assert(enforceBranch.includes('/^master$/'), 'Should allow master');
  assert(enforceBranch.includes('/^work\\/.+$/'), 'Should allow work/*');
});

test('passes through when already in worktree (.git is file)', () => {
  const isFileIdx = enforceBranch.indexOf('if (stat.isFile())');
  assert(isFileIdx !== -1, 'Should check if .git is a file');
  const afterIsFile = enforceBranch.slice(isFileIdx, isFileIdx + 200);
  assert(
    afterIsFile.includes('allow()'),
    'Should call allow() when .git is a file (worktree)'
  );
});

test('blocks Agent/EnterWorktree from stale branches', () => {
  assert(
    enforceBranch.includes('Branch drift'),
    'Should have branch drift error message'
  );
});

// ─────────────────────────────────────────────────────────
// 3. Plugin template consistency
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m3. Plugin template consistency\x1b[0m');

const agentTemplates = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'templates', 'agent-templates.md'), 'utf8'
);

test('agent-templates.md: no isolation: worktree in any agent frontmatter block', () => {
  // Extract frontmatter blocks (between --- markers inside ```markdown blocks)
  const frontmatterBlocks = agentTemplates.match(/^---\n[\s\S]*?\n---/gm) || [];
  for (const block of frontmatterBlocks) {
    assert(
      !block.includes('isolation: worktree'),
      `Found isolation: worktree in frontmatter: ${block.slice(0, 80)}...`
    );
  }
});

test('agent-templates.md: no step 0.5 (Ensure worktree) in any agent', () => {
  assert(
    !agentTemplates.includes('0.5. **Ensure worktree**'),
    'Should not have step 0.5 in any agent template'
  );
});

test('agent-templates.md: no "Commit" step in implementation agents', () => {
  // Check that "Commit" step only appears in instructional context, not as an active step
  const commitSteps = agentTemplates.match(/\d+\.\s+\*\*Commit\*\*/g) || [];
  assert(
    commitSteps.length === 0,
    `Found ${commitSteps.length} "Commit" steps in agent templates`
  );
});

test('agent-templates.md: all impl agents have "Report completion" step', () => {
  const reportSteps = agentTemplates.match(/\*\*Report completion\*\*/g) || [];
  // Should be in all 4 impl agents: implementer, frontend, backend, tester
  assert(
    reportSteps.length === 4,
    `Expected 4 "Report completion" steps, found ${reportSteps.length}`
  );
});

test('agent-templates.md: all impl agents say "Do NOT commit"', () => {
  const doNotCommit = agentTemplates.match(/Do NOT commit/g) || [];
  // 4 impl agents + 1 in the section header explanation = 5
  assert(
    doNotCommit.length >= 4,
    `Expected at least 4 "Do NOT commit" occurrences, found ${doNotCommit.length}`
  );
});

// ─────────────────────────────────────────────────────────
// 4. CLAUDE.md template consistency
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m4. CLAUDE.md template consistency\x1b[0m');

const claudeMdTemplate = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'templates', 'claude-md-template.md'), 'utf8'
);

test('claude-md-template: no Agent Teams section', () => {
  assert(
    !claudeMdTemplate.includes('Agent Teams'),
    'Should not contain Agent Teams section'
  );
});

test('claude-md-template: no isolation: "worktree" in delegation syntax', () => {
  // Should not have isolation in Agent tool call examples
  assert(
    !claudeMdTemplate.includes('isolation: "worktree"'),
    'Should not have isolation: "worktree" in delegation syntax'
  );
});

test('claude-md-template: has EnterWorktree in workflow', () => {
  const enterCount = (claudeMdTemplate.match(/EnterWorktree/g) || []).length;
  assert(enterCount >= 2, `Expected EnterWorktree in both semi-auto and full-auto, found ${enterCount} occurrences`);
});

test('claude-md-template: has ExitWorktree in workflow', () => {
  const exitCount = (claudeMdTemplate.match(/ExitWorktree/g) || []).length;
  assert(exitCount >= 2, `Expected ExitWorktree in workflows, found ${exitCount} occurrences`);
});

test('claude-md-template: merge protocol includes worktree cleanup', () => {
  assert(
    claudeMdTemplate.includes('git worktree remove'),
    'Merge protocol should include git worktree remove for cleanup'
  );
  assert(
    claudeMdTemplate.includes('git branch -d'),
    'Merge protocol should include git branch -d for cleanup'
  );
});

// ─────────────────────────────────────────────────────────
// 5. Enforcement hooks template
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m5. Enforcement hooks template\x1b[0m');

const hooksTemplate = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'templates', 'enforcement', 'claude-code-hooks.md'), 'utf8'
);

test('hooks template: no AGENT_TEAMS env var', () => {
  assert(
    !hooksTemplate.includes('AGENT_TEAMS'),
    'Should not contain AGENT_TEAMS env var'
  );
});

test('hooks template: no TeammateIdle hook', () => {
  assert(
    !hooksTemplate.includes('TeammateIdle'),
    'Should not contain TeammateIdle hook'
  );
});

test('hooks template: no Agent Scope Enforcement section', () => {
  assert(
    !hooksTemplate.includes('Agent Scope Enforcement'),
    'Should not contain Agent Scope Enforcement section'
  );
});

// ─────────────────────────────────────────────────────────
// 6. Deployed agent definitions
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m6. Deployed agent definitions (~/.claude/agents/)\x1b[0m');

const agentFiles = fs.readdirSync(AGENTS_DIR).filter(f => f.endsWith('.md'));

for (const file of agentFiles) {
  const content = fs.readFileSync(path.join(AGENTS_DIR, file), 'utf8');
  const isReviewer = file === 'reviewer.md';

  test(`${file}: no isolation: worktree in frontmatter`, () => {
    const frontmatter = content.match(/^---\n[\s\S]*?\n---/m);
    if (frontmatter) {
      assert(
        !frontmatter[0].includes('isolation: worktree'),
        `Found isolation: worktree in frontmatter`
      );
    }
  });

  if (!isReviewer) {
    test(`${file}: no commit skill`, () => {
      const frontmatter = content.match(/^---\n[\s\S]*?\n---/m);
      if (frontmatter) {
        assert(
          !frontmatter[0].includes("'commit'"),
          `Found commit skill in frontmatter`
        );
      }
    });

    test(`${file}: no step 0.5`, () => {
      assert(
        !content.includes('0.5.'),
        `Found step 0.5 reference`
      );
    });

    test(`${file}: says "Do NOT commit"`, () => {
      assert(
        content.includes('Do NOT commit'),
        `Should say "Do NOT commit"`
      );
    });
  }
}

// ─────────────────────────────────────────────────────────
// 7. orchestrator-generator.js content (source of truth for migrate + sync)
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m7. orchestrator-generator.js content\x1b[0m');

const migrateScript = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'scripts', 'migrate-to-shadow.js'), 'utf8'
);
const generatorSrc = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'scripts', 'lib', 'orchestrator-generator.js'), 'utf8'
);

test('migrate script: isolationLine is empty (no isolation for agents)', () => {
  assert(
    migrateScript.includes("const isolationLine = '';"),
    'isolationLine should be empty string'
  );
});

test('migrate script: agent identity says "Do NOT commit"', () => {
  assert(
    migrateScript.includes('Do NOT commit or run git commands'),
    'Generated agent identity should say "Do NOT commit"'
  );
});

test('migrate script: no step 0.5 in generated agents', () => {
  assert(
    !migrateScript.includes('0.5. **Ensure worktree**'),
    'Generated agents should not have step 0.5'
  );
});

test('migrate script: generated agents have "Report completion" not "Commit"', () => {
  assert(
    migrateScript.includes('**Report completion**'),
    'Generated agents should have Report completion step'
  );
  // The Commit step should not appear as an active step
  const commitStep = migrateScript.match(/7\.\s+\*\*Commit\*\*/);
  assert(!commitStep, 'Generated agents should not have step 7 Commit');
});

test('claude-md-template: delegation prompt tells agents not to call EnterWorktree/ExitWorktree', () => {
  assert(
    claudeMdTemplate.includes('Do NOT call EnterWorktree or ExitWorktree'),
    'Delegation prompt should tell agents not to call EnterWorktree/ExitWorktree'
  );
});

test('generator: orchestrator workflow uses git worktree add + EnterWorktree(path:)', () => {
  assert(
    generatorSrc.includes('git worktree add -b worktree-'),
    'Orchestrator workflow should use git worktree add so new branch is based on local HEAD'
  );
  assert(
    generatorSrc.includes('EnterWorktree(path:'),
    'Orchestrator workflow should enter worktree by path (not name)'
  );
  assert(
    !/EnterWorktree\(name:\s*\\?"/.test(generatorSrc),
    'Orchestrator workflow must NOT use EnterWorktree(name:...) — that form silently bases on origin/<default>'
  );
});

test('generator: orchestrator workflow has worktree cleanup', () => {
  assert(
    generatorSrc.includes('git worktree remove'),
    'Orchestrator workflow should include worktree cleanup'
  );
});

test('generator: step 4 syncs local main from origin before branching', () => {
  assert(
    generatorSrc.includes('Sync main and branch'),
    'Step 4 should be "Sync main and branch" (not just "Branch")'
  );
  assert(
    generatorSrc.includes('git pull --ff-only'),
    'Step 4 should pull origin/main before creating the integration branch'
  );
});

// ─────────────────────────────────────────────────────────
// 8. Phase docs consistency
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m8. Phase docs consistency\x1b[0m');

const phase03 = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'phases', '03-enforcement.md'), 'utf8'
);

test('phase 03: no Agent Teams section', () => {
  assert(
    !phase03.includes('Agent Teams'),
    'Phase 03 should not reference Agent Teams'
  );
});

const phase04 = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'phases', '04-agents.md'), 'utf8'
);

test('phase 04: semi-auto says remove isolation: worktree', () => {
  assert(
    phase04.includes('Remove') && phase04.includes('isolation: worktree'),
    'Phase 04 semi-auto should instruct to remove isolation: worktree'
  );
});

test('phase 04: no Agent Teams in compatibility section', () => {
  assert(
    !phase04.includes('Teammate'),
    'Phase 04 should not reference Teammate/Agent Teams'
  );
});

const phase05 = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'phases', '05-claude-md.md'), 'utf8'
);

test('phase 05: no Agent Teams references', () => {
  assert(
    !phase05.includes('Agent Teams'),
    'Phase 05 should not reference Agent Teams'
  );
});

// ─────────────────────────────────────────────────────────
// 9. Commands consistency
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m9. Commands consistency\x1b[0m');

const cmdFiles = ['ai-driven-project.md', 'convert.md', 'new.md'];
for (const cmd of cmdFiles) {
  const content = fs.readFileSync(
    path.join(PLUGIN_ROOT, 'commands', cmd), 'utf8'
  );

  test(`${cmd}: no isolation: worktree in tier descriptions`, () => {
    assert(
      !content.includes('`isolation: worktree`'),
      `Should not reference isolation: worktree`
    );
  });
}

// ─────────────────────────────────────────────────────────
// 10. Tiers consistency
// ─────────────────────────────────────────────────────────
console.log('\n\x1b[1m10. Tiers consistency\x1b[0m');

const tiers = fs.readFileSync(
  path.join(PLUGIN_ROOT, 'references', 'tiers.md'), 'utf8'
);

test('tiers.md: semi-auto mentions EnterWorktree', () => {
  assert(
    tiers.includes('EnterWorktree'),
    'Semi-auto tier should reference EnterWorktree'
  );
});

test('tiers.md: no isolation: worktree in descriptions', () => {
  assert(
    !tiers.includes('`isolation: worktree`'),
    'Should not have isolation: worktree in tier descriptions'
  );
});

// ─────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}`);
console.log(`\x1b[1mResults: ${passed} passed, ${failed} failed\x1b[0m`);
if (failures.length > 0) {
  console.log('\n\x1b[31mFailures:\x1b[0m');
  for (const f of failures) {
    console.log(`  - ${f.name}: ${f.error}`);
  }
  process.exit(1);
} else {
  console.log('\x1b[32mAll tests passed!\x1b[0m');
}
