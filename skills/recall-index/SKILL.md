---
name: ai-driven-project:recall-index
description: "Index memory files for semantic recall. /ai-driven-project:recall-index [agent-name|--all|--project] [--force]"
allowed-tools: [Bash]
argument-hint: "[agent-name|--all|--project] [--force]"
disable-model-invocation: true
---

Run the recall indexer to build or rebuild the vector index for agent and/or project memory files.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/recall-index.js" {args}
```

Report the output to the user. If there are errors, explain what went wrong and suggest fixes.

Default (no args) indexes all agent memory and project memory. Use `--force` to re-index everything regardless of file timestamps.
