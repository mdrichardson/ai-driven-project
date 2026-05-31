#!/usr/bin/env node

/**
 * CLI: chunk, embed, and index all memory files into Vectra.
 * Usage: node recall-index.js [agent-name|--all|--project] [--force]
 */

const fs = require('fs');
const path = require('path');
const {
  resolveShadowDir,
  resolveRecallIndexDir,
  resolveTimestampsFile,
  NODE_MODULES,
  getAgentMemoryDirs,
  resolveProjectMemoryDir,
} = require('./lib/config');
const { chunkMarkdown } = require('./lib/chunker');

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const scope = args.find(a => !a.startsWith('--')) || '--all';

  // Determine which memory dirs to index
  const memoryDirs = {};

  if (scope === '--all' || scope === '--project') {
    const projectDir = resolveProjectMemoryDir();
    if (projectDir) memoryDirs['project'] = projectDir;
  }

  const shadow = resolveShadowDir();

  if (scope === '--all') {
    Object.assign(memoryDirs, getAgentMemoryDirs(shadow));
  } else if (scope !== '--project') {
    // Specific agent name
    const agentDirs = getAgentMemoryDirs(shadow);
    if (agentDirs[scope]) {
      memoryDirs[scope] = agentDirs[scope];
    } else {
      console.error(`Agent memory dir not found: ${scope}`);
      console.error(`Available agents: ${Object.keys(agentDirs).join(', ') || '(none)'}`);
      process.exit(1);
    }
  }

  if (Object.keys(memoryDirs).length === 0) {
    console.log('No memory directories found to index.');
    return;
  }

  // Load Vectra
  const vectraPath = require.resolve('vectra', { paths: [NODE_MODULES] });
  const { LocalIndex } = require(vectraPath);
  const { embed } = require('./lib/embedder');

  // Initialize or open index in shadow dir
  const indexDir = resolveRecallIndexDir(shadow);
  fs.mkdirSync(indexDir, { recursive: true });

  const index = new LocalIndex(indexDir);
  if (!await index.isIndexCreated()) {
    await index.createIndex();
  }

  // Load timestamps for incremental indexing
  const timestampsFile = resolveTimestampsFile(shadow);
  let timestamps = {};
  if (!force && fs.existsSync(timestampsFile)) {
    try { timestamps = JSON.parse(fs.readFileSync(timestampsFile, 'utf8')); } catch { /* ignore */ }
  }

  let totalChunks = 0;
  let totalFiles = 0;
  const agentNames = [];

  for (const [agentName, memDir] of Object.entries(memoryDirs)) {
    agentNames.push(agentName);

    // Find all .md files currently on disk
    const mdFiles = findMdFiles(memDir);
    const currentRelPaths = new Set(mdFiles.map(f => path.relative(memDir, f)));

    // Prune stale chunks from deleted files
    const prefix = `${agentName}:`;
    for (const key of Object.keys(timestamps)) {
      if (key.startsWith(prefix)) {
        const relPath = key.slice(prefix.length);
        if (!currentRelPaths.has(relPath)) {
          await deleteChunksForFile(index, agentName, relPath);
          delete timestamps[key];
        }
      }
    }

    for (const filePath of mdFiles) {
      const relPath = path.relative(memDir, filePath);
      const stat = fs.statSync(filePath);
      const mtime = stat.mtimeMs.toString();
      const key = `${agentName}:${relPath}`;

      // Skip unchanged files unless forced
      if (!force && timestamps[key] === mtime) continue;

      const content = fs.readFileSync(filePath, 'utf8');
      if (!content.trim()) continue;

      // Remove existing chunks for this file
      await deleteChunksForFile(index, agentName, relPath);

      // Chunk and embed
      const chunks = chunkMarkdown(content);
      for (const chunk of chunks) {
        const vector = await embed(chunk.text, 'search_document');
        await index.insertItem({
          vector,
          metadata: {
            agent: agentName,
            file: relPath,
            heading: chunk.heading,
            text: chunk.text,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
          },
        });
        totalChunks++;
      }

      totalFiles++;
      timestamps[key] = mtime;
    }
  }

  // Save timestamps
  fs.mkdirSync(path.dirname(timestampsFile), { recursive: true });
  fs.writeFileSync(timestampsFile, JSON.stringify(timestamps, null, 2));

  const scopeDesc = agentNames.filter(n => n !== 'project').length > 0
    ? `${agentNames.filter(n => n !== 'project').length} agents`
    : '';
  const projDesc = agentNames.includes('project') ? 'project memory' : '';
  const parts = [scopeDesc, projDesc].filter(Boolean).join(' + ');

  console.log(`Indexed ${totalChunks} chunks from ${totalFiles} files (${parts})`);
}

/**
 * Recursively find all .md files in a directory.
 */
function findMdFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      results.push(...findMdFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Delete all existing index entries for a specific agent + file combo.
 */
async function deleteChunksForFile(index, agentName, relPath) {
  try {
    const items = await index.listItems();
    for (const item of items) {
      if (item.metadata?.agent === agentName && item.metadata?.file === relPath) {
        await index.deleteItem(item.id);
      }
    }
  } catch { /* index might be empty */ }
}

main().catch(err => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
