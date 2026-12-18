# PRD — #285 Workflow modal updates

Branch `t285-workflow-modal-updates` · worktree `.worktrees/t285`

## Verdicts
- PRD required: yes. Three changes in one ticket. The create/clone change alters repository semantics that tests and callers rely on (they read the new id from `activeWorkflowId`).
- Design lane: needed. Create/Clone stop switching the board, so the user gets no visible sign that it worked. Design picks that feedback (see "Design questions"). The star removal and tooltip copy are small UI edits that Design checks at the same time.
- Next lane after PRD: Design (`85cbe823-60ff-4ab2-9268-6e025800da00`)

## What we're building
1. **Create a workflow any time.** In the Workflows modal, Create (empty) and Clone work while agents run. They add the workflow to the list and leave the board where it is: same active workflow, same live lanes, same tickets.
2. **Published workflows show up in every project.** A workflow published from project B appears under "Published Workflows" when the modal opens in project A, C, …, with no app restart.
3. **No star in the board header.** The default-workflow star goes away from the workflow name in the Ticket Dashboard header (`BoardFilters.vue`). It stays in the picker popover and the modal list, where it shows and toggles the default.

## Who it's for
- Users who run agents on a board and want to set up the next workflow (empty, or copied from the current lanes) without waiting for agents to finish.
- Users who keep several projects and share workflows between them through Publish.
- Anyone reading the board header, which loses one icon that did nothing there.

## Problem it solves
- Create/Clone are disabled while any agent runs (`boardRunningItems`). On a busy board the user can't make a new workflow at all.
- Even when allowed, Create switches the board to an empty workflow and Clone makes the copy active. The user loses the workflow they were working in, and Create first asks them to save unsaved lane edits.
- The header star repeats the picker's star with no action. It's clutter.
- Users expect a publish from one project to show in the others. The ticket says this may already work; it has to be checked (see "Publish across projects").

## How it should work

### Create / Clone (repository, store, modal)
- `electron/storage/stateRepository.ts`
  - `createEmptyWorkflow(projectPath, name)`: insert the row only. Drop `replaceLiveLanes(...)`, the `saveFirst` param and the `snapshotLanesInto` call.
  - `cloneWorkflow(projectPath, name)`: insert the row from `laneRowsJson` (the working copy, unsaved edits included, same as today). Drop the `UPDATE projects SET active_workflow_id`.
  - Both still run `ensureActiveWorkflow` + `assertWorkflowNameFree`, and still return `getState()`.
- IPC / preload / bridge: remove `saveFirst` from `workflow:create-empty` (`electron/ipcHandlers.ts:684`, `electron/preload.cts:73`, and the renderer API type).
- `src/stores/projects.ts` `createEmptyWorkflow`: call `writeWorkflow(...)` directly, without `requestWorkflowChange` (no unsaved-lanes prompt).
- `src/components/WorkflowsSettings.vue`
  - `actionTitle(action)` returns `ACTION_TITLES[action]` and ignores agents. `confirmDraft` drops its `agentsRunning` guard.
  - `ACTION_NAMES` and any other code left unused afterwards gets deleted.
  - Title copy: `create` → "Make a new workflow with no lanes, without switching to it". `clone` → "Copy the current lanes into a new workflow, without switching to it".
- `src/components/WorkflowPicker.vue`: its "new workflow" draft calls the same `store.cloneWorkflow`, so it also stops switching. That's intended: one behavior for Clone everywhere. The picker trigger stays disabled while agents run, because switching is still blocked.
- The new row shows in the modal list and the header picker as soon as the returned state lands. The user switches later through the normal switch path, which keeps its rules (blocked while agents run, unsaved-lanes prompt).

### Things that must not change
- Live `swim_lanes` rows, `tickets.lane_id`, `projects.active_workflow_id` and the running agents (no process restarts, no prompt-file rewrites).
- The active workflow's `unsaved` flag: Clone reads the working copy but does not snapshot it into the active workflow.
- Switching, Save, Delete, Restore, Get update and Add-from-store keep their agent-running blocks (out of scope).

### Publish across projects
- First reproduce it in the app on an isolated DB copy (see memory "drive-app-via-cdp"):
  1. With project B, publish an unlinked workflow.
  2. Open the Workflows modal on project A.
  3. Check that the entry is listed.
- `workflow_store` is one global table. `listWorkflowStore()` returns every row, and `WorkflowStoreSection.vue` reloads on mount and after each publish/delete. So this most likely already works.
  - Already listed → add a regression test only. Publish from project B, then `listWorkflowStore()` returns the entry with B as origin. Republish from linked project C updates `name` + `updated_at` on that same entry and adds no new row.
  - Not listed → fix the root cause where the list is loaded or cached (not in each caller), then add the same test.
