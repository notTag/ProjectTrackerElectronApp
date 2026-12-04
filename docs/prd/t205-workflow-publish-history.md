# PRD — Ticket #205: Workflow publish history with rollback

## Problem
Since #204 a published workflow is one shared, linked `workflow_store` row. Every Publish / Republish overwrites its `lanes_json` + `prompts_json` in place, so a bad republish cannot be undone and older versions are gone.

## Goal
Keep every publish as a timestamped version. From any linked board the user can browse a workflow's versions, restore one as the current store version, or copy one onto the board as a separate workflow.

## Design lane?
Not needed. The UI is one more row button in `WorkflowsModal.vue` plus an inline list that reuses the existing row, `useRowConfirm` and `workflowBlockedTitle` patterns from the same modal and `WorkflowStoreSection.vue`.

## Current behaviour (verified in code)
- `workflow_store` table: `electron/storage/schema.ts:192`. No history.
- `publishWorkflow` (`electron/storage/stateRepository.ts:841`) runs in `this.transaction`, refuses `summary.unsaved` / `summary.updatePending`, then `upsertWorkflowStoreEntry` UPDATEs or INSERTs the row with `updated_at = publishedAt`, then `markWorkflowSynced`.
- `deleteWorkflowStoreEntry` (`:859`) deletes the row and unlinks boards.
- `addWorkflowFromStore` (`:870`) blocks when the entry is already linked on the board, checks the name, inserts the workflow, then `syncPromptsFromEntry` writes prompts **and links the new workflow to the entry** (`markWorkflowSynced`).
- Sync: a linked workflow is stale when `entry.updated_at > workflow.synced_at` (`boardsWithWorkflowUpdates`, `pullWorkflowUpdates`). Boards with unpublished edits (`hasUnpublishedEdits`: live lanes vs stored, or prompt fingerprint) are skipped and get "Get update".
- `PRAGMA foreign_keys = ON` is already set per connection (`stateRepository.ts:236`), so `ON DELETE CASCADE` works.
- IPC: `workflow-store:list|publish|delete|add|get-update` in `electron/ipcHandlers.ts:605-645`.

## Decisions
1. **Append-only history; current = newest row.** No `current_version_id`. Order `published_at DESC, rowid DESC` (rowid breaks same-millisecond ties).
2. **Version number** shown in the UI = position in ascending order (v1, v2, …), computed at read time. Not stored.
3. **Restore** = new version row copying the chosen one + overwrite `workflow_store.lanes_json`/`prompts_json` + bump `updated_at`, one transaction. The bump is what makes other linked boards pick it up under #204 sync. No new sync code.
4. **Restore also applies to the restoring board** in the same transaction (`applyWorkflowStoreEntry`), the same way publish leaves the publishing board synced. Without this the restoring board would show "Get update" for its own restore.
5. **Restore guards** (main process re-checks; renderer is not trusted): `assertNoAgentsRunning(normalized, 'Restore')`; refuse when the board's workflow has `updatePending`; refuse when `hasUnpublishedEdits` is true. This is stricter than publish's `unsaved` check on purpose: it also catches prompt-file edits, which restore would otherwise silently overwrite. Refuse restoring the version that is already current.
6. **Copy to board creates an UNLINKED workflow.** History is only reachable from boards that already hold the linked workflow, so `addWorkflowFromStore`'s "already on this board" check would always block, and a linked copy would be overwritten by the current version on the next sync. With `versionId`: skip the already-linked check, name the copy `<entry name> (v<N>)`, insert the workflow, write prompts, leave `store_entry_id` NULL. Same `assertWorkflowNameFree`, prompt-folder clash and `assertNoAgentsRunning` checks as add.
7. **Confirm only Restore** (`useRowConfirm`). Copy to board adds a new workflow and destroys nothing, so it runs on click.
8. **Delete** relies on `ON DELETE CASCADE`. Store delete tooltip gains "Its publish history is deleted too."
9. **Backfill** runs on every open, idempotent, no schema-version bump: for each `workflow_store` row with no versions, insert one with `published_by_project_path = origin_project_path`, `published_at = updated_at`.
10. **History payload is metadata only**; lanes/prompts stay in main (same rule as `workflow-store:list`).
11. **Publisher shown as board name**, resolved in the renderer from the projects list; fallback basename of the path.

## Requirements

### Storage — `electron/storage/schema.ts`
```sql
CREATE TABLE IF NOT EXISTS workflow_store_versions (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES workflow_store(id) ON DELETE CASCADE,
  lanes_json TEXT NOT NULL,
  prompts_json TEXT NOT NULL DEFAULT '{}',
  published_by_project_path TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS workflow_versions_by_entry ON workflow_store_versions (entry_id, published_at);
```
Backfill (in the repository open path, after `SCHEMA_SQL`):
```sql
INSERT INTO workflow_store_versions (id, entry_id, lanes_json, prompts_json, published_by_project_path, published_at)
SELECT <uuid>, s.id, s.lanes_json, s.prompts_json, s.origin_project_path, s.updated_at
FROM workflow_store s
WHERE NOT EXISTS (SELECT 1 FROM workflow_store_versions v WHERE v.entry_id = s.id)
```
SQLite has no UUID function: select the ids first and insert per row in JS with `randomUUID()`, or use `lower(hex(randomblob(16)))`. Either is fine; pick whichever reads cleaner.

