# PRD: Ticket #226, Audit the DB schema for normalization and denormalization opportunities

Status: Idea → **PRD** (Open Questions: 0)
Branch: `t226-audit-the-db`
Worktree: `.worktrees/t226` (recorded on the ticket)

## Context
This audit covers the Project Tracker SQLite schema (`electron/storage/schema.ts`, `rowMappers.ts`, `stateRepository.ts`). It looks for:
- **Normalization candidates:** the same fact stored in two places that can drift apart.
- **Denormalization candidates:** hot-path work (board load, poll, refresh after an outside write) that a stored copy would make simpler or faster.

Finding neither is a valid result. Nothing is proposed just to fill the report.

## Acceptance criteria
- [x] Every table and every `*_json` column reviewed (see Coverage below).
- [x] Written report, one entry per finding, giving table/column, direction, the problem today, the proposed change with its migration risk, and a do/skip call.
- [x] Each "do" finding has a follow-up ticket: #231 (D1), #232 (D2), both in Backlog.
- [x] No schema changes in this ticket.

## Out of scope
- Making schema changes.
- The default orchestrator prompt (separate ticket). See S4.

## Method
- Read the schema at `a0ec581` (`SCHEMA_VERSION = 8`), all row mappers, and every read and write path in `StateRepository`.
- Traced where each duplicated value is written and read in `src/` (stores, shared logic, views).
- Hot path: `getState()` → `readProjects` + `readBoards` runs on app load and after every outside write. The 10-second poll only compares `PRAGMA data_version`, which is header-only and free. A micro-benchmark (`node:sqlite`, in-memory, parse included, mean of 20 runs) sized the JSON columns:

| Scenario | `SELECT * tickets` + parse | Same without `agent_run_json` | `structuredClone` of the result | Parse all `workflows.lanes_json` |
|---|---|---|---|---|
| 300 tickets, no run output, 3 workflows × 10 lanes | 1.3 ms | 0.9 ms | 0.6 ms | 0.1 ms |
| 300 tickets, 4 KB output each | 2.9 ms | 0.9 ms | 1.5 ms | 0.1 ms |
| 2,000 tickets, 4 KB output each | 16.6 ms | 6.3 ms | 11.5 ms | 0.1 ms |
| 2,000 tickets, 20 KB output each, 20 workflows × 20 lanes with 8 KB prompts | 57 ms | 6.6 ms | 59 ms | 6.3 ms |

At today's scale (a few hundred tickets per board) none of these costs is noticeable. That is the main reason every denormalization candidate below is a skip.

## Summary
**Two "do" findings**, both the same shape: a project flag is stored both on the `projects` row and in `project_paths`, and the two copies already disagree in ways the UI shows. Everything else is either a deliberate, already-maintained denormalization (`closed_at`, store names, lane-scoped stamps) or too cheap to be worth a migration.

| # | Table / column | Direction | Call |
|---|---|---|---|
| D1 | `projects.status = 'hidden'` ↔ `project_paths (kind='hidden')` | normalize | **do** |
| D2 | `projects.source` ↔ `project_paths (kind='third_party')` | normalize | **do** |
| S1 | `tickets.agent_run_json` (`output`) | split off the hot row | skip |
| S2 | `workflows.lanes_json` (active workflow) ↔ `swim_lanes` | keep the two copies; don't store `unsaved` | skip |
| S3 | `lane_store` / `workflow_store` payload ↔ newest `*_versions` row | normalize | skip |
| S4 | `swim_lanes.orchestrator_prompt` / `current_agent_orchestrator_prompt` / `default_agent_orchestrator_prompt` / dormant `orchestrator_prompt_override` | normalize | skip (out of scope) |
| S5 | `tickets.closed_at` (trigger-maintained) | existing denormalization | keep |
| S6 | `swim_lanes.is_unassigned` ↔ `id = 'unassigned'` | normalize | skip |
| S7 | Lane-scoped stamps: `tickets.move_rules_passed_lane_id`, `ready_lane_id`, `lane_position_lane_id`, `agent_run_json.laneId` | none | keep |
| S8 | `lane_store.name` ↔ `name` inside `lane_json`; `workflow_store.name` is the only copy | existing denormalization | keep |
| S9 | `tickets.images_json` (absolute paths) | normalize | skip |
| S10 | Other JSON list/object columns | normalize into child tables | skip |
| S11 | Dormant columns `orchestrator_prompt_override`, `waits_for_pull_request_merge` | cleanup | skip |
| S12 | `projects.status = 'archived'` vs `projects.archived` | none | keep |

## "Do" findings

