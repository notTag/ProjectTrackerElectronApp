# PRD — Ticket #217: Delete a workflow

## Problem
The Workflows modal (`src/components/WorkflowsModal.vue`) can create, clone, save, switch, publish and get-update board workflows, but it can't delete them. Unused workflows build up in the modal list and in the Workflow Picker.

## Goal
Every workflow except the shipped default gets a Delete action. Deleting never leaves a ticket permanently hidden, and it never breaks the board's active workflow.

## Design needed?
No. The change adds one row button that follows the existing inline confirm pattern (Get update: `useRowConfirm` + ✓ button, `secondary danger workflow-row-button`). There is no new layout or visual language.

## Current behaviour (verified in code @ 5612f3b)
- `workflows` rows per `project_path`, ordered by `position`. The active one is `projects.active_workflow_id`, and its lanes are the live `swim_lanes` rows. The others keep `lanes_json`.
- `DEFAULT_WORKFLOW_ID = 'default'` and `DEFAULT_WORKFLOW_NAME = 'Development Workflow'` (`src/shared/board.ts:72-74`). A board that never swapped or created a workflow has no rows. `boardWorkflows()` shows it as a single virtual default, and `ensureActiveWorkflow` (`stateRepository.ts:668`) stores it the first time a workflow is created, cloned, swapped or saved. So whenever a non-default row exists, the `default` row exists too, unless an outside writer removed it.
- `activateWorkflow` (`stateRepository.ts:562`) calls `replaceLiveLanes` (`:644`). That replaces `swim_lanes`, clears `closed_at` on tickets in non-closing lanes, and sets `active_workflow_id`. It never moves tickets.
- `workflowTicketCount(board, workflow)` (`board.ts:138`) counts tickets whose `laneId` is in that workflow's lanes (live lanes for the active one).
- `deleteWorkflowStoreEntry` (`stateRepository.ts:859`) deletes the store entry and nulls `workflows.store_entry_id` / `synced_at` / `synced_fingerprint`. The link goes from board → store (`workflows.store_entry_id`), so deleting a board row leaves the entry alone.
- Running-agent guard: `assertNoAgentsRunning(projectPath, action: WorkflowAction)` (`ipcHandlers.ts:264`). Renderer tooltips use `workflowBlockedTitle(action, runningItems)`. `WorkflowAction` is a union in `board.ts:76`.
- Renderer write path: `store.writeWorkflow(projectPath, send)` (`stores/projects.ts:526`) flushes the board, then applies the returned state.
- Bridge chain for every workflow call: `electron/preload.cts` → `src/shared/bridgeApi.ts` (type) → `src/services/webBridge.ts` (remote/web) → `src/services/projectTrackerApi.ts` → `src/stores/projects.ts`.
- Modal render tests already exist in `src/components/WorkflowStoreSection.test.ts` (`renderWith(WorkflowsModal, { workflows })`).

## Decisions
1. **Deleting the active workflow auto-switches to the default** rather than being blocked. This happens inside the delete transaction, so there is no separate `switchWorkflow` call and no Save/Discard prompt. The active workflow's unsaved lane edits are discarded with it.
2. **Orphaned tickets go to No Status (`unassigned`)** rather than blocking the delete. "Orphaned" means the ticket's `lane_id` is in the deleted workflow's lanes and in no remaining workflow (the default's lanes after the switch, plus every other row's `lanes_json`). Tickets in lanes another workflow still has stay where they are and stay hidden or shown as they are today.
3. **`closed_at` is left to the `tickets_closed_at_on_move` trigger.** A move into a non-closing No Status clears it; app code never writes the column.
4. **The confirm shows the ticket count from `workflowTicketCount`**, which counts all tickets in that workflow's lanes, including ones that are not orphaned. The ticket asks for this number. It reads as "how much sits in this workflow", and only the orphaned subset moves.
5. **Lane prompt files on disk (`SwimlaneAgentPrompt/<lane>/…`) are left alone.** Other workflows or store entries may share them.

## Requirements

### R1 — Repository: `deleteWorkflow(projectPath, workflowId): ProjectTrackerState`
In `electron/storage/stateRepository.ts`, all in one `this.transaction`:
1. `workflowId === DEFAULT_WORKFLOW_ID` → throw `The default workflow can't be deleted.`
2. `activeId = ensureActiveWorkflow(projectPath)`.
3. Load the target row (`lanes_json`). If it is missing → throw `Workflow <id> does not exist.`
4. `deletedLaneIds`: if the target is active, use the live `swim_lanes` ids, otherwise the ids parsed from `lanes_json`.
5. If the target is active: load the `default` row (missing → throw `The default workflow is missing; it can't take over this board.`) and call `replaceLiveLanes(projectPath, DEFAULT_WORKFLOW_ID, default.lanes_json)`.
6. `DELETE FROM workflows WHERE project_path = ? AND id = ?`.
7. `remainingLaneIds` = live `swim_lanes` ids ∪ ids in the remaining rows' `lanes_json`.
8. `orphanLaneIds = deletedLaneIds − remainingLaneIds − {UNASSIGNED_LANE_ID}`. For those lanes: `UPDATE tickets SET lane_id = 'unassigned', updated_at = <now> WHERE project_path = ? AND lane_id IN (…)`.
9. Return `this.getState()`.
- Leaves `workflow_store` untouched.
- Reuse `parseLaneRows` for `lanes_json`. Don't add a new parser.
- Any other ticket columns that point at a deleted lane (`move_to_lane_id`, `ready_lane_id`, `lane_position_lane_id`, `move_rules_passed_lane_id`) are left as they are. The existing lane-delete path (`deleteLaneRow`) sets the precedent: check how it treats them and do the same, nothing more.

