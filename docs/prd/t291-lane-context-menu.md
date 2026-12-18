# PRD — #291 Right-clicking a swim lane shows options

## Work
- Branch: `t291-right-clicking-a`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t291`
- PRD file: `docs/prd/t291-lane-context-menu.md`
- Next lane: Design (new UI surface: a lane context menu)

## What
A right-click menu on swim lanes with two items:
1. **New ticket** — opens `NewTicketModal` for that lane
2. **Swimlane settings** — opens `LaneSettingsModal` for that lane

Same look and behaviour as the ticket card's right-click menu (`TicketContextMenu.vue`).

## Who
Anyone working a board: creating tickets in a lane and tuning lane settings (agent prompt, Next Lane rules, Auto Run) are the two most frequent lane-level actions.

## Problem
Right-click on a lane does nothing today (Electron shows no menu, or the default one). The two common lane actions are hard to find:
- New ticket = double-click empty lane space or the heading — undiscoverable
- Lane settings = small ⚙ button in the heading — small target
Tickets already have a right-click menu, so users expect lanes to have one too.

## How it should work

### Trigger
- `contextmenu` on a `.lane` anywhere that is NOT a ticket card: heading (`.lane-heading`, including its buttons), empty lane body below/between cards, the lane's padding
- `preventDefault()` → no browser/Electron default menu
- Opens at the cursor (`clientX`, `clientY`)
- Ignored while any modal is open (same `anyModalOpen` guard as `openTicketMenu`)
- Works on every lane, including the virtual Unassigned lane (`UNASSIGNED_LANE_ID`)
- Keyboard (nice-to-have, match ticket cards if cheap): `Shift+F10` / ContextMenu key on a focused movable `.lane-heading` opens the menu at the heading's top-left + 16px, same as `TicketCard.vue:51`

### Ticket cards keep their own menu
- `TicketCard.vue:112` uses `@contextmenu.prevent` without `.stop`, so the event bubbles to `.lane`
- Lane handler must skip events from a card: `if ((event.target as HTMLElement).closest('.ticket')) return` — or add `.stop` on the card. Pick one; the `closest` check keeps the card untouched

### Items
| Item | Action | Same as |
|---|---|---|
| New ticket | `emit('newTicket', laneId)` | double-click empty lane space (`BoardLanes.vue:212`, `:269`) |
| Swimlane settings | `emit('openLane', laneId)` | ⚙ button (`BoardLanes.vue:257`) |

- Header line: lane name (like the ticket menu's `#N title` header) — design lane decides whether to keep it
- Picking an item closes the menu, then runs the action
- No submenus

### Close + navigation (copy `TicketContextMenu.vue`)
- Escape, click outside, item pick, user scroll (the #289 rule: user scroll input, not layout-driven `scroll` events)
- Arrow Up/Down move focus between items, wrap at ends; Enter/Space picks; first item focused on open
- Viewport clamp: stays fully inside the window with the same `VIEWPORT_MARGIN` (8px)
- On close via Escape, return focus to the lane heading if it is focusable

### One menu at a time
- Opening the lane menu closes an open ticket menu, and opening a ticket menu closes an open lane menu
- Right-click on another lane while a lane menu is open → menu moves to the new lane/cursor

## Implementation notes (for In Development)
- `src/components/board/LaneContextMenu.vue` — new, small. Props `{ lane: SwimLane; position: MenuPoint }`, emits `newTicket`, `openSettings`, `close`. Reuse `MenuPoint` from `TicketContextMenu.vue`
  - Clamp/keyboard/outside-click/scroll-close logic lives inline in `TicketContextMenu.vue` today. If copying it would duplicate >~40 lines, extract a `useContextMenu` composable both menus use; otherwise copy. Don't refactor the ticket menu beyond that
- `src/components/board/BoardLanes.vue` — `@contextmenu` on `.lane` (skip ticket cards), new emit `laneMenu: [point: MenuPoint, laneId: string]`
- `src/views/BoardView.vue` — `laneMenu = ref<{ laneId: string; position: MenuPoint } | null>`, `openLaneMenu` sets it and clears `ticketMenu`; `openTicketMenu` clears `laneMenu`; wire items to the existing new-ticket and lane-settings handlers already used for `@new-ticket` / `@open-lane`
- Right-click (button 2) does not start a lane drag: `startLaneDrag` already returns for `event.button !== 0` (`useLaneDrag.ts:55`)

## Acceptance criteria
- [ ] Right-click lane heading → menu at cursor with "New ticket" and "Swimlane settings"; no native menu
- [ ] Right-click empty lane space below cards → same menu
- [ ] Right-click a ticket card → ticket menu only, never the lane menu
- [ ] "New ticket" → `NewTicketModal` targets that lane
- [ ] "Swimlane settings" → `LaneSettingsModal` for that lane
- [ ] Works on Unassigned lane
- [ ] Near right/bottom window edge the menu stays inside the viewport
- [ ] Closes on Escape, outside click, item pick, user scroll
- [ ] Arrow keys move focus; Enter picks
- [ ] Lane menu and ticket menu never open at the same time
- [ ] No menu while a modal is open
- [ ] Unit tests: lane handler ignores card-origin events; opening one menu clears the other

## Out of scope
- More lane actions (rename, delete, Auto Run, move lane) — follow-up tickets
- Right-click on "Add swim lane" or the board background
- Changes to `NewTicketModal` / `LaneSettingsModal`

## Design questions (for the Design lane)
- Keep a header line (lane name) or items only?
- Icons next to items (➕ / ⚙) or text only like the ticket menu?
- Item label: "Swimlane settings" (ticket wording) vs "Lane settings" (⚙ tooltip wording) — default: "Swimlane settings" per ticket

## Design decisions (Design lane)
- Stitch: project `11619235795664756494`, screen `3.0-board-lane-context-menu` (id `3e034dabcb0042cb91d19608f09ac48f`); attached to the ticket as "Design 1"
- Header line: keep — muted lane name, same `.context-menu-header` as the ticket menu
- Icons: none — text-only rows, same `.theme-option` rows as the ticket menu
- Label: "Swimlane settings" (ticket wording)
- Popover: reuse `filter-popover` styles (surfaceOverlay, 1px border, 8px radius, 6px padding, menu shadow); no dividers, no dimming
