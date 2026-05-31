# ai-driven-project

> **⚠️ Preservation Snapshot — 2026-05-30**
>
> This repo is a verbatim snapshot of a Claude Code plugin taken before the original `~/.claude/` directory is deleted. The plugin has **not** been ported to Copilot CLI — that is a separate, deferred initiative. Do not expect it to work outside of Claude Code as-is.
>
> **Original location:** `~/.claude/plugins/mdrichardson/ai-driven-project/`
> **Copilot CLI port:** TBD

AI-driven project scaffolding with integrated semantic memory recall and compaction.

## What it does

**Scaffolding** — Sets up a complete AI-driven development environment in 8 phases:
1. Constitution (design doc)
2. Directory scaffold (feature-based architecture)
3. Enforcement (linting, boundary rules)
4. Agents (specialized subagents with memory)
5. CLAUDE.md (orchestrator instructions)
6. Git hooks (commit enforcement, pre-push gates)
7. STRUCTURE.md generator
8. Final review (thorough validation of all phases)

**Recall** — PreToolUse hook embeds agent task prompts, searches the Vectra vector index for relevant memory chunks, and injects them into agent prompts. Agents get targeted context automatically.

**Compaction** — Consolidates memory files, deduplicates entries, and distills recurring patterns into WISDOM.md.

## Skills

- `/ai-driven-project [new|convert|resume]` — Scaffold a new or existing project
- `/ai-driven-project:compact [agent-name|--project|--all]` — Consolidate memory, distill wisdom
- `/ai-driven-project:recall-index [agent-name|--all|--project] [--force]` — Build/rebuild vector index

## Storage Architecture

All AI artifacts live **outside the repo** in a per-project shadow directory:
```
~/.claude/plugin-data/ai-driven-project/projects/{encoded-cwd}/
```

Agents are shared across projects in `~/.claude/agents/` with `{role}-{stack}` naming (e.g., `frontend-react`).

## Two Memory Scopes

| | Named Agents | Orchestrator |
|---|---|---|
| Memory location | `{shadow}/agent-memory/{name}/` | `~/.claude/projects/{hash}/memory/` |
| Recall injection | PreToolUse on Agent | Not needed (auto-memory system) |
| Compaction | `/ai-driven-project:compact {agent-name}` | `/ai-driven-project:compact --project` |
| WISDOM.md | `{shadow}/agent-memory/{name}/WISDOM.md` | `wisdom.md` with frontmatter |

## How recall serves each scope

**Subagents**: PreToolUse hook on Agent embeds the task prompt, queries Vectra for chunks from that agent's memory + project memory, injects into `updatedInput.prompt`. Fully automatic once index exists.

**Root orchestrator**: Three mechanisms:
1. `/ai-driven-project:recall-index --project` indexes project memory — project-scoped chunks get injected into agent prompts automatically
2. `/ai-driven-project:compact --project` distills `wisdom.md` with auto-memory frontmatter — loaded by Claude's memory system every session
3. CLAUDE.md tells the orchestrator about `/ai-driven-project:recall-index` and `/ai-driven-project:compact` as maintenance commands

## Install

```bash
claude plugin install /path/to/claude-bootstrap/plugins/ai-driven-project
```

First session installs npm deps + downloads the embedding model (~130MB, one-time).

## Tech Stack

- **Vectra** — local JSON vector DB, zero native modules
- **@huggingface/transformers** + **nomic-embed-text-v1.5** — local embeddings, 256d Matryoshka
- All Node.js, cross-platform
