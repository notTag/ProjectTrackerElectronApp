# PRD #199 — Fullscreen button sits right of Clone in the ticket modal

## Goal

In the ticket modal header toolbar, Clone comes first and the Fullscreen/Collapse toggle (`ExpandToggle`) sits immediately to its right, at the far right of the toolbar.

## Verified (2026-12-01, branch `t199-ticket-modal-the` @ 622715c)

- `src/components/board/TicketModal.vue:437` — `<ExpandToggle v-if="boardView !== 'graph'" v-model="ticketModalExpanded" />`
- `src/components/board/TicketModal.vue:438-440` — Clone `<button class="icon-button" title="Clone ticket">` with `<CopyIcon />`
- Both are the last two children of the header toolbar div (closes at line 441), after the shown-fields popover wrapper
- Order today: … fields menu → ExpandToggle → Clone. Wanted: … fields menu → Clone → ExpandToggle

## Change

- Swap the two elements: Clone button block (3 lines) moves above the `ExpandToggle` line
- Template-only. No script, CSS, prop, or emit change

## Acceptance criteria

1. Ticket modal header: Clone is immediately left of Fullscreen/Collapse
2. Graph view (`boardView === 'graph'`): ExpandToggle still hidden, Clone still shown and last
3. Fullscreen toggle still expands/collapses the modal; Clone still emits `clone` with the ticket
4. Existing tests pass (`bun run test`); no test asserts on the old order (check with a grep for `Clone ticket` in tests — update one if it does)

## Verification

- Run the app on an isolated DB copy, open a ticket, screenshot the header (board view + graph view)
- Attach screenshot to the PR under `docs/pr-screenshots/`

## Design

Not needed — the ticket states the exact target order; no new visuals.

## Out of scope

- NewTicketModal / LaneSettingsModal (no Clone button there)
- Any other toolbar reordering, icon, or spacing change

## Open questions

None.
