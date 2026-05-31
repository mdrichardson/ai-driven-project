#!/usr/bin/env node

/**
 * CLI: analyze memory directories and output compaction stats as JSON.
 * Used by the /compact command to decide what needs compacting.
 * Usage: node compact-analyze.js [agent-name|--all|--project]
 */

const fs = require('fs');
const path = require('path');
const { resolveShadowDir, getAgentMemoryDirs, resolveProjectMemoryDir } = require('./lib/config');

const COMPACTION_THRESHOLD = 150; // lines — suggest compaction above this

function main() {
  const args = process.argv.slice(2);
  const scope = args.find(a => !a.startsWith('--')) || '--all';

  const result = { agents: {}, project: null };

  // Agent memory (from shadow dir)
  const shadow = resolveShadowDir();
  if (scope !== '--project') {
    const agentDirs = getAgentMemoryDirs(shadow);
    const targetAgents = scope === '--all' ? Object.keys(agentDirs) : [scope];

    for (const name of targetAgents) {
      if (!agentDirs[name]) continue;
      result.agents[name] = analyzeDir(name, agentDirs[name]);
    }
  }

  // Project memory
  if (scope === '--all' || scope === '--project') {
    const projDir = resolveProjectMemoryDir();
    if (projDir) {
      result.project = analyzeDir('project', projDir);
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

function analyzeDir(name, dirPath) {
  const files = [];
  let totalLines = 0;
  let hasWisdom = false;

  if (!fs.existsSync(dirPath)) {
    return { memoryDir: dirPath, files: [], totalLines: 0, hasWisdom: false, compactionNeeded: false };
  }

  const entries = findMdFiles(dirPath);

  for (const filePath of entries) {
    const relPath = path.relative(dirPath, filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n').length;
    const stat = fs.statSync(filePath);

    if (relPath.toLowerCase() === 'wisdom.md') hasWisdom = true;

    // Count ## sections
    const sections = (content.match(/^##\s+/gm) || []).length;

    files.push({
      path: relPath,
      lines,
      sections,
      lastModified: stat.mtime.toISOString(),
    });

    totalLines += lines;
  }

  return {
    memoryDir: dirPath,
    files,
    totalLines,
    hasWisdom,
    compactionNeeded: totalLines > COMPACTION_THRESHOLD,
  };
}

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

main();