### D1. Hidden is stored twice: `projects.status = 'hidden'` and `project_paths(kind='hidden')`
- **Direction:** normalize.
- **Problem today:** `isProjectHidden` (`src/shared/projectFilters.ts:12`) is `status === 'hidden' || hiddenPaths.includes(path)`. `setStatus` (`src/stores/projects.ts:975`) keeps both copies in step: it adds or removes the path to match the chosen status. `toggleHidden` (`:998`) updates them separately:
  - `toggleHidden` adds or removes the path based on `hiddenPaths`, then flips the status based on `status`.
  - When the copies disagree (status set to `hidden` by an agent or the `sqlite3` CLI, older data, or a hidden-path entry edited on its own), clicking the Hidden checkbox swaps which copy says hidden. The project stays hidden, so the checkbox looks broken.
  - Concrete case: `UPDATE projects SET status='hidden'` from the CLI → Dashboard → untick Hidden → the path gets added, status becomes `unknown` → still hidden.
  - The scanner and scan merge (`projectScanner.ts`, `mergeScannedProjects`) treat hidden paths as subtrees (`isInsideAny`), but `isProjectHidden` matches exact paths only. A project under a hidden parent directory is carried over as hidden yet shows as visible.
- **Proposed change:** make `project_paths(kind='hidden')` the only store. Stop writing `status = 'hidden'`. `isProjectHidden` uses the same subtree rule as the scanner. The "hidden" status filter chip becomes a derived pseudo-status:
    - `matchesStatus` in `projectMatchesFilters` treats `'hidden'` as `isProjectHidden`, not as `project.status === 'hidden'`. Without this, ticking only the hidden chip shows an empty list, because every hidden project now has status `unknown`.
    - `setStatus('hidden')` from the status dropdown writes the path and leaves the status alone.
  - Outside writers (agents, the `sqlite3` CLI, an older app during the overlap release) may still write `status = 'hidden'`. On load, move any such row into `project_paths` and reset its status, so these later writes still hide the project instead of being ignored.
  - Un-hiding a project that is hidden only because of a hidden parent directory: removing its exact path does nothing. The Hidden checkbox is shown ticked and disabled, with the parent path named, so the user un-hides the parent.
  - Migration (one-time, versioned like `seedClosingLanesOnce`): `INSERT OR IGNORE INTO project_paths (kind, path) SELECT 'hidden', path FROM projects WHERE status = 'hidden'; UPDATE projects SET status = 'unknown' WHERE status = 'hidden';`
- **Migration risk:** low. The data moves into the copy that already exists, and the projects stay hidden. The project's status from before it was hidden is lost, but today's toggle already overwrites it with `unknown`. Keep `'hidden'` in `ProjectStatus` and `ipcValidators` for one release so an older app sharing the file still validates.
- **Recommendation:** **do.**

### D2. Third-party is stored twice: `projects.source` and `project_paths(kind='third_party')`
- **Direction:** normalize.
- **Problem today:**
  - `source` is computed once at scan time from third-party paths, using the subtree rule (`projectScanner.ts:156`). After that it's a stale copy.
  - `toggleThirdParty` (`src/stores/projects.ts:1018`) only edits `thirdPartyPaths`. The Dashboard checkbox (`DashboardView.vue:649`) reads the paths, while the meta label (`DashboardView.vue:540`) reads `project.source`.
  - Concrete case: tick Third-party on a project → the checkbox says third-party, the label still says `first-party` until the next scan.
  - The predicates also disagree: the scanner uses subtrees, while `isProjectThirdParty` (`projectFilters.ts:15`) matches exact paths. A project under a third-party parent folder is labelled `third-party` but missing from the "third-party only" filter and the dashboard count.
  - `source` is also used to pick the first first-party project on the first scan (`src/shared/projects.ts:136`).
- **Proposed change:** derive `source` when reading, from `project_paths(kind='third_party')` with the subtree rule. Use one shared predicate for the scanner, the filter, the count and the label. A project marked third-party only through a parent directory shows its Third-party checkbox ticked and disabled, naming the parent, the same as D1. Stop trusting the stored column: keep it written for older readers, since migrations are additive only, but never read it.
- **Migration risk:** low. No data moves, because the paths table is already the input. Labels may change for projects whose stored `source` was stale, and that change is the fix.
- **Recommendation:** **do.**

## "Skip" / "keep" findings

