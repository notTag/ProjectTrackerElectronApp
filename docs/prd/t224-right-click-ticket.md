# PRD — Ticket #224: Right-click menu on ticket cards

## Context
Moving a ticket today means dragging it to another column, or opening the ticket modal and using its Workflow select. Dragging is slow across a wide board or to a lane that is scrolled out of view. Moving to another workflow only works one ticket at a time, from inside the modal. A right-click menu on a card makes both moves quick and works on the checked set, the same way bulk drag (#74) does.

## Code today (verified 2026-12-08 on `a0ec581`)
- Card: `src/components/TicketCard.vue`. It emits `open`, `toggle-select`, `drag-start`, `drag-end` and `move` (keyboard reorder). There is no `@contextmenu` handler anywhere in `src/`.
- Lanes: `src/components/board/BoardLanes.vue` renders `TicketCard` (`:279`), takes `selectedTicketIds`, `ticketsInLane` and `visibleLanes`, and wires `useTicketDrag` with `dropTickets: store.dropTickets(...)` (`:118-125`).
- Selection: `selectedTicketIds` (`ref(Set)`) and `toggleTicketSelected`, in `src/views/BoardView.vue:142-147`. Cleared on project change.
- Bulk set rule: `carriedTickets(draggedId, selectedIds, visibleTickets)` (`src/shared/autoRun.ts:229`). A checked card carries every checked visible ticket. An unchecked card carries only itself.
- Lane move: `store.dropTickets(projectPath, ticketIds, laneId, anchor)` (`src/stores/projects.ts:617`). One `updateBoard`, a shared `updatedAt`, and lane order through `placeTicketsInLane` (`src/shared/tickets.ts:304`). An anchor with both ids `null` places the block at the end of the lane (`insertIndexFor`, `:296`).
- Workflows: helpers in `src/shared/board.ts:171-223`: `boardWorkflows`, `activeWorkflow`, `workflowLanes`, `workflowOfTicket`, `workflowMoveBlock` (`holdsTicketLane` | `hasNoLanes`) and `isTicketOnActiveWorkflow`.
- Moving a single ticket to another workflow: `TicketModal.vue:428-465` (`startWorkflowMove` / `confirmWorkflowMove`) plus the confirm dialog at `:997-1013` ("Move #N to X?", a Lane select that defaults to the first lane, then Cancel / Move). The select is disabled while an agent runs on the ticket (`ticketAgentRunning`). It moves with `editTicket(ticket, { laneId })`.
- Escape: one handler in `BoardView.vue:213-235` with a priority chain (`cancelDragOnEscape`, `closeMenuOnEscape`, ...).
- Popover styling to reuse: `.filter-popover` with `role="menu"` (`WorkflowPicker.vue:88`).

## Decisions
- **D1 — Which tickets the menu acts on.** Same rule as drag: `carriedTickets(rightClickedId, selectedTicketIds, visibleTickets)`.
  - Right-click a checked card → every checked, visible ticket.
  - Right-click an unchecked card → only that card. Other checked tickets are left alone.
  - Checked tickets hidden by search, the assignee filter, a hidden lane or the lane filter never move. This is the existing "never act on what you can't see" rule.
  - The menu header says what it acts on: `#12 Title…` for one ticket, `3 tickets` for more than one.
- **D2 — Menu structure.** A popover at the pointer, clamped inside the viewport:
  - `Move to lane ▸` opens a submenu with the active workflow's lanes in board order: the **No status** column plus every lane in `board.lanes`. Lanes hidden by the lane filter or display settings are still listed, because the menu is the only quick way to reach them.
  - `Move to workflow ▸` opens a submenu with every workflow from `boardWorkflows(board)`, the active one included. It is listed only when the project has more than one workflow.
  - `Open` opens the ticket modal. It is shown only for a single ticket.
- **D3 — Moving to a lane.**
  - Clicking a lane moves the target set right away, with no confirm step. This matches drag, which also has none.
  - It calls `store.dropTickets(projectPath, ids, laneId, { beforeTicketId: null, afterTicketId: null })`. The block lands at the bottom of the lane, keeps its current relative order, gets one `updatedAt` and is written in one `updateBoard`.
  - Tickets already in that lane are left out of the move (their order and `updatedAt` stay as they are). A lane where every target ticket already sits is disabled and marked `(current)`.
  - Moved tickets stay checked, as with bulk drag.
  - A running agent does not block a lane move, the same as drag today.
- **D4 — Moving to another workflow.**
  - Picking a workflow opens the existing confirm dialog, which is extracted from `TicketModal.vue` into a shared component (D7).
  - Title: `Move #N to <Workflow>?`, or `Move 3 tickets to <Workflow>?` for several tickets.
  - The Lane select defaults to the workflow's first lane, as it does today.
  - Per ticket, these are skipped and not moved:
    - a ticket whose lane is already in that workflow (`workflowMoveBlock === 'holdsTicketLane'`)
    - a ticket with a running agent (`store.agentRunning[id]` or a live `agentRun`, the same test as `ticketAgentRunning` in the modal)
  - The dialog lists the skips under the select, for example `2 skipped: 1 already in this workflow, 1 agent running`. If every ticket is skipped, Move is disabled.
  - A workflow item in the submenu is disabled when it has no lanes, or when every target ticket would be skipped. The disabled item gets the same suffix the modal uses (`(Already in this workflow)`, `(Has no lanes)`, or `(Agent running)`).
  - Move calls `store.dropTickets` with the moved ids, the picked lane and a null anchor. That is one board write. `placeTicketsInLane` is pure over `board.tickets`, and lanes in inactive workflows are already known to the board (`board.ts:386-391`), so no new store action is needed. Confirm this in the real app (see Verification).
  - Tickets that end up on an inactive workflow leave the board. Remove them from `selectedTicketIds` so they can't be acted on later without being visible.
- **D5 — Opening and closing.**
  - The `contextmenu` event on a card calls `preventDefault` and opens the menu.
  - On a focused card, `Shift+F10` or the ContextMenu key opens it at the card's position.
  - Right-click does not toggle the checkbox and does not open the modal.
  - The menu closes on Escape (a new step at the top of the Escape chain in `BoardView`), on a click outside it, on scroll or resize of the board, after an action, or when a drag starts.
  - Arrow keys move between items, Right/Enter opens a submenu, Left closes it, and Enter runs the item. Roles are `menu` / `menuitem` with `aria-haspopup` on the parent items. Focus goes back to the card when the menu closes.
- **D6 — Where the menu works.** Cards in the lanes view only. The graph view has no ticket cards and is out of scope. The web app (`webBridge`) gets the menu automatically because it is a renderer component.
- **D7 — Code shape.**
  - `src/shared/autoRun.ts`: add `workflowMoveSplit(board, workflow, tickets, isRunning)` → `{ movable: Ticket[]; skipped: { ticket: Ticket; reason: 'holdsTicketLane' | 'agentRunning' }[] }`. It is pure, unit-tested and used by both the menu and the modal.
  - `src/components/board/WorkflowMoveDialog.vue`: the confirm dialog taken out of `TicketModal.vue`. Props: `board`, `workflow`, `tickets`, `skipped`. Emits `confirm(laneId)` and `cancel`. `TicketModal` uses it for its single ticket, so its behaviour does not change.
  - `src/components/board/TicketContextMenu.vue`: the menu and its submenus. Props: target tickets, board and position. Emits `moveToLane(laneId)`, `pickWorkflow(workflow)`, `open` and `close`.
  - `TicketCard.vue` emits `context-menu(event, ticketId)`. `BoardLanes.vue` passes it on. `BoardView.vue` owns the menu state, calls `carriedTickets`, and exposes `closeMenuOnEscape` in the Escape chain.

## Acceptance criteria
- [ ] Right-clicking a card opens the menu at the pointer. The native browser/Electron menu does not show.
- [ ] `Move to lane ▸` lists No status plus every lane of the active workflow in board order. Clicking one moves the ticket to the bottom of that lane in one board write.
- [ ] The ticket's current lane is disabled and marked `(current)`.
- [ ] `Move to workflow ▸` lists the project's workflows when there are two or more. Picking one opens the confirm dialog with a Lane select that defaults to the first lane. Move puts the ticket in that lane. If the workflow is inactive, the ticket disappears from the board.
- [ ] Three cards checked across two lanes, right-click one of them: the header says `3 tickets` and both moves act on all three. Lane moves share one `updatedAt` and one `updateBoard`.
- [ ] Right-click an unchecked card while others are checked: only that card is acted on.
- [ ] Checked tickets hidden by search, the assignee filter or a hidden lane are not moved.
- [ ] A bulk move to a workflow skips tickets already in it and tickets with a running agent, and the dialog lists them. When every ticket would be skipped, the workflow item is disabled.
- [ ] Moved tickets stay checked after a lane move. Tickets moved off the board are removed from the selection.
- [ ] A move into a closing lane sets `closed_at` (DB trigger), and moving out clears it, as with drag.
- [ ] Shift+F10 / ContextMenu key open the menu on a focused card. Arrow keys, Enter and Escape work. Focus goes back to the card.
- [ ] Escape closes the menu before anything else in the chain (for example, it does not close an open ticket modal behind it).
- [ ] The ticket modal's Workflow select behaves exactly as before after the dialog is extracted.
- [ ] Light and dark themes look right, and the menu never runs off-screen near the board's right or bottom edge.

## Verification
- `bun run typecheck` and `bun run test`.
- Unit tests:
  - `workflowMoveSplit` in `autoRun.test.ts`: all movable, some already in the workflow, agent running, all skipped.
  - `WorkflowMoveDialog` title for one ticket and for several, and the skip summary.
  - Keep the `TicketModal.test.ts` workflow-move cases green.
- Real app, on an isolated userData copy with a throwaway project that has two workflows (CDP recipe):
  - single and bulk lane moves
  - bulk move to an inactive workflow, then switch to that workflow and check the tickets are in the picked lane in their original order
  - the closing-lane `closed_at` round trip

## Out of scope
- Other menu items: delete, duplicate, set priority/assignee, run agent, copy link. Each can be added later on the same component.
- A context menu in the graph view or on lane headers.
- Moving tickets to another project.
- Undo.
- Batch IPC for multi-row writes. The failure model is the same as bulk drag (#74).

## Files
- `src/shared/autoRun.ts` (+ test): `workflowMoveSplit`
- `src/components/board/TicketContextMenu.vue`: new
- `src/components/board/WorkflowMoveDialog.vue`: new, extracted from `TicketModal.vue`
- `src/components/board/TicketModal.vue`: uses `WorkflowMoveDialog`
- `src/components/TicketCard.vue`: `@contextmenu` and keyboard opener, emits `context-menu`
- `src/components/board/BoardLanes.vue`: passes the event on
- `src/views/BoardView.vue`: menu state, target set, Escape chain, selection cleanup
- `src/styles.css`: menu and submenu styles, built on `.filter-popover`

## Work location
- Branch: `t224-right-click-ticket`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t224`

## Open questions
- None.

---
Ticket #224 · Status: Idea → PRD · Open Questions: 0
