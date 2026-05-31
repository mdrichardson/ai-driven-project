/**
 * Migration helpers shared between update-apply.js and the handlers module.
 */

const fs = require('fs');
const path = require('path');

/**
 * Check if a migration is pending (its check condition is true against ctx).
 */
function isPending(migration, ctx) {
  const check = migration.check;

  switch (check.type) {
    case 'content-missing': {
      let files = resolveTargetFiles(check.target, ctx);
      if (check.roles && check.target === 'agents') {
        const roleSet = new Set(check.roles);
        files = Object.entries(ctx.agentFiles)
          .filter(([role]) => roleSet.has(role))
          .map(([, fp]) => fp);
      }
      if (files.length === 0) return false;
      const regex = new RegExp(check.pattern);
      return files.some(f => {
        try { return !regex.test(fs.readFileSync(f, 'utf8')); }
        catch { return true; }
      });
    }
    case 'content-present': {
      const files = resolveTargetFiles(check.target, ctx);
      if (files.length === 0) return false;
      const regex = new RegExp(check.pattern);
      return files.some(f => {
        try { return regex.test(fs.readFileSync(f, 'utf8')); }
        catch { return false; }
      });
    }
    case 'field-missing': {
      const files = resolveTargetFiles(check.target, ctx);
      if (files.length === 0) return false;
      try {
        const data = JSON.parse(fs.readFileSync(files[0], 'utf8'));
        return getNestedField(data, check.field) === undefined;
      } catch { return true; }
    }
    case 'agent-missing': {
      const cond = check.condition || {};
      if (cond.tiers && !cond.tiers.includes(ctx.config.professionalism)) return false;
      if (cond.requireUI && (!ctx.config.stylingApproach || ctx.config.stylingApproach === 'none')) return false;
      if (cond.requireBrowserVerification && !ctx.config.browserVerification?.enabled) return false;
      return !fs.existsSync(path.join(ctx.agentsDir, `${check.role}.md`));
    }
    case 'agent-memory-missing': {
      const base = path.join(ctx.shadow, 'agent-memory');
      return ctx.agentNames.some(n => !fs.existsSync(path.join(base, n, 'MEMORY.md')));
    }
    default:
      return false;
  }
}

/**
 * Resolve a migration's target identifier to concrete file paths on disk.
 */
function resolveTargetFiles(target, ctx) {
  switch (target) {
    case 'orchestrator':
      return ctx.orchestratorPath && fs.existsSync(ctx.orchestratorPath) ? [ctx.orchestratorPath] : [];
    case 'inline-rules':
      return ctx.claudeMdPath ? [ctx.claudeMdPath] : [];
    case 'agents':
      return Object.values(ctx.agentFiles);
    case 'hooks':
      return fs.existsSync(ctx.settingsPath) ? [ctx.settingsPath] : [];
    case 'manifest':
      return [path.join(ctx.shadow, 'delegation-manifest.json')].filter(f => fs.existsSync(f));
    case 'config':
      return [path.join(ctx.shadow, 'config.json')].filter(f => fs.existsSync(f));
    case 'structure': {
      const p = path.join(ctx.shadow, 'docs', 'STRUCTURE.md');
      return fs.existsSync(p) ? [p] : [];
    }
    default:
      return [];
  }
}

function getNestedField(obj, dotPath) {
  const parts = dotPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = current[part];
  }
  return current;
}

module.exports = {
  isPending,
  resolveTargetFiles,
  getNestedField,
};
