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
- Prompt folder clash on add: do **not** block (every board has lanes like "Backlog"). Write only missing prompt files (`writeMissingLaneMarkdown`, same as `lane-store:add`); existing files are kept. Ticket note's "reuse `laneFolderName` check" is satisfied by this write-missing rule, not a hard block.
- Republish = upsert keyed by `(origin_project_path, workflow_id)`.

## UX

### Workflows modal — title
- `<h2>` "Workflows" gets `InfoTip` (`src/components/InfoTip.vue`, already keyboard-accessible + `aria-describedby`) to its right.
- Text: "A workflow is a named set of swimlanes (with their agent prompts) for this board. Switch between them to change how tickets flow. Publish copies a workflow to a shared store so any project can add it as its own workflow. Later edits here are not pushed out until you publish again."

### Workflow rows
- Row `<li>` becomes: existing select button (flex: 1) + new `Publish` button to its right. Publish must be a sibling, not nested in the select button (no nested buttons).
- Labels / states:
  | State | Label | Disabled | Title |
  |---|---|---|---|
  | never published | Publish | no | "Copy this workflow to the Workflow Store" |
  | published | Republish | no | "Published <formatDateTime(updatedAt)>. Publish again to update the store copy." |
  | `workflow.unsaved` | (as above) | yes | "Save this workflow's lane edits first" |
  | workflow has 0 lanes | (as above) | yes | "Add lanes before publishing" |
- `aria-label`: `Publish <name>` / `Republish <name>`.
- Published state = a store entry exists with `originProjectPath === projectPath && workflowId === workflow.id`.
- Publishing does not close the modal; errors shown as `field-hint field-error` like the store section.

### Published Workflows section
- New `src/components/WorkflowStoreSection.vue`, rendered in `WorkflowsModal.vue` above `SwimlaneStoreSection`. Heading "Published Workflows".
- Empty state: "No published workflows yet. Use Publish next to a workflow."
- Row: name + summary `<origin folder> · <n> lanes · updated <date>`; tooltip with id, origin path, created/updated (copy `entryDetails`).
- Buttons `−` (delete from store) and `+` (add to this board), both through `useRowConfirm` + ✓ confirm, identical to Swimlane Store.
- Add blocked (disabled + title) when:
  1. `workflowNameProblem(entry.name, boardWorkflows(board))` non-empty → that message.
  2. `agentsRunning` → `WORKFLOW_SWITCH_BLOCKED_TITLE`.
- Entries published from the current board are listed too (add still blocked by name collision, which is the honest reason).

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
  updated_at TEXT NOT NULL,
  UNIQUE (origin_project_path, workflow_id)
);
```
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
- `publishWorkflow(projectPath, workflowId, prompts)` — in one transaction: load workflow row; refuse if missing, unsaved (active workflow whose live lanes differ from `lanes_json` — use the same check that powers `workflow.unsaved`), or 0 lanes; upsert by `(origin_project_path, workflow_id)` (keep `id` + `created_at`, bump `updated_at`).
- `deleteWorkflowStoreEntry(entryId)`.
- `addWorkflowFromStore(projectPath, entryId, writePrompts)` — transaction: re-check `workflowNameProblem` against board workflows (renderer check is not trusted); append a `workflows` row (new id, `position = max+1`, `lanes_json` from entry); does **not** change active workflow or `swim_lanes`. Call `writePrompts({laneName, agentMarkdown, orchestratorMarkdown})` per lane.
- Lane ids inside the added workflow: keep entry lane ids (they're scoped to the new workflow's `lanes_json`). If the implementer finds lane ids must be board-unique (tickets reference `lane_id`), regenerate ids and remap `next_lane`/move-rule references; check `cloneWorkflow` for the existing convention and follow it.

### IPC (`electron/ipcHandlers.ts`) — mirror `lane-store:*`
- `workflow-store:list`
- `workflow-store:publish {projectPath, workflowId}` — `assertScannedProjectPath`; for each lane in the workflow's `lanes_json`, read prompts with the same `readMarkdown` logic as `lane-store:save` (extract it to a shared local fn instead of copying).
- `workflow-store:delete {entryId}`
- `workflow-store:add {projectPath, entryId}` — `writeMissingLaneMarkdown` per lane, roll back written files on throw (same try/catch as `lane-store:add`).

### Bridge
`electron/preload.cts`, `src/shared/bridgeApi.ts`, `src/services/webBridge.ts`, `src/services/projectTrackerApi.ts`: `listWorkflowStore`, `publishWorkflow`, `deleteWorkflowStoreEntry`, `addWorkflowFromStore`.

### Store (`src/stores/projects.ts`)
- `workflowStoreEntries` state, loaded with the lane store.
- Actions: `loadWorkflowStore`, `publishWorkflow`, `deleteWorkflowStoreEntry`, `addWorkflowFromStore` (refresh board state after add).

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
11. Existing prompt files on the target board are never overwritten by add.

## Tests
- Repository (`electron/storage/*.test.ts`): publish inserts; republish upserts (same id, `created_at` kept, `updated_at` bumped, row count 1); publish refuses unsaved / empty / unknown workflow; add appends workflow, active unchanged, rejects name collision; delete removes.
- IPC: add writes missing prompt files only; rolls back on failure.
- `WorkflowsModal` spec: Publish vs Republish label; disabled + title when unsaved; info tip present with `aria-describedby`.
- `WorkflowStoreSection` spec: add disabled on name collision and agents running; delete/add confirm flow.
- Run app on isolated DB copy (memory: run-app-before-merge): publish on board A, add on board B, verify lanes + prompt files.

## Out of scope
Live sync to boards that added a workflow; cross-machine/user sharing; versioning/history; Swimlane Store changes; rename-on-add (user renames on source and republishes, or deletes the clash).
