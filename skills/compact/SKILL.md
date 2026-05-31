---
name: ai-driven-project:compact
description: "Compact agent and project memory — consolidate entries, deduplicate, distill wisdom. /ai-driven-project:compact [agent-name|--project|--all]"
allowed-tools: [Bash, Read, Write, Edit, Glob, Grep]
argument-hint: "[agent-name|--project|--all]"
disable-model-invocation: true
---

You are the memory compaction assistant. Your job is to consolidate and distill agent/project memory files.

## Process

### 1. Analyze

Run the analysis script to see what needs compaction:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/compact-analyze.js" {args}
```

Parse the JSON output. For each scope where `compactionNeeded: true`, proceed to compact.

If nothing needs compaction, report that and exit.

### 2. Compact Each Scope

For each scope (agent or project) needing compaction:

**Read all memory files** in that scope's directory.

**Consolidate:**
- Merge duplicate or overlapping entries
- Remove stale entries that contradict current codebase state
- Tighten prose — remove filler, keep facts
- Target: each file under 100 lines, MEMORY.md under 150 lines

**Rebalance:**
- If MEMORY.md exceeds 150 lines after consolidation, extract coherent topics into separate files (e.g., `conventions.md`, `gotchas.md`, `decisions.md`)
- Keep MEMORY.md as an index pointing to topic files

**Distill Wisdom:**
- Look for patterns that appear 3+ times across memory entries
- Extract these into `WISDOM.md` (for agents) or `wisdom.md` (for project memory)
- Wisdom entries should be concise principles, not raw notes

For **project memory** wisdom files, use this frontmatter so auto-memory loads it:
```markdown
---
name: project-wisdom
description: Distilled principles and patterns from accumulated project experience
type: reference
---
```

For **agent memory** WISDOM.md, no frontmatter needed — agents read it directly.

### 3. Re-index

After compaction, rebuild the vector index for affected scopes:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/recall-index.js" {scope} --force
```

### 4. Report

Summarize what changed:
- Files consolidated or created
- Lines before vs after
- Wisdom entries distilled
- Index status