### R2 — IPC `workflow:delete`
In `electron/ipcHandlers.ts`, next to `workflow:clone`:
- Payload `{ projectPath, workflowId }`. Wrong types → `Invalid workflow delete payload.`
- `normalized = assertScannedProjectPath(...)` (or `normalizePath`, whichever matches its siblings), then `await assertNoAgentsRunning(normalized, 'Deleting a workflow')`.
- Return `toPlainJson(repository.deleteWorkflow(normalized, workflowId))`.
- Add `'Deleting a workflow'` to `WorkflowAction` in `src/shared/board.ts`.

### R3 — Bridge wiring
- `electron/preload.cts`: `deleteWorkflow: (projectPath, workflowId) => invokePlain('workflow:delete', { projectPath, workflowId })`
- `src/shared/bridgeApi.ts`: `deleteWorkflow(projectPath: string, workflowId: string): Promise<ProjectTrackerState>`
- `src/services/webBridge.ts`: `deleteWorkflow: (projectPath, workflowId) => invoke('workflow:delete', { projectPath, workflowId })`
- `src/services/projectTrackerApi.ts`: `deleteWorkflow` → `bridge().deleteWorkflow(...)`, the same shape as `getWorkflowUpdate`.
- `src/stores/projects.ts`: `deleteWorkflow(projectPath, workflowId)` → `this.writeWorkflow(projectPath, () => projectTrackerApi.deleteWorkflow(projectPath, workflowId))`

### R4 — Modal UI (`WorkflowsModal.vue`)
- Each row whose `workflow.id !== DEFAULT_WORKFLOW_ID` gets a `Delete` button (`secondary danger workflow-row-button`) after Publish.
- The default row renders no Delete button. The virtual-default board (no rows) shows only the default, so it has no Delete either.
- Two-step confirm through `useRowConfirm`, using action key `'delete'` on the same composable instance as Get update, so only one row's confirm is open at a time. Rename the destructured helpers to neutral names (`startRowConfirm`, `cancelRowConfirm`) now that two actions share them.
  - First click → `startRowConfirm(workflow.id, 'delete')`, then focus the ✓ button.
  - ✓ button: `aria-label="Confirm delete <name>"`, title = `deleteConfirmTitle(workflow)`, blur/Escape cancels.
  - `deleteConfirmTitle`: `Delete <name>? <N> ticket(s) sit in its lanes; any in lanes no other workflow has move to No status.` When N = 0: `Delete <name>? No tickets sit in its lanes.` When the row is active, add: ` The board switches to Development Workflow first.` Get N from the existing `ticketCountOf`.
- Not-yet-confirming Delete button: `aria-label="Delete <name>"`, title `Delete this workflow` (or the confirm text above, so a user can read the consequence on hover before clicking).
- `agentsRunning` → both buttons disabled, title `workflowBlockedTitle('Deleting a workflow', runningItems)`. The ✓ handler also re-checks `agentsRunning` and returns early (same as `getUpdate`).
- Confirm → `cancelRowConfirm()`, then `await store.deleteWorkflow(props.projectPath, workflow.id)`. The modal stays open and the list refreshes from the returned state.

### R5 — Workflow Store unaffected
After a board workflow is deleted, its linked `workflow_store` entry is still listed in the Workflow Store section, and "add" works for it again (no "already linked" block, because the linking row is gone).

## Out of scope
- Deleting Workflow Store entries (already exists)
- Undo or trash for deleted workflows
- Picking a different fallback workflow, or a target lane for orphaned tickets
- Deleting or renaming the default workflow or its lanes
- Cleaning up lane prompt files on disk

## Testing
- `electron/storage/stateRepository.test.ts`, new `describe('deleteWorkflow')`:
  - `default` id → throws, and the row still exists
  - unknown id → throws
  - inactive workflow: the row is gone, the active workflow and `swim_lanes` are unchanged
  - active workflow: `active_workflow_id` becomes `default`, and `swim_lanes` equals the default's `lanes_json`
  - orphaned ticket (lane only in the deleted workflow) → `lane_id = 'unassigned'` and `closed_at` is null. A ticket in a lane the default also has keeps its lane.
  - linked store entry: the `workflow_store` row survives, and `listWorkflowStore()` still returns it
- `electron/ipcHandlers.test.ts`: `workflow:delete` with a running agent → rejects with the `Deleting a workflow` message (if the existing harness can fake running agents cheaply; otherwise skip it)
- `src/components/WorkflowStoreSection.test.ts` (existing `renderWith(WorkflowsModal, …)` harness):
  - the default row has no `Delete Development Workflow` button
  - a non-default row has a `Delete <name>` button
- Manual (run the app on an isolated DB copy before merging): delete an inactive workflow, then delete the active workflow, which falls back to default; confirm orphaned tickets show under No Status, and that the store entry is still listed.

## Branch / worktree
- Branch `t217-add-the-ability`
- Worktree `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t217`
