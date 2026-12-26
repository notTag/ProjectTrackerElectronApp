# #316 — Sticky ticket header

## What
The ticket modal's header (Delete, Expand, Clone, Ticket fields, `#N`, Full auto, Run, Go to tab) stays pinned to the top of the modal while everything else scrolls under it.

## Who
Anyone working in a long ticket, on the board or in the graph side panel.

## Problem
#314 moved the main actions into the header, but the header scrolls away. Partway down a long description or checklist, running the agent or jumping to its tab means scrolling back up first.

## How it should work
- **At rest:** looks exactly as today, including on tickets too short to scroll. No background, border or added height.
- **Scrolled:** the header sits flush with the modal's top edge, full width, with an opaque background and a subtle bottom line. Content passes underneath and never shows through or beside it.
- **Modal opacity:** the pinned header is always solid `--color-surface-raised`, even when the user's modal opacity is below 100. At rest it shows the modal's own translucent surface.
- **Controls:** all behave the same pinned or not. The fields menu opens above the content and fully in view.
- **Go to tab error:** pinned with the header. **This is not in the ticket.** The button now works from anywhere in the ticket, so a message left in the scrolling content would be off screen when the click fails.
- **Keyboard:** a field reached with Tab or Shift+Tab is never left hidden behind the header.
- **Wrapped header:** in the graph panel the header is two or three rows, and all of it pins.

## Implementation
CSS, plus one move in the template. No scroll listener or new state.

1. `src/styles/ticket-modal.css`, on `.ticket-modal-actions-header` only. `.ticket-modal-header` is shared with the New ticket and Lane settings modals, which must not change.
   ```css
   position: sticky;
   top: -36px;
   z-index: 5;
   margin: -24px -24px -4px;
   padding: 24px 24px 8px;
   animation: pin-ticket-header linear both;
   animation-timeline: scroll(nearest);
   animation-range: 12px 20px;
   ```
   - The negative margins and matching padding cover the modal's 24px padding on three sides. The 8px bottom padding is offset by the bottom margin (4px today, now -4px), so nothing shifts. `top: -36px` instead of -24px lets the space above the controls shrink from 24px to 12px as the header pins.
   - `pin-ticket-header` animates to the solid background and a `0 1px 0 var(--color-border)` shadow. It is tied to scroll position, not time, and has no effect when the modal can't scroll. Declare `animation-timeline` after the `animation` shorthand, which resets it.
2. Same file: `scroll-padding-top`, 120px on the board and 220px in `.graph-ticket-panel`, to clear the tallest wrapped header. This is what keeps focused fields visible. It is off while a header control has focus, or focusing one would scroll the ticket back to the top. It is scoped by the ticket header because the New ticket modal also uses `.ticket-modal`:
   ```css
   .ticket-modal:has(> .ticket-modal-actions-header:not(:focus-within)) { scroll-padding-top: 120px; }
   .graph-ticket-panel .ticket-modal:has(> .ticket-modal-actions-header:not(:focus-within)) { scroll-padding-top: 220px; }
   ```
   `scroll-margin-top` on the fields is not a substitute: it left some focused fields hidden.
   Also `grid-template-columns: minmax(0, 1fr)` on `.next-lane-rules`. Its rows overflowed the 280px graph panel by 134px, and scrolling sideways showed content beside the pinned header.
3. `src/components/board/TicketModal.vue`: move the `goToTabError` paragraph inside the header as its last child, with `flex-basis: 100%` so it takes its own row.
4. Don't put `transform`, `filter`, `backdrop-filter`, `contain` or `will-change: transform` on the header. Any of them would make the `position: fixed` fields menu position itself against the header.
5. `feature-map.md`, section 3.8: replace "The header scrolls with the modal". No ticket numbers in that file.

### Prototype results
Run in the repo's Electron (Chromium 134) with the app's real stylesheets and mock markup, not the running app:

| Case | Header | Result |
|---|---|---|
| Short ticket | 40px of controls | Modal height same as before (306px), no background |
| Long ticket, 760px | 72px with padding | Flush when scrolled, background on, fields menu on top |
| Graph panel, 440px | 120px, two rows | Same |
| Graph panel, 280px | 168px, three rows | Same. Covers 27% of a 622px panel |
| Focus a field under the header, 760px | 72px | Hidden without `scroll-padding-top`, visible with 80px |

These are the PRD's first numbers, with 24px above the pinned controls. The Design section has the final ones.

## Tests
- `TicketModal.test.ts`: the Go to tab error renders inside the header. happy-dom has no layout, so pinning can't be unit tested.
- `bun run test` and `bun run typecheck` pass.
- In the running app, on an isolated database copy, check the acceptance criteria below.

## Acceptance criteria
- [ ] The header stays flush with the modal's top edge while title, sections, footer and timestamps scroll beneath it
- [ ] Nothing shows through or around the pinned header, in light and dark themes, at modal opacity 100 and 50
- [ ] The background and bottom line appear only when scrolled. A short ticket looks the same as before
- [ ] Every header control works while pinned, and the fields menu opens fully in view above the content
- [ ] Works at normal, expanded and dragged widths, and in the graph panel at 440px and 280px. Edge drag still works beside the header
- [ ] Shift+Tab up a scrolled ticket never leaves the focused field behind the header, on the board or in the graph panel
- [ ] Clicking or tabbing to a pinned header control never moves the scroll position
- [ ] A Go to tab failure message is visible while scrolled
- [ ] New ticket and Lane settings modals are unchanged

## Out of scope
- Pinning the title or section summaries
- Sticky headers in the New ticket or Lane settings modals
- Changing the header's controls or their order

## Design
Mock: `Design/t316-sticky-ticket-header.html` (on the app's real CSS; its "NEW CSS" block is the proposed change). Attached to the ticket as "Design 1". Stitch timed out with no screen.

- **Edge:** a 1px `--color-border` line, no soft shadow. It matches the app's flat surfaces and thin borders
- **Space above the controls:** 24px at rest, 12px pinned. It tightens with the first 12px of scroll, with no separate animation, and gives 12px back to the content
- **When the background appears:** between 12px and 20px of scroll. The header pins at 12px and the title reaches it at 20px, so it is solid before anything passes under
- **Pinned height:** 60px in one row (760px, and 736px in the smallest window), 108px in two rows (560px, graph panel at 440px), 156px in three (280px)
- **Three rows at 280px:** accepted. They cover 25% of a 622px panel, and hiding controls would break the ticket's scope
- **Go to tab error:** its own row inside the header, 8px under the controls, destructive color. Adds 25px
- **Reduced motion:** no change needed. The background follows scroll position and doesn't move

Checked in the repo's Electron with mock markup, not the running app: 736px, 760px, 560px, and the graph panel at 440px and 280px, plus dark at 50% opacity, `Running…` and the error. Shift+Tab through 22 fields never hid one. Clicking or tabbing to pinned controls never moved the scroll. The fields menu stayed in view. Not checked: expanded width, edge drag, and high-contrast themes.

## Branch / worktree
- Branch: `t316-make-the-ticket`, with `main` merged in, including #314
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t316`

## Open questions
None
