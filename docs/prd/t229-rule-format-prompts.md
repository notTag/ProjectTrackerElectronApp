# PRD — #229 Rule-format orchestrator and default agent prompts

Branch: `t229-update-all-orchestrator` · Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t229`

## What we're building
A format-only rewrite of every default lane prompt so it is already in the shape the Swimlane settings **Rules** view produces. After it ships, switching a default prompt Text → Rules → Text changes nothing. Covered:
- The built-in orchestrator template: `renderOrchestratorPrompt` (`src/shared/orchestrator.ts:293`), `orchestratorPollStep` (`:348`), `LANE_INSTRUCTIONS_PRECEDENCE` / `laneInstructionsSection` (`:233-240`).
- The repo prompt files under `SwimlaneAgentPrompt/*/AgentPrompt.md` and `AgentOrchestratorPrompt.md`.
- Two guard tests, so prompts don't slip out of rule format again.

## Who it's for
- Board owners who tune lane prompts in Swimlane settings. They open the Rules view to add or reorder one instruction.
- The lane and orchestrator agents that read these prompts. They need the same instructions and step numbers, whatever the format.

## Problem it solves
The Rules view splits a prompt with `promptRules` and joins it back with `rulesToPrompt` (`src/shared/moveRules.ts:17`, `:30`). Prompts that are paragraphs, headings or blank-line separated don't survive that round trip. The first edit in the Rules view drops the blank lines, adds `- ` to headings and paragraphs, and can merge steps. The modal warns about this ("Editing here rewrites the prompt as a bullet list.", `LaneSettingsModal.vue:357`, `:436`), and the warning shows on the app's own default prompt for every lane. So the built-in defaults are the worst case for the editor the app ships.

## How it should work

### Target format (reference: `Idea/AgentPrompt.md`, `PRD/AgentPrompt.md`)
- Each logical rule starts at column 0 with `- `, or with `N. ` for an ordered step.
- A line that belongs to a rule (SQL, `{{tickets}}` / `{{lanes}}` token lines, the per-ticket output line, sub-steps) is an indented continuation line under that rule.
- No blank lines.
- Headings (`Loop:`, `Lane instructions`, `MR Prep:`, …) become `- Heading:` rules. Their steps follow as `N. ` rules or as indented continuations.
- Never write `- 1. …`, because `rulesToPrompt` strips the `- ` and the prompt no longer round-trips.

### Orchestrator template
- Rewrite the paragraph/section array in `renderOrchestratorPrompt` so its join gives the format above. Join with `\n`, not `\n\n`. Every section starts with `- ` or `N. `.
- `orchestratorPollStep` (poll on and poll off) stays as step `1.` with indented continuation lines.
- `laneInstructionsSection` emits `- Lane instructions:`, the precedence sentence as an indented continuation, then the user's lane text. User text is appended as-is. It is the user's own and is not reformatted.
- Tokens and their meaning do not change. `orchestratorPromptMissingTokens` must still find every required token.
- Filled launch prompts (`orchestratorPrompt()`) keep every section. They don't need to round-trip, since they never appear in the Rules view.

### Repo prompt files
- `Idea/`, `PRD/`, `In-Development/`, `Merge-Request/`, `In-Dev-Env/` `AgentOrchestratorPrompt.md`: reformat. Same text, same tokens.
- `In-Development/AgentPrompt.md`: split the merged "…this task. 2. Use the /worktree skill…" line into steps 1 and 2. Renumber the duplicate step 2. Make the trailing `- ` rule consistent.
- `Merge-Request/AgentPrompt.md`: section headings become `- Heading:` rules. Remove blank lines. Keep the numbered steps that other prompts refer to ("Release step 5" etc.) at their current numbers.
- `Design/`, `Github-Value-Determination/`, `Done/` `AgentPrompt.md`: turn paragraphs into `- ` rules and remove the stray trailing `.`.
- `In-Dev-Env/AgentPrompt.md`: already fine.
- Empty files stay empty.

### Tests
- `src/shared/orchestrator.test.ts`: `rulesEditRewritesPrompt(orchestratorPromptTemplate(lane, ctx)) === false` for the matrix {local, remote} × {poll on, poll off} × {with, without `lane.orchestratorPrompt`}. Update the existing expected strings to the new format.
- New test: glob `SwimlaneAgentPrompt/*/*.md` and assert every non-empty file has `rulesEditRewritesPrompt(content) === false`. New prompt files are covered automatically.

## Acceptance criteria
- AC1: Every logical rule in the built-in orchestrator template starts at column 0 with `- ` (or `N. `). Continuation lines are indented. No blank lines.
- AC2: The AC2 matrix above returns `false` and is unit tested.
- AC3: Every non-empty `SwimlaneAgentPrompt/*/*.md` round-trips, and the glob test enforces it.
- AC4: The meaning is unchanged: same instructions, tokens and step references. Only the In-Development numbering defects are fixed.
- AC5: Text ↔ Rules on any default prompt shows no rewrite hint. Saving from the Rules view leaves the text byte-identical. Verify in the app on an isolated DB copy.
- AC6: `orchestratorPrompt()` output keeps every section. Required tokens are still found. The existing orchestrator/agents tests pass after the expected-string updates.
- AC7: No DB migration. Saved custom prompts (`currentAgentOrchestratorPrompt` / `defaultAgentOrchestratorPrompt`) are left as they are. Lanes on the built-in default pick up the new template automatically.
- AC8: `bun run test`, typecheck and build are clean.

## Decisions
- PRD needed: yes, though it's a light one. It touches a shared template whose output every orchestrator launch uses, about 10 files, and adds new test guards.
- Design lane: not needed. No UI changes. The Rules view and its hint already exist; this ticket only stops the defaults from triggering the hint. Goes to In Development.
- D1: Ordered steps stay `N. ` (never `- N. `), because prompts refer to steps by number.
- D2: Headings → `- Heading:` rules.
- D3: Multi-line token expansions sit as indented continuations in the template. The filled prompt is exempt from round-tripping.
- D4: Ticket-agent sections the app appends at launch (metadata, move rules, next-lane rules, version, full-auto, output) are out of scope.

## Out of scope
- Changing the `promptRules` / `rulesToPrompt` parsing.
- Migrating prompts saved in users' databases.
- Rewording any content beyond the format and the In-Development numbering fix.

## Risks
- Agent behaviour drift from the new whitespace or bullets. Mitigation: the text stays word-for-word apart from the leading `- `. Diff the filled launch prompt before and after to confirm only the format changed.
- A step reference breaks if a number shifts. Mitigation: AC4 review of every "step N" reference in Merge-Request and the orchestrator Loop.

## Open questions
None.

## As built (after merging the versioned app default)
- `renderOrchestratorPrompt` / `orchestratorPromptTemplate` no longer exist: the app default is a frozen literal in `src/shared/orchestratorDefaultPrompts.ts`. The rule-format template is `V2`; an untouched V1 app default upgrades to it on start.
- AC2 is now one check on the literal (placement and poll only fill tokens at launch): `rulesEditRewritesPrompt(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)` and the same after `withLaneInstructionsInlined`, in `src/shared/orchestrator.test.ts`.
- Lane instructions fill as a `- Lane instructions:` rule. `legacyLaneTemplate` keeps the V1 paragraph heading so old saved per-lane defaults are still recognised.
- `agentShellCommand` prefixes `Instructions:` to any prompt starting with `-`, so the V2 orchestrator launch is not parsed as a CLI option.
