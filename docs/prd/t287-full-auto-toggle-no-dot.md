# PRD — #287 Full auto toggle: drop the state dot

## PRD needed?
Yes, a short one. The change is one component, but it's shared by two modals and has a parity rule from #259. Development needs that written down.

## What we're building
Remove the `●` / `○` glyph from the Full auto toggle button. The button then reads `Full auto: On` or `Full auto: Off`.

## Who it's for
Board users who open lane settings or a ticket and check or flip Full auto.

## Problem it solves
#259 added the dot as a backup on/off cue. The button already shows state three ways: the label text (`On`/`Off`), the On styling (accent fill, bold, ring) vs the neutral Off outline, and `aria-pressed` with a tooltip. A fourth cue is just noise in the modal header.

## How it should work
- `src/components/board/FullAutoToggle.vue`: delete the `stateDot` computed and its `<span aria-hidden="true">{{ stateDot }}</span>`. Nothing else changes.
- Callers (`LaneSettingsModal.vue`, `TicketModal.vue`) are unchanged. Both get the fix through the shared component, so #259 parity holds.
- These stay the same: label text, `title` tooltip (`stateHint` + explanation), `aria-pressed`, `aria-describedby` hidden explanation, all CSS.
- Check the button text for extra whitespace after the removal: the rendered text should trim to `Full auto: On` / `Full auto: Off`.

## Acceptance criteria
1. Lane settings modal toggle shows no `●`/`○`. It reads `Full auto: On` / `Full auto: Off`.
2. Ticket modal toggle matches (same component).
3. Without the dot, On/Off is still clear from the label, tooltip, `aria-pressed` and the On styling.
4. `LaneSettingsModal.test.ts` and `TicketModal.test.ts` pass. Each gets an assertion that the toggle text contains neither `●` nor `○` (in both states where the test already toggles).

## Out of scope
- `auto` / `ready → <lane>` badges on `TicketCard.vue`
- Any other Full auto behaviour, tooltip text or styling

## Design
Rule 1 matches (UI element), so the ticket goes to Design. The visual target is already fixed (the text label alone, styling unchanged), so Design only needs to confirm it.

## Work location
- Branch: `t287-full-auto-swimlane`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t287`
