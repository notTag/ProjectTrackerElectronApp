# #288 — Lane titles: no name tooltip on hover

## Problem
Hovering any swimlane title shows a native tooltip repeating the name already on screen. Noise, and it pops over the lane while dragging/aiming at header buttons.

## Root cause
`src/components/board/BoardLanes.vue:233` — `<h2 :title="lane.name">` sets the tooltip unconditionally. Added by #105 (`docs/prd/t105-lane-header-overflow.md`) so a name truncated by `text-overflow: ellipsis` (`src/styles/board.css:478-488`) could still be read in full.

## Decision
Show the tooltip only when the name is actually truncated; never for a name that fits. Keeps #105's purpose, removes the redundant tooltip the ticket complains about.

## Plan
- `BoardLanes.vue`: drop the static `:title`. On `mouseenter` of the `h2`, set `title = lane.name` when `el.scrollWidth > el.clientWidth`, else remove `title` (one small handler, no state, no ResizeObserver — checked fresh each hover so lane resizes are covered)
- `board.css:478` comment: "full name on hover" → "full name on hover only when truncated"
- `feature-map.md:337`: same wording update

## Acceptance
- Name fits → hover shows no tooltip
- Name truncated (narrow lane / long name) → hover shows full name
- Resize lane wider/narrower → behaviour follows on the next hover
- Lane drag, double-click-to-draft, keyboard move unchanged; other header tooltips (unseen-count badge, buttons) unchanged

## Out of scope
Tooltips on other elements (ticket cards, lane buttons).

Branch: `t288-hovering-swimlane-titles` · Worktree: `.worktrees/t288`
Next lane after PRD: In Development (no Design needed)
