# PRD — #214 Time metrics per swimlane

- Branch: `t214-time-metrics-per`
- Worktree: `.worktrees/t214`
- Labels: feature, ui, storage, metrics
- Design: not needed. Reuses the existing card field row, the modal `<details>` accordion (#184) and a plain two-column table.

## Problem

Nothing records how long a ticket sits in each lane, so nobody can see where work stalls. Users want:

1. On the card: time in the current lane.
2. In the ticket modal: total time per lane, for every lane the ticket has been in.

Lanes change from many places: drag, modal lane picker, Next Lane, move rules, GitHub import, and agents writing `lane_id` through the sqlite3 CLI, sometimes while the app is closed. App code cannot see all of these. SQLite triggers can, which is how `closed_at` already works (`CLOSED_AT_TRIGGERS_SQL`, `electron/storage/schema.ts`).

## Goals

- Every lane change is timed, wherever it came from.
- Card shows time in the current lane, refreshed at least once a minute.
- Modal shows per-lane totals. Returning to a lane adds to its existing row.
- Both views can be hidden with the existing field toggles.

## Non-goals

- Board-wide reports, averages, cycle time charts.
- Business hours or paused timers. Time is wall clock.
- Editing or resetting recorded time.
- History from before this ships.
- Any change to the agent prompt. This is display only.

## User stories

- As a board user, I see `3d 4h` on a card and know the ticket has been stuck in this lane for three days.
- As a board user, I open a ticket and see it spent `2d 1h` in PRD, `5h 10m` in In Development (twice, summed) and `40m` so far in Merge Request Review.
- As a user who doesn't want the clutter, I turn off "Time in lane" in Ticket card display, or "Time in lanes" in the modal's fields menu.

## Data model

New table in `electron/storage/schema.ts`:

```sql
CREATE TABLE IF NOT EXISTS ticket_lane_visits (
  id INTEGER PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  lane_id TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  left_at TEXT
);
CREATE INDEX IF NOT EXISTS ticket_lane_visits_ticket ON ticket_lane_visits(ticket_id, entered_at);
```

- Append-only. One row per stay in a lane. At most one open row (`left_at IS NULL`) per ticket.
- `lane_id` has no FK. Lanes can be deleted and the history should survive.
- `tickets.id` alone is the key the app uses for writes and deletes (`DELETE FROM tickets WHERE id = ?`), so `ticket_id` references it directly. Check the FK target is unique in the `tickets` DDL. If `id` is only unique together with `project_path`, add `project_path` to the visit row and use a composite FK.

### Triggers

Add them next to `CLOSED_AT_TRIGGERS_SQL`. Use the existing `NOW` expression.

```sql
CREATE TRIGGER IF NOT EXISTS tickets_lane_visit_on_insert
AFTER INSERT ON tickets
BEGIN
  INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at) VALUES (NEW.id, NEW.lane_id, NOW);
END;

CREATE TRIGGER IF NOT EXISTS tickets_lane_visit_on_move
AFTER UPDATE OF lane_id ON tickets
WHEN NEW.lane_id IS NOT OLD.lane_id
BEGIN
  UPDATE ticket_lane_visits SET left_at = NOW WHERE ticket_id = NEW.id AND left_at IS NULL;
  INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at) VALUES (NEW.id, NEW.lane_id, NOW);
END;
```

- The app's ticket UPDATE always lists `lane_id`, so the `IS NOT` guard is required, same as the closed_at trigger.
- Both statements in the move trigger use the same `NOW`, inside one statement's transaction, so a closed visit and the next one share a timestamp. No gap, no overlap.
- `unassigned` is a virtual lane without a row. It still gets visits like any other `lane_id`.

### Migration

- Bump `SCHEMA_VERSION` 7 → 8. Add `LANE_VISITS_SCHEMA_VERSION = 8`.
- New step `backfillLaneVisitsOnce()` in `stateRepository.ts`, next to `seedClosingLanesOnce()`, gated the same way (`storedSchemaVersion() >= LANE_VISITS_SCHEMA_VERSION` → return):

```sql
INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at)
SELECT id, lane_id, NOW FROM tickets
WHERE id NOT IN (SELECT ticket_id FROM ticket_lane_visits WHERE left_at IS NULL);
```

- Existing tickets therefore start counting at migration time. `updated_at` moves on every edit and `created_at` overstates time for tickets that have moved, so neither is a reliable start.
- Record the backfill time so the UI can mark backfilled rows. Simplest: a visit whose `entered_at` equals the earliest `entered_at` across all visits and has no earlier visit for that ticket. Cleaner, if the dev prefers: a `backfilled INTEGER NOT NULL DEFAULT 0` column set to 1 by the backfill insert only. Pick the column; it costs one column and removes a guess.

### Deletes

- The app connection runs `PRAGMA foreign_keys = ON` (`stateRepository.ts:236`), so in-app deletes cascade.
- The sqlite3 CLI has foreign keys off by default. CLI deletes leave orphan visits. They are harmless because visits are only loaded for existing tickets. Optional startup cleanup: `DELETE FROM ticket_lane_visits WHERE ticket_id NOT IN (SELECT id FROM tickets)`. Skip it unless it is one line next to the backfill.

## Loading data into the renderer

- Ticket type gets `laneVisits?: { laneId: string; enteredAt: string; leftAt?: string }[]`, ordered by `entered_at`.
- Load all visits for the board's tickets in one query with the board state, grouped by `ticket_id` in JS. Do not run one query per ticket.
- The `PRAGMA data_version` refresh reloads them too, so CLI and agent moves appear without a restart.
- Visits are read-only to the app. Ticket saves must not write `laneVisits` back, and the per-entity diff (#12) must not treat a visits change as a ticket edit. Strip the field before diffing or keep it out of the saved shape.

## Shared helpers (`src/shared/`)

Pure functions with unit tests.

`laneTimeTotals(visits, now: number)` → `{ laneId: string; totalMs: number; isCurrent: boolean; backfilled: boolean }[]`

- One entry per lane, in the order each lane was first entered.
- `totalMs` sums `(leftAt ?? now) - enteredAt` over that lane's visits.
- `isCurrent` is true for the lane of the open visit.
- Negative durations from clock skew clamp to 0.

`formatDuration(ms)` → string with the two largest non-zero units:

| ms | output |
|---|---|
| < 60 000 | `<1m` |
| 12 min | `12m` |
| 2 h 15 min | `2h 15m` |
| 3 d 4 h 10 min | `3d 4h` |
| exactly 2 d | `2d` |

Units: d, h, m. No weeks or months.

`currentLaneElapsed(visits, now)` → ms since the open visit's `entered_at`, or `undefined` when there is no open visit (should not happen after migration, but render nothing rather than `0m`).

## UI

### Shared clock

One reactive `now` ref, module scope, ticking every 60 s via a single `setInterval`, started on first use. Cards and the modal read it. No timer per card.

### Card

- Add `{ id: 'laneTime', label: 'Time in lane' }` to `TICKET_CARD_FIELDS` (`src/shared/preferences.ts`). Append it, never rename. `knownCardFields` makes it show by default on boards saved before it existed.
- Render in `TicketCard.vue` as a small muted metadata item, e.g. clock glyph + `3d 4h`. Title attribute: `In <lane name> for 3d 4h`.
- Hidden when the field is off or there is no open visit.

### Modal

- Add `{ id: 'laneTimes', label: 'Time in lanes', section: 'time' }` to `TICKET_MODAL_FIELDS`.
- New `<details>` section "Time in lanes" in `TicketModal.vue`, before "Agent completion", following the #184 accordion pattern. The section hides when its only field is hidden, same as the others.
- Table, two columns: Lane | Time.
  - Lane: the lane's current name from the board's lanes. Deleted lane → "Deleted lane". `unassigned` → "No status".
  - Current lane row is marked (e.g. "(current)" or a dot) and keeps counting on the shared clock.
  - Backfilled row shows a hint: "since tracking started" (title text or small muted suffix).
- Update `src/shared/agents.test.ts` "puts every ticket modal field in …" to include the `time` section.

## Acceptance criteria

1. Creating a ticket opens a visit in its lane.
2. Moving a ticket closes the open visit and opens one in the new lane, whatever made the move (drag, picker, Next Lane, move rules, GitHub import, sqlite3 CLI).
3. A ticket UPDATE that leaves `lane_id` unchanged writes no visit rows.
4. Moving back to an earlier lane adds to that lane's existing row in the modal. No second row.
5. Moves made while the app was closed show correct times on next launch. Moves made by the CLI while the app is open show after the `data_version` refresh.
6. Card shows time in the current lane in `formatDuration` format, updating at least once a minute.
7. Modal "Time in lanes" lists every visited lane in first-visited order, marks the current lane, and shows the backfill hint on backfilled rows.
8. "Time in lane" (card) and "Time in lanes" (modal) toggle independently through the existing settings. Both start shown, including on boards with saved preferences.
9. Deleting a ticket in the app removes its visits.
10. The agent prompt is unchanged.

## Tests

- `stateRepository.test.ts` (real sqlite):
  - insert → one open visit
  - move → previous visit closed, new one open, same timestamp
  - move back → three visits, two for the first lane
  - non-move update (title edit, full-row app save) → no new visits
  - CLI-style move on a second connection → visit recorded
  - migration from schema 7 → each existing ticket has exactly one open, backfilled visit; re-running startup adds nothing
  - in-app ticket delete → visits gone
- `src/shared` helper tests: `laneTimeTotals` (sum across revisits, ordering, current flag, clamp), `formatDuration` (table above), `currentLaneElapsed`.
- `preferences.test.ts`: `laneTime` added to saved prefs that predate it; toggling `laneTime` and `laneTimes` independently.
- `agents.test.ts`: modal section membership updated.

## Risks

- Diff-based saves: if `laneVisits` ends up in the ticket save payload, every refresh could look like an edit. Covered under "Loading data".
- Large boards: one visits query per load, indexed on `ticket_id`. Fine for thousands of tickets.
- Clock skew between machines writing to the same DB (remote orchestrator hosts) can produce small negative spans. Clamped to 0.
