# PRD — #264 Hovering over a ticket card grows its height by 5%

## PRD needed?
Yes, a short one. The CSS change is one rule, but it interacts with the lane's scroll clipping, the multi-drag `.ticket-carried` transform, the drop-indicator math in `useTicketDrag.ts` and reduced motion. The dev lane needs those rules written down.

## Design needed?
No. The amount (5%), the animation (existing 180ms transform transition) and the look (existing hover border) are all fixed. Nothing to mock up. Goes straight to In Development.

## What
When the pointer is over a ticket card on the board, the card draws 5% taller (1.05× its resting height). It shrinks back when the pointer leaves. Both directions animate. This is a hover cue only: the board layout does not change.

## Who
Anyone working on the board. In a busy lane it is easy to lose track of which card the pointer is on before clicking, dragging or ticking a checkbox.

## Problem
Today the only hover feedback on a card is a border color change (`.lane:hover, .ticket:hover` in `src/styles/board.css`). It is subtle, especially with UI Demo card alpha or radius tweaks. Lanes already grow on hover (#255); cards have no matching cue.

## How it should work

### Behaviour
- Pointer enters a `.ticket` (`src/components/TicketCard.vue`): it scales to 1.05× height, centered (grows 2.5% up and 2.5% down).
- Pointer leaves: back to 1×.
- Uses the existing `.ticket` transition (`transform 180ms ease`). No new timing.
- Visual only: neighbouring cards, the lane body and the lane don't reflow or move.
- The hovered card paints above its neighbours (`position: relative; z-index: 1`) so the 2.5% overlap into the 8px gap never hides under the next card.
- Existing hover border color stays.

### Where growth is suppressed
- `.ticket-carried` (other checked cards riding along in a multi-ticket drag): keep `scale(0.96)`, no hover grow.
- Any ticket drag in progress. During a native drag Chromium freezes `:hover` on the source card, so it would stay scaled and shift its `getBoundingClientRect().top/bottom` by ~2.5%. `indicatorViewportY` in `src/components/board/useTicketDrag.ts` uses exactly those edges. Add a board-level class `board-ticket-dragging` (bound to `draggedTicketId != null`, next to `board-lane-dragging` / `board-lane-resizing` in `BoardLanes.vue`) and guard the hover rule with it.
- `prefers-reduced-motion: reduce`: the existing block already drops the transform transition from `.ticket`, so the size change applies instantly. That is acceptable; no extra rule needed.

### Clipping
`.lane-body` has `overflow-y: auto` and no padding, so the top 2.5% of the first card and the bottom 2.5% of the last card would be clipped. Add block padding to `.lane-body` (`padding-block: 6px`). That covers cards up to ~240px tall (2.5% of 240 = 6px). Taller cards may clip a few px at the very top/bottom of a lane — acceptable.
- Check the drop indicator at the top/bottom of a lane still lines up after the padding change (`viewport.top` fallback in `indicatorViewportY`).
- Horizontal clipping is not a concern: `scaleY` does not change width.

### Implementation sketch (CSS only, plus one class binding)
```css
.board:not(.board-ticket-dragging) .ticket:not(.ticket-carried):hover {
  position: relative;
  z-index: 1;
  transform: scaleY(1.05);
}
.lane-body { padding-block: 6px; }
```
```vue
'board-ticket-dragging': draggedTicketId != null
```
(`draggedTicketId` lives in `useTicketDrag.ts`; expose/consume it however `BoardLanes.vue` already gets ticket-drag state.)

### Decisions
- D1. `scaleY(1.05)`: exact 5% for any card height, no reflow, matches the ticket wording ("height"). Trade-off: text stretches 5% vertically. If that reads badly in review, swap to `scale(1.05)` (uniform, also grows width 5%, needs inline padding on `.lane-body` too). Real layout growth was rejected: it pushes every card below down and moves the drop targets.
- D2. No setting / UI Settings control (unlike #255's `laneHoverGrow`). Add one later only if asked.

## Acceptance criteria
- AC1. Hovering a card makes it 1.05× its resting height, animated over 180ms. Mouse-out restores it.
- AC2. No layout shift: neighbouring cards, the lane and its scroll height don't move while hovering.
- AC3. The grown card is not clipped by `.lane-body` for the first and last card in a lane (cards up to ~240px tall) and paints above its neighbours.
- AC4. `.ticket-carried` cards keep `scale(0.96)` and never grow.
- AC5. No hover grow while a ticket drag is in progress; drop-indicator placement matches `main` (check top, middle and bottom of a lane, single and multi-ticket drag).
- AC6. `prefers-reduced-motion: reduce` → no animation.
- AC7. Hover border color unchanged.

## Out of scope
- Hover effects on lanes, dashboard project cards or other surfaces.
- Keyboard-focus grow (`:focus-visible`).
- A user setting for the grow amount.

## Branch / worktree
- Branch: `t264-hovering-over-a`
- Worktree: `.worktrees/t264` (this PRD is committed there)
