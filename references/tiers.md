# Tier Matrix

## Professionalism Tiers

| Feature | Personal | Business | Enterprise |
|---------|----------|----------|------------|
| **Agents** | 2 (implementer + reviewer) | 5 (frontend + backend + tester + ux-reviewer + reviewer) | 6 (+ security-reviewer) |
| **Boundary enforcement** | Linter rules only | Linter + architecture validator | Linter + architecture validator + stricter rules |
| **Commit message format** | No enforcement | Conventional commits (commitlint or equivalent) | Conventional commits |
| **File size limit** | 500 lines (PostToolUse block) | 300 lines (PostToolUse block) | 250 lines (PostToolUse block) |
| **Claude Code hooks** | Minimal (destructive cmd block + secret detection) | Full (Pre/Post/Stop) | Full + security-specific hooks |
| **STRUCTURE.md regen** | Auto (pre-commit hook) | Auto (pre-commit hook) | Auto (pre-commit hook) |
| **Test file presence** | No | Warn (Stop hook) | Block (Stop hook) |
| **Coverage ratchet** | No | 5pp tolerance (verify command) | 2pp tolerance (verify command) |
| **Pre-push hook** | No | No | Yes (full test suite) |
| **Code review agent** | Read-only, basic | Read-only, full scope | Read-only + security-reviewer (also read-only) |
| **Agent turn limits** | maxTurns: impl 30, review 15 | Same + tester 25, ux-review 15, browser 20 | Same + security-review 15 |
| **Background agents** | None | ux-reviewer, browser-verifier run `background: true` | Same + security-reviewer |
| **UX design consistency** | Styling approach in constitution only | UX reviewer agent + design tokens scaffolded | UX reviewer + design tokens + component governance rules |
| **Secret scanning** | Basic (pre-commit only) | Full (pre-commit + Claude Code hook) | Full + additional secret patterns |

## Automation Tiers

| Feature | Manual | Semi-auto | Full-auto |
|---------|--------|-----------|-----------|
| **Worktrees** | Not used | Orchestrator enters task worktree via `EnterWorktree`, agents inherit CWD — no task is too small to skip isolation | Orchestrator enters task worktree via `EnterWorktree`, agents inherit CWD — no task is too small to skip isolation, auto-merge on green |
| **Agent authority** | Suggest only, human approves all changes | Execute independently, human reviews major decisions | Autonomous execution, merge when tests pass |
| **CLAUDE.md framing** | "You are an assistant" | "You are an orchestrator with review gates" | "You are an autonomous orchestrator" |
| **Delegation style** | No delegation — human assigns tasks | Orchestrator delegates, reviews results | Orchestrator delegates, auto-merges on green |
| **Review gates** | Every change | Major architectural decisions only | Tests pass = ship |

## User-Facing Descriptions

### Professionalism

- **Personal** — "Side project or learning. Minimal ceremony: basic linting, 2 agents (implementer + reviewer), no commit message enforcement."
- **Business** — "Production app with a team. Full enforcement: boundary linting + architecture validation + conventional commits, 5 agents (frontend + backend + tester + ux-reviewer + reviewer), all Claude Code hooks."
- **Enterprise** — "Mission-critical with compliance needs. Everything in Business + security-reviewer agent, pre-push test gate, security-focused hooks, stricter rules. 6 agents total."

### Automation

- **Manual** — "Human in the loop for everything. Agents suggest changes, you approve. No worktrees. Best for learning or high-stakes code."
- **Semi-auto** — "Each task runs in an isolated worktree. Agents share the worktree within a task. You review diffs and merge results. Good balance of speed and control."
- **Full-auto** — "Each task runs in an isolated worktree. Agents share the worktree within a task. Auto-merge when tests pass. You only handle architectural decisions. Maximum throughput."
