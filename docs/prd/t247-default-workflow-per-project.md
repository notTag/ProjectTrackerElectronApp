# PRD — #247 Default workflow per project

Branch: `t247-add-the-ability` · Worktree: `.worktrees/t247`
Labels: feature, ui · Design lane: not needed (reuses the existing row-action, select and badge patterns)

## What we're building
A per-project **default workflow**: the workflow a board opens on. The user picks it in the Workflows modal or Settings → Display. Every place that lists workflows marks it.

## Who it's for
Anyone with more than one workflow on a board (#133, #144, #110), for example a "Hotfix" workflow they visit now and then next to their everyday one.

## Problem
`projects.active_workflow_id` is the only workflow pointer, and every switch changes it (`WorkflowPicker.vue`, `WorkflowsModal.vue`, `DisplaySettings.vue`). The board reopens on whatever was viewed last. A quick look at a side workflow leaves the board there, the main lanes vanish from the board, and the user has to switch back by hand every time.

## How it works

### Naming clash (decided)
The built-in workflow already has the id `default` (`DEFAULT_WORKFLOW_ID`, `src/shared/board.ts:143`), shown to users as "Development Workflow". The repo's error text calls it "the default workflow" (`stateRepository.ts:709`, `:727`).
- The new concept keeps the ticket's name: column `default_workflow_id`, UI label "Default".
- Reword the two built-in error strings to use the workflow's name (`DEFAULT_WORKFLOW_NAME`), e.g. "Development Workflow can't be deleted.", and update `stateRepository.test.ts:702`.
- Leave the `DEFAULT_WORKFLOW_ID` constant alone; no rename churn.

### R1 — Storage
- `projects.default_workflow_id TEXT` (nullable): add it to the `projects` CREATE and to `ADDED_COLUMNS` (`electron/storage/schema.ts`). The migration only adds the column.
- NULL means no default. The app then behaves exactly as it does today.
- The built-in workflow (`'default'`) is a valid default.

### R2 — Repository (`electron/storage/stateRepository.ts`)
- `setDefaultWorkflow(projectPath, workflowId: string | null): ProjectTrackerState`
  - null → `UPDATE projects SET default_workflow_id = NULL`.
  - Non-null → throw `Workflow <id> does not exist.` if there's no `workflows` row (same wording as `activateWorkflow`). Call `ensureActiveWorkflow` first so boards that haven't been migrated still have the built-in row.
  - Never touches `active_workflow_id` or `swim_lanes`.
- `deleteWorkflow`: inside the existing transaction, run `UPDATE projects SET default_workflow_id = NULL WHERE path = ? AND default_workflow_id = ?`.
- State read (near `:2351`, where `activeWorkflowId` is filled): set `board.defaultWorkflowId` only when the id matches an existing workflow row. A dangling id reads as undefined.
- `activateWorkflow`, `cloneWorkflow`, `createEmptyWorkflow`: no change. Switching never changes the default.

### R3 — Types + IPC + bridge
- `ProjectBoard.defaultWorkflowId?: string` (`src/shared/board.ts`).
- `workflow:setDefault` handler in `electron/ipcHandlers.ts`, shaped like the `deleteWorkflow` handler (`:676`): normalize the path, `toPlainJson(repository.setDefaultWorkflow(...))`.
- Preload bridge method, `src/shared/bridgeApi.ts` type, `webBridge` parity, `projectTrackerApi.setDefaultWorkflow`.
- `useProjectsStore.setDefaultWorkflow(projectPath, workflowId | null)` → `writeWorkflow(projectPath, () => projectTrackerApi.setDefaultWorkflow(...))`.
- No agent block on setting the default: it doesn't touch lanes or tickets.

### R4 — Opening on the default
New store action `openOnDefaultWorkflow(projectPath)`:
1. `defaultWorkflowId` is undefined, or equals the active id → do nothing.
2. `boardAgentsRunning(projectPath)` → do nothing (the condition behind `workflowBlockedTitle` today). No error, no notice.
3. The active workflow has unsaved lane edits (`activeWorkflow(board).unsaved`, after `refreshWorkflowSummaries`) → do nothing. Opening a board must never pop the Save/Discard prompt or throw away edits.
4. Otherwise → `writeWorkflow(projectPath, () => projectTrackerApi.activateWorkflow(projectPath, defaultId, false))`. This uses the same path as `switchWorkflow`, minus the prompt, which step 3 has already ruled out.

When it runs:
- When the app starts, for each board that has a default: after `load()` resolves, once per board. Run it before or after `reconcileAgentRuns`, whichever keeps step 2 accurate (decide while building; agent runs restored from the DB count as running).
- When the user opens a board: in `BoardView.vue`, on the `projectPath` change watch (`:270`, the route is reused across projects) and on the first mount.
- Not on `refresh()`. A poll or an outside write must never yank the board off a workflow the user just picked.
- After that, switching inside the session works as it does today and holds until the next open.

### R5 — UI
- **Workflows modal** (`WorkflowsModal.vue`): each row gets a "Set as default" action next to the existing row actions. The default row shows a "Default" badge in place of the action. The badge sits next to the existing active marker and is independent of it: one row can be both active and default. Unsetting happens in Settings (None), so the modal action only sets.
- **Settings → Display** (`board/DisplaySettings.vue`): a "Default workflow" select next to the Workflow select. Options: "None" plus every workflow. It's never disabled, because the agent block doesn't apply (R3).
- **Titlebar picker** (`WorkflowPicker.vue`): a small "Default" marker on the default workflow's option. The picker itself can't set the default.
- Reuse the badge/pill styling already in the app. Don't add a new token or component.

### R6 — Integrity
- Deleting the default workflow clears `default_workflow_id` in the same transaction (R2).
- A dangling `default_workflow_id` counts as NULL (R2 read path). No cleanup write is needed.
- Switching, cloning or creating a workflow never changes the default.
- Restoring or adding a workflow from the Workflow Store (#204/#205) creates or replaces rows. If a restore keeps the row id, the default stays. If it makes a new id, the default doesn't follow. Accepted.

## Acceptance criteria
- [ ] Column added through `ADDED_COLUMNS`; an existing DB migrates with every value NULL, and the board behaves as before.
- [ ] `setDefaultWorkflow` sets the id, clears it with null, and throws on an unknown id.
- [ ] Deleting the default workflow nulls the column in the same transaction.
- [ ] A dangling id reads as `defaultWorkflowId === undefined`.
- [ ] `activateWorkflow` leaves `default_workflow_id` unchanged.
- [ ] Modal: the default row shows the "Default" badge and no "Set as default" action; other rows show the action, and clicking it calls the store.
- [ ] Settings: the "Default workflow" select shows None plus every workflow and sets or clears the default.
- [ ] Picker: the default option shows the marker.
- [ ] On app start and on board open, a board whose default differs from the active workflow ends up active on the default.
- [ ] Agents running, or unsaved lane edits on the active workflow → no switch, no prompt, no error.
- [ ] `refresh()` never triggers the switch.
- [ ] Built-in error strings use the workflow name, not "default workflow".

## Tests
- `stateRepository.test.ts`: set; clear; unknown id throws; delete clears the default; dangling id reads as undefined; activate keeps the default.
- `WorkflowsModal` component test: badge and action per row; the action calls `setDefaultWorkflow`.
- Store test (`projects` store): `openOnDefaultWorkflow` switches; skips when agents run; skips when there are unsaved edits; does nothing with no default.

## Out of scope
- An app-wide default workflow for new projects (seeding new boards from a Workflow Store entry). That's its own ticket.
- Per-user defaults. They belong to the multi-user / RBAC work.
- "New tickets land in the default workflow's first lane". Not this ticket (see the assumption below).

## Assumption
"Default" means the workflow the board opens on. It isn't the active one, and it doesn't control where new tickets go. Taken from the ticket text; full auto is on, so no confirmation was asked.

## Open questions
None.
