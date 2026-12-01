# PRD — #192 Filter text hides swim lanes with no results

Branch `t192-when-typing-into` · Worktree `.worktrees/t192`

## Problem
Typing in "Filter tickets…" narrows tickets per lane, but every shown lane still renders. Matches end up spread across a wide board of mostly empty columns.

## Current code (verified at `f0a5c84`)
- `src/components/board/useBoardFilters.ts`
  - `shownLanes` = `laneColumns` minus `laneIsHidden`.
  - `visibleLanes` = `shownLanes`, narrowed by the lane multi-select when `laneFilterNarrows`.
  - `matchesQuery` trims + lowercases `filterQuery`; `ticketsByLane` / `ticketsInLane` apply query + "Assigned to me".
  - `visibleTickets` flat-maps `visibleLanes` through `ticketsInLane`.
- `src/views/BoardView.vue` passes `laneFilterNarrows` to both `BoardFilters` (`:444`) and `BoardLanes` (`:476`), `visibleLanes` to `TicketGraph` and `BoardLanes`.
- `src/components/board/BoardLanes.vue`
  - `:87` `laneCanMove` → false while `laneFilterNarrows`.
  - `:313` add-lane zone `v-if="!laneFilterNarrows"`.
- `BoardFilters.vue:47` uses `laneFilterNarrows` for the lane picker label ("All swim lanes") — so it must keep meaning "the lane multi-select narrows", not "any lane narrowing".

## Requirements
- R1: When `filterQuery.trim()` is non-empty, `visibleLanes` keeps only lanes (after hidden + multi-select narrowing) with `ticketsInLane(lane.id).length > 0`. Board order kept.
- R2: If R1 would leave zero lanes, `visibleLanes` falls back to the un-query-narrowed list (shown/picked lanes, empty). No blank board.
- R3: Blank / whitespace-only query → no query narrowing. Clearing via ✕, Clear, Esc or deleting text restores lanes immediately (all reactive, no extra wiring).
- R4: Composes with multi-select and "Assigned to me": a lane shows only if picked (when narrowed) AND has ≥1 ticket passing all active filters.
- R5: While query narrowing is active, lane drag/keyboard reorder and the add-lane zone are disabled, same as multi-select narrowing.
- R6: Graph view follows `visibleLanes` — no change needed beyond R1.

## Design
In `useBoardFilters.ts`:
- Split today's `visibleLanes` body into `pickedLanes` (hidden + multi-select narrowing).
- `queryActive` = `filterQuery.value.trim() !== ''`.
- `visibleLanes`: if `!queryActive` → `pickedLanes`; else filter `pickedLanes` by `ticketsInLane(...).length > 0`; empty result → `pickedLanes` (R2).
- `ticketsByLane` must be declared before `visibleLanes` (it doesn't depend on lanes, so just reorder).
- New exported `lanesNarrowed` = `laneFilterNarrows.value || queryActive.value`.

In `BoardView.vue`: pass `lanesNarrowed` to `BoardLanes` (`:476`). Keep `laneFilterNarrows` on `BoardFilters` (`:444`).
In `BoardLanes.vue`: rename prop `laneFilterNarrows` → `lanesNarrowed` (`:27`, `:87`, `:313`) so the name says what it gates.

Decision on R5: gate on query non-empty, not on "a lane was actually dropped". Simpler and predictable — reorder/add-lane don't flicker on and off per keystroke.

`filtersActive` unchanged (already includes the query).

## Tests — `src/components/board/useBoardFilters.test.ts`
- Query matching tickets in some lanes → `visibleLanes` = only those lanes, board order.
- Blank and whitespace-only query → all shown lanes.
- Query matching nothing → all shown/picked lanes (R2).
- Query + multi-select → intersection; query + "Assigned to me" → lane with only others' matches dropped.
- `lanesNarrowed` true with query only, true with multi-select only, false with neither.

## Out of scope
- Hiding empty lanes for "Assigned to me" or multi-select without a text query.
- Persisting filter / hidden-lane state.
- Changing `ticketSearchText` match fields.

## Open questions
None.