- Republish keeps today's rules: it overwrites the shared entry, and `origin_project_path` stays with the first publisher.

### Header star
- `src/components/board/BoardFilters.vue`: remove `<DefaultWorkflowStar>`, the `activeWorkflowIsDefault` computed and the import.
- `WorkflowPicker.vue` and `WorkflowsSettings.vue` keep their stars as they are.
- `feature-map.md`: drop the board-header star mention, if there is one, and note that Create/Clone don't switch the board.

## Acceptance criteria
- [ ] While an agent runs on the board, Create and Clone are enabled. Their tooltips have no "blocked while agents run" text. Confirming adds the workflow and the agent keeps running.
- [ ] After Create or Clone, `active_workflow_id`, the live lanes and every ticket's `lane_id` are unchanged, and the new workflow is in the modal list and the header picker.
- [ ] Create no longer shows the save-unsaved-lanes prompt.
- [ ] Switching to the new workflow later behaves as it does today.
- [ ] A workflow published from project B is listed in "Published Workflows" when the modal opens on project A, without a restart. Republish from a linked project shows the new name and "updated" date everywhere.
- [ ] There is no star next to the workflow name in the board header. The picker and modal stars still show and toggle the default.

## Tests
- `electron/storage/stateRepository.test.ts`: tests that read the new id from `.activeWorkflowId` (lines ~553, 570, 646, 676) need another way to find it: look it up by name in `boards[path].workflows`. Add assertions that `activeWorkflowId`, live lanes and ticket lanes are unchanged after both calls. The "Blank" test (~629) now expects the live lanes to stay as they were, not `[]`.
- `electron/ipcHandlers.test.ts` (`cloneWorkflow` helper ~282) and `electron/lanePromptFolder.test.ts` (~87, 99): check they still pass. The "another workflow still uses" check must still find the inactive clone.
- Store/component tests for `createEmptyWorkflow` without `requestWorkflowChange`, and for `actionTitle` while agents run.
- Publish regression test as described above.
- Before merge, run the app (memory "run-app-before-merge"): start an agent and try Create and Clone, then publish from project B and look on project A.

## Design questions (for the Design lane)
1. Feedback after Create/Clone, now that the board doesn't switch. Options: highlight the new row and scroll to it, a short toast with a "Switch" action, or both. Suggestion: highlight the new row and focus it, so the user can press Enter to switch when it's allowed.
2. Should the modal give the new row's Switch button a tooltip that says why it's disabled while agents run? Today's `workflowTitle` already covers this, so it probably needs nothing new.
3. Check the header spacing after the star is removed.

## Out of scope
- Switching, saving, deleting, restoring or getting updates for workflows while agents run.
- Add-from-store and "copy this version" (`WorkflowStoreSection`, `WorkflowHistoryList`) stay blocked while agents run. They also add workflows without switching, but they write prompt files. Unblocking them can be a follow-up ticket.
- Changing a store entry's origin, forking on Republish, and the Swimlane store.

## Design (Stitch, project `11619235795664756494`)
- Screens: `d9347840992f4890a6164f8bb25896db` (ticket image "Design 1"), `9f34ff5f1305427c88be1908b039dde3` ("Design 2"). Both are titled `285-workflows-modal-after-clone*`. Stitch's generated chrome is approximate; follow the decisions below, not its pixels.
- Answers to the design questions:
  1. Feedback after Create/Clone: both. The new row gets a 2px `accent` outline, a light `accent` tint, a cyan "New" pill, and focus. A muted `font-size-sm` line under it says "Created. Switch to it once agents finish." while `boardRunningItems` is non-empty, and nothing otherwise. A notice toast (existing `toasts.css`, cyan tint) says `Cloned “<name>”. Board stays on <active name>.` (or `Created …`). Highlight and pill clear when the modal closes. Skip the toast's "Show" action unless it's nearly free; the row is already in view.
  2. Switch tooltip on the new row: nothing new. The existing `workflowTitle` covers the agents-running case.
  3. Board header: the workflow name button drops the star and keeps its current padding. It reads as plain text, the same as the other filter-row controls.
- Create/Clone tiles stay as they are and are enabled while agents run. Titles: "Make a new workflow with no lanes, without switching to it" / "Copy the current lanes into a new workflow, without switching to it".
- "Published Workflows" needs no visual change.
