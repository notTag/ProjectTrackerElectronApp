# #300 — Workflows: auto-save lane edits, drop Save, Publish takes its slot

## What
Settings → Workflows stops having a manual Save. Every lane edit on the active workflow is written into that workflow's stored copy as it happens, so "unsaved" no longer exists. Publish moves into the action row where Save was (Create / Publish / Clone) and is never blocked by unsaved edits.

## Who
Anyone who edits lanes on a board and then shares the workflow (Publish / Republish) or switches between workflows.

## Problem
- Lane edits hit the live board immediately, but the workflow's stored copy (`workflows.lanes_json`) only catches up on Save.
- Until Save: Publish is greyed out ("Save this workflow's lane edits first"), Restore in History is blocked, an unsaved dot shows, and switching workflows interrupts with Save / Discard / Cancel.
- Users don't know Save is a prerequisite → Publish looks broken.
- Save adds nothing the user wants: the live board already shows the edits; "Discard and switch" silently throws them away.

## How it works
### Storage (`electron/storage/stateRepository.ts`)
- Live `swim_lanes` rows stay the active workflow's working copy; `lanes_json` becomes a mirror that is always caught up.
- `createSwimLane` / `updateSwimLane` / `reorderSwimLanes` / `deleteSwimLane` (:620–678): call `snapshotLanesInto(projectPath, ensureActiveWorkflow(projectPath))` inside the same transaction.
- Outside writers bypass those four (agents editing via `sqlite3`, lane-store sync at :1263, prompt migration at :418). So also snapshot the active workflow at the two places the stored copy is read for the active workflow:
	- `activateWorkflow` (:685): always snapshot before swapping (today's `saveFirst` path); drop the `saveFirst` param and the `keepLiveMachinesIn` branch.
	- `publishWorkflow` (:1367): when `workflowId` is the active one, snapshot before reading `lanes_json`; delete the unsaved throw (:1377).
- Delete `saveActiveWorkflow` (:712).
- `workflowSummaries` (:835): drop `unsaved`.
- Upgrade: no migration. Pending edits from before the upgrade are live rows; the next lane edit, switch or publish snapshots them. Nothing is discarded.

### IPC / bridge
- Remove `workflow:save` (`electron/ipcHandlers.ts:784`), its preload/bridge/`projectTrackerApi` entries.
- `workflow:activate` (:759): ignore/drop `saveFirst`.

### Types
- `WorkflowSummary.unsaved` removed (`src/shared/board.ts`); `WorkflowChangeChoice` and friends removed if unused.

### Renderer
- `src/stores/projects.ts`: `requestWorkflowChange` activates directly; delete `pendingWorkflowChange`, `resolveWorkflowChange`, `saveActiveWorkflow`.
- Delete `src/components/UnsavedWorkflowPrompt.vue` and its mount in `src/App.vue` (:8, :80).
- Unsaved dots gone: `WorkflowPicker.vue` (:76, :92), `WorkflowsSettings.vue` list, `BoardFilters.vue`.
- `WorkflowHistoryList.vue` (:28): drop the unsaved guard on Restore.
- `WorkflowsSettings.vue`:
	- Remove the Save tile (:429–437), `saveTitle` (:61), `saveActiveWorkflow`.
	- Action row becomes **Create / Publish / Clone**. The middle tile publishes the **active** workflow: label `Publish` or `Republish` (`publishLabel`), same click path as today's row button (`publish(active)` → RepublishChoiceDialog when it applies).
	- Tile `title`: blocked reason if any, else `Publishing makes this workflow available to all projects.`
	- `publishBlockedReason`: drop the unsaved branch; keep "Add lanes before publishing" and store-update-pending.
	- Remove the per-row Publish button (:343–352) → one Publish. To publish another workflow, switch to it (no prompt now).

## Acceptance
- [ ] Editing, adding, deleting or reordering a lane updates the active workflow's `lanes_json` immediately; no unsaved dot anywhere.
- [ ] Settings → Workflows has no Save button; action row reads Create / Publish (or Republish) / Clone.
- [ ] Hovering Publish shows "Publishing makes this workflow available to all projects." unless blocked (no lanes / store newer), which shows the reason and disables it.
- [ ] Publish right after a lane edit succeeds and the store copy contains that edit.
- [ ] Workflow rows no longer have their own Publish button; History, Rename, Delete, Get update unchanged.
- [ ] Switching workflows (picker, Settings, Display) swaps immediately with no prompt; switching back restores the edited lanes.
- [ ] A lane edited directly in SQLite, then the workflow switched away and back, keeps the edit.
- [ ] RepublishChoiceDialog and store-update-pending behaviour unchanged.

## Tests
- `stateRepository.test.ts`: replace `saveActiveWorkflow`/`unsaved` cases (:557–713, :2544) with: lane edit → `lanes_json` matches live; publish after edit includes it; activate after outside write keeps it.
- `ipcHandlers.test.ts` (:351): drop `workflow:save`.
- `WorkflowsSettings.test.ts`, `WorkflowStoreSection.test.ts` (:108, :154), `WorkflowPicker.test.ts`: drop unsaved fixtures; assert action-row Publish + title, no row Publish.
- Delete UnsavedWorkflowPrompt tests.
- `feature-map.md` Workflows section (:270–303): remove Save, unsaved dot, switch prompt; describe auto-save + action-row Publish.

## Out of scope
- Workflow store history / rollback changes (beyond dropping the unsaved guard).
- Undo for lane edits (Discard was the only undo; accepted loss).

## Branch / worktree
- Branch `t300-workflows-auto-save` · Worktree `.worktrees/t300`

## Next lane
Design — rule 1 (UI change: button removed/moved, tooltip, prompt removed).
