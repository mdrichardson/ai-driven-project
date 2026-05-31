# Constitution Template

Use this template to guide the user through writing their CONSTITUTION.md.
Fill in the `{placeholders}` based on user input. Target ~70 lines total.

---

```markdown
# Constitution: {Project Name}

## Project Scope

{1-3 sentences: what this project is, who it's for, what's the core goal.
Example: "A {type of app} for {who}. Goal: {what}. Current focus: {current phase or priority}."}

---

## Design Principles

{3-5 ranked principles. #1 is the core differentiator.}

1. **{Principle name}.** {One sentence explanation. This is what makes the project unique.}
2. **{Principle name}.** {Why this matters and how it guides decisions.}
3. **{Principle name}.** {Constraint that prevents scope creep.}
4. **{Principle name}.** {Technical or UX philosophy.}
5. **{Principle name}.** {Secondary priority — explicitly ranked lower.}

---

## Hard Constraints

### Must

- {Non-negotiable requirement — legal, technical, or product}
- {Another must-have}
- {Keep infrastructure/cost constraint if applicable}

### Must Not

- {Explicit prohibition — prevents agents from adding unwanted features}
- {Another must-not}
- {Scope boundary — what's out for this phase}

---

## Phase Definitions

| Phase | Exit Criteria |
|-------|---------------|
| **REQUIREMENTS** | {What "requirements done" looks like — specific, testable} |
| **DESIGN** | {What "design done" looks like — architecture decisions locked} |
| **TASKS** | {What "planning done" looks like — ordered backlog with time estimates} |
| **IMPLEMENTATION** | {What "done" looks like — working product description} |

---

## Design Decisions (UI projects — omit for backend-only)

| Decision | Choice |
|----------|--------|
| Styling approach | {e.g., Tailwind v4 utility classes, CSS Modules, CSS-in-JS, raw CSS} |
| Design tokens location | {e.g., tailwind.config.ts theme.extend, src/shared/styles/tokens.css} |
| Component library | {e.g., shadcn/ui, Radix primitives, Material UI, none — build from scratch} |
| Accessibility target | {e.g., WCAG 2.1 AA, WCAG 2.1 AAA, basic} |
| Visual direction | {e.g., warm, spacious, rounded, sans-serif — from reference images or walkthrough} |

---

## Resolved Questions

| Question | Decision |
|----------|----------|
| {Question that might come up} | {Answer — so agents don't re-litigate} |
| {Another question} | {Decision with brief rationale} |

---

## Critique (Self-Review)

### Resolved

- ~~{Issue that was addressed}~~ — {How it was resolved}

### Remaining Risks

- **{Risk name}:** {Description. Why it's acceptable for now.}
- **{Risk name}:** {Description. Mitigation plan if needed.}
```

---

## Guidance for Each Section

### Project Scope
- Keep it short — agents need this for context, not a business plan
- Name the primary user explicitly
- State the current goal or focus area

### Design Principles
- Rank them — #1 is non-negotiable, #5 can flex
- Each principle should be actionable (agents can use it to make decisions)
- Avoid generic principles like "write clean code" — be project-specific

### Hard Constraints
- "Must" = legal, safety, or core-product requirements
- "Must Not" = explicit scope boundaries that prevent agents from over-building
- Include cost/infrastructure constraints if relevant

### Phase Definitions
- Exit criteria must be testable — not "design is good" but "component architecture for X, Y, Z defined"
- Phases can be customized — not every project needs all four
- Tasks phase should specify granularity (e.g., "each task ≤4 hours")

### Design Decisions (UI projects)
- Only include for projects with a frontend — omit entirely for backend-only or CLI projects
- Styling approach: the team's chosen CSS strategy — all agents must follow it
- Design tokens: where colors, spacing, and typography values are defined — agents reference this location
- Visual direction: extracted from reference images (Phase 1 walkthrough) or the style questionnaire
- Accessibility target: AA is standard for most apps, AAA for government/enterprise

### Resolved Questions
- Include any decision the user has already made
- Prevents agents from re-opening settled debates
- Add rationale so future readers understand why

### Self-Critique
- Honest about risks — agents should know what might break
- "Resolved" section tracks issues that were fixed during constitution writing
- "Remaining Risks" are accepted trade-offs with mitigation plans