### S1. `tickets.agent_run_json`: headless run output on the hot row
- **Direction:** move `output` into its own table (vertical split), loaded when a ticket modal opens.
- **Problem today:** `output` holds the run's stdout (up to 10 MB per attempt, `AGENT_RUN_MAX_OUTPUT_BYTES`; retries are concatenated). Every `getState` parses it for every ticket, and the renderer IPC and `baseline` clone copy it. Measured cost is 2 ms at 300 tickets × 4 KB and about 115 ms (parse plus clone) at 2,000 tickets × 20 KB. Terminal-mode runs store no output, so real boards sit near the cheap end.
- **Proposed change if needed:** an `agent_run_outputs(ticket_id, at, output)` table, with `agent_run_json` keeping only status metadata.
- **Migration risk:** medium. Every reader of `agentRun.output` (modal, completion handling, orchestrator) would need an async fetch, and per-field merge on save gets a second table.
- **Recommendation:** skip. Revisit if a board load profile shows `readBoards` above roughly 50 ms.

### S2. `workflows.lanes_json` for the active workflow vs live `swim_lanes`
- **Direction:** the two copies are deliberate (stored copy vs working copy, "Save to Store"). The denormalization candidate is a stored `unsaved` flag instead of recomputing `sameLaneRows` in `workflowSummaries` on every `getState`.
- **Problem today:** no drift. The cost is 0.1 ms for 3 × 10 lanes and 6 ms at an extreme 20 × 20 lanes with 8 KB prompts. A stored flag would itself drift, because agents edit `swim_lanes` through the CLI and no app code runs to clear it.
- **Side note, not schema:** `readBoards` reruns `SELECT * FROM swim_lanes` per board inside `workflowSummaries`, and `laneStoreLinksOf` does one `lane_store` lookup per linked lane (N+1). Both could reuse rows already read. That is query tidy-up for the storage code, not a schema change.
- **Recommendation:** skip.

### S3. Store entry payload duplicates its newest version row
- **Tables:** `lane_store.lane_json/agent_markdown/orchestrator_markdown` ↔ newest `lane_store_versions`; `workflow_store.lanes_json/prompts_json` ↔ newest `workflow_store_versions`.
- **Direction:** normalize (the entry would point at a `current_version_id`).
- **Problem today:** no observed drift. Publish and restore write both copies in one `BEGIN IMMEDIATE` transaction, and startup backfills any entry with no version (`backfillLaneStoreVersions`, `backfillWorkflowVersions`). The cost is storage only, a few KB per entry.
- **Migration risk:** medium. Publish, restore, history `isCurrent`, list and fingerprint paths all change for no user-visible gain.
- **Recommendation:** skip.

### S4. Orchestrator prompt columns on `swim_lanes`
- `orchestrator_prompt` (legacy lane instructions), `current_agent_orchestrator_prompt`, `default_agent_orchestrator_prompt` and dormant `orchestrator_prompt_override` all hold overlapping orchestrator text. `LaneSettingsModal` clears `orchestrator_prompt` whenever the other two are saved. All of these columns are also copied into every `workflows.lanes_json` and store payload.
- **Recommendation:** skip here. It belongs to the default-orchestrator-prompt ticket, which is out of scope.

### S5. `tickets.closed_at`, a trigger-maintained denormalization
- Derivable from `ticket_lane_visits` + `swim_lanes.closes_ticket`, but stored so the metrics query (`closedTicketMetrics`) is one indexed aggregate. It is kept correct by triggers (`CLOSED_AT_TRIGGERS_SQL`) that also fire on CLI writes, and by `replaceLiveLanes` for workflow swaps.
- **Known approximation:** flagging a lane after the fact backdates to `COALESCE(updated_at, created_at)`, although `ticket_lane_visits.entered_at` is now available and more exact. That's a precision tweak, not a schema problem.
- **Recommendation:** keep as is.

### S6. `swim_lanes.is_unassigned` duplicates `id = 'unassigned'`
- `upsertLaneRow` derives the flag from the id, but `insertLaneRow` (workflow swap) copies whatever the JSON snapshot holds. Drift needs a hand-written row, and the effect is cosmetic (the column would show as an ordinary lane).
- Removing it would mean rewriting every `is_unassigned` filter and every stored snapshot. A CHECK constraint can't be added with `ALTER`.
- **Recommendation:** skip.

### S7. Lane-scoped stamps on `tickets`
- `move_rules_passed_lane_id`, `ready_lane_id`, `lane_position_lane_id` and `agent_run_json.laneId` record the lane where a fact became true. They are valid only while `lane_id` still matches, so a CLI move invalidates them without any cleanup code. This is the right design for a DB with outside writers. `lane_position` also has a clearing trigger.
- **Recommendation:** keep.

