/**
 * Migration action handlers. Each handler takes (migration, ctx) and returns
 * { status: 'applied' | 'deferred' | 'failed', ... }.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');
const { PLUGIN_ROOT, syncMemoryIndex } = require('./config');
const {
  SKILLS_MAP,
  generateOrchestrator,
  generateInlineRules,
} = require('./orchestrator-generator');
const { resolveTargetFiles } = require('./migration-helpers');
const {
  generateTemplateHooks,
  mergeHooks,
  emitConsumerHookScripts,
} = require('./hook-scaffolder');

const SENTINEL_START = '<!-- aidp-orchestrator-start -->';
const SENTINEL_END = '<!-- aidp-orchestrator-end -->';

function applyMigration(migration, ctx) {
  const handler = handlers[migration.apply.type];
  if (!handler) return { status: 'deferred', reason: `Unknown apply type: ${migration.apply.type}` };
  return handler(migration, ctx);
}

const handlers = {
  'regenerate': (migration, ctx) => {
    const target = migration.apply.target;

    if (target === 'orchestrator') {
      if (!ctx.projectMemoryDir) return { status: 'deferred', reason: 'No project memory dir found' };
      const content = generateOrchestrator(ctx.config, ctx.manifest, ctx.shadow);
      const outPath = path.join(ctx.projectMemoryDir, '_aidp-orchestrator.md');
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, content);
      syncMemoryIndex(ctx.projectMemoryDir);
      return { status: 'applied', files: [outPath] };
    }

    if (target === 'inline-rules') {
      if (!ctx.claudeMdPath) return { status: 'deferred', reason: 'No CLAUDE.md found' };
      const inlineBlock = generateInlineRules(ctx.config, ctx.manifest);
      let content = fs.readFileSync(ctx.claudeMdPath, 'utf8');

      if (content.includes(SENTINEL_START) && content.includes(SENTINEL_END)) {
        const startIdx = content.indexOf(SENTINEL_START);
        const endIdx = content.indexOf(SENTINEL_END) + SENTINEL_END.length;
        content = content.substring(0, startIdx) + inlineBlock + content.substring(endIdx);
      } else {
        content = content.trimEnd() + '\n\n' + inlineBlock + '\n';
      }

      fs.writeFileSync(ctx.claudeMdPath, content);
      return { status: 'applied', files: [ctx.claudeMdPath] };
    }

    if (target === 'structure') {
      const outPath = path.join(ctx.shadow, 'docs', 'STRUCTURE.md');
      try {
        execSync(`node "${path.join(PLUGIN_ROOT, 'scripts', 'generate-structure.js')}" "${outPath}"`, { stdio: 'pipe' });
        return { status: 'applied', files: [outPath] };
      } catch (err) {
        return { status: 'failed', error: err.message };
      }
    }

    return { status: 'deferred', reason: `Unknown regenerate target: ${target}` };
  },

  'patch-content': (migration, ctx) => {
    const target = migration.apply.target;
    const files = resolveTargetFiles(target, ctx);
    const patched = [];
    const insertBefore = migration.apply.insertBefore === true;
    const checkRegex = migration.check.pattern ? new RegExp(migration.check.pattern) : null;

    for (const filePath of files) {
      try {
        let content = fs.readFileSync(filePath, 'utf8');
        if (checkRegex && checkRegex.test(content)) continue;

        const afterRegex = new RegExp(migration.apply.after);
        const match = afterRegex.exec(content);
        if (!match) continue;

        let insertAt;
        if (insertBefore) {
          const lineStart = content.lastIndexOf('\n', match.index);
          insertAt = lineStart === -1 ? 0 : lineStart;
        } else {
          const matchEnd = match.index + match[0].length;
          const lineEnd = content.indexOf('\n', matchEnd);
          insertAt = lineEnd === -1 ? content.length : lineEnd;
        }

        content = content.substring(0, insertAt) + migration.apply.insert + content.substring(insertAt);
        fs.writeFileSync(filePath, content);
        patched.push(filePath);
      } catch { /* skip unreadable files */ }
    }

    if (patched.length === 0) return { status: 'applied', note: 'no files needed patching', files: [] };
    return { status: 'applied', files: patched };
  },

  'patch-agent-frontmatter': (migration, ctx) => {
    const patched = [];
    const fieldDefs = migration.apply.fields || {};

    for (const [role, filePath] of Object.entries(ctx.agentFiles)) {
      try {
        let content = fs.readFileSync(filePath, 'utf8');
        const nameMatch = content.match(/^name:\s*(\S+)/m);
        const agentName = nameMatch ? nameMatch[1] : role;
        let modified = false;

        for (const [field, spec] of Object.entries(fieldDefs)) {
          if (new RegExp(`^${field}:`, 'm').test(content)) continue;

          let value;
          if (spec.byRole?.[role] !== undefined) value = spec.byRole[role];
          else if (spec.byRole?.[agentName] !== undefined) value = spec.byRole[agentName];
          else if (spec.default !== undefined) value = spec.default;
          else continue;

          const openIdx = content.indexOf('---');
          const closingIdx = content.indexOf('\n---', openIdx + 3);
          if (closingIdx === -1) continue;

          content = content.substring(0, closingIdx) + `\n${field}: ${value}` + content.substring(closingIdx);
          modified = true;
        }

        if (modified) {
          fs.writeFileSync(filePath, content);
          patched.push(filePath);
        }
      } catch { /* skip unreadable files */ }
    }

    return patched.length
      ? { status: 'applied', files: patched }
      : { status: 'applied', note: 'no files needed patching', files: [] };
  },

  'replace-content': (migration, ctx) => {
    const files = resolveTargetFiles(migration.apply.target, ctx);
    const patched = [];

    for (const filePath of files) {
      try {
        let content = fs.readFileSync(filePath, 'utf8');
        const regex = new RegExp(migration.apply.pattern, 'g');
        const newContent = content.replace(regex, migration.apply.replacement);
        if (newContent !== content) {
          fs.writeFileSync(filePath, newContent);
          patched.push(filePath);
        }
      } catch { /* skip */ }
    }

    return { status: 'applied', files: patched };
  },

  'regenerate-hooks': (migration, ctx) => {
    if (!fs.existsSync(ctx.settingsPath)) {
      return { status: 'deferred', reason: 'No .claude/settings.json found' };
    }

    let settings;
    try {
      settings = JSON.parse(fs.readFileSync(ctx.settingsPath, 'utf8'));
    } catch {
      return { status: 'deferred', reason: 'Cannot parse settings.json' };
    }

    if (!settings.hooks) return { status: 'applied', note: 'No hooks section', files: [] };

    const tier = ctx.config.professionalism || 'personal';
    const scriptsWritten = emitConsumerHookScripts(tier, ctx.cwd);
    const templateHooks = generateTemplateHooks(tier, ctx.config);
    const merged = mergeHooks(settings.hooks, templateHooks);

    settings.hooks = merged;
    fs.writeFileSync(ctx.settingsPath, JSON.stringify(settings, null, 2));
    return { status: 'applied', files: [ctx.settingsPath, ...scriptsWritten] };
  },

  'patch-json': (migration, ctx) => {
    const files = resolveTargetFiles(migration.apply.target, ctx);
    if (files.length === 0) return { status: 'deferred', reason: 'Target not found' };

    const filePath = files[0];
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      Object.assign(data, migration.apply.fields);
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
      return { status: 'applied', files: [filePath] };
    } catch (err) {
      return { status: 'failed', error: err.message };
    }
  },

  'create-agent': (migration, ctx) => ({
    status: 'deferred',
    reason: 'needs-claude',
    details: `Create agent '${migration.apply.role}' from template section '${migration.apply.templateSection}'`,
  }),

  'create-dir': (migration, ctx) => {
    const base = path.join(ctx.shadow, 'agent-memory');
    const created = [];

    for (const name of ctx.agentNames) {
      const memDir = path.join(base, name);
      const memFile = path.join(memDir, 'MEMORY.md');
      if (!fs.existsSync(memFile)) {
        fs.mkdirSync(memDir, { recursive: true });
        fs.writeFileSync(memFile, `# ${name} — Memory\n\n## Conventions\n\n## Gotchas\n\n## Decisions\n\n## Patterns\n`);
        created.push(memFile);
      }
    }

    return { status: 'applied', files: created };
  },

  'run-script': (migration, ctx) => {
    const scriptPath = path.join(PLUGIN_ROOT, 'scripts', migration.apply.script);
    const scriptArgs = migration.apply.args || '';
    try {
      execSync(`node "${scriptPath}" ${scriptArgs}`, { stdio: 'pipe' });
      return { status: 'applied', files: [] };
    } catch (err) {
      return { status: 'failed', error: err.message };
    }
  },

  'populate-manifest-skills': (migration, ctx) => {
    const manifestPath = path.join(ctx.shadow, 'delegation-manifest.json');
    if (!fs.existsSync(manifestPath)) return { status: 'deferred', reason: 'No manifest found' };

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const agentsDir = path.join(os.homedir(), '.claude', 'agents');
    const skills = {};

    for (const name of (manifest.agents || [])) {
      const defPath = path.join(agentsDir, `${name}.md`);
      if (fs.existsSync(defPath)) {
        const content = fs.readFileSync(defPath, 'utf8');
        const match = content.match(/^skills:\s*\[([^\]]*)\]/m);
        if (match && match[1].trim()) {
          skills[name] = match[1].split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);
        } else {
          skills[name] = [];
        }
      } else {
        skills[name] = SKILLS_MAP[name] || SKILLS_MAP.default || ['commit'];
      }
    }

    manifest.skills = skills;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    return { status: 'applied', files: [manifestPath] };
  },

  'stamp-version': (migration, ctx) => ({
    status: 'applied',
    note: 'handled by post-apply version stamp',
  }),
};

module.exports = {
  applyMigration,
  handlers,
};
