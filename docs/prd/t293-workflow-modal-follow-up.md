# PRD — #293 Workflow modal follow-up: switch while agents run + publish overwrite/new

Follow-up to #285 (PR #319). Branch `t293-workflow-modal-follow` · worktree `.worktrees/t293`.

## What we're building
1. **Switch workflows while agents run.** Today's Switch block goes away. Running agent sessions keep going, and their ticket updates save even when the ticket's lane belongs to a workflow you aren't viewing.
2. **Republish choice.** Clicking Republish on a workflow that already has a Published Workflows entry asks: "Overwrite existing workflow?" or "Publish as a new workflow".

## Who it's for
A board owner who runs agent pipelines (Full auto) and keeps more than one workflow. They want to look at or work in another workflow without waiting for every agent to finish. They also share workflows across projects and want to fork a shared workflow instead of overwriting the copy others use.

## Problem
- Switching is blocked while any ticket agent or lane launch runs (`WorkflowPicker.vue:80` `:disabled="agentsRunning"`, `WorkflowsSettings.vue:67`). Long Full auto pipelines lock the picker for hours.
- Republish always overwrites the linked `workflow_store` row (`stateRepository.ts:1568` `upsertWorkflowStoreEntry`). A project that added a shared workflow can't publish its edits as a separate entry. It can only replace the original for everyone.

## Current state (verified in code)
- `boardRunningItems` (`src/stores/projects.ts:432`) reads `board.tickets` = every ticket of the project (`stateRepository.ts:1945`, no lane filter). Lane labels fall back to the lane id when the lane is hidden.
- Board normalization keeps tickets on inactive-workflow lanes: `src/shared/board.ts:432-444` adds `lanesOnlyInInactiveWorkflows` to the known lane ids, so these tickets are hidden, not sent to Unassigned.
- `activateWorkflow` → `replaceLiveLanes` swaps only `swim_lanes` + `active_workflow_id`. It never writes `tickets.lane_id` and never touches sessions.
- Full auto handoffs: `fullAutoHandoffs(before, after)` (`src/shared/moveRules.ts`, called at `projects.ts:117`) resolves `toLane` from the board's live lanes. A move into a lane that isn't live finds no lane, so **no handoff today**. This is the gap behind the off-view pipeline decision below.
- `workflow_store` has no unique constraint on `workflow_id` (`schema.ts:197`), so a second entry from the same workflow is allowed.

## How it should work

### 1. Switch while agents run
UI (remove only the Switch block):
- `WorkflowPicker.vue`: drop `:disabled="agentsRunning"`, the `workflowBlockedTitle('Switching workflows', …)` tooltip branch, and the `watch(agentsRunning)` that closes the popover. Remove `agentsRunning` if nothing else uses it.
- `WorkflowsSettings.vue`: Switch button disabled only by its existing non-agent conditions. `workflowTitle` loses its agents-running branch.
- `board/DisplaySettings.vue`: if it carries the same 'Switching workflows' block (the #203 PRD lists it), remove that too.
- Drop the "Created. Switch to it once agents finish." hint (`.new-workflow-hint`, `newWorkflowFocusTarget`). Create/Clone keep the outline, pill and toast.
- Unchanged: Save, Delete, Restore, Get update, Add-from-store stay blocked while agents run. The unsaved-lanes prompt on switch keeps its rules.

Data path audit (fix at the shared source, not per caller):
- Agent writes (lane moves, `agent_run_json`, PR url/state) go to `tickets` by id. Check each against a hidden-lane ticket: PR-state polling, `reconcileAgentRuns` (`agentRuns.ts:763`), Next Lane / move-on-complete, auto-run watchers, `boardRunningItems`.
- Any filter on `board.lanes` or `visibleTickets` in those paths is a bug. `visibleTickets` stays for rendering only.

Full auto off-view (decision):
- **Primary:** when a hidden ticket moves on, resolve `toLane` from the lanes of the workflow that owns it (`workflows.lanes_json` + its prompt files), not only the live lanes. The next lane's run starts off-view.
- **Fallback, if the primary is too invasive:** the lane move saves; the next lane's run starts when that workflow is active again (handoff runs on activate). Note in the PR which one shipped.

### 2. Publish: overwrite or new
- Trigger: the workflow has a live store entry (`storeEntryId` set and the row exists, button reads "Republish"). Same for origin and non-origin projects. An unlinked workflow publishes as today, with no prompt.
- Republish click opens a small choice dialog:
  - **Overwrite existing workflow?**: today's path. UPDATE the linked row (name, lanes, prompts, `updated_at`), record a version, `origin_project_path` unchanged.
  - **Publish as a new workflow**: INSERT a new `workflow_store` row (new id, `workflow_id` = this workflow, `origin_project_path` = this project), record its first version, then `markWorkflowSynced` relinks this workflow's `store_entry_id` to the new entry. The old entry and other projects' links stay as they are.
  - Cancel / Esc / backdrop: no-op.
- Guards apply to both paths before the dialog result is sent: unsaved edits, `updatePending`, no lanes. Errors show as today.
- Plumbing: `mode: 'overwrite' | 'new'` (default `'overwrite'`) on `publishWorkflow`, through store action → `projectTrackerApi` → preload/bridge → `workflow:publish` IPC (`ipcHandlers.ts:810`) → `stateRepository.publishWorkflow` → `upsertWorkflowStoreEntry` (skip the UPDATE branch when `'new'`). Validate `mode` in the IPC handler (trust boundary). Mirror it in `projectsApiMock.ts` and `webBridge.ts`.
- Dialog: reuse the app's existing confirm/choice dialog component if one fits. Otherwise keep it minimal and keyboard accessible (focus the first action, Esc cancels).

## Acceptance criteria
- With agents running, the picker trigger and Settings Switch are enabled. Switching calls `activateWorkflow`, and no session is stopped or relaunched.
- Lane moves, `agent_run_json` and PR state written to a ticket on a non-active workflow persist and show after switching back.
- Republish on a linked workflow shows both options. Unlinked Publish shows none.
- Overwrite: same entry id, row count unchanged, a version added.
- Publish as new: row count +1, new entry's origin = this project, workflow relinked, old entry byte-identical.
- Regression tests for both behaviors pass.

## Tests
- `src/components/WorkflowsSettings.test.ts`: with running items, Switch enabled and calls `activateWorkflow`. Replace the `.new-workflow-hint` assertions (`:220-229`) with "hint absent".
- `WorkflowPicker` test: trigger enabled with running items; popover stays open when a run starts.
- Republish dialog component test: both actions send the right mode; Esc sends nothing; unlinked workflow skips the dialog.
- `electron/storage/stateRepository.test.ts`:
  - Ticket with `agent_run_json` on workflow A's lane → switch to B → update lane/`agent_run_json`/PR state → switch to A → values persisted.
  - Republish overwrite / as new, per the criteria above.
- `electron/ipcHandlers.test.ts`: `workflow:publish` forwards `mode`, rejects an invalid one.
- `src/shared/moveRules.test.ts` (if primary ships): a handoff into a lane of an inactive workflow resolves that lane.
- Manual: run the app on an isolated DB copy (CDP recipe) and exercise both flows before merge.

## Out of scope
- Unblocking Save/Delete/Restore/Get-update/Add-from-store while agents run.
- A `workflow_id` column on tickets.
- Changing an existing entry's origin; lane (Swimlane store) publish.

## Open questions
None.