### S8. Store `name` columns
- `lane_store.name` copies the name inside `lane_json` so `ORDER BY lower(name)` works without parsing JSON. Its only writer, `writeLaneStorePayload`, sets both together, except that an empty payload name keeps the old column value (`COALESCE(NULLIF(?, ''), name)`). That difference is intended: it keeps a list label.
- `workflow_store.name` is not a copy. `lanes_json` and `prompts_json` hold no workflow name, and the column is the only place it is stored (`upsertWorkflowStoreEntry` writes it from `workflow.name`).
- **Recommendation:** keep.

### S9. `tickets.images_json` stores absolute paths
- Each entry is `<userData>/attachments/<ticketId>/<uuid>/<file>`. The root and ticket id are derivable, and only `<uuid>/<file>` is real data. If `userData` moved, `resolveAttachmentPath` would reject every stored path.
- The files themselves are local to one machine, though. Relative paths wouldn't make images work on another machine or with the cloud DB (t78) without moving the files too.
- **Recommendation:** skip for now. Fold it into t78 if attachments ever move off the local disk.

### S10. Other JSON columns: no change
- Never filtered, joined or aggregated in SQL; always read and written whole with their row:
  - `projects.github_json`
  - `swim_lanes.graph_position_json`, `auto_run_remote_paths_json`, `next_lane_rules_json`
  - `tickets.labels_json`, `checklist_json`, `external_links_json`, `next_lane_rules_json`
  - `user_settings` JSON values (`board_preferences`, `snapshot_failures`, `machines`, `remote_repo_paths`)
- Dangling lane ids inside `next_lane_rules_json` are filtered on read (`usableNextLaneRules`) and trimmed on lane delete (`withoutRulesToLane`). Child tables would add no foreign keys anyway, because lane ids deliberately aren't foreign keys (virtual unassigned lane).
- **Recommendation:** skip. Revisit `labels_json` only if label filtering moves into SQL.

### S11. Dormant columns
- `swim_lanes.orchestrator_prompt_override` and `waits_for_pull_request_merge` are no longer read. They still travel inside every workflow snapshot and store payload, but they're tiny and the additive-only policy is deliberate.
- **Recommendation:** skip.

### S12. `projects.status = 'archived'` vs `projects.archived`
- They mean different things: a user-chosen status label vs "its scan directory was removed, hide everywhere". They are independent, so nothing can drift. The names are confusing, but that's a naming issue, not a schema one.
- **Recommendation:** keep.

## Coverage
Tables: `schema_meta`, `users`, `projects`, `project_members`, `swim_lanes`, `tickets`, `project_paths`, `user_paths`, `user_settings`, `workflows`, `lane_store`, `lane_store_versions`, `workflow_store`, `workflow_store_versions`, `ticket_lane_visits`. All 15 were reviewed. `schema_meta`, `users`, `project_members`, `user_paths` and `ticket_lane_visits` have no findings.

JSON columns:

| Column | Covered in |
|---|---|
| `projects.github_json` | S10 |
| `swim_lanes.graph_position_json` | S10 |
| `swim_lanes.auto_run_remote_paths_json` | S10 |
| `swim_lanes.next_lane_rules_json` | S10 |
| `tickets.labels_json` | S10 |
| `tickets.checklist_json` | S10 |
| `tickets.agent_run_json` | S1 |
| `tickets.external_links_json` | S10 |
| `tickets.images_json` | S9 |
| `tickets.next_lane_rules_json` | S10 |
| `workflows.lanes_json` | S2 |
| `lane_store.lane_json` | S3 |
| `lane_store_versions.lane_json` | S3 |
| `workflow_store.lanes_json` | S3 |
| `workflow_store.prompts_json` | S3 |
| `workflow_store_versions.lanes_json` | S3 |
| `workflow_store_versions.prompts_json` | S3 |

## Follow-up tickets (created in Backlog)
1. **#231 Hidden projects: one source of truth (`project_paths`)** (from D1). Migrate `status='hidden'` rows into `project_paths(kind='hidden')`, stop writing the status, and make `isProjectHidden` use the scanner's subtree rule. Acceptance:
   - Toggling Hidden on a project's own path always flips visibility, even when the copies started out disagreeing.
   - The "hidden" status filter chip lists hidden projects.
   - `status = 'hidden'` written from outside the app still hides the project after the next load.
   - A project under a hidden parent directory shows as hidden.
2. **#232 Third-party: derive `source` from `project_paths`** (from D2). Use one subtree predicate for the scanner, filter, count and label, and read `source` from the paths, not the stored column. Acceptance:
   - Toggling Third-party on a project's own path updates the meta label at once.
   - A project under a third-party parent directory is counted and filtered as third-party.

## Open questions
None.
