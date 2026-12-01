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
The Workflows modal offers three clear actions: Create (empty workflow), Save (persist the current lanes into the active workflow now), Clone (copy the active workflow under a new name). The user can switch workflow from Settings → Display, and sees how many of the project's tickets sit in each workflow.

## Requirements
- R1 Buttons: replace the single `.create-tile` in `WorkflowsModal.vue` with a row of three large rectangular buttons, side by side, equal width: **Create**, **Save**, **Clone**. Same visual family as the current tile (solid border, large hit area). Disabled with the existing agents-running tooltip while an agent or orchestrator runs.
- R2 Create: asks for a name (inline input, required, unique via `workflowNameProblem`). Makes a new workflow with zero lanes and activates it (snapshot the current live lanes into the old active workflow first, same as a swap). Every ticket then shows under No status until the user adds lanes or swaps back. New repo fn `createEmptyWorkflow` + IPC `workflow:createEmpty`.
- R3 Save: writes the live `swim_lanes` rows into the active workflow's `lanes_json` right now (`snapshotLanesInto`). No name prompt. Shows a notice "Saved workflow <name>." New repo fn `saveActiveWorkflow` + IPC `workflow:save`.
- R4 Clone: today's `createWorkflow` behavior. Asks for a name, copies the active workflow's lanes under the same ids, activates the copy. Rename the existing tile's action to Clone; keep the `workflow:create` channel or rename it to `workflow:clone` (implementer's call, update preload + store).
- R5 Snapshot contents: a workflow is its lane rows: names, positions, prompts (inline + file paths), `next_lane_id`, and all lane flags. Tickets are not copied or moved by Create, Save or Clone (see Open question 1).
- R6 Display dropdown: add a **Workflow** `<select>` at the top of Settings → Display (`DisplaySettings.vue`). Options = `boardWorkflows(board)`, value = active id. Changing it calls `store.activateWorkflow`. Disabled with the agents-running tooltip like the modal list. Per project (it is board data).
- R7 Ticket counts: in the Workflows modal list, each workflow whose lanes hold ≥1 of the current project's tickets shows the count next to its name (e.g. `Development Workflow  12`). Count = tickets with `lane_id` in that workflow's lane ids (live lanes for the active one, `lanes_json` ids for the rest). Exclude the unassigned lane. No number when the count is 0.
- R8 Titlebar `WorkflowPicker.vue`: rename its "Create new Workflow" entry to match (Clone), or drop it in favor of the modal. Default: rename to "Clone workflow" and keep it.

## Implementation notes
- The renderer needs each inactive workflow's lane ids for R7. Check what `boardWorkflows` exposes. If it only has id/name, add `laneIds: string[]` to the workflow shape in `readBoards` (parse `lanes_json` server side), not the full rows.
- Create (R2) inserts a workflow row with `lanes_json = '[]'`. `activateWorkflow` with an empty target deletes all live lanes, so the existing swap path works; reuse it: insert the empty row, then call the swap logic in the same transaction.
- Swapping to an empty workflow leaves no lanes, so Board shows "No swim lanes yet." with Create swim lane (3.4). That is the intended Create result.
- Lane prompt files in `SwimlaneAgentPrompt/<lane>/` are shared by lane id across workflows. Save/Clone don't copy files. Note it in feature-map.
- Update `feature-map.md` §3.1 (Workflow picker) and §3.3 (Workflows modal), and §3.5 Display for the new select.
- Tests in `electron/storage/stateRepository.test.ts`: (a) createEmpty → board has 0 lanes, tickets' `lane_id` unchanged, swap back restores lanes; (b) save → `lanes_json` equals current live rows; (c) clone still matches the existing create round-trip test. One unit test for the ticket-count helper.

## Acceptance criteria
- [ ] Workflows modal shows three large side-by-side buttons: Create, Save, Clone.
- [ ] Create asks for a unique name, makes an empty workflow active; board shows no lanes; swapping back restores the previous lanes exactly.
- [ ] Save persists current lanes into the active workflow and shows a notice.
- [ ] Clone asks for a unique name, copies the active workflow's lanes (names, prompts, Next Lane, flags), makes the copy active.
- [ ] Settings → Display has a Workflow dropdown that switches the board's active workflow; disabled with tooltip while agents run.
- [ ] Workflows modal shows a ticket count next to each workflow that holds ≥1 of this project's tickets.
- [ ] No ticket's `lane_id` changes from any of these actions.
- [ ] `bun run test` and `bun run build` pass.

## Out of scope
- Renaming, deleting, reordering workflows.
- Sharing workflows across projects (Swimlane Store covers single lanes).
- Per-user active workflow.

## Decisions (defaults taken, see open questions)
- Tickets stay board data. "Workflow includes tickets" is read as: a workflow's ticket count is the tickets sitting in its lanes. No per-workflow ticket ownership.
- Save is an explicit checkpoint of the live lanes. Lane edits still write live and are still snapshotted on swap (no draft/discard mode).
- Titlebar picker stays; Display dropdown is an extra entry point.

## Open questions
1. Tickets in a workflow: should tickets belong to one workflow (hidden when you swap away, cloned with Clone), or stay shared board data counted by lane (default above)?
2. Save: is an explicit checkpoint enough, or should lane edits become a draft that Save commits and closing without saving discards?
