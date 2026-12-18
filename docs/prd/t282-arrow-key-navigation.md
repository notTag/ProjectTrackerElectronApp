# #282 Arrow-key navigation — Dashboard + Board

## Problem
Keyboard users can only Tab through cards. Board cards are focusable (`TicketCard.vue` `tabindex="0"`, Enter/Space opens, Alt+ArrowUp/Down moves the card) but plain arrows do nothing. Dashboard project cards (`DashboardView.vue` `.project-card`) aren't focusable at all; click = `toggleProject`.

## Goal
Arrow keys move between items on both views; the focused item looks hovered; Enter activates it.

## Behaviour
- Board (ticket dashboard)
	- ArrowUp / ArrowDown: previous / next visible card in the same lane, no wrap
	- ArrowLeft / ArrowRight: nearest card (by vertical centre) in the closest visible lane that has cards; empty lanes skipped
	- Enter / Space: open ticket modal (existing)
	- Alt+ArrowUp/Down: still moves the card (existing, unchanged)
- Dashboard (project dashboard)
	- Project cards get `tabindex="0"` + `aria-expanded`
	- Arrows move spatially through the auto-fill grid (Up/Down = row above/below, nearest column; Left/Right = neighbour in row)
	- Enter / Space: same as click, `toggleProject` (expand / collapse)
- Both
	- Arrow with nothing focused (focus on body) → focus first item
	- Focused item scrolls into view (`focus()` default / `scrollIntoView({ block: 'nearest', inline: 'nearest' })` for the lane strip)
	- Ignored while typing (input, textarea, select, contenteditable), while a modal / context menu / Find bar is open, with Ctrl/Meta/Alt held, and when the target is a lane heading (its own arrow reorder stays)

## Hover highlight on focus
- Board: `.ticket:focus-visible::before` gets the same accent border + hover grow as `.ticket:hover::before` (`src/styles/board.css:435`, `:527`), same carried / dragging / reduced-motion suppressions
- Dashboard: `.project-card:focus-visible` = `.project-card:hover` (`src/styles/dashboard.css:19`)
- `:focus-visible` only, so mouse clicks don't leave a stuck highlight

## Implementation sketch
- One shared geometry helper `nextItemInDirection(items, current, direction)` using `getBoundingClientRect` — covers both the board lanes and the dashboard grid (no per-view index math)
- Board: wire into `TicketCard.vue` `handleCardKey` (emit) or a board-level listener in `BoardView.vue` next to `handleBoardKeydown`
- Dashboard: `@keydown` on `.project-list` + `tabindex` on `.project-card`
- Unit test for the helper (up/down/left/right, empty lanes, no-wrap edges)
- `feature-map.md` board Keyboard line (§ ticket cards) + dashboard project card section updated

## Acceptance
- Board: arrows move focus card-to-card across and within lanes; Enter opens the focused ticket
- Dashboard: arrows move focus project-to-project in the grid; Enter expands / collapses the focused project
- Focused item shows the hover look; mouse hover unchanged
- Typing in search/filter inputs, modals and the context menu keep their own arrow behaviour
- Alt+Arrow card move, lane-heading arrow reorder, Find-bar arrows unaffected

## Assumptions (ticket AC "Pressing enter activates the item. I.e." was cut off)
- "Activate" = whatever a click does: board → open ticket modal; dashboard → expand / collapse project
- Items = ticket cards and project cards only; toolbar buttons, metric tiles, lane headers stay Tab-only

## Out of scope
- Arrow navigation inside expanded project panels (tabs, GitHub stats), graph view, modals
- Vim-style keys, Home/End/PageUp/PageDown
- Configurable key bindings
