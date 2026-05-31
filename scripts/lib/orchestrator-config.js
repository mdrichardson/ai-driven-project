/**
 * Shared constants + helper functions used by the orchestrator templates.
 * No template strings here — that's in orchestrator-template.js and inline-rules-template.js.
 */

// Agent naming: map framework + role to {role}-{stack}
const STACK_MAP = {
  nextjs: { frontend: 'frontend-react', backend: 'backend-node', tester: 'tester-vitest', reviewer: 'reviewer' },
  express: { implementer: 'implementer-node', tester: 'tester-vitest', reviewer: 'reviewer', deployer: 'deployer-proxmox' },
  'android-kotlin': { wear: 'wear-kotlin', phone: 'phone-kotlin', tester: 'tester-kotlin', reviewer: 'reviewer' },
};

// Skills per agent role
const SKILLS_MAP = {
  reviewer: [],
  'browser-verifier': ['playwright-cli'],
  default: ['commit'],
  'deployer-proxmox': ['commit', 'proxmox-ssh'],
};

/**
 * Get all agent names for a project based on config and manifest.
 */
function getAllAgentNames(config, manifest) {
  const names = new Set(Object.keys(manifest.scopes || {}));
  names.add('reviewer'); // always present

  // Business/Enterprise tiers always have a tester
  if (config.professionalism === 'business' || config.professionalism === 'enterprise') {
    if (!names.has('tester')) names.add('tester');
  }

  // Browser verifier (Business/Enterprise, optional — requires browserVerification.enabled)
  if ((config.professionalism === 'business' || config.professionalism === 'enterprise')
      && config.browserVerification?.enabled) {
    names.add('browser-verifier');
  }

  if (config.detectedTools?.existingAgents) {
    for (const a of config.detectedTools.existingAgents) {
      names.add(a);
    }
  }
  return [...names];
}

/**
 * Get skills list for an agent.
 * Reads from manifest.skills first (per-project discovered skills),
 * falls back to SKILLS_MAP defaults for legacy manifests.
 */
function getSkillsForAgent(defName, manifest, roleName) {
  if (manifest?.skills) {
    const found = manifest.skills[roleName] ?? manifest.skills[defName];
    if (Array.isArray(found)) return found;
  }
  if (SKILLS_MAP[defName]) return SKILLS_MAP[defName];
  return SKILLS_MAP.default;
}

/**
 * Patch STACK_MAP for projects with non-standard backend languages.
 * E.g., orderflow-trader uses nextjs framework but Rust backend.
 */
function patchStackMapForProject(config) {
  if (config.framework === 'nextjs' && config.detectedTools?.backendLanguage === 'rust') {
    STACK_MAP.nextjs = { ...STACK_MAP.nextjs, backend: 'backend-rust' };
  }
}

/**
 * Resolve the package manager from config.
 */
function resolvePackageManager(config) {
  return config.detectedTools?.packageManager || 'npm';
}

/**
 * Build a task-runner command for a named script.
 * npm requires `run` for custom scripts; pnpm/yarn/bun support shorthand.
 */
function scriptCmd(pm, name) {
  return pm === 'npm' ? `npm run ${name}` : `${pm} ${name}`;
}

/**
 * Normalize legacy npx/dlx commands to task-runner script equivalents.
 * Passes through non-npx commands unchanged (cargo, dotnet, uv run, etc.).
 */
function normalizeCmd(cmd, pm) {
  const map = [
    [/^npx tsc(?:\s|$)/, () => scriptCmd(pm, 'typecheck')],
    [/^npx eslint\b/, () => scriptCmd(pm, 'lint')],
    [/^npx biome check\b/, () => scriptCmd(pm, 'lint')],
    [/^npx vitest run\b/, () => scriptCmd(pm, 'test')],
    [/^npx vitest\b/, () => scriptCmd(pm, 'test')],
    [/^npx jest\b/, () => scriptCmd(pm, 'test')],
    [/^npx depcruise\b/, () => scriptCmd(pm, 'validate:arch')],
    [/^npx prettier --check\b/, () => scriptCmd(pm, 'format:check')],
    [/^pnpm dlx\s/, () => cmd], // pass through — can't auto-map dlx
    [/^bunx\s/, () => cmd],     // pass through
  ];
  for (const [pattern, replacement] of map) {
    if (pattern.test(cmd)) return replacement();
  }
  return cmd;
}

/**
 * Build verify configuration from config.
 * Agent populates config.verifyConfig during scaffolding (Phase 0).
 * Fallback: derives generic commands from detectedTools for legacy projects.
 */