### Repository — `electron/storage/stateRepository.ts`
- `publishWorkflow`: after `upsertWorkflowStoreEntry`, insert a version row (`entryId`, same lanes/prompts JSON, `projectPath`, `publishedAt`). Have `upsertWorkflowStoreEntry` return the JSON it wrote, or add a small `insertWorkflowVersion(entryId, lanesJson, promptsJson, projectPath, publishedAt)` helper used by publish, restore and backfill.
- `listWorkflowStoreHistory(entryId): WorkflowStoreVersion[]` newest first: `{ id, versionNumber, publishedAt, publishedByProjectPath, laneCount, isCurrent }`. `isCurrent` = first row.
- `restoreWorkflowStoreVersion(projectPath, workflowId, versionId, promptFiles): ProjectTrackerState`, inside `this.transaction`:
  1. `ensureActiveWorkflow`; `workflowRow`; workflow must have `store_entry_id`, and the version's `entry_id` must equal it ("That version belongs to another workflow.").
  2. Refuse `updatePending` ("The store has a newer version of this workflow. Get the update first."), `hasUnpublishedEdits` ("Save or publish this workflow's edits before restoring."), version already current ("This version is already current.").
  3. `publishedAt = now`; insert version row copying the chosen lanes/prompts with `published_by_project_path = projectPath`; UPDATE `workflow_store` lanes/prompts/`updated_at`.
  4. `applyWorkflowStoreEntry(projectPath, workflow, isActive, promptFiles)` — writes lanes + prompts and marks the board synced at the new `updated_at`.
- `addWorkflowFromStore(projectPath, entryId, promptFiles, versionId?)`: when `versionId` is set, load the version (must belong to `entryId`), skip the already-linked check, use name `<entry.name> (v<N>)`, build lanes via `boardLanesJson` with the version row, write prompts with `promptFiles.write` but do **not** call `markWorkflowSynced`. Split `syncPromptsFromEntry` so the write step can run without the link step.
- `deleteWorkflowStoreEntry`: no change (cascade).

### IPC — `electron/ipcHandlers.ts`
- `workflow-store:history { entryId }` → `listWorkflowStoreHistory`. Validate string.
- `workflow-store:restore { projectPath, workflowId, versionId }` → `assertScannedProjectPath`, `await assertNoAgentsRunning(normalized, 'Restore')`, `withPromptFiles(... restoreWorkflowStoreVersion)`.
- `workflow-store:add`: accept optional `versionId` (string or undefined; reject other types).

### Bridge wiring
`electron/preload.cts`, `src/shared/bridgeApi.ts`, `src/services/webBridge.ts`, `src/services/projectTrackerApi.ts`, `src/stores/projects.ts`:
- `listWorkflowStoreHistory(entryId)`
- `restoreWorkflowStoreVersion(projectPath, workflowId, versionId)` via `writeWorkflow`
- `addWorkflowFromStore(projectPath, entryId, versionId?)`
- `WorkflowStoreVersion` type in `src/shared/` next to `WorkflowStoreEntry`.

### UI — `src/components/WorkflowsModal.vue`
- **History** button right of Publish/Republish on every row.
  - No `storeEntryId` → disabled, title "Publish this workflow to start its history".
  - Otherwise toggles an inline list under the row (one open at a time), `aria-expanded`. Fetch on open; re-fetch after Publish, Restore or Get update while open.
- **History row**: `v<N> · <formatDateTime(publishedAt)> · <board name>`, plus a "Current" marker on `isCurrent`.
- **Restore** (not on the current row) via `useRowConfirm` (✓ confirm button, blur/Escape cancels, like Get update). Disabled with reason title when:
  - agents running → `workflowBlockedTitle('Restore', runningItems)`
  - `workflow.unsaved` → "Save this workflow's lane edits first"
  - `workflow.updatePending` → "Get the update first"
  - Enabled title: "Make this the current store version. Linked boards pick it up on next load."
- **Copy to board** on every row, no confirm. Disabled while agents run → `workflowBlockedTitle('Adding a workflow', runningItems)`. Title: "Add this version to this board as a new workflow".
- Errors from main (name clash, prompt edits, prompt-folder clash) surface through the existing `writeWorkflow` error path.

### UI — `src/components/WorkflowStoreSection.vue`
Delete title: "Delete from the store and its publish history. Boards using it keep their copy."

## Testing
- `electron/storage/stateRepository.test.ts`
  - Publish twice → two versions, newest first, `isCurrent` on newest, version numbers 1/2.
  - Restore v1 → third version with v1's lanes/prompts, `workflow_store.updated_at` bumped, restoring board synced (no `updatePending`), a second linked board becomes stale.
  - Restore refused: `updatePending`, unpublished lane edit, unpublished prompt edit, already current, version from another entry.
  - Delete entry → versions gone (cascade).
  - Backfill: a pre-existing store row with no versions gets exactly one; reopening adds none.
  - Copy to board with `versionId` → new unlinked workflow named `<name> (v1)` with v1 lanes/prompts; name clash still blocks.
- `electron/ipcHandlers.test.ts`: restore validates payload, blocks while agents run; add accepts/validates `versionId`.
- New `src/components/WorkflowsModal.test.ts`: History disabled + tooltip when unpublished; list renders newest first with Current marker and board name; Restore hidden on current row, disabled while agents run / unsaved / updatePending; Restore needs confirm; Copy to board calls store with `versionId`.
- Manual (isolated DB copy, per run-app-before-merge): publish twice from board A, restore from board B, check board A picks it up on switch, copy a version to a board, delete the entry and confirm history is gone.

## Out of scope
- Diffing versions.
- Pruning / version limits.
- Swimlane Store history.
- Renaming via restore: restore keeps the entry's current name.
