# PRD — #289 Context menu closes when card/lane resizes

## What
Bug fix. Right-clicking a ticket card sometimes opens the context menu and it closes at once, so it looks like it never opened. Fix: the menu closes on user scroll input, not on every `scroll` event.

## Who
Anyone who uses the board's right-click menu (move lane, labels, full auto, delete …). It gets worse on long lanes and wide boards, where lanes get scrolled.

## Problem
`src/components/board/TicketContextMenu.vue:154-171` listens for `scroll` on `window` in capture phase and emits `close` for any scroll outside the menu. Layout changes fire `scroll` too, not only the user:
1. Menu opens under the pointer → the card and `.lane-column` lose `:hover`
2. Lane width shrinks back (`--ui-lane-hover-grow`, 200ms) and the card box shrinks (`--ui-card-hover-grow`)
3. Narrower lane → card text rewraps → `.lane-body` content height changes → the browser clamps or anchors `scrollTop` → `scroll` fires → menu closes
4. Board horizontal scroller: total lane width shrinks → `scrollLeft` clamps near the right edge → same result
"Sometimes" = only when the lane or board is scrolled far enough that the clamp actually moves the offset.

## How it should work
- Swap the capture `scroll` listener for a capture `wheel` listener (passive), so the close is a reaction to the user
- Keep `isInsideMenu` so wheel-scrolling inside the menu's own lists does not close it
- Other user scroll paths already close it:
	- scrollbar drag → `pointerdown` outside
	- keyboard scroll → focus stays in the menu (Tab/Escape close it)
	- trackpad → fires `wheel`
- Unchanged: `pointerdown`, `resize`, `dragstart` closers, hover-grow CSS, `LaneCardList.vue` virtualization, menu placement

## Acceptance criteria
1. Lane scrolled to the bottom, or board scrolled to the far right: right-click any card, including mid hover transition → menu stays open until a pick, an outside click, a wheel scroll or a window resize
2. Wheel or trackpad scrolling the board or a lane while the menu is open still closes it
3. Wheel-scrolling inside the menu (submenu lists) does not close it
4. Unit test `src/components/board/TicketContextMenu.test.ts`: a `scroll` event on an outside element does not emit `close`; a `wheel` event outside emits `close`; a `wheel` inside the menu does not

## Out of scope
- Making the menu follow the card if the board scrolls under it
- Changes to hover-grow timing or sizes

## Verification notes
- Root cause comes from reading the code. It has not been reproduced in the running app yet [~80% confidence]. Dev lane: confirm with CDP on an isolated DB first. Scroll a lane to the bottom, right-click a card, and log `scroll` events on `.lane-body` before and after the fix

## Design
Not needed: no new UI. The existing menu stays open as intended.

Branch: t289-right-clicking-a · Worktree: .worktrees/t289
