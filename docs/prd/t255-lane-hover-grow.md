# PRD — #255 Hovering over a swimlane grows its width by 5%

## PRD needed?
Yes, a short one. The visual change is small, but it touches three pieces that interact: the per-user lane width (`laneWidths`), the edge drag-resize gesture, and the UI Settings store. The dev lane needs the rules that keep hover growth out of saved widths and out of the resize/drag gestures.

## Design needed?
No. The behaviour is fully specified below (amount, animation, setting label/range). There is nothing to mock up. Goes straight to In Development.

## What
When the pointer is over a lane column, the column gets wider by a user-set percentage of its current width (default 5%). When the pointer leaves, it shrinks back to its saved width. Both directions animate. The amount is an app-wide UI setting, "Swimlane hover grow %", range 0–25, where 0 turns the feature off.

## Who
Anyone working on the board, especially with narrow lanes or many lanes on screen. Ticket titles and labels in a narrow lane wrap or truncate. Hovering gives a little more room without changing the layout they saved.

## Problem
Lane width is a fixed per-user preference today (`laneWidths`, drag-resized via `src/components/board/useLaneResize.ts`). To read a crowded lane more comfortably the user has to drag-resize it, and that change sticks. There is no temporary "focus" width.

## How it should work

### Behaviour
- Pointer enters a `.lane-column` (`src/components/board/BoardLanes.vue`): its width becomes `savedWidth × (1 + grow/100)`.
- Pointer leaves: back to `savedWidth`.
- Applies to the column, not to one lane. Stacked lanes share a column width (`columnTopId`), so hovering any stacked lane widens the whole column.
- Neighbouring columns are pushed aside by normal flex flow, never overlapped. The board's horizontal scroll range updates as usual.
- Visual only. The grown width is never written to `laneWidths` / preferences and is not limited by `MAX_LANE_WIDTH` (900). A 900px lane at 25% shows at 1125px.
- Animation: `transition: width 200ms ease-out`, matching the other board transitions in `src/styles/board.css`.
- `prefers-reduced-motion: reduce` → no transition, the width changes instantly (same pattern as the existing reduced-motion blocks in `board.css`).

### Gestures where growth is suppressed
- Edge drag-resize in progress (`laneResize` non-null in `useLaneResize.ts`): no hover growth on any column. The width under the pointer must follow the pointer exactly, and `endLaneResize` saves the un-grown width. `laneWidth()` already returns the raw width, so only the hover rule needs suppressing.
- Lane drag in progress (`.board-lane-dragging` on `.board`): no hover growth. Otherwise column hit areas move under the pointer and the drop indicator jumps.
- Ticket drag in progress: no hover growth, for the same reason.
- Suggested mechanism: one board-level class (for example `board-resizing`, alongside the existing `board-lane-dragging`, plus whatever ticket-drag state the board already has) and a `:not()` guard on the hover rule.

### Setting
- New range control in `UI_DEMO_CONTROLS` (`src/uiDemo.ts`), rendered automatically by `UiSettingsPanel.vue` (Settings → UI Settings).
- `kind: 'range'`, key `laneHoverGrow`, label `Swimlane hover grow %`, cssVar `--ui-lane-hover-grow`, min 0, max 25, default 5, unit `''` (unitless integer, like the `alpha` controls).
- Saved and restored like the other UI settings (`project-tracker-ui-demo` localStorage key via `saveUiDemo` / `normalizeUiDemoValues`). Reset restores 5. A change applies to the board live through `applyUiDemo`, with no reload.
- 0 means no growth. With `calc(... * (1 + 0 / 100))` this falls out naturally, so no special case is needed.

### Implementation sketch (CSS-only hover, no JS hover state)
- `BoardLanes.vue`: replace the inline `:style="{ width: `${laneWidth(...)}px` }"` on `.lane-column` with a custom property: `:style="{ '--lane-width': `${laneWidth(column[0].id)}px` }"`. The inline `width` has to go: an inline `width` would beat the `:hover` rule.
- `board.css`:
  - `.lane-column { width: var(--lane-width); transition: width 200ms ease-out; }`
  - `.board:not(.board-lane-dragging):not(<resizing/ticket-drag classes>) .lane-column:hover { width: calc(var(--lane-width) * (1 + var(--ui-lane-hover-grow, 5) / 100)); }`
  - `@media (prefers-reduced-motion: reduce) { .lane-column { transition: none; } }`
- Check that the transition does not lag the drag-resize width. Resize updates `--lane-width` every pointermove, and a 200ms transition would trail the pointer. Disable the transition while resizing (the same board-level class).
- `useLaneDrag.ts` measures `.lane-column` rects (line ~97). With growth suppressed during lane drag this stays correct. Verify the drop indicator with a column that was hovered just before the drag started (the width may still be animating back).

## Acceptance criteria
- AC1. Hovering a lane column grows it by the configured % (default 5%) of its saved width. Leaving restores the saved width.
- AC2. Hovering a stacked lane widens its whole column.
- AC3. The hover width is never persisted to `laneWidths`, and `MAX_LANE_WIDTH` does not cap it.
- AC4. Neighbours are pushed aside, not overlapped. Horizontal scroll adjusts.
- AC5. Grow and shrink animate at ~200ms ease-out. Reduced motion gives an instant change.
- AC6. No growth during edge drag-resize, lane drag or ticket drag. Resize saves the un-grown width and tracks the pointer without lag.
- AC7. Settings → UI Settings shows "Swimlane hover grow %" (0–25, default 5, integer). It applies live, persists across restart, Reset gives 5, and 0 disables growth.
- AC8. `src/uiDemo.test.ts` covers the control: default 5, clamps to 0–25. The existing cssVar-uniqueness test still passes.

## Out of scope
- Growing lane height, card size or font scale.
- Per-lane or per-board grow amounts (one app-wide setting only).
- Hover growth on touch devices or on keyboard focus.

## Branch / worktree
- Branch: `t255-hovering-over-a`
- Worktree: `.worktrees/t255` (this PRD is committed there)
