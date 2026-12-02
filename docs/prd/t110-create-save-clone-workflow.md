## Work location
- Branch: `t110-create-new-workflow`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t110`
- PRD: `docs/prd/t110-create-save-clone-workflow.md`

## Context
- Workflows already exist (#133, #144). Table `workflows (id, project_path, name, position, lanes_json)` plus `projects.active_workflow_id`. The active workflow's lanes are the live `swim_lanes` rows. Inactive ones are full lane-row snapshots in `lanes_json`.
- Repo fns in `electron/storage/stateRepository.ts`: `activateWorkflow` (:480), `createWorkflow` (:507), `ensureActiveWorkflow`, `snapshotLanesInto`, `laneRowsJson`. IPC: `workflow:activate`, `workflow:create` (`electron/ipcHandlers.ts:383-392`), preload `activateWorkflow` / `createWorkflow` (`electron/preload.cts:61-63`).
- Today "Create new Workflow" copies the current lanes under the same ids and makes the copy active. So today's Create is really a Clone.
- UI: `src/components/WorkflowsModal.vue` (list + dashed `.create-tile` + inline name form + `SwimlaneStoreSection`), `src/components/WorkflowPicker.vue` (titlebar popover, also has Create new Workflow), `src/components/board/DisplaySettings.vue` (Settings → Display, 3.5).
- A lane row already carries name, position, agent + orchestrator prompts, `next_lane_id`, auto run, full auto, closes ticket, poll and PR flags. So a workflow snapshot already covers prompts, names, Next Lane links and lane metadata.
- Tickets are board data, not workflow data. `tickets.lane_id` is never rewritten on swap. A ticket whose lane the active workflow lacks shows under No status.
- Helpers: `boardWorkflows`, `activeWorkflow`, `workflowNameProblem` in `src/shared/projectTypes.ts`.

## Goal
The Workflows modal offers three clear actions: Create (empty workflow), Save to Store (commit the active workflow's lane edits), Clone (copy the active workflow under a new name). The user can switch workflow from Settings → Display, move a ticket to another workflow from the ticket modal, and sees how many of the project's tickets sit in each workflow.

## Requirements
- R1 Buttons: replace the single `.create-tile` in `WorkflowsModal.vue` with a row of three large rectangular buttons, side by side, equal width: **Create**, **Save to Store**, **Clone**. Same visual family as the current tile (solid border, large hit area). Disabled with the existing agents-running tooltip while an agent or orchestrator runs.
- R2 Create: asks for a name (inline input, required, unique via `workflowNameProblem`). Makes a new workflow with zero lanes and activates it (same unsaved-changes guard as R4). New repo fn `createEmptyWorkflow` + IPC `workflow:createEmpty`.
- R3 Save to Store: writes the live `swim_lanes` rows into the active workflow's `lanes_json` (`snapshotLanesInto`). No name prompt. Notice "Saved workflow <name>." Enabled only when the active workflow has unsaved changes. New repo fn `saveActiveWorkflow` + IPC `workflow:save`.
- R4 Working copy vs store: live `swim_lanes` are the active workflow's working copy. Lane edits (create, rename, prompts, Next Lane, flags, reorder, delete) write live as today and survive restart, but reach the workflow's stored `lanes_json` only via Save to Store.
  - Swaps (`activateWorkflow`) stop auto-snapshotting the live lanes. Switching away with unsaved changes asks: **Save and switch** / **Discard and switch** / **Cancel**.
  - Unsaved = live lane rows differ from the active workflow's `lanes_json`. Show a small "unsaved" dot next to the active workflow name (modal list, titlebar picker, filter-bar label).
- R5 Clone: today's `createWorkflow` behavior. Asks for a name, copies the active workflow's live lanes (unsaved edits included) under the same ids, stores them as the clone's `lanes_json`, activates the clone. The source workflow's stored `lanes_json` is untouched. Rename `workflow:create` → `workflow:clone` (update preload + store).
- R6 Snapshot contents: a workflow is its lane rows: names, positions, prompts (inline + file paths), `next_lane_id`, and all lane flags. Create, Save and Clone never copy or modify tickets.
- R7 Ticket ↔ workflow link: a ticket belongs to its project + `lane_id` (lane id, never lane name), as stored today. A ticket shows in every workflow that contains its lane id. Example: three workflows sharing `idea` all show every `idea` ticket.
  - Board read change: a ticket whose lane id exists only in other (inactive) workflows is hidden from the active board, not shown in No status. Only tickets whose lane id is in no workflow at all (orphans) still show in No status. "X of Y" counts and the No status count follow the active workflow.
- R8 Ticket modal **Workflow** dropdown: lists the board's workflows. Value = the active workflow if it contains the ticket's lane, else the first workflow (by position) that does, else "None".
  - Workflows that already contain the ticket's lane are shown but disabled ("Already in this workflow").
  - Picking another workflow opens a confirm: "Move #N to <workflow>?" with a **Lane** select of the target's lanes (default: its first lane). Confirm updates `tickets.lane_id` through the normal ticket-move path (so move rules, closes-ticket triggers and checklist/auto-move logic apply). Cancel reverts the dropdown.
  - Target workflow with no lanes: option disabled ("Has no lanes").
  - Disabled while an agent runs on that ticket.
- R9 Display dropdown: add a **Workflow** `<select>` at the top of Settings → Display (`DisplaySettings.vue`). Options = `boardWorkflows(board)`, value = active id. Changing it runs the same switch path as the modal (R4 guard included). Disabled with the agents-running tooltip. Per project (board data).
- R10 Ticket counts: in the Workflows modal list, each workflow whose lanes hold ≥1 of the current project's tickets shows the count next to its name (e.g. `Development Workflow  12`). Count = tickets with `lane_id` in that workflow's lane ids (live lanes for the active one, `lanes_json` ids for the rest). Exclude the unassigned lane. No number when 0. A ticket in a shared lane counts in each workflow.
- R11 Titlebar `WorkflowPicker.vue`: rename its "Create new Workflow" entry to "Clone workflow" and keep it.

## Implementation notes
- The renderer needs each workflow's lane ids for R7, R8, R10. If `boardWorkflows` only has id/name, add `laneIds: string[]` to the workflow shape in `readBoards` (parse `lanes_json` server side), not the full rows. Also add a `dirty: boolean` for R4 (compare live rows vs stored JSON in the repo, normalized: same column set, sorted by position then id).
- Create (R2) inserts a workflow row with `lanes_json = '[]'` then runs the swap. Empty target → board shows "No swim lanes yet." with Create swim lane (3.4). Intended.
- R4 changes `activateWorkflow`: drop the `snapshotLanesInto(activeId)` step; add an explicit `saveFirst` flag the renderer passes after the confirm. `ensureActiveWorkflow`'s first-run snapshot stays (that is the initial save).
- R7 touches ticket placement in `readBoards` / board filters (`useBoardFilters.ts`): the No status bucket must exclude tickets whose lane is in another workflow. Check orchestrator polling and Auto Run: they read live lanes, so hidden tickets are naturally skipped; confirm they don't treat hidden tickets as No status work.
- Lane prompt files in `SwimlaneAgentPrompt/<lane>/` are shared by lane id across workflows and are written on edit, not on Save. Note it in feature-map; a stored workflow pointing at a prompt file can see later file edits.
- Update `feature-map.md` §3.1, §3.3, §3.5 and the ticket modal section; README storage table if the workflow shape changes.
- Tests in `electron/storage/stateRepository.test.ts`: (a) createEmpty → 0 lanes, tickets' `lane_id` unchanged, swap back restores lanes; (b) edit lane, swap with discard → stored `lanes_json` unchanged; with save → updated; (c) clone round trip; (d) move ticket across workflows changes only `lane_id`. Unit tests for the ticket-count + ticket-workflow helpers and the hidden-vs-No-status rule.

## Acceptance criteria
- [ ] Workflows modal shows three large side-by-side buttons: Create, Save to Store, Clone.
- [ ] Create asks for a unique name, makes an empty workflow active; swapping back restores the previous lanes.
- [ ] Lane edits persist on the active workflow across restart but are not in its stored copy until Save to Store; an unsaved marker shows.
- [ ] Switching workflows with unsaved changes asks Save / Discard / Cancel, and each choice behaves as labeled.
- [ ] Clone asks for a unique name, copies the active lanes (names, prompts, Next Lane, flags), makes the copy active.
- [ ] Tickets in a lane id shared by several workflows show in each of them; tickets in a lane only another workflow has are hidden, not in No status.
- [ ] Ticket modal Workflow dropdown moves a ticket to another workflow's chosen lane after confirmation; Cancel changes nothing.
- [ ] Settings → Display has a Workflow dropdown that switches the active workflow; disabled with tooltip while agents run.
- [ ] Workflows modal shows a ticket count next to each workflow holding ≥1 of this project's tickets.
- [ ] `bun run test` and `bun run build` pass.

## Out of scope
- Renaming, deleting, reordering workflows.
- Sharing workflows across projects (Swimlane Store covers single lanes).
- Per-user active workflow.
- Bulk-moving tickets between workflows.

## Decisions
- Tickets link to project + lane id, never lane name (user, 2026-12-01). Shared lane ids = shared tickets across workflows.
- Tickets can move between workflows via a ticket-modal dropdown with confirmation (user, 2026-12-01). Target lane is picked in the confirm, default first lane.
- Lane edits persist on the active workflow, but reach the stored workflow only on "Save to Store" (user, 2026-12-01). Read as: workflows table = the store; live lanes = working copy; swap asks before discarding. Not the global Swimlane Store.
- Titlebar picker stays; Display dropdown is an extra entry point.
