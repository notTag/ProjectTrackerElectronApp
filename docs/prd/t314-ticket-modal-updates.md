# #314 — Ticket modal updates

## What
Regroup the existing ticket modal's controls. View and utility actions go to the left of the header, agent and delete actions to the right, and the Created / Updated line moves to the bottom.

## Who
Anyone who opens tickets on the board or in graph view, mostly to run an agent, jump to its tab or delete the ticket.

## Problem
- Run, Go to tab and Delete ticket sit in the footer (`.modal-actions`), below every section. On a long ticket they need a scroll each time.
- Created / Updated takes the header's best spot, though it is reference information.
- The trash button is `button.secondary`: raised background, no outline. On the modal's own raised background it doesn't read as a button.

## How it should work

### Header
| Group | Contents, in order |
|---|---|
| Left | Delete ticket, Fullscreen / Collapse, Clone ticket, Ticket fields, `#N`, Full auto |
| Right | Run, Go to tab |

Delete ticket sits top left (user correction during development; it was first planned at the far right).

- Visibility is unchanged: Fullscreen hidden in graph view, Full auto hidden by its field preference, Go to tab only when `showsGoToTab`.
- Run keeps its `Running…` label, disabled conditions and tooltips. Go to tab keeps its disabled state and tooltip.
- DOM order matches visual order, so Tab moves left to right.
- When the groups don't fit on one row, the right group wraps to a second row. Nothing clips, overlaps or scrolls sideways.
- The header scrolls with the modal, as today. The ticket doesn't ask for a sticky header.

### Delete ticket
- Same height, outline, corner radius and focus ring as its header neighbors, in the danger color.
- Keeps `title` and `aria-label` "Delete ticket", and still emits `delete`, which opens the existing confirmation.

### Go to tab error
The "tab is no longer open" message moves with its button, to directly under the header. **This is not in the ticket.** Left at the bottom, a failed click would show nothing on screen on a long ticket.

### Footer
Cancel, Done and Resume, plus Kill agent and the agent status while a run is live. Their order, position and behavior stay the same.

### Timestamps
- One line, last in the modal, below the footer and outside every `<details>`: `Created <date> · Updated <date and time>`.
- Created keeps `formatDate`, Updated keeps `formatDateTime`. No `updatedAt` means no Updated part and no stray separator.

## Implementation
1. `src/components/board/TicketModal.vue`: move the existing markup, handlers unchanged. Move `goToTabError` under the header.
2. `src/styles/ticket-modal.css`: add the two groups and wrapping. `.ticket-modal-header` is shared with `LaneSettingsModal.vue` and `NewTicketModal.vue`, so scope new rules to the ticket modal.
3. Fields menu: `.filter-popover` is anchored `right: 0`. With its button now on the left, it would extend past the modal's left edge, and `.modal` has `overflow-y: auto`, so it would be clipped. Anchor it `left: 0` in this header only.
4. `src/styles/modal.css`: remove the `.ticket-delete` footer rules. Kill agent and its status stay left through the status's own `margin-right: auto`.
5. `scripts/scale-test.mjs` (about line 219) waits for header `.eyebrow` text that starts with `#N` **plus a space**. Once the dates leave, the text is only `#N` and the wait times out. Compare for equality instead.
6. `feature-map.md`: update the header, Clone ticket, Ticket fields, Full auto and footer entries. No ticket numbers in that file.

### Widths to check
- Normal: 560px minimum, 512px inside the padding. The full header is likely wider than that with Go to tab showing [~80% confidence — not measured], so the wrapped state is a main case, not an edge case.
- Graph side panel: resizes down to 280px.
- Expanded, and a manually resized modal.

## Tests
- `TicketModal.test.ts`: footer expectations become `['Cancel', 'Done']` and `['Cancel', 'Done', '⏯ Resume']`. The Run and `Running…` tests look in the header.
- Add: Run, Go to tab and Delete ticket each appear once, in the header. Delete emits `delete`.
- Add: the date line appears once, outside `details`, with and without `updatedAt`.
- Add: Fullscreen is absent in graph view.
- `bun run test` and `bun run typecheck` pass.
- In the running app, on an isolated database copy: check each width above with the fields menu open, light and dark themes, a running agent, a Go to tab failure, and keyboard-only use.

## Acceptance criteria
- [ ] Left group holds Fullscreen / Collapse, Clone ticket and Ticket fields. The ticket number and Full auto stay in the header
- [ ] Right group holds Run and Go to tab, Delete ticket sits top left, with no copies in the footer
- [ ] The trash button matches its neighbors' shape, height and focus ring, in the danger color, with the same accessible name and confirmation
- [ ] Created and Updated show once, at the bottom, outside collapsible sections, in the current formats. Updated is omitted when unavailable
- [ ] Visibility rules, disabled and running states, tooltips, keyboard operation and handlers are unchanged
- [ ] The fields menu opens fully within view at every width
- [ ] No clipping or overlap in normal, narrow, expanded and graph layouts. Fullscreen stays hidden in graph view
- [ ] A Go to tab failure message is visible next to the header
- [ ] Lane settings and new-ticket headers look the same as before

## Out of scope
- Agent execution, tab navigation, cloning, deletion semantics, field preferences, timestamp storage
- Moving Cancel, Done, Resume, Kill agent or the agent status
- The new-ticket dialog and board cards

## Design
Mock: `Design/t314-ticket-modal-updates.html` (on the app's real CSS; its "NEW CSS" block is the proposed change). Attached to the ticket as "Design 1". First pass: Stitch screen `90a2950b8828472a9c5586d03e0e018b`.

- **Header:** two groups, 8px gaps. The right group has `margin-left: auto`, so it stays on the right edge when it wraps
- **Rows:** one at 760px and wider, two at 560px and in the 440px graph panel, three at the 280px panel floor (four there while Run reads `Running…`)
- **Width correction:** the ticket modal's normal width and resize floor are 760px, not 560px, so one row is the usual case. It only gets narrower in a window under 808px, or when the step zones take room
- **Go to tab:** 1px `--color-border` outline. Its fill matches the modal, so without one it doesn't read as a button either
- **Trash:** 40×40 icon button, 18px icon, 1px `--color-destructive` outline, 14% destructive wash on hover. Top left, first in the header, 16px from Fullscreen (8px in the graph panel)
- **Focus ring:** the browser default, as on its neighbors, in both themes. No new CSS
- **Fields menu:** `left: 0` isn't enough. The full list is about 650px tall, so a modal with collapsed sections would still cut it off. Use `position: fixed` with CSS anchor positioning (already used by `InfoTip`), opening down and to the right, with its own scroll when the window is short. Anchor the `.filter-menu` wrapper, because `TitleTooltip` overwrites `anchor-name` on the hovered button
- **Go to tab error:** directly under the header, destructive color
- **Timestamps:** 0.75rem, muted, left-aligned, 12px below the footer (the modal's normal gap)

## Branch / worktree
- Branch: `t314-ticket-modal-updates`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t314`

## Open questions
None
