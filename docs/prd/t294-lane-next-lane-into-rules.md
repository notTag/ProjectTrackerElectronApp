# PRD — #294 Lane settings: Next Lane select folds into Next Lane rules

Branch `t294-swimlanes-settings-next` · worktree `.worktrees/t294`

## Verdicts
- PRD required: yes. Small UI change, but `nextLaneId` feeds five other features (fallback routing, graph edges, prompt tokens, new-ticket default, lane-delete cleanup). Dev needs the "storage stays, only the control moves" boundary written down.
- Design lane: yes. It changes a visible control: a new fixed **Otherwise** row in the rules table, a removed select, reworded tips. Matches Next Lane rule 1 (UI/UX component) → **Design**.

## What we're building
Lane settings (`src/components/board/LaneSettingsModal.vue:662-691`) loses its standalone **Next Lane** `<select>`, its field hint and the `<hr>`. The **Next Lane rules** table (`NextLaneRulesTable.vue`) becomes the only routing control and gets a fixed last row, **Otherwise → [lane]**, that reads and writes the lane's `nextLaneId`.

## Who it's for
Board owners setting up lane workflows (lane settings modal, graph view). Indirectly, lane agents and orchestrators that read `{{next_lane}}`: their behaviour must not change.

## Problem it solves
Two controls answer one question, "where does a ticket from this lane go next?": a select above a divider and a rules table below it. Users can't tell which wins (the select is only the no-match fallback). The ticket modal already went rules-only in #266; lane settings should match.

## How it should work

### UI
- `showsLaneField('nextLane', lane.id)` still gates the whole section (unchanged field-visibility key, so saved hidden-field prefs still apply).
- Table order: rule rows → **+ Add rule** → **Otherwise** row. Otherwise sits last so it reads as "none of the above". Design may move **+ Add rule**; the Otherwise row must stay visually last among routing rows.
- Otherwise row:
  - Left cell: static text "Otherwise" (not a textarea, not editable).
  - Right cell: lane `<select>` with the same options as the removed select: None, No status (unless this is the No status lane), every other lane. `nextLaneOptionsFor(lane.id)` (`boardContext.ts:86`) already returns exactly that set, so reuse it.
  - No delete button. Picking **None** clears `nextLaneId` (`undefined`, as today).
  - `aria-label="Otherwise, Next Lane"` on the select.
  - Not validated: it never needs rule text, and it may share a lane with a rule row (today's select allows that).
- Rule rows: unchanged. `requires-rule-text` stays on; `nextLaneRuleErrors` unchanged.
- Ticket modal: unchanged. The Otherwise row is lane-only.

### Component shape (suggested, smallest diff)
- `NextLaneRulesTable.vue` gets optional props `fallbackLaneId?: string` and `showsFallback?: boolean` (or `fallbackLaneId` + presence check) and emits `update:fallbackLaneId` with `string | undefined`.
- Rules emission path (`saveRows` → `update:rules`) is untouched; the fallback is a separate emit, so a fallback edit never re-saves rules and vice versa.
- `LaneSettingsModal.vue` binds it: `:fallback-lane-id="lane.nextLaneId"` and `@update:fallback-lane-id="editLane(lane, { nextLaneId: $event })"`.

### Wording
- Rules ⓘ tip with `requiresRuleText` (`NextLaneRulesTable.vue:31`): "No match → the lane's Next Lane." → "No match → the Otherwise lane."
- Full auto tooltip (`LaneSettingsModal.vue:78`): "Next Lane sets where a ticket moves when its checklist is done." → "Next Lane rules (and their Otherwise lane) set where a ticket moves when its checklist is done."
- Lane field-visibility checkbox label stays **Next Lane** (it hides the rules table too).

### Data — no change
- `swim_lanes.next_lane_id` remains the storage for Otherwise. No migration, no schema change.
- Everything that reads it keeps working untouched:
  - Fallback routing: `effectiveNextLaneId` (`src/shared/board.ts`), auto-move in `moveRules.ts`
  - Graph view: edges drawn from `nextLaneId` (`boardWrites.ts`), drag-to-connect sets it, Delete clears it (`TicketGraph.vue`)
  - Prompt tokens `{{next_lane}}` / `{{next_lane_id}}` (`agents.ts`, `orchestrator.ts`)
  - New-ticket default (`laneNextLaneId`, `boardContext.ts:82`; `NewTicketModal.vue`)
  - Lane deletion resets targets to None (`board.ts`)
  - Workflow save/clone/switch, Swimlane Store publish/add: carried as today
- Live data (2026-12-17): 91 lanes, 30 with a Next Lane, 10 with rules; every lane with rules also has a Next Lane. All show their current Next Lane in the Otherwise row with zero writes.

### Edge cases
- No status lane: Otherwise options exclude No status itself (already true of `nextLaneOptionsFor`).
- Lane with Next Lane but no rules: table shows the placeholder rule row + Otherwise row. An untouched placeholder must not save (current behaviour).
- Otherwise lane deleted elsewhere: `nextLaneId` already resets to None on lane delete; row shows None.
- Graph and modal open together: Otherwise row is bound to `lane.nextLaneId` reactively, so a graph edge edit shows up live.

## Acceptance criteria
- Lane settings shows no standalone "Next Lane" select, hint or divider; Next Lane rules is the only routing section
- Last routing row reads "Otherwise" with a lane picker showing the lane's current Next Lane; existing lanes show it with no data change
- Changing Otherwise saves `swim_lanes.next_lane_id`; None clears it
- Rule rows still require text and validate as today; Otherwise is never flagged
- Setting/clearing Otherwise updates the graph edge; drawing/deleting a graph edge updates the Otherwise row
- Auto-move falls back to the Otherwise lane when no rule matches (unchanged)
- Works on the No status lane
- Ticket modal rules table unchanged (no Otherwise row)
- Feature map 3.9 (`feature-map.md` "Next Lane select" + "Next Lane rules table below it, after a divider" bullets) and the 3.9 Full auto bullet rewritten for the Otherwise row; tooltips updated
- Tests:
  - `LaneSettingsModal.test.ts`: no standalone Next Lane select; Otherwise row shows `nextLaneId`; changing it calls `editLane` with `{ nextLaneId }`; None → `undefined`
  - `NextLaneRulesTable.test.ts`: Otherwise row absent without the fallback prop (ticket modal case); fallback emit doesn't emit `update:rules`
  - Existing routing tests (`nextLaneRules.test.ts`, moveRules, graph) pass unchanged

## Out of scope
- Dropping `next_lane_id` / `nextLaneId` or migrating it into rule rows
- Ticket modal "When it's done" group (#266)
- Drawing rule edges in the graph view
- Renaming `{{next_lane}}` tokens or the Next Lane field-visibility key

## Dev notes
- Verify in the real app on an isolated DB copy before merge (run-app-before-merge flow): open lane settings on a lane with rules + Next Lane (e.g. a PRD lane), on a lane with neither, and on No status; flip Otherwise and check the graph edge.
