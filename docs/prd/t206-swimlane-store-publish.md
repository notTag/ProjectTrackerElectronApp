# PRD — #206 Swimlane Store: publish, republish and history like workflows

Branch: `t206-swimlane-store-publish` · Worktree: `.worktrees/t206` (off main @ 90b4e1e)

## Problem
The Swimlane Store (`lane_store`, #146) shares a single lane as a one-off copy. `lane-store:add` inserts the lane on the target board with no link back to the entry. Saving again from the *origin* board does upsert, keyed by `(origin_project_path, lane_id)` in `saveLaneToStore`. Saving from any other board, including one that added the lane, creates a second entry. Updates never reach boards that already added the lane, and nothing records past versions.

#204 (Workflow Store, merged in PR #241) and #205 (workflow history, in PRD) define a better model: one shared, linked entry that any linked board can Republish, pulled on load/switch, with append-only history.

## Goal
Give single lanes the #204 + #205 model: Publish → linked entry → Republish from any linked board → sync on load/switch → history with Restore / Add as new lane.

## Decisions
- PRD needed: yes. This adds schema, 4 new IPC channels, sync across projects and a migration.
- Design lane: not needed. The UI is one renamed button, one extra button per store row, a history list that copies #205's, and an InfoTip. → In Development.
- **Reuse, don't fork.** Lane sync is the #204 workflow sync with one lane where a workflow had a list of lanes. Generalise these helpers rather than copying them:
  - `workflowPromptFiles` / `withPromptFiles` (ipcHandlers): already lane-list based. Use them as-is for lane publish/add/sync/get-update. This also brings in the "clash only when content differs" rule (`takesOverAnotherPrompt`) for free.
  - `workflowFingerprint(sharedLanes, prompts)`: call it with a one-lane array. Rename it to `sharedLanesFingerprint` and keep the old name pointing to it, or rename at every call site.
  - `isNewerThanSync`: as-is.
  - Field stripping: replace `saveLaneToStore`'s inline `boardOnlyColumns` with a `sharedLaneRow(row)` helper next to `sharedWorkflowLanes` (drops `project_path`, `position`, `graph_position_json`, `stacks_below_previous`, `MACHINE_LANE_COLUMNS`, the new link columns, and blanks the file paths). Have `sharedWorkflowLanes` drop the link columns too.
- **Link columns on `swim_lanes`** (the ticket says `store_entry_id` + `published_at`; this PRD mirrors `workflows` instead):
  - `store_entry_id TEXT`: link to `lane_store.id`; NULL = not linked.
  - `synced_at TEXT`: the entry's `updated_at` that this board last applied or published. "Last published" in tooltips comes from the entry's `updatedAt`, so no separate `published_at` column is needed.
  - `synced_fingerprint TEXT`: the fingerprint at the last sync or publish, used to detect unpublished local edits.
- **The link columns are board-local.** Add them to `BOARD_LANE_COLUMNS`, which keeps them through workflow store applies. Add them to `COLUMNS_OUTSIDE_WORKFLOW_EDITS`, so linking or syncing a lane never makes the workflow look `unsaved`. Strip them in `sharedWorkflowLanes` / `sharedLaneRow`. Result: publishing a *workflow* does not carry lane-store links to other boards, and lane links never change a workflow fingerprint.
- **Link travels with the lane row.** Live `swim_lanes` already round-trip into `workflows.lanes_json` on save/switch. Adding the columns to `swim_lanes` puts them in `lanes_json` with no extra code.
- **Sync scope = the active workflow's live lanes.** Pull runs on board load and right after `workflow:switch` activates a workflow (the same two hooks as `pullSharedWorkflowUpdates`). Lanes in inactive workflows are pulled when the user switches to that workflow. This matches the AC: "next time they load or switch workflows".
- **Store copy wins unless the lane has unpublished local edits** (same as #204). The edit check works like this: fingerprint `sharedLaneRow(live row)` plus the current prompt files, and compare the result with `synced_fingerprint`. If they differ, don't apply: set `updatePending` and show **Get update**.
- When an applied lane update changes a live lane that belongs to a workflow linked to the Workflow Store, that workflow becomes `unsaved`, exactly as if the user had edited the lane. No special casing. Last republish wins (out of scope: merging).
- Lane identity on apply: keep the board's lane `id`, `position`, `graph_position_json`, `stacks_below_previous`, machine columns and file paths. Overwrite the rest from the entry. `next_lane_id` follows `addLaneFromStore`'s rule: keep the entry's value only if that lane exists on this board; otherwise keep the board's current value.
- **Add from store links the new lane** (`store_entry_id`, `synced_at = entry.updated_at`, `synced_fingerprint`). It is blocked if a lane on this board is already linked to the entry ("Already on this board as <name>").
- **Prompt-folder clash on add blocks only when the content differs.** Drop the blanket `promptFolderTaken` throw in `addLaneFromStore`. Write the prompts through `workflowPromptFiles().promptFiles.write([lane], prompts, [])`, which throws `Another lane here already has a different prompt in the "<folder>" folder.` only when the existing content differs, and rolls back via `restore()`. Keep the existing `A lane with that id is already in this workflow.` check.
- **Republish is keyed by the lane's `store_entry_id`**, not by `(origin, lane_id)`. Publishing an unlinked lane always inserts a new entry and links it. Keep `lane_id` + `origin_project_path` as display-only first-publisher info.
- History follows #205's refinement decisions (append-only; current = newest; Restore = new version row + overwrite entry + bump `updated_at`; linked boards pick it up through normal sync).
- **#205 ordering:** whichever ships first defines the versions-table shape. If #205 merges first, copy its `workflow_store_versions` columns exactly (lane payload columns instead of `lanes_json`/`prompts_json`), and reuse its history-list component/markup if it was factored out. If #206 lands first, use the shape below; #205 then mirrors it.

## UX

### LaneSettingsModal (`src/components/board/LaneSettingsModal.vue`)
"Save to Store" becomes Publish / Republish / Get update:

| State | Label | Disabled | Title |
|---|---|---|---|
| unlinked | Publish | no | "Copy this lane and its prompts to the Swimlane Store and link it" |
| linked | Republish | no | "Published <formatDateTime(entry.updatedAt)>. Publish again to update the store copy for every linked board." |
| typed prompt not committed (`uncommittedPrompts` has an entry) | (as above) | yes | "Save this lane's edits first" |
| `updatePending` | Republish | yes | "The store has a newer version (<date>). Get the update first." |
| `updatePending` | + **Get update** (`danger`, row-confirm ✓) | no | "Replace this lane's settings and prompts with the store version. Local edits are lost." |
| linked entry deleted | Publish (link was nulled by delete) | no | as unlinked |

- The uncommitted-prompt state needs a reactive flag (`uncommittedPrompts` is a plain object today). Make it reactive or add a `hasUncommittedPrompts` ref. Keep `commitTypedPrompts()` before the IPC call.
- Status text keeps the existing slot: "Published" / "Republished" / the error.
- `aria-label`: `Publish <lane>` / `Republish <lane>` / `Get update for <lane>`.

### Swimlane Store section (`src/components/SwimlaneStoreSection.vue`)
- Heading "Swimlane Store" gets an `InfoTip`. Text: "Publish a lane from its settings to share it with every project. Boards that add it stay linked: any of them can Republish, and the others pick up the change the next time they load or switch workflows. History keeps every published version."
- Row summary: `<origin folder> · linked to <n> board(s) · published <date>`. The tooltip (`entryDetails`) adds the id, origin path, and created/updated times.
- Buttons per row: `−` delete, `+` add, and a new **History** button (to the left of `−`). All use `useRowConfirm` where destructive.
- Add-blocked reasons (`addBlockedReason`, in order): agents running (existing text); a lane on this board is already linked to the entry → "Already on this board as <name>"; existing name/id checks. The prompt-folder clash can only be checked in the main process; it comes back as the IPC error shown in `field-error`.
- Delete confirm title: "Delete from the store and its history. Linked lanes keep their settings and prompts."

### History list
- Inline expand under the row (the same pattern as #205's list). Newest first. Each item shows `<formatDateTime(publishedAt)> · <publishing board name>` (the project name, falling back to the path's basename). The current version gets a "Current" marker.
- Per item:
  - **Restore** (not shown on the current item): row-confirm. Disabled while agents are running (`workflowBlockedTitle('Restore', …)`). Title: "Make this the store version. Linked boards pick it up on next load or workflow switch."
  - **Add as new lane**: the same blocks as `+`, *except* the "already linked" check. The added lane is **unlinked**, because it is a copy of an old version. It is still blocked on lane-id collision and prompt clash.

## Data

### Schema (`electron/storage/schema.ts`)
```sql
-- Every Publish / Republish / Restore of a Swimlane Store entry (#206). Append-only;
-- the newest row is the current version and matches lane_store's payload columns.
CREATE TABLE IF NOT EXISTS lane_store_versions (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES lane_store(id) ON DELETE CASCADE,
  lane_json TEXT NOT NULL,
  agent_markdown TEXT NOT NULL DEFAULT '',
  orchestrator_markdown TEXT NOT NULL DEFAULT '',
  published_by_project_path TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lane_store_versions_entry ON lane_store_versions (entry_id, published_at);
```
- Added columns (the added-columns list, after the `workflows` ones): `swim_lanes.store_entry_id`, `swim_lanes.synced_at`, `swim_lanes.synced_fingerprint` (all `TEXT`).
- `PRAGMA foreign_keys = ON` is already set per connection (`stateRepository.ts:236`), so the cascade works.
- **Migration** (idempotent, runs after the schema step): for each `lane_store` row with no versions, insert one version with `published_by_project_path = origin_project_path` and `published_at = updated_at`. Existing entries stay unlinked: no `swim_lanes` row is touched.

### Shared types
```ts
type LaneStoreEntry = { id; laneId; originProjectPath; name; createdAt; updatedAt; linkedBoardCount: number }
type LaneStoreVersion = { id; entryId; publishedAt; publishedByProjectPath; isCurrent: boolean }
// SwimLane gains: storeEntryId?: string; syncedAt?: string; updatePending: boolean
```
- `linkedBoardCount` = the number of distinct `project_path` values that hold a lane with `store_entry_id = entry.id`, counted in `swim_lanes` ∪ `workflows.lanes_json` (`json_each`).
- History returns metadata only; payloads stay in the main process (the #204/#205 rule).
- `updatePending` is computed in the repository when it builds lanes: linked, the entry is newer than `synced_at`, and the lane was not applied.

## Main process

### Repository (`electron/storage/stateRepository.ts`)
- `publishLane(projectPath, laneId, promptFiles)` (replaces `saveLaneToStore`) runs as one transaction:
  1. Refuse the No status lane, a missing lane, or a lane with `updatePending`.
  2. `shared = sharedLaneRow(row)` and `prompts = promptFiles.read([lane])`.
  3. Upsert by `store_entry_id`: update the entry if it exists, otherwise insert one with a new id.
  4. Insert a `lane_store_versions` row.
  5. Set the lane's `store_entry_id`, `synced_at = now`, `synced_fingerprint`.
- `addLaneFromStore(projectPath, entryId, promptFiles, { versionId? })`:
  - Payload = the entry, or the given version.
  - Refuse if this board already has a lane linked to the entry (only when there is no `versionId`).
  - Insert the lane (existing logic).
  - `promptFiles.write([lane], { [lane.id]: prompts }, [])`.
  - Link it only when there is no `versionId`.
- `deleteLaneStoreEntry(entryId)` runs as one transaction:
  1. Delete the entry; versions cascade.
  2. Null `store_entry_id` / `synced_at` / `synced_fingerprint` in `swim_lanes`.
  3. Rewrite every `workflows.lanes_json` that holds that id (read, strip, write). Reuse the parse/stringify helpers.
- `laneStoreHistory(entryId): LaneStoreVersion[]`, newest first.
- `restoreLaneStoreVersion(projectPath, versionId)` runs as one transaction: copy the version into a new version row (`published_by = projectPath`, `published_at = now`), overwrite the entry payload, and bump `updated_at`. The restoring board's own linked lane then syncs normally.
- `boardsWithLaneUpdates()` and `pullLaneUpdates(projectPath, promptFiles)` work like `boardsWithWorkflowUpdates` / `pullWorkflowUpdates`, over live `swim_lanes` joined to `lane_store`. `forceLaneUpdate(projectPath, laneId, promptFiles)` backs Get update.
- `applyLaneStoreEntry(projectPath, laneRow, promptFiles)` merges per the Decisions, updates the live row, writes the prompts (`replacedLanes = [currentLane]`, so its own folder is owned), and sets `synced_at` and `synced_fingerprint`.

### IPC (`electron/ipcHandlers.ts`)
All channels that take a `projectPath` call `assertScannedProjectPath`. Restore and add also call `assertNoAgentsRunning`.
- `lane-store:publish {projectPath, laneId}` replaces `lane-store:save`. Keep `save` as an alias only if something outside the renderer calls it (check `webBridge`).
- `lane-store:add {projectPath, entryId, versionId?}`: wrap it in `withPromptFiles`, and delete the bespoke `writeMissingLaneMarkdown` loop.
- `lane-store:history {entryId}`
- `lane-store:restore {projectPath, versionId}`
- `lane-store:get-update {projectPath, laneId}`
- Pull: call `pullSharedLaneUpdates` next to `pullSharedWorkflowUpdates` at both hooks (state load ~L397, `workflow:switch` ~L538), *after* the workflow pull. Better still, generalise the function to `pullSharedUpdates(repository, paths, pull)` and pass it the repository method, so both use one loop.

### Bridge + store
`electron/preload.cts`, `src/shared/bridgeApi.ts`, `src/services/webBridge.ts`, `src/services/projectTrackerApi.ts`: `publishLane`, `laneStoreHistory`, `restoreLaneStoreVersion`, `getLaneUpdate`, and `addLaneFromStore(…, versionId?)`. `src/stores/projects.ts`: matching actions; refresh the board state and the lane store after each.

## Acceptance criteria
1. The modal shows Publish on an unlinked lane and Republish (with the last-published time in its title) on a linked lane.
2. Publish copies the lane minus file paths and machine settings, plus both prompts, into the store, and links the lane.
3. Publish/Republish is disabled with "Save this lane's edits first" while a typed prompt is uncommitted.
4. Adding from the store links the new lane. Republish from that board updates the same entry; no duplicate is created.
5. A Republish on board A shows up on board B after B reloads or switches workflow. Without a Republish, B is unchanged.
6. When B has unpublished edits to the lane, nothing is overwritten. B shows Get update, and Republish is disabled until B takes it.
7. Add is blocked on a prompt folder whose content differs; otherwise the prompts are written.
8. Every Publish/Republish/Restore adds a version. History lists them newest first with date, time and board, and marks the current one.
9. Restore makes the chosen version current, and linked boards pick it up through sync. Restore is blocked while agents are running.
10. Add as new lane adds an unlinked copy of that version.
11. The store row shows the origin, linked board count and last published time; the heading has an InfoTip.
12. Deleting an entry unlinks the lanes on every board (live and in `lanes_json`), keeps their settings and prompts, and deletes the history.
13. Existing `lane_store` rows migrate as unlinked entries with one version each, and the migration is idempotent.
14. Lane links never make a workflow `unsaved`, and they never travel through a Workflow Store publish.

## Tests
- Repository (`electron/storage/stateRepository.test.ts`; extend the existing lane-store block at ~L827):
  - publish inserts, links and writes v1;
  - republish from a linked second board updates the same id and adds v2;
  - publish refuses No status, missing lanes and `updatePending`;
  - add links the lane and refuses a second add to the same board;
  - pull applies the change when there are no local edits;
  - pull skips and sets `updatePending` when there are local edits;
  - force update overwrites;
  - history order and `isCurrent`;
  - restore adds a version and bumps `updated_at`;
  - delete cascades versions and unlinks `swim_lanes` + `lanes_json`;
  - migration backfill is idempotent;
  - link columns don't change `workflow.unsaved` or the workflow fingerprint.
- IPC: add writes the prompts, blocks on a differing prompt, allows an identical one, and rolls back on failure.
- `LaneSettingsModal` spec: the Publish/Republish/Get update label, disabled state and title.
- `SwimlaneStoreSection` spec: the summary line, History expand, Restore disabled while agents run, the delete confirm title, and the InfoTip `aria-describedby`.
- Run the app on an isolated DB copy (memory: run-app-before-merge): publish a lane on board A, add it on B, republish on A, switch workflow on B, and check the lane and its prompt file.

## Out of scope
Sharing across machines or users; diffing versions; pruning versions; changes to the Workflow Store itself (apart from the shared-helper refactors and stripping the link columns above); syncing lanes while a board is open; merging concurrent edits.
