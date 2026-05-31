#!/usr/bin/env node

/**
 * Simple STRUCTURE.md generator for brownfield projects.
 * Generates a directory tree + file listing for agent orientation.
 *
 * Usage: node generate-structure.js [output-path]
 * If output-path is omitted, writes to stdout.
 */

const fs = require('fs');
const path = require('path');

const IGNORE = new Set([
  'node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out',
  '__pycache__', '.venv', 'venv', '.env', 'coverage', '.cache',
  '.turbo', '.vercel', '.output', 'bin', 'obj', '.idea', '.vscode',
  '.claude', '.ai-driven-project', '.recall-index',
]);

const MAX_DEPTH = 3;
const MAX_FILES = 500;

function walkDir(dir, depth = 0, prefix = '') {
  if (depth > MAX_DEPTH) return [];

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  // Sort: directories first, then files
  entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  const lines = [];
  const filtered = entries.filter(e => !IGNORE.has(e.name) && !e.name.startsWith('.'));

  for (let i = 0; i < filtered.length; i++) {
    if (lines.length > MAX_FILES) break;

    const entry = filtered[i];
    const isLast = i === filtered.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const childPrefix = isLast ? '    ' : '│   ';

    if (entry.isDirectory()) {
      lines.push(`${prefix}${connector}${entry.name}/`);
      const childLines = walkDir(
        path.join(dir, entry.name),
        depth + 1,
        prefix + childPrefix
      );
      lines.push(...childLines);
    } else {
      lines.push(`${prefix}${connector}${entry.name}`);
    }
  }

  return lines;
}

function countFiles(dir, ext) {
  let count = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORE.has(entry.name) || entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        count += countFiles(path.join(dir, entry.name), ext);
      } else if (!ext || entry.name.endsWith(ext)) {
        count++;
      }
    }
  } catch { /* skip unreadable dirs */ }
  return count;
}

function generate(cwd) {
  const projectName = path.basename(cwd);
  const tree = walkDir(cwd);

  const totalFiles = countFiles(cwd);
  const jsFiles = countFiles(cwd, '.js') + countFiles(cwd, '.jsx') + countFiles(cwd, '.ts') + countFiles(cwd, '.tsx');
  const pyFiles = countFiles(cwd, '.py');

  const lines = [
    `# ${projectName} — Structure`,
    '',
    '_Auto-generated. Do not edit manually._',
    '',
    '## Directory Tree',
    '',
    '```',
    `${projectName}/`,
    ...tree,
    '```',
    '',
    '## Quick Stats',
    '',
    `- Total files: ${totalFiles}`,
  ];

  if (jsFiles > 0) lines.push(`- JS/TS files: ${jsFiles}`);
  if (pyFiles > 0) lines.push(`- Python files: ${pyFiles}`);

  lines.push('');
  return lines.join('\n');
}

// Main
const cwd = process.cwd();
const outputPath = process.argv[2];
const content = generate(cwd);

if (outputPath) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, content);
} else {
  process.stdout.write(content);
}
