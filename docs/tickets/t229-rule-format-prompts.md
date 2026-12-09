# Ticket #229: Update all orchestrator and default agent prompts to "rule" format

- Status: Idea → **PRD** (no open questions)
- Branch: `t229-update-all-orchestrator`
- Worktree: `.worktrees/t229` (`/home/nicktag/projects/ProjectTracker/.worktrees/t229` on the PC; created by the Idea-lane run)
- Ticket file: `docs/tickets/t229-rule-format-prompts.md` (this file, on the branch). Copy into the tracker ticket when the DB is reachable: this run was on the PC, so the ticket row was not updated or moved.

## Context
Lane prompts have two views in Swimlane settings: **Text** (textarea) and **Rules** (`PromptRulesEditor`), toggled by `PromptViewToggle` (`src/components/board/LaneSettingsModal.vue:346`, `:425`). The split/join lives in `src/shared/moveRules.ts`:
- `promptRules(prompt)`: an unindented `- `/`* ` or `N.`/`N)` line starts a rule; any other line continues the rule above (indentation kept); blank lines are dropped.
- `rulesToPrompt(rules)`: prefixes `- ` to every rule except numbered ones.
- `rulesEditRewritesPrompt(prompt)`: true when Text → Rules → Text would change the prompt. The modal then shows "Editing here rewrites the prompt as a bullet list." (`LaneSettingsModal.vue:356`, `:435`).

Prompts that are not already in that form get rewritten (blank lines lost, `- ` added to headings and paragraphs) the first time someone edits them in the Rules view. Today:
- `SwimlaneAgentPrompt/Idea/AgentPrompt.md` and `SwimlaneAgentPrompt/PRD/AgentPrompt.md` are already pure `- ` rule lists. These are the reference format.
- The built-in orchestrator template (`renderOrchestratorPrompt`, `src/shared/orchestrator.ts:293`) is blank-line-separated paragraphs ("You are the Auto Run orchestrator…", "Board lanes…:", "Loop:", "Lane instructions"…). This is the default Orchestrator prompt every lane shows via `defaultOrchestratorPrompt` → `orchestratorPromptTemplate`, so it trips `rulesEditRewritesPrompt`.
- The `orchestratorPollStep` text (`orchestrator.ts:348`) and `LANE_INSTRUCTIONS_PRECEDENCE` / `laneInstructionsSection` (`orchestrator.ts:233-240`) are part of that template and need the same format.
- Repo prompt files that do not round-trip:
  - `Idea/AgentOrchestratorPrompt.md`, `PRD/`, `In-Development/`, `Merge-Request/`, `In-Dev-Env/` `AgentOrchestratorPrompt.md`: copies of older templates (paragraphs, blank lines, `Loop:` heading).
  - `In-Development/AgentPrompt.md`: numbered steps with two rules on line 1 ("…this task. 2. Use the /worktree skill…"), duplicate step 2, and a trailing `- ` rule.
  - `Merge-Request/AgentPrompt.md`: section headings (`MR Prep:`, `Review`, `Tests:`, …) and blank lines between numbered lists.
  - `Design/AgentPrompt.md`, `Github-Value-Determination/AgentPrompt.md`, `Done/AgentPrompt.md`: plain paragraphs or a stray trailing `.`.
  - `In-Dev-Env/AgentPrompt.md`: already one `- ` rule (OK).
  - Empty files (`Design*/AgentOrchestratorPrompt.md`, `Design-Match-Review/*`, `Merge-into-Main/*`, `Value-Determination/*`): leave empty.

## Acceptance criteria
- AC1: Every logical rule in the built-in orchestrator template starts with `- ` at column 0. Lines that belong to a rule (SQL query, token lines such as `{{tickets}}`/`{{lanes}}`, the per-ticket output line, sub-steps) are indented continuation lines of that rule. There are no blank lines.
- AC2: `rulesEditRewritesPrompt(orchestratorPromptTemplate(lane, ctx))` is `false` for: local and remote placement, poll on and poll off, with and without lane instructions (`lane.orchestratorPrompt`). Unit tested in `src/shared/orchestrator.test.ts`.
- AC3: Every non-empty `SwimlaneAgentPrompt/*/AgentPrompt.md` and `AgentOrchestratorPrompt.md` round-trips: `rulesEditRewritesPrompt(content) === false`, with the same style as `Idea/AgentPrompt.md` and `PRD/AgentPrompt.md`. A unit test reads each file and asserts this, so new prompt files stay in rule format.
- AC4: The meaning of each prompt is unchanged: same instructions, same tokens, same step references. Fix only the format, plus the obvious In-Development defects (split the merged step 1/2 and renumber the duplicate).
- AC5: Switching Text ↔ Rules on any default prompt in Swimlane settings shows no "Editing here rewrites the prompt as a bullet list." hint, and saving from the Rules view leaves the text byte-identical.
- AC6: Filled launch prompts still work. `orchestratorPrompt()` output keeps every section, and the existing orchestrator/agents tests pass after the expected-string updates. Required tokens (`orchestratorPromptMissingTokens`) are still found.
- AC7: Existing saved custom prompts (`currentAgentOrchestratorPrompt` / `defaultAgentOrchestratorPrompt` in the DB) are not migrated or rewritten. Lanes on the built-in default pick up the new template automatically.
- AC8: `bun run test`, typecheck and build are clean.

## Decisions (defaults, no blockers)
- D1 Numbered steps: ordered steps stay as `N. ` lines, either as rules in their own right (the Rules view already treats them that way, and `rulesToPrompt` keeps them unprefixed) or indented under a `- Loop:` rule. A `- 1. …` line does not round-trip: `rulesToPrompt` strips the `- `. Prompts refer to steps by number ("steps 1-5", "Release step 5"), so the numbers stay.
- D2 Section headings (`Loop:`, `Lane instructions`, `MR Prep:`, …) become `- Heading:` rules. Their steps follow as numbered rules or indented continuations, whichever keeps the step references accurate.
- D3 Multi-line expansions (`{{tickets}}`, `{{lanes}}`) are only filled at launch. In the template they sit as indented continuation lines under their rule. The filled launch prompt does not need to round-trip because it is never shown in the Rules view.
- D4 Ticket-agent sections that the app appends at launch (ticket metadata, move rules, next-lane rules, version, full-auto, output) are not lane prompts and are out of scope.

## Out of scope
- Changing `promptRules` / `rulesToPrompt` parsing rules.
- Migrating prompts already saved in users' tracker databases.
- Rewording prompt content beyond the format (and the In-Development numbering fix).

## Effort
Small–medium: one template function plus its test expectations, about 10 markdown files, and 2 round-trip tests.

## Open questions
None.
