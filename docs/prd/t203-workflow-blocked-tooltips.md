# PRD — #203 Tooltips over Save, Create, Clone in the Workflows modal

- Branch: `t203-add-a-tooltip`
- Worktree: `~/Code/Projects/ProjectTracker/electron-app/.worktrees/t203`
- Design needed: no. Copy + data change on existing native `title` tooltips. No new UI.

## Problem

- Workflows modal (`src/components/WorkflowsModal.vue`) disables Create / Save / Clone, draft submit, and non-active workflow rows while anything runs on the board
- Every disabled control shows the same static `WORKFLOW_SWITCH_BLOCKED_TITLE` (`src/shared/board.ts:63`):
  "An agent or orchestrator is running on this board. Workflows can be switched once it finishes."
- Problems with that copy:
  - Doesn't say *what* is running → user can't tell which ticket to wait on or stop
  - Says "switched" on Create / Save / Clone
  - "orchestrator" is internal jargon

## Goal

Hovering a disabled workflow control tells the user which action is blocked, what is running, and why.

## Current block logic (unchanged in behavior)

`store.boardAgentsRunning(projectPath)` (`src/stores/projects.ts:397`) returns `true` if any of:
1. Lane launching — `autoRunning` key `${projectPath}\n${laneId}` is truthy (`src/stores/agentRuns.ts:90`)
2. Background ticket agent — `agentRunning[ticket.id]` for a ticket on this board
3. Agent run — `runningAgentRuns(tickets)` non-empty

Callers: `WorkflowsModal.vue`, `WorkflowPicker.vue`, `board/DisplaySettings.vue`, `SwimlaneStoreSection.vue`.

## Requirements

### R1 — Store: `boardRunningItems(projectPath): string[]`
- Same three sources as above, returns human labels, deduped, stable order (lanes first, then tickets by board order)
- Ticket (sources 2 + 3) → `#<number> <title>`; a ticket matched by both sources appears once
- Lane launch → `<lane name> lane (starting)`; lane name from the board's lanes; unknown id → laneId
- `boardAgentsRunning` becomes `this.boardRunningItems(projectPath).length > 0` — one source of truth, callers untouched

### R2 — Shared helper: `workflowBlockedTitle(action, runningItems)`
- Lives in `src/shared/board.ts`, replaces `WORKFLOW_SWITCH_BLOCKED_TITLE` (constant deleted; re-export in `projectTypes` updated)
- `action`: `'Create' | 'Save' | 'Clone' | 'Switching workflows'`
- Copy:
  `<Action> is unavailable while agents are running on this board: #12 Fix login, #15 Add tooltip. Changing workflows now would move lanes out from under them. Try again once they finish.`
- List capped at 5 items, then `, and N more`
- Empty list (defensive; shouldn't happen when blocked) → sentence without the `: …` list

### R3 — WorkflowsModal wiring
- `const runningItems = computed(() => store.boardRunningItems(props.projectPath))`; `agentsRunning` derives from it
- `actionTitle(action)` → `workflowBlockedTitle('Create' | 'Clone', …)` when blocked, else existing `ACTION_TITLES`
- `saveTitle` → `workflowBlockedTitle('Save', …)` when blocked; not blocked + nothing unsaved → `No unsaved changes to save`; else existing `Save the current lanes into <name>`
- `workflowTitle(id)` → active row keeps `Active workflow`; blocked → `workflowBlockedTitle('Switching workflows', …)`
- Draft form submit button (Create/Clone) gets the same `title` as its tile when blocked

### R4 — Other consumers of the constant
- `WorkflowPicker.vue`, `board/DisplaySettings.vue` → `workflowBlockedTitle('Switching workflows', store.boardRunningItems(...))`
- `SwimlaneStoreSection.vue` keeps using `boardAgentsRunning` — text out of scope

## Acceptance criteria

- [ ] Create, Save, Clone tiles, draft Create/Clone submit, and non-active workflow rows: when disabled by running agents, tooltip names the action, lists running items, says why
- [ ] Copy is production wording — no "orchestrator", no dev phrasing
- [ ] 6+ running items → first 5 + `and N more`
- [ ] Enabled controls keep their normal action tooltips
- [ ] Save enabled-state with nothing to save → `No unsaved changes to save`
- [ ] `WORKFLOW_SWITCH_BLOCKED_TITLE` no longer referenced anywhere
- [ ] Unit tests:
  - `workflowBlockedTitle`: 0, 1, 6 items (cap + `and 1 more`)
  - `boardRunningItems`: ticket agent → `#N title`; lane launch → `<lane> lane (starting)`; ticket in both sources listed once; other board's runs excluded
- [ ] `bun run test` + typecheck pass
- [ ] Verified in app on isolated DB copy (run-app-before-merge): start a lane/agent, open Workflows modal, hover each disabled control

## Out of scope

- Custom tooltip component — native `title` stays
- `SwimlaneStoreSection` "lanes can be added" text — separate ticket if wanted
- Changing what blocks workflow actions

## Open questions

None.
