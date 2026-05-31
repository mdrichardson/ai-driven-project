#!/usr/bin/env node

/**
 * PreToolUse hook on Agent: embed the task prompt, search Vectra for relevant
 * memory chunks, and inject them into the agent's prompt via updatedInput.
 */

const fs = require('fs');
const path = require('path');
const { resolveShadowDir, resolveRecallIndexDir, TOP_K, NODE_MODULES, isScaffoldedProject } = require('./lib/config');

async function main() {
  // Read hook input from stdin
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const toolInput = input.tool_input || {};

  // Non-scaffolded projects pass through
  if (!isScaffoldedProject()) {
    output({ permissionDecision: 'allow' });
    return;
  }

  const prompt = toolInput.prompt;
  const subagentType = toolInput.subagent_type || '';

  // No prompt to augment — pass through
  if (!prompt) {
    output({ permissionDecision: 'allow' });
    return;
  }

  // Read-only agents discover context via Glob/Grep — skip recall injection
  const READ_ONLY_TYPES = new Set(['Explore', 'Plan']);
  if (READ_ONLY_TYPES.has(subagentType)) {
    output({ permissionDecision: 'allow' });
    return;
  }

  // Check if index exists in shadow dir
  const shadow = resolveShadowDir();
  const indexDir = resolveRecallIndexDir(shadow);
  if (!fs.existsSync(indexDir) || !fs.existsSync(path.join(indexDir, 'index.json'))) {
    output({ permissionDecision: 'allow' });
    return;
  }

  // Parse agent name from subagent_type (handle "plugin:name" format)
  const agentName = subagentType.includes(':')
    ? subagentType.split(':').pop()
    : subagentType || 'unknown';

  try {
    // Load Vectra from plugin data node_modules
    const vectraPath = require.resolve('vectra', { paths: [NODE_MODULES] });
    const { LocalIndex } = require(vectraPath);
    const { embed } = require('./lib/embedder');

    // Initialize index
    const index = new LocalIndex(indexDir);
    if (!await index.isIndexCreated()) {
      output({ permissionDecision: 'allow' });
      return;
    }

    // Embed the prompt as a search query
    const queryVector = await embed(prompt, 'search_query');

    // Query top-K chunks, filtering by agent name or project scope
    const results = await index.queryItems(queryVector, TOP_K * 2);

    // Filter: agent-specific + project-level memories, above relevance threshold
    const MIN_SCORE = 0.3;
    const filtered = results
      .filter(r => {
        if (r.score !== undefined && r.score < MIN_SCORE) return false;
        const meta = r.item.metadata || {};
        return meta.agent === agentName || meta.agent === 'project';
      })
      .slice(0, TOP_K);

    // No relevant results — pass through
    if (filtered.length === 0) {
      output({ permissionDecision: 'allow' });
      return;
    }

    // Format recalled memories
    const recalledSections = filtered.map(r => {
      const meta = r.item.metadata || {};
      const source = `${meta.agent || 'unknown'}/${meta.file || 'unknown'} > ${meta.heading || ''}`;
      const score = r.score ? ` (score: ${r.score.toFixed(3)})` : '';
      return `[Source: ${source}${score}]\n${meta.text || ''}`;
    });

    const modifiedPrompt = [
      '## Recalled Memories (semantic match)',
      '',
      recalledSections.join('\n---\n'),
      '',
      '## Your Task',
      '',
      prompt,
    ].join('\n');

    output({
      permissionDecision: 'allow',
      updatedInput: { ...toolInput, prompt: modifiedPrompt },
    });
  } catch (err) {
    // Recall failure is non-fatal — pass through silently
    process.stderr.write(`[ai-driven-project] Recall error: ${err.message}\n`);
    output({ permissionDecision: 'allow' });
  }
}

function output(hookResult) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      ...hookResult,
    },
  }));
}

main().catch(err => {
  process.stderr.write(`[ai-driven-project] Fatal: ${err.message}\n`);
  // Pass through on error
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
    },
  }));
});