function buildVerifyConfig(config) {
  const pm = resolvePackageManager(config);

  // Agent-populated config — normalize any legacy npx commands
  if (config.verifyConfig?.commands?.length) {
    return {
      ...config.verifyConfig,
      commands: config.verifyConfig.commands.map(c => ({
        ...c,
        cmd: normalizeCmd(c.cmd, pm),
      })),
    };
  }

  // Fallback for legacy projects without verifyConfig
  const commands = [];
  const dt = config.detectedTools || {};

  if (dt.typeCheckCmd) {
    commands.push({ name: 'typecheck', cmd: normalizeCmd(dt.typeCheckCmd, pm), cwd: null, scope: null });
  } else if (dt.typeChecker === 'tsc' || dt.buildTool === 'tsc') {
    commands.push({ name: 'typecheck', cmd: scriptCmd(pm, 'typecheck'), cwd: null, scope: null });
  }

  if (dt.linterCmd) {
    commands.push({ name: 'lint', cmd: normalizeCmd(dt.linterCmd, pm), cwd: null, scope: null });
  } else if (dt.linter === 'biome') {
    commands.push({ name: 'lint', cmd: scriptCmd(pm, 'lint'), cwd: null, scope: null });
  } else if (dt.linter === 'eslint') {
    commands.push({ name: 'lint', cmd: scriptCmd(pm, 'lint'), cwd: null, scope: null });
  }

  if (dt.testCmd) {
    commands.push({ name: 'test', cmd: normalizeCmd(dt.testCmd, pm), cwd: null, scope: null });
  } else if (dt.testFramework === 'vitest') {
    commands.push({ name: 'test', cmd: scriptCmd(pm, 'test'), cwd: null, scope: null });
  } else if (dt.testFramework === 'jest') {
    commands.push({ name: 'test', cmd: scriptCmd(pm, 'test'), cwd: null, scope: null });
  }

  // Non-JS ecosystems: pass through as-is (cargo, gradle are already task-runner native)
  if (dt.backendBuildTool === 'cargo') {
    commands.push({ name: 'cargo-check', cmd: 'cargo check', cwd: null, scope: null });
  }
  if (dt.buildSystem === 'gradle-kts') {
    commands.push({ name: 'gradle-build', cmd: './gradlew assembleDebug', cwd: null, scope: null });
  }

  // Browser verification E2E tests (if enabled and static test files exist)
  if (config.browserVerification?.enabled) {
    commands.push({
      name: 'e2e',
      cmd: scriptCmd(pm, 'test:e2e'),
      cwd: config.browserVerification.devServerCwd || null,
      scope: null,
    });
  }

  return { commands, depDirs: [] };
}

/**
 * Format verify commands for the full orchestrator markdown.
 * Multi-scope: per-scope lines with single cd prefix. Single-scope: inline command string.
 */
function formatVerifyCommands(verifyConfig) {
  const cmds = verifyConfig.commands || [];
  if (cmds.length === 0) return '`(project-specific verify commands)`';

  // Group by scope, track cwd per scope
  const byScope = {};
  for (const c of cmds) {
    const key = c.scope || 'general';
    if (!byScope[key]) byScope[key] = { cwd: c.cwd, cmds: [] };
    byScope[key].cmds.push(c.cmd);
  }

  const scopes = Object.keys(byScope);
  if (scopes.length === 1 && scopes[0] === 'general') {
    const { cwd, cmds: scopeCmds } = byScope.general;
    const prefix = cwd ? `cd ${cwd} && ` : '';
    return '`' + prefix + scopeCmds.join(' && ') + '`';
  }

  return '\n' + Object.entries(byScope)
    .map(([scope, { cwd, cmds: scopeCmds }]) => {
      const prefix = cwd ? `cd ${cwd} && ` : '';
      return `   - ${scope}: \`${prefix}${scopeCmds.join(' && ')}\``;
    })
    .join('\n');
}

/**
 * Format verify commands compactly for inline CLAUDE.md rules.
 */
function formatVerifyCommandsCompact(verifyConfig) {
  const cmds = verifyConfig.commands || [];
  if (cmds.length === 0) return 'project-specific verify commands';

  return cmds.map(c => {
    const cdPrefix = c.cwd ? `cd ${c.cwd} && ` : '';
    return `\`${cdPrefix}${c.cmd}\``;
  }).join(', ');
}

module.exports = {
  STACK_MAP,
  SKILLS_MAP,
  getAllAgentNames,
  getSkillsForAgent,
  patchStackMapForProject,
  resolvePackageManager,
  scriptCmd,
  normalizeCmd,
  buildVerifyConfig,
  formatVerifyCommands,
  formatVerifyCommandsCompact,
};
