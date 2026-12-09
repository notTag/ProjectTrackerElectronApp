# PRD — #223 BUG: Graph view's orchestrator agent rules are not being picked up

Branch: `t223-bug-graph-view` · Worktree: `.worktrees/t223` · Labels: bug · Status: Idea → PRD · Design: not needed (no new UI)

## Problem

Graph view → click a lane → **Orchestrator prompt** rules → add or edit a rule. The next Auto Run's orchestrator does not follow the rule. Lane Settings' Orchestrator prompt does not show it either.

## Root cause (static trace, main @ a0ec581)

Since #168 (`842e87c`) the orchestrator prompt is stored in `currentAgentOrchestratorPrompt` / `defaultAgentOrchestratorPrompt`. The legacy field `orchestratorPrompt` (the old "Lane instructions") is still kept. Graph view was never moved over to the new fields:

| Hop | File | What it does |
|---|---|---|
| Graph editor | `src/components/TicketGraph.vue:15,266-274,347` | Shows and saves `lane.orchestratorPrompt`, the legacy field |
| Lane Settings editor | `src/components/board/LaneSettingsModal.vue:137-164` | Shows `current \|\| default \|\| template`. Saves `currentAgentOrchestratorPrompt` **and sets `orchestratorPrompt: ''`** |
| Launch | `src/shared/orchestrator.ts:444-458 orchestratorPrompt()` | When `current` or `default` is set, it fills that saved prompt and **never reads `lane.orchestratorPrompt`** |
| Template only | `src/shared/orchestrator.ts:236-240,342 laneInstructionsSection` | `lane.orchestratorPrompt` is appended only when no prompt has been saved |

This causes three failures:

1. **Ignored.** On any lane with a saved current or default orchestrator prompt (any lane edited in Lane Settings, or with a saved default), graph rules never reach the orchestrator.
2. **Wiped.** The next save in Lane Settings blanks `orchestratorPrompt`, so the graph rules disappear.
3. **Out of step.** The graph shows a different text from Lane Settings: the legacy field instead of the effective prompt.

The Agent prompt section is not affected. Both editors use `agentPrompt`.

## Requirements

- R1 Graph view's Orchestrator prompt section shows the same effective prompt as Lane Settings: `currentAgentOrchestratorPrompt || defaultAgentOrchestratorPrompt || orchestratorPromptTemplate(lane, context)`.
- R2 Saving a rule in the graph writes the same patch as Lane Settings, `currentAgentOrchestratorPrompt` (blank when it matches the default). Move `orchestratorPromptPatch` out of `LaneSettingsModal.vue` into a shared helper (`src/shared/orchestrator.ts`) that both editors call. Do not patch only one caller.
- R3 The next orchestrator launch, terminal or headless, includes the rule. This follows from R2 through `orchestratorPrompt()`.
- R4 Graph view shows the same hints as Lane Settings: "Editing here rewrites the prompt as a bullet list" (`rulesEditRewritesPrompt`) and the missing `{{tickets}}` / `{{ticket_numbers}}` warning.
- R5 Existing graph rules are not lost. A one-time migration in `stateRepository` runs on every lane where `trim(orchestrator_prompt) <> ''` and a current or default prompt is saved. It appends the legacy text as a `Lane instructions` block to `current_agent_orchestrator_prompt`, or seeds that column from the default when it is blank, and then clears `orchestrator_prompt`. It follows the #168 migration pattern at `stateRepository.ts:353`. Lanes with no saved prompt keep working through `laneInstructionsSection` and need no migration.
- R6 After the fix, nothing in the UI writes `orchestratorPrompt`. Its only reader is the template fallback.

## Acceptance criteria

- AC1 Lane with a saved current orchestrator prompt: add a rule in the graph. The rule appears in Lane Settings (Text and Rules views), and the next Auto Run's orchestrator prompt contains it. Verify on an isolated DB copy: the built prompt text, or the orchestrator tab's command.
- AC2 Lane with no saved prompt: the graph shows the default template as rules. Editing a rule saves `currentAgentOrchestratorPrompt`, and the launch uses it.
- AC3 Graph and Lane Settings always show the same orchestrator text for a lane. An edit in either one appears in the other without a reload.
- AC4 A graph rule edit that leaves the text equal to the default saves `currentAgentOrchestratorPrompt: ''`. This matches Lane Settings.
- AC5 Migration: a DB lane with `orchestrator_prompt = '- rule X'` plus a saved current prompt starts up with `rule X` in the current prompt and `orchestrator_prompt = ''`. A second startup is a no-op.
- AC6 Regression tests:
  - shared patch helper (`orchestratorPromptPatch`)
  - `TicketGraph` emits `currentAgentOrchestratorPrompt`, not `orchestratorPrompt`
  - `orchestratorPrompt()` output contains a graph-saved rule when a default is saved
  - migration in `stateRepository` tests
- AC7 `bun run test`, typecheck and build are clean.

## Decisions (defaults, no blockers)

- D1 The effective prompt is the single source of truth, and the graph edits it (R1/R2). Rejected alternative: keep the graph on the legacy field and append `laneInstructionsSection` in the saved-prompt path too. That keeps two places to edit orchestrator rules, and Lane Settings still wipes the field.
- D2 The template is built with `orchestratorPromptContext(board, projectPath, terminal, databasePath)` (`boardContext.ts:93`) for the lane's Auto Run terminal, the same way Lane Settings builds it (`orchestratorContextFor(autoRunTerminal(lane))`). Expose it from the board context so `TicketGraph` does not rebuild it.
- D3 The `orchestrator_prompt` column and the `laneInstructionsSection` fallback stay. Removing them is out of scope.

## Out of scope

- Agent prompt section (works today)
- Writing the orchestrator `.md` lane file from the graph
- Lane Settings UI changes beyond moving the patch helper out

## Refs

- #79 `docs/prd/t79-graph-lane-prompt-rules.md` (graph rules editor)
- #168 `842e87c` (current/default orchestrator prompt)
- #194 `a31ab81` (Text/Rules toggle)
- #170 (rule reorder)

## Open questions

None.
