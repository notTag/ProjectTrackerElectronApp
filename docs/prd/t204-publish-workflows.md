# PRD — #204 Publish workflows to a cross-project store

Branch: `t204-new-workflows-should` · Worktree: `.worktrees/t204`

## Problem
Workflows (named lane sets) are per-board (`workflows` table, PK `(project_path, id)`). Single lanes can be shared via the Swimlane Store (`lane_store`, #146), but a whole workflow cannot: a workflow built on one board must be rebuilt lane by lane on every other board.

## Goal
Publish a workflow from one board into a global Workflow Store; any project can add it as its own workflow.

## Decisions
- PRD needed: yes — new table, 4 IPC channels, cross-project data flow.
- Design lane: not needed — UI is one row button, one info icon, one section that copies `SwimlaneStoreSection.vue` patterns. Goes straight to In Development.
- Publish button on every workflow row (not only newly created ones).
- Prompts (agent + orchestrator markdown) travel as content, same as lane store.
- **Linked, shared workflow (user decision, 2026-12-03).** A published workflow is one shared workflow. Every board holding it (the publisher and every board that added it) is linked to the same store entry. Any linked board may Republish; the store copy is the source of truth.
- **Propagation happens on Republish only (user decision).** Editing a prompt or lane on ProjectA changes nothing elsewhere until ProjectA republishes. After that, every other linked board applies the store copy the next time it loads the board or switches to the workflow. Changes are not pushed while a board is open.
- Example: ProjectA publishes Workflow1, and ProjectB adds it. ProjectA then edits the agent prompt for the "Backlog" lane and clicks Republish. When ProjectB switches to Workflow1, ProjectB's "Backlog" prompt file is the new one.
- **Store prompts win, but only when the board has no unpublished local edits** (see Sync). This replaces the earlier draft's write-only-missing-files rule: an added workflow must not silently keep the old board's prompts.
- Prompt folder clash on add (the ticket's `laneFolderName` check, kept): prompt folders are per lane name per board, so they are shared with the board's other workflows. Add is blocked when a lane's folder already has a prompt file whose content differs from the published one. If the file is missing or identical, add is allowed.
- Republish = upsert keyed by the workflow's `store_entry_id` link (not origin path), so ProjectB's republish updates the same entry ProjectA created.
- Workflow **name** is not synced; each board keeps its local name (avoids name collisions on pull).

## UX

### Workflows modal — title
- `<h2>` "Workflows" gets `InfoTip` (`src/components/InfoTip.vue`, already keyboard-accessible + `aria-describedby`) to its right.
- Text: see "Info tip text" below.

### Workflow rows
- Row `<li>` becomes: existing select button (flex: 1) + new `Publish` button to its right. Publish must be a sibling, not nested in the select button (no nested buttons).
- Labels / states:
  | State | Label | Disabled | Title |
  |---|---|---|---|
  | never published | Publish | no | "Copy this workflow to the Workflow Store" |
  | published | Republish | no | "Published <formatDateTime(updatedAt)>. Publish again to update the store copy." |
  | `workflow.unsaved` | (as above) | yes | "Save this workflow's lane edits first" |
  | workflow has 0 lanes | (as above) | yes | "Add lanes before publishing" |
  | store copy newer than this board's copy (`entry.updatedAt > workflow.syncedAt`) | Republish | yes | "The store has a newer version (<date>). Get the update first." |
- Linked + store newer + local edits kept it from auto-applying → extra `Get update` button (row confirm ✓, `danger` style). Title: "Replace this board's lanes and prompts with the store version. Local edits to this workflow are lost."
- `aria-label`: `Publish <name>` / `Republish <name>` / `Get update for <name>`.
- Published state = `workflow.storeEntryId` set and that entry still exists.
- Publishing does not close the modal; errors shown as `field-hint field-error` like the store section.

### Published Workflows section
- New `src/components/WorkflowStoreSection.vue`, rendered in `WorkflowsModal.vue` above `SwimlaneStoreSection`. Heading "Published Workflows".
- Empty state: "No published workflows yet. Use Publish next to a workflow."
- Row: name + summary `<origin folder> · <n> lanes · updated <date>`; tooltip with id, origin path, created/updated (copy `entryDetails`).
- Buttons `−` (delete from store) and `+` (add to this board), both through `useRowConfirm` + ✓ confirm, identical to Swimlane Store.
- Add blocked (disabled + title) when:
  1. `workflowNameProblem(entry.name, boardWorkflows(board))` non-empty → that message.
  2. `agentsRunning` → `WORKFLOW_SWITCH_BLOCKED_TITLE`.
  3. A workflow on this board is already linked to the entry → "Already on this board as <name>".
  4. Prompt folder clash (see Decisions) → `Another lane here already has a different prompt in the "<folder>" folder`. The renderer can't read files, so the list call returns per-board clash info, or the add call fails with that message. Implementer picks one; the main process check is required either way.
- Delete from store: linked workflows on every board are unlinked (`store_entry_id = NULL`), keeping their lanes and prompts. Confirm title: "Delete from the store. Boards using it keep their copy."

### Info tip text
"A workflow is a named set of swimlanes (with their agent prompts) for this board. Switch between them to change how tickets flow. Publish shares a workflow with every project. Any project that has it can Republish its edits, and the others pick them up the next time they open it."

## Sync (pull on load / switch)
Runs in the main process when a board's state loads and before `switchWorkflow` activates a linked workflow. For each linked workflow on the board where `entry.updatedAt > workflow.synced_at`:
1. Skip, and leave it pending, if agents are running on the board or the workflow is active and `unsaved`.
2. Local-edit check: for each lane, hash the current prompt files and compare them with `workflow.prompt_hashes_json` (written at the last sync or publish). Any mismatch means unpublished local prompt edits: do **not** apply. The row shows `Get update` (UX above). Never overwrite unpublished edits silently.
3. Otherwise apply: replace `lanes_json` (and live `swim_lanes` if active, same path as switch), overwrite the lanes' prompt files with the store markdown, and set `synced_at = entry.updatedAt` and new `prompt_hashes_json`.
- Lanes removed upstream: tickets in a removed lane follow the existing rule for deleting a lane or switching workflows (check what `switchWorkflow` does with tickets whose lane is missing, and reuse it).
- Publish and Republish also set `synced_at` and `prompt_hashes_json` on the publishing board.

## Data

### Table (`electron/storage/schema.ts`)
```sql
-- Global workflow presets (#204). lanes_json holds the workflow's stored lanes,
-- stripped like lane_store.lane_json; prompts_json maps lane id -> {agent, orchestrator}.
CREATE TABLE IF NOT EXISTS workflow_store (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  origin_project_path TEXT NOT NULL,
  name TEXT NOT NULL,
  lanes_json TEXT NOT NULL,
  prompts_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```
- `workflow_id` / `origin_project_path` = first publisher, display only.
- New `workflows` columns (add via the existing added-columns list, `schema.ts` ~line 232):
  - `store_entry_id TEXT` — link; NULL = not published.
  - `synced_at TEXT` — store `updated_at` this board last applied/published.
  - `prompt_hashes_json TEXT NOT NULL DEFAULT '{}'` — lane id → `{agent, orchestrator}` sha256 at last sync.
- Lane stripping: always drop machine-specific `auto_run_host`, `auto_run_remote_paths_json`, `orchestrator_host`. Keep lane order and `graph_position_json` (a whole workflow has a meaningful graph layout, unlike a single store lane). Factor the field-drop out of `saveLaneToStore` into one helper both use.

### Shared type (`src/shared/projectTypes` / board types)
```ts
type WorkflowStoreEntry = {
  id: string; workflowId: string; originProjectPath: string; name: string
  laneCount: number; createdAt: string; updatedAt: string
}
```
List returns metadata only (no lanes/prompts) — renderer never needs the payload.

## Main process

### Repository (`electron/storage/stateRepository.ts`, next to `saveLaneToStore`)
- `listWorkflowStore(): WorkflowStoreEntry[]` — order `lower(name), origin_project_path, id`.
- `publishWorkflow(projectPath, workflowId, prompts)` — in one transaction: load workflow row; refuse if missing, unsaved (active workflow whose live lanes differ from `lanes_json` — use the same check that powers `workflow.unsaved`), or 0 lanes; upsert by `store_entry_id` (keep `id` + `created_at`, bump `updated_at`; refuse if `updatePending`).
- `deleteWorkflowStoreEntry(entryId)`.
- `addWorkflowFromStore(projectPath, entryId, writePrompts)` — transaction: re-check `workflowNameProblem` against board workflows (renderer check is not trusted); append a `workflows` row (new id, `position = max+1`, `lanes_json` from entry); does **not** change active workflow or `swim_lanes`. Call `writePrompts({laneName, agentMarkdown, orchestratorMarkdown})` per lane.
- Lane ids inside the added workflow: keep entry lane ids (they're scoped to the new workflow's `lanes_json`). If the implementer finds lane ids must be board-unique (tickets reference `lane_id`), regenerate ids and remap `next_lane`/move-rule references; check `cloneWorkflow` for the existing convention and follow it.

### IPC (`electron/ipcHandlers.ts`) — mirror `lane-store:*`
- `workflow-store:list`
- `workflow-store:publish {projectPath, workflowId}` — `assertScannedProjectPath`; for each lane in the workflow's `lanes_json`, read prompts with the same `readMarkdown` logic as `lane-store:save` (extract it to a shared local fn instead of copying).
- `workflow-store:delete {entryId}`
- `workflow-store:add {projectPath, entryId}` — check prompt-folder clash (differing content → throw), then write published prompts per lane, roll back written files on throw (same try/catch as `lane-store:add`).

### Bridge
`electron/preload.cts`, `src/shared/bridgeApi.ts`, `src/services/webBridge.ts`, `src/services/projectTrackerApi.ts`: `listWorkflowStore`, `publishWorkflow`, `deleteWorkflowStoreEntry`, `addWorkflowFromStore`.

### Store (`src/stores/projects.ts`)
- `workflowStoreEntries` state, loaded with the lane store.
- Actions: `loadWorkflowStore`, `publishWorkflow`, `deleteWorkflowStoreEntry`, `addWorkflowFromStore` (refresh board state after add).

### Sync additions
- Repository: `publishWorkflow` upserts by `store_entry_id` (insert + set link when NULL); `addWorkflowFromStore` sets the link + `synced_at` + hashes; `deleteWorkflowStoreEntry` nulls links; new `pullWorkflowUpdates(projectPath, readPromptHashes, writePrompts)` and `forceWorkflowUpdate(projectPath, workflowId, writePrompts)`.
- IPC: `workflow-store:get-update {projectPath, workflowId}` for the Get update button; pull wired into board load + `workflow:switch`.
- `WorkflowSummary` gains `storeEntryId`, `syncedAt`, `updatePending` (store newer and not applied).

## Acceptance criteria
1. Each workflow row shows Publish/Republish to the right of name / ticket count / ✓.
2. Publish copies stored lanes + each lane's agent/orchestrator markdown into `workflow_store`.
3. "Published Workflows" section lists all entries in every project's Workflows modal.
4. Add creates a new workflow on the target board with same lanes + prompts; active workflow unchanged.
5. Add disabled with reason on name collision (`workflowNameProblem`) or running agent (`WORKFLOW_SWITCH_BLOCKED_TITLE`); main process re-checks name.
6. Republish from same board updates the entry (no duplicate row).
7. Publish disabled while workflow unsaved; title says Save first.
8. Entries deletable via row confirm.
9. Source row reads "Republish" with last-published time in title once published.
10. Info icon after "Workflows" title, hover + keyboard focus, `aria-describedby`.
11. Add is blocked on a prompt folder that holds a *different* prompt; otherwise the published prompts are written.
12. ProjectA edits a lane prompt in Workflow1 and republishes → ProjectB's Workflow1 has that prompt after ProjectB reloads or switches to it. Without republish, ProjectB is unchanged.
13. ProjectB edits Workflow1 and republishes → ProjectA gets it the same way (same store entry, no new row).
14. A board with unpublished local prompt or lane edits is never silently overwritten. It shows `Get update` and Republish stays disabled until it takes the update.
15. Deleting the store entry leaves every board's copy intact and unlinked.

## Tests
- Repository (`electron/storage/*.test.ts`): publish inserts; republish upserts (same id, `created_at` kept, `updated_at` bumped, row count 1); publish refuses unsaved / empty / unknown workflow; add appends workflow, active unchanged, rejects name collision; delete removes.
- IPC: add writes published prompts, blocks on differing existing prompt, rolls back on failure.
- Sync: A republish → B pull applies lanes + prompts; B local prompt edit → pull skipped, `updatePending`; Get update overwrites; B republish updates same entry and A pulls it; delete unlinks.
- `WorkflowsModal` spec: Publish vs Republish label; disabled + title when unsaved; info tip present with `aria-describedby`.
- `WorkflowStoreSection` spec: add disabled on name collision and agents running; delete/add confirm flow.
- Run app on isolated DB copy (memory: run-app-before-merge): publish on board A, add on board B, verify lanes + prompt files.

## Out of scope
Pushing changes without a Republish, or while a board is open (watchers); merging concurrent edits (the last republish wins, and a pending update blocks republishing); syncing names; cross-machine/user sharing; versioning/history; Swimlane Store changes; rename-on-add (user renames on source and republishes, or deletes the clash).
