# #297 — Remove the "Drag to resize <lane>" tooltip

## Problem
Hovering a lane's right-edge resize handle shows a native tooltip "Drag to resize <lane name>". The `col-resize` cursor already says it; the tooltip is noise and pops up while moving between lanes.

## Source
- `src/components/board/BoardLanes.vue:322` — `:title="`Drag to resize ${lane.name}`"` on `.lane-resize-handle` (`role="separator"`). Only occurrence in `src/`.
- No tests assert the title. `feature-map.md` doesn't document it (its "Drag to resize" at :456 is the modal edges — unrelated, keep).

## Plan
- Replace `:title` with `:aria-label="`Resize ${lane.name}`"` — drops the hover tooltip, keeps the separator's accessible name (title was its only one).

## Acceptance
- Hovering any lane resize handle shows no tooltip
- Cursor still `col-resize`; drag-resize works as before
- Screen reader still announces the handle with the lane name
- Other tooltips (lane title truncation #288, modal resize edges) unchanged
