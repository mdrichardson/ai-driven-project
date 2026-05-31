# Phase 1: Constitution

Create the project's CONSTITUTION.md — the single source of truth for what the project is,
what it must do, and what it must never do. Every agent reads this document.

## Greenfield

1. **Create project directory** (if it doesn't exist): `mkdir {projectName} && cd {projectName}`
2. **Initialize git**: `git init`
3. **Add .gitignore** with language-appropriate defaults
4. **Guide the user** through writing the constitution using the constitution template

### Interactive Walkthrough

Use AskUserQuestion to walk through each section. Present the template section with guidance,
ask the user to fill it in or provide key points for you to draft.

**Section order:**

1. **Project Scope** — ask: "What is this project? Who is the primary user? What's the core goal?"
2. **Design Principles** — ask: "What are 3-5 ranked principles? #1 should be your core differentiator."
   Provide examples: "e.g., 'Performance over features', 'Simplicity over flexibility'"
3. **Hard Constraints** — ask: "What must the project always do? What must it never do?"
   Split into Must and Must-Not lists.
4. **Phase Definitions** — ask: "What are the project phases with exit criteria?"
   Suggest standard phases (Requirements → Design → Tasks → Implementation) but let user customize.
4.5. **Design Direction** (UI projects only — skip for backend-only, CLI, or non-UI projects):

   **Entry point:** Ask: "Do you have a design reference? (screenshot, Dribbble link, 21st.dev URL, Figma export, or any UI you like)"

   **Branch A: Reference Image** — if the user provides one or more images/URLs:
   - Use Claude's vision to analyze the reference and extract design tokens as structured JSON:
     ```json
     {
       "colors": { "primary": "#hex", "secondary": "#hex", "accent": "#hex", "background": "#hex", "foreground": "#hex", "muted": "#hex", "border": "#hex" },
       "typography": { "headingFont": "serif|sans-serif|mono", "bodyFont": "serif|sans-serif|mono", "headingWeight": "light|normal|semibold|bold", "scale": "compact|default|spacious" },
       "spacing": { "density": "compact|default|spacious" },
       "borders": { "radius": "none|sm|md|lg|full" },
       "style": { "contrast": "low|medium|high", "colorTemperature": "warm|neutral|cool", "mood": "minimal|corporate|playful|editorial|brutalist" }
     }
     ```
   - Present the extracted tokens: "From your reference, I see: [warm tones, spacious layout, large rounded corners, sans-serif typography]. Does this match your intent?"
   - If user provides a 21st.dev URL: fetch the page, analyze the preview and any shipped `globals.css` / `tailwind.config`
   - Allow the user to tweak individual values before finalizing

   **Branch B: Guided Style Questionnaire** — if no reference images:
   Run 6 binary-choice rounds, each targeting one design axis:

   | # | Question | Option A | Option B |
   |---|----------|----------|----------|
   | 1 | Color feel? | **Warm** (amber, coral, earth tones) | **Cool** (slate, blue, teal) |
   | 2 | How much breathing room? | **Spacious** (generous whitespace) | **Compact** (information-dense) |
   | 3 | Corner style? | **Rounded** (pill buttons, soft cards) | **Sharp** (square corners, crisp edges) |
   | 4 | Typography? | **Serif headings** (editorial, traditional) | **Sans-serif** (modern, clean) |
   | 5 | Contrast level? | **High contrast** (dark bg, bright accents) | **Low contrast** (muted, monochromatic) |
   | 6 | Visual weight? | **Bold** (heavy type, thick borders) | **Light** (thin type, subtle borders) |

   Present all 6 as a single AskUserQuestion to minimize round-trips. After answers, summarize:
   "Your direction: [warm, spacious, rounded, sans-serif, high contrast, light]. This maps to a [modern SaaS / editorial / dashboard] style. Sound right?"

   **Branch C: Hybrid** — user provides a reference AND answers refinement questions about what they like/dislike about it.

   **Output:** Both branches produce the same structured token JSON. Write to `config.designTokens` and record in the Design Decisions table of the constitution.

5. **Resolved Questions** — ask: "Any decisions already made that agents shouldn't re-litigate?"
6. **Self-Critique** — draft risks and tensions based on the above, ask user to review.

### Writing the Constitution

- Target ~70 lines — agents need to read it without blowing context budget
- Use the constitution template from `references/templates/constitution-template.md`
- Fill in the template with user's answers
- Show the draft to the user for final approval before writing

5. **Write CONSTITUTION.md** to `{shadow}/docs/CONSTITUTION.md`
6. **Commit**: `git add .gitignore && git commit -m "chore: add .gitignore"` (greenfield only — CONSTITUTION.md is external)

## Brownfield

1. **Read existing project files** to pre-fill constitution sections:
   - README.md → project scope, description
   - CLAUDE.md → existing architecture rules
   - Directory structure → infer features, tech stack
   - package.json / pyproject.toml → project name, dependencies
2. **Present pre-filled draft** to user: "Based on your existing project, here's a draft constitution..."
3. **Walk through each section** (same as greenfield) but with pre-filled content for user to accept, edit, or replace
4. **Write CONSTITUTION.md** to `{shadow}/docs/CONSTITUTION.md`
5. No git commit — nothing was written to the repo.

## Checkpoint

Write `{shadow}/phase-01.md`:
```
Phase 1 complete.
- CONSTITUTION.md written at {shadow}/docs/CONSTITUTION.md
- Key decisions: {list 2-3 important constitutional decisions}
- Design principles: {list the ranked principles}
- Primary user: {who}
- Design direction: {visual summary from walkthrough, or "N/A — non-UI project"}
- Design tokens written to config.designTokens: {yes|no|N/A}
```
