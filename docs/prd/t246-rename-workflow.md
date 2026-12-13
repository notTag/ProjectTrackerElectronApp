# PRD — #246 Rename a workflow from the Workflows modal

Branch `t246-add-the-ability` · worktree `.worktrees/t246`

## What
An inline Rename action on every workflow row in the Workflows modal (`src/components/WorkflowsModal.vue`). It changes `workflows.name` in place. Lanes, tickets, prompts and the store link stay as they are.

## Who
Anyone who manages workflows on a board: someone who made a typo at Create/Clone, or whose workflow's purpose changed.

## Problem
A name is fixed at Create/Clone. Today the only fix is Clone under the new name and Delete the old one. That orphans tickets, drops the store link and loses version history. Nothing supports renaming yet: no UI, store action, IPC channel or repository method.

## Design
Not needed. It's an inline text input that reuses patterns the modal already has: the Create/Clone draft input and the row confirms' `@keydown.escape.stop`. Ticket goes straight to In Development.

## How it works

### UI — `WorkflowsModal.vue`
- R1 Every row gets a **Rename** button next to History. This includes Default and the active workflow.
- R2 Clicking Rename swaps the row's name for a text input. The input is prefilled with the current name, focused and fully selected. Only one row can be in rename mode at a time.
- R3 **Enter** or a Save/✓ button commits. **Escape** or blur cancels and restores the name. Escape uses `@keydown.escape.stop`, so it never closes the modal.
  - Blur must not cancel when focus moves to the row's own ✓ button. Use `mousedown.prevent` on ✓, or check `relatedTarget`.
- R4 Validation calls `workflowNameProblem(name, others)`. Note the file is `src/shared/board.ts:175`, not `projectTypes.ts` as the ticket says. `others` = `boardWorkflows(board)` minus the row being renamed, so the same name or a case-only change ("dev flow" → "Dev Flow") passes. If there's a problem, commit is disabled and the message shows as the ✓ button's `title`, the same way the Create/Clone draft form does it.
- R5 If the trimmed name equals the current name exactly, commit just leaves edit mode. Nothing is written.
- R6 Not gated by `workflowBlockedTitle`: rename is allowed while agents run, because it touches no lanes or tickets.

### Backend
- R7 `renameWorkflow(projectPath, workflowId, name)` in `electron/storage/stateRepository.ts`. Everything below runs in one transaction:
  1. `const trimmedName = requiredWorkflowName(name)` (`:151`).
  2. **Virtual Default:** a board that never created or swapped a workflow has no `workflows` row. `boardWorkflows` fakes one with `DEFAULT_WORKFLOW_ID`. When `workflowId === DEFAULT_WORKFLOW_ID` and no row exists, call `ensureActiveWorkflow(projectPath)` first. That inserts the row (`:843`), so the UPDATE has something to update.
  3. Name-free check that ignores the workflow's own row. Add an optional `exceptWorkflowId` to `assertWorkflowNameFree` (`:817`) → `... AND lower(name) = lower(?) AND id IS NOT ?`. Don't write a second helper.
  4. `UPDATE workflows SET name = ? WHERE project_path = ? AND id = ?`. If 0 rows change, throw `Workflow <id> does not exist.` (same message as `deleteWorkflow`).
  5. Write nothing else. `lanes_json`, `swim_lanes`, `store_entry_id`, `synced_*` and the unsaved state are left alone.
- R8 **Legacy migration clash:** `renameLegacyDefaultWorkflow()` (`:435`) runs on *every* startup. It renames the `default` workflow from `Default` to `Development Workflow`, so a user who deliberately renames Default to "Default" gets reverted on the next launch. Change it to a one-time migration using the existing `*Once` pattern: `if (this.storedSchemaVersion() >= <VERSION>) return`, like `seedClosingLanesOnce` (`:353`). Bump `SCHEMA_VERSION` if needed.
- R9 Wiring follows `workflow:delete` exactly:
  - IPC `workflow:rename` `{ projectPath, workflowId, name }` → `electron/ipcHandlers.ts` (next to `:671`). Returns `ProjectTrackerState`.
  - Channel list and `renameWorkflow` signature in `src/shared/bridgeApi.ts`.
  - `electron/preload.cts`. Not listed in the ticket, but delete goes through it (`:95`).
  - `webBridge.ts`, `projectTrackerApi.ts`.
  - Store action `renameWorkflow(projectPath, workflowId, name)` in `src/stores/projects.ts`, via `writeWorkflow`, like `deleteWorkflow` (`:545`).

### Propagation
- R10 The new name shows at once wherever workflows are listed, because those views all read state: the Workflows modal, `WorkflowPicker.vue`, `DisplaySettings.vue` and `WorkflowMoveDialog.vue`. No extra code is expected. Verify all four.
- R11 Store: rename is local. The store link (`store_entry_id`) stays. The store entry's name changes on the next Republish, which already writes `workflow_store.name` from `workflows.name` (`stateRepository.ts:1526`, verified). Get update and pull-on-load never write `workflows.name`; the only writers are the INSERT and the legacy migration (verified). So other linked boards keep their own local names.

## Tests
- Repository (`stateRepository.test.ts`):
  - rename OK
  - case-only rename OK
  - same-name rename OK
  - clash with another workflow throws
  - blank throws
  - unknown id throws
  - `lanes_json`, `swim_lanes` and unsaved edits are untouched
  - renaming the virtual Default creates the row with the new name
  - store link kept
  - a renamed "Default" survives reopening the repository (R8)
- Component (`WorkflowsModal`):
  - Enter commits
  - Escape cancels and the modal stays open
  - duplicate name disables ✓ and shows the problem in `title`
  - blur cancels
  - unchanged name makes no API call

## Out of scope
- Renaming from the titlebar picker or Settings.
- Reordering workflows.
- Renaming store entries from the Workflow Store section.

## Assumptions (full auto, not confirmed)
- Blur cancels instead of committing, as the ticket says.
- R8 is fixed in this ticket, since without it rename-to-"Default" doesn't stick.

## Open questions
None.
