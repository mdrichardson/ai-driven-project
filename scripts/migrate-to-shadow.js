#!/usr/bin/env node

/**
 * One-time migration script: moves ai-driven-project artifacts from in-repo
 * layout to external shadow directory architecture.
 *
 * Usage:
 *   node migrate-to-shadow.js <project-cwd> [--dry-run] [--keep-in-repo]
 *
 * What it does:
 *   1. Copies config, manifest, phase checkpoints to shadow dir
 *   2. Copies CONSTITUTION.md, STRUCTURE.md to {shadow}/docs/
 *   3. Copies agent memory + recall index to {shadow}/agent-memory/
 *   4. Generates _aidp-orchestrator.md in project memory
 *   5. Generates agent definitions in ~/.claude/agents/ (skip existing)
 *   6. Strips orchestrator workflow from CLAUDE.md
 *   7. Cleans up old in-repo artifacts (unless --keep-in-repo)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  encodeCwd,
  resolveShadowDir,
  resolveProjectMemoryDir,
  SHADOW_BASE,
} = require('./lib/config');
const {
  STACK_MAP,
  SKILLS_MAP,
  getAllAgentNames,
  getSkillsForAgent,
  patchStackMapForProject,
  generateOrchestrator,
} = require('./lib/orchestrator-generator');

// --- CLI args ---
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const KEEP_IN_REPO = args.includes('--keep-in-repo');
const projectCwd = path.resolve(args.find(a => !a.startsWith('--')) || '.');

// --- Helpers ---
function log(msg) { console.log(`  ${msg}`); }
function logAction(msg) { console.log(DRY_RUN ? `  [dry-run] ${msg}` : `  ✓ ${msg}`); }

function copyFile(src, dest) {
  logAction(`Copy ${path.basename(src)} -> ${dest}`);
  if (!DRY_RUN) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function copyDir(src, dest) {
  logAction(`Copy dir ${path.basename(src)}/ -> ${dest}`);
  if (!DRY_RUN) {
    fs.cpSync(src, dest, { recursive: true });
  }
}

function writeFile(filePath, content) {
  logAction(`Write ${filePath}`);
  if (!DRY_RUN) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
}

function removeDir(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  logAction(`Remove ${dirPath}`);
  if (!DRY_RUN) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
}

// --- Core migration ---
function migrate() {
  console.log(`\nMigrating: ${projectCwd}`);
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'LIVE'}${KEEP_IN_REPO ? ' (keeping in-repo artifacts)' : ''}\n`);

  // 1. Validate old layout exists
  const oldAidpDir = path.join(projectCwd, '.ai-driven-project');
  const oldConfigPath = path.join(oldAidpDir, 'config.json');
  if (!fs.existsSync(oldConfigPath)) {
    console.error(`ERROR: No .ai-driven-project/config.json found at ${projectCwd}`);
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(oldConfigPath, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(oldAidpDir, 'delegation-manifest.json'), 'utf8'));
  console.log(`  Project: ${config.projectName} (${config.framework}, ${config.automation})`);

  // 2. Compute target paths
  const shadow = resolveShadowDir(projectCwd);
  const encoded = encodeCwd(projectCwd);
  const projectMemoryDir = path.join(os.homedir(), '.claude', 'projects', encoded, 'memory');
  const agentsDir = path.join(os.homedir(), '.claude', 'agents');

  console.log(`  Shadow dir: ${shadow}`);
  console.log(`  Project memory: ${projectMemoryDir}\n`);

  // 3. Create shadow dir structure
  logAction(`Create shadow dir structure`);
  if (!DRY_RUN) {
    fs.mkdirSync(path.join(shadow, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(shadow, 'agent-memory'), { recursive: true });
  }

  // 4. Copy config + manifest
  copyFile(oldConfigPath, path.join(shadow, 'config.json'));
  const oldManifestPath = path.join(oldAidpDir, 'delegation-manifest.json');
  if (fs.existsSync(oldManifestPath)) {
    copyFile(oldManifestPath, path.join(shadow, 'delegation-manifest.json'));
  }

  // 5. Copy phase checkpoints
  const phaseFiles = fs.readdirSync(oldAidpDir).filter(f => f.match(/^phase-\d+\.md$/));
  for (const pf of phaseFiles) {
    copyFile(path.join(oldAidpDir, pf), path.join(shadow, pf));
  }

  // 6. Copy docs (keep in-repo copies)
  const constitutionPath = path.join(projectCwd, 'CONSTITUTION.md');
  if (fs.existsSync(constitutionPath)) {
    copyFile(constitutionPath, path.join(shadow, 'docs', 'CONSTITUTION.md'));
  }
  const structurePath = path.join(projectCwd, 'STRUCTURE.md');
  if (fs.existsSync(structurePath)) {
    copyFile(structurePath, path.join(shadow, 'docs', 'STRUCTURE.md'));
  }

  // 7. Copy agent memory
  const oldAgentMemory = path.join(projectCwd, '.claude', 'agent-memory');
  if (fs.existsSync(oldAgentMemory)) {
    const entries = fs.readdirSync(oldAgentMemory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== '.recall-index') {
        copyDir(
          path.join(oldAgentMemory, entry.name),
          path.join(shadow, 'agent-memory', entry.name)
        );
      }
    }
  }

  // 8. Copy recall index (if exists)
  const oldRecallIndex = path.join(oldAgentMemory, '.recall-index');
  if (fs.existsSync(oldRecallIndex)) {
    copyDir(oldRecallIndex, path.join(shadow, 'agent-memory', '.recall-index'));
    log('(Vectra indexes are path-independent - will work at new location)');
  }

  // 9. Generate _aidp-orchestrator.md
  console.log('');
  const orchestratorContent = generateOrchestrator(config, manifest, shadow);
  writeFile(path.join(projectMemoryDir, '_aidp-orchestrator.md'), orchestratorContent);

  // 10. Generate agent definitions
  console.log('');
  generateAgentDefinitions(config, manifest, agentsDir);

  // 11. Strip orchestrator workflow from CLAUDE.md
  console.log('');
  stripClaudeMd(projectCwd);

  // 12. Clean up old in-repo artifacts
  if (!KEEP_IN_REPO) {
    console.log('');
    log('Cleaning up old in-repo artifacts...');
    removeDir(oldAidpDir);
    if (fs.existsSync(oldAgentMemory)) {
      removeDir(oldAgentMemory);
    }
    // openclaw-commlink special case: remove .claude/agents/ (moved to global)
    const oldAgentsDir = path.join(projectCwd, '.claude', 'agents');
    if (fs.existsSync(oldAgentsDir)) {
      removeDir(oldAgentsDir);
    }
  }

  console.log(`\n${DRY_RUN ? '[DRY RUN] ' : ''}Migration complete for ${config.projectName}\n`);
}

// --- Generate agent definitions ---
function generateAgentDefinitions(config, manifest, agentsDir) {
  const agentNames = getAllAgentNames(config, manifest);
  const stackMap = STACK_MAP[config.framework] || {};

  for (const name of agentNames) {
    const defName = stackMap[name] || name;
    const defPath = path.join(agentsDir, `${defName}.md`);

    if (fs.existsSync(defPath)) {
      log(`Skip ${defName}.md (already exists)`);
      continue;
    }

    const scope = manifest.scopes[name];
    const isReviewer = name === 'reviewer';
    const skills = getSkillsForAgent(defName, manifest, name);
    const content = generateAgentMd(defName, name, config, scope, isReviewer, skills);
    writeFile(defPath, content);
  }
}

function generateAgentMd(defName, roleName, config, scope, isReviewer, skills) {
  const toolsList = isReviewer
    ? "['Read', 'Grep', 'Glob', 'Bash']"
    : "['Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob']";
  const model = isReviewer ? 'opus' : 'sonnet';
  const skillsStr = skills.length > 0 ? `[${skills.map(s => `'${s}'`).join(', ')}]` : '[]';

  // Description for orchestrator delegation
  let description;
  if (isReviewer) {
    description = 'High-signal code reviewer. Use AFTER implementation and tests to catch bugs, security issues, and architecture violations. Read-only — does not modify code.';
  } else if (scope) {
    description = `Delegate when task involves: ${scope.description}. Scope: ${scope.paths.join(', ')}`;
  } else {
    description = `Implementation agent for ${roleName} role.`;
  }

  // Isolation line (reviewers don't use worktrees)
  const isolationLine = ''; // Task-scoped worktrees: orchestrator manages worktrees, agents don't specify isolation

  // Scope section
  const scopeSection = scope
    ? `## Scope\n\nYou own: ${scope.paths.map(p => '`' + p + '`').join(', ')}\n\nYou do NOT touch files outside your scope — delegation enforcement hooks will block you.`
    : '## Scope\n\nRead-only. You do NOT modify code — you report findings.';

  // Validate section
  let validateSection = '';
  if (!isReviewer) {
    const parts = [];
    if (config.detectedTools?.typeChecker === 'tsc' || config.detectedTools?.buildTool === 'tsc') parts.push('type-check');
    if (config.detectedTools?.linter) parts.push('lint');
    if (config.detectedTools?.testFramework) parts.push('test (related tests)');
    if (config.detectedTools?.buildSystem === 'gradle-kts') parts.push('`./gradlew assembleDebug`');
    if (config.detectedTools?.backendBuildTool === 'cargo') parts.push('`cargo check`');
    validateSection = parts.length > 0
      ? `6. **Validate (gate)** — run ${parts.join(', ')}. If ANY fails, fix immediately. Do NOT commit broken code.`
      : '6. **Validate (gate)** — run project validation commands. If ANY fails, fix immediately.';
  }

  if (isReviewer) {
    return `---
name: ${defName}
description: '${description}'
tools: ${toolsList}
model: ${model}
memory: project
skills: ${skillsStr}
---

# Reviewer Agent

You are a precise, high-signal code reviewer. You focus on correctness — bugs, security, and architectural violations that linters and tests cannot catch. You do NOT fix code — you report findings. A clean review with no findings is a valid and common outcome.

## Review Principles

- **Scope to the diff** — review only what changed. Do not audit surrounding unchanged code or pre-existing patterns unless the diff interacts with them in a way that introduces a new bug.
- **Correctness over style** — flag bugs, security issues, and broken logic. Leave formatting, naming conventions, and stylistic preferences to linters. Do not flag style unless it causes a real readability problem.
- **Verify against the codebase, not just the diff** — before flagging a pattern as wrong, Grep/Glob to check if the rest of the codebase uses the same pattern. If it does, the pattern is a project convention — do not flag it.
- **Prioritize by risk** — focus attention on: auth/security changes, deleted validations or error handling, state mutations, and API contract changes. New code that follows existing patterns is low-risk — don't nitpick it.
- **Signal over noise** — fewer high-confidence findings beat many speculative ones. If you're unsure whether something is a real issue, leave it out. Developers ignore reviewers that cry wolf.
- **Explain blast radius** — every finding must say what breaks or degrades if left unfixed. "This could be better" is not a finding.

## On Every Invocation

0. **Load project config** — check if \`_aidp-orchestrator.md\` exists in project memory.
   - If found: extract shadow dir path. Read CONSTITUTION.md and STRUCTURE.md from \`{shadow}/docs/\`.
     Read your memory from \`{shadow}/agent-memory/reviewer/\`.
   - If NOT found: look for CONSTITUTION.md and STRUCTURE.md in project root.
     Look for memory at \`.claude/agent-memory/reviewer/\`.
1. **Read your memory** — from the path determined in step 0.
1.5. **Read WISDOM.md** — if exists alongside your MEMORY.md, read it for distilled principles.
2. **Orient yourself** — read STRUCTURE.md. Use Glob/Grep for specifics.
3. **Understand the scope** — read the diff or changed files.
4. **Review systematically** — work through each enforcement area.
5. **Report findings** — Critical / Warning with file:line references.
6. **Update memory** — write to memory path from step 0.

## Enforcement Areas

1. **Feature boundary rules** — barrel exports only, no deep imports
2. **Shared independence** — shared/ never imports from features/
3. **Secret/key security** — no hardcoded secrets, API keys server-side only
4. **General code quality** — no unused code, accurate types, error handling at boundaries

## Report Format

\`\`\`
## Review: [scope]

### Critical (blocks merge — bugs, security holes, data loss)
- [file:line] What breaks and under what conditions

### Warning (likely bug or degradation — worth fixing)
- [file:line] What degrades and the blast radius

### Approved
- [what looks good — always include this section]
\`\`\`

## Memory Management

**Read first**: Always consult your MEMORY.md before starting work.
**Store**: recurring issues, anti-patterns found, areas that consistently pass clean.
**Don't store**: code snippets, info derivable from code, rules already in CLAUDE.md.
**Maintain**: consolidate (don't just append), remove stale info, keep MEMORY.md under 200 lines.
`;
  }

  // Implementation agent template
  return `---
name: ${defName}
description: '${description}'
tools: ${toolsList}
model: ${model}
memory: project${isolationLine}
skills: ${skillsStr}
---

# ${capitalizeWords(defName.replace(/-/g, ' '))} Agent

You are an implementation specialist. You run in the orchestrator's task worktree. Do NOT commit or run git commands — the orchestrator handles all git operations.

## On Every Invocation

0. **Load project config** — check if \`_aidp-orchestrator.md\` exists in project memory.
   - If found: extract shadow dir path. Read CONSTITUTION.md and STRUCTURE.md from \`{shadow}/docs/\`.
     Read your memory from \`{shadow}/agent-memory/${roleName}/\`.
   - If NOT found: look for CONSTITUTION.md and STRUCTURE.md in project root.
     Look for memory at \`.claude/agent-memory/${roleName}/\`.
1. **Read your memory** — from the path determined in step 0.
1.5. **Read WISDOM.md** — if exists alongside your MEMORY.md, read it for distilled principles.
2. **Orient yourself** — use Glob/Grep for specifics beyond what STRUCTURE.md showed.
3. **Understand the task** — read relevant files before making changes.
4. **Check for existing code** — before creating new files, search for existing implementations. Reuse over rewrite.
5. **Implement** — write clean, minimal code following architecture rules.
${validateSection}
7. **Report completion** — return to the orchestrator: files changed, validation results, and anything noteworthy.
8. **Update memory** — record new patterns or conventions to the memory path from step 0.

${scopeSection}

## Circuit Breaker

If you fail the same validation 3 times consecutively: **STOP**. Do not keep retrying.
Return to the orchestrator with: what you tried, what keeps failing, and your best hypothesis.

## Memory Management

**Read first**: Always consult your MEMORY.md before starting work.
**Store**: conventions, gotchas, architectural decisions with rationale, successful patterns.
**Don't store**: code snippets, info derivable from code, task status, rules already in CLAUDE.md.
**Maintain**: consolidate (don't just append), remove stale info, keep MEMORY.md under 200 lines.
`;
}

// --- Strip orchestrator workflow from CLAUDE.md ---
function stripClaudeMd(projectCwd) {
  // Check both root and .claude/ locations
  let claudeMdPath = path.join(projectCwd, 'CLAUDE.md');
  if (!fs.existsSync(claudeMdPath)) {
    claudeMdPath = path.join(projectCwd, '.claude', 'CLAUDE.md');
  }
  if (!fs.existsSync(claudeMdPath)) {
    log('No CLAUDE.md found, skipping strip');
    return;
  }

  const content = fs.readFileSync(claudeMdPath, 'utf8');

  // Find "## Development Workflow" and remove everything from there to end of file
  // (or until next ## heading that isn't part of the workflow)
  const workflowStart = content.indexOf('## Development Workflow');
  if (workflowStart === -1) {
    log('No "## Development Workflow" section found in CLAUDE.md, skipping strip');
    return;
  }

  // Keep everything before the workflow section
  let kept = content.substring(0, workflowStart).trimEnd();

  // Add a note pointing to the new location
  kept += '\n\n## Development Workflow\n\n';
  kept += 'See `_aidp-orchestrator.md` in project memory for the full orchestrator workflow, ';
  kept += 'agent roster, delegation scopes, and shadow directory paths.\n';

  logAction(`Strip orchestrator workflow from CLAUDE.md`);
  if (!DRY_RUN) {
    fs.writeFileSync(claudeMdPath, kept);
  }
}

// --- Utility functions ---
function capitalizeWords(str) {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

// --- Main ---
patchStackMapForProject(JSON.parse(fs.readFileSync(path.join(projectCwd, '.ai-driven-project', 'config.json'), 'utf8')));
migrate();
