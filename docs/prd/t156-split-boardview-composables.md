# PRD — #156 Split BoardView: lane drag/resize/filter composables + confirm dialogs

## Work location
- Branch: `t156-split-boardview-vue`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t156`
- PRD: `docs/prd/t156-split-boardview-composables.md`

## Ticket premise is stale — re-baselined
Ticket was written from #153's audit when `BoardView.vue` was 2839 lines. #135 (PR #184, merged 2026-11-27) has since split it into `src/components/board/*`. Verified at `00c1f45`:

| Ticket AC | Status now |
|---|---|
| BoardView.vue under ~1000 lines | DONE — 607 lines |
| Delete ticket / delete lane share one confirm | DONE — `ConfirmDeleteModal.vue` (25 lines), used by both |
| Auto-run confirm in its own component | DONE — `AutoRunConfirmModal.vue` (120 lines) |
| Lane Settings modal out (#154) | DONE — `LaneSettingsModal.vue` |
| Ticket modal out (#155) | DONE — `TicketModal.vue` |
| Drag/resize logic in composables | NOT DONE — moved into `BoardLanes.vue`, still inline |
| Filter state + derived lists in `useBoardFilters` | NOT DONE — still inline in `BoardView.vue` |

Remaining scope = the two NOT DONE rows. Do not touch the confirm dialogs, they're already done.

## Problem
`src/components/board/BoardLanes.vue` is 688 lines. About 450 of them are three unrelated pointer state machines (lane resize, lane drag + keyboard reorder, ticket drag + stack ghost) mixed with render helpers (unseen counts, add zone, ready lane names). The filter pipeline in `BoardView.vue` (L66–190) is pure derived state but sits between modal plumbing and keyboard shortcuts.

This is a pure refactor: DOM, class names, thresholds, timings and shortcuts stay exactly as they are.

## Current state (line refs at `00c1f45`)
### `src/components/board/BoardLanes.vue`
| Block | Lines | Notes |
|---|---|---|
| Lane resize | 55–114 | `laneResize` ref, `laneWidth`, `start/track/endLaneResize`; saves via `savePreferences(setLaneWidth(...))` on release only. `laneWidth` needs `columnTopId` (L61–69) |
| Lane drag + keyboard reorder | 116–331 | `laneDrag` ref, `LANE_DRAG_THRESHOLD_PX = 4`, `LANE_DRAG_DBLCLICK_GRACE_MS = 500`, `stackTargetAt`, `columnTargetAt`, `cancelLaneDrag`, `endLaneDrag`, `laneDragStyle`, `dropIndicatorStyle`, `keyboardPlacement`, `laneKeyShortcuts`, `moveLaneByKeyboard`, `focusLaneHeading`. Needs `boardElement`, `laneCanMove`, `boardColumns`, store lane move |
| Ticket drag + stack ghost | 362–517 | `draggedTicketId`, `carriedIds`, `buildStackGhost`, `MAX_STACK_LAYERS`, `ticketDrop`, `ticketAnchorAt`, `trackTicketDrop`, `leaveTicketDrop`, `dropOnLane`, `moveTicketByKeyboard`, `focusTicketCard`. Needs `selectedTicketIds`, `ticketsInLane`, store ticket move |
| Stays in component | 25–53, 59–83, 332–360, 519–536 | props/emits, column layout, auto-run tooltip, add-zone timer, unseen/ready badges |

### `src/views/BoardView.vue`
| Block | Lines | Notes |
|---|---|---|
| Filter state | 66–69 | `filterQuery`, `showOnlyMine`, `filterLaneIds` (v-model into `BoardFilters.vue`) |
| Derived lists | 122–164 | `shownLanes`, `activeFilterLaneIds`, `laneFilterNarrows`, `visibleLanes`, `matchesAssignee`, `matchesQuery`, `ticketsByLane`, `ticketsInLane`, `visibleTickets`; `watch(projectPath)` reset |
| Clear helpers | 176–190 | `filtersActive`, `clearFilters`, `clearFilterOf` |
| Keyboard shortcuts | 250–302 | `isFilterShortcut`, `handleBoardKeydown` — leave in place (out of scope, and they reach into modals) |

## Requirements
### R1 — `useLaneResize.ts`
- New `src/components/board/useLaneResize.ts`, next to `boardContext.ts` (no `src/composables/` dir exists; don't create one)
- Moves BoardLanes L55–114 verbatim
- Args: `preferences`, `savePreferences`, `columnTopId`. Returns `laneWidth`, `startLaneResize`, `trackLaneResize`, `endLaneResize`
- Keeps the "save once on release" and pointer-capture behavior and their comments

### R2 — `useLaneDrag.ts`
- Moves BoardLanes L116–331 (lane drag, drop targeting, keyboard reorder)
- Args: `boardElement` ref, `laneCanMove`, `boardColumns`, `visibleColumns`/`movableVisibleLanes`, and a callback for the store move + `onNewTicket(laneId)` for the double-click grace path
- Constants (`LANE_DRAG_THRESHOLD_PX`, `LANE_DRAG_DBLCLICK_GRACE_MS`, `HALF_BOARD_GAP_PX`) move with it, values unchanged
- `onBeforeUnmount` cleanup tied to drag, if any, moves with it

### R3 — `useTicketDrag.ts`
- Moves BoardLanes L362–517 (HTML5 ticket drag, stack ghost, drop anchor, keyboard move)
- Args: `selectedTicketIds`, `ticketsInLane`, store move callback
- Constants (`MAX_STACK_LAYERS`, `STACK_GHOST_PADDING`, `HALF_CARD_GAP_PX`) move with it, values unchanged

### R4 — `useBoardFilters.ts`
- Moves BoardView L66–69, L122–164, L176–190, including the `watch(projectPath)` that resets `filterLaneIds`
- Takes refs/getters as args (`board`, `laneColumns`, `laneIsHidden`, `projectPath`, `userId`) rather than calling `useBoardContext()`, so it can be unit-tested without a provider
- Returns the same names BoardView uses today, so the template and `BoardFilters` v-models change only in where they come from
- `selectedTicketIds` / `toggleTicketSelected` stay in BoardView (selection, not filtering)

### R5 — No behavior change
- Template diff in `BoardLanes.vue` and `BoardView.vue` is limited to nothing, or to renamed bindings if a destructure forces it. No DOM or class changes
- Thresholds, grace windows, shortcuts, keyboard placements unchanged (ticket "Out of scope")

### R6 — One test
- `src/components/board/useBoardFilters.test.ts`: lane-filter narrowing (all lanes picked = no filter), stale hidden lane id dropped, query + "mine" filtering, `clearFilterOf`. Pointer composables need a DOM, so they're covered by the manual check below and get no tests

## Acceptance criteria
- `BoardLanes.vue` script is roughly the stay-in-component rows (target under ~350 lines total)
- `BoardView.vue` drops by about 90 lines (≈515)
- `bun run typecheck` and `bun run test` pass; new filter test passes
- Verified in the running app (isolated DB copy, see memory `drive-app-via-cdp`):
  - lane resize: drag handle, width persists after reload
  - lane drag: reorder across columns and into a stack; drop indicator shows; Esc/leave-board cancels; double-click right after a drag doesn't open a draft
  - lane keyboard reorder: arrow keys on a focused lane heading
  - ticket drag: single and multi-select (stack ghost), drop position indicator, keyboard up/down move
  - filters: query, "mine", lane filter menu, clear-all, per-chip clear, switching project resets the lane pick
  - shortcuts: filter focus shortcut and Esc still work

## Out of scope
- Drag thresholds, timings, shortcut changes
- Confirm dialogs (done in #135)
- `TicketModal.vue` (828) / `LaneSettingsModal.vue` (627) size. Separate tickets if wanted
- Moving keyboard shortcuts out of BoardView

## Risks
- Order of `watch` registration: the filter reset `watch(projectPath)` and the selection reset must both still fire. Keep both
- `columnTopId` is used by both layout and resize. Leave it in the component and pass it in, don't duplicate it

## Related
- #135 PRD: `docs/prd/t135-abstract-boardview-vue.md`
- #154, #155 look already delivered by #135. Orchestrator should verify and close them
