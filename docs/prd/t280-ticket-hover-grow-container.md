# PRD — #280 Ticket hover grows the card container, not its contents

Branch `t280-hovering-over-a` · worktree `.worktrees/t280`

## Verdicts
- PRD required: yes, light. One CSS rule changes shape, but the card's border/background move to a new layer that the drag ghost and UI Demo alpha also touch
- Design lane: not needed. Same look as today at rest; on hover only the card box grows. Next lane after PRD: In Development

## What we're building
On hover, a ticket card's box (border + background) grows 5% taller (or whatever **Ticket hover grow %** is set to, #272). The title, labels, checkbox and badges stay exactly the same size and position.

## Who it's for
Anyone using the board. The hover cue should highlight the card, not distort the text inside it.

## Problem it solves
- `src/styles/board.css:489-493` hovers with `transform: scaleY(1 + grow/100)` on `.ticket` itself
- A transform scales every descendant, so text and icons stretch vertically (squashed/blurry glyphs, taller checkbox)
- Ticket asks for the container to grow while the contents stay put

## How it works

### CSS only (`src/styles/board.css`)
Paint the card box on a pseudo-element layer and grow only that layer.

- `.ticket`
  - add `position: relative; isolation: isolate;`
  - move `border` and `background` off `.ticket` onto `.ticket::before`; keep `padding` on `.ticket` so content doesn't move (the 1px border becomes 1px extra padding, or keep a transparent 1px border on `.ticket`)
  - drop `transform` from its `transition` list
- `.ticket::before`
  - `content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;`
  - the old border, radius (`--ui-radius-card`), background (`--ui-alpha-card` mix)
  - `transition: top 180ms ease, bottom 180ms ease, border-color 120ms ease;`
- Hover rule (same suppressions as #264/#272):
  `.board:not(.board-ticket-dragging) .ticket:not(.ticket-carried):hover::before { top/bottom: calc(var(--ui-card-hover-grow, 5) * -0.5%); }`
  - Why `%` on top/bottom: percentage insets resolve against the card's own height, so −2.5% each edge = exactly 5% taller, no glyph/radius/border distortion
  - Keep `position: relative; z-index: 1` on hovered `.ticket` so the grown box paints over neighbours
- `.ticket:hover { border-color }` (line 407-410) → split: `.lane:hover` keeps it, `.ticket:hover::before` gets it
- `.ticket-drag-stack .ticket { background }` (line 522) → target `::before`
- Reduced motion (line 553): `.ticket::before { transition: border-color 120ms ease; }` so the grow snaps
- `.ticket-carried` keeps `transform: scale(0.96)` (whole-card shrink is intended there, not a hover)

### Unchanged
- `.lane-body` `padding-block` reserve (#272): box grows by the same h·p/200 per edge, so the 1.2px-per-% headroom still holds
- `--ui-card-hover-grow` setting, range 0–25, default 5; 0 = off
- No layout shift: the grown box overlays the 8px gap, neighbours don't move (same as today)

## Acceptance criteria
- [ ] Hovering a card grows its border/background box by the setting % (default 5%), centred vertically
- [ ] Card text, labels, checkbox, badges, avatar: identical size and position at rest vs hover (compare screenshots)
- [ ] Hover border colour still accent; card radius and alpha (UI Demo) unchanged
- [ ] 0% = no grow; 25% = no clipping of first/last card in a lane
- [ ] No grow on carried cards or during a ticket drag; reduced motion snaps
- [ ] Drag ghost (`.ticket-drag-stack`) still solid background
- [ ] Neighbouring cards don't move on hover
- [ ] `feature-map.md` card hover line (~353) updated: box grows via `::before` insets, contents unscaled
- [ ] `src/uiDemo.test.ts` still passes (setting untouched)

## Risks / notes
- Anything else that sets `background`/`border` on `.ticket` (selected, agent-running, drop states) must move to `::before` too; In Development greps `src/styles/` and `.vue` scoped styles for `.ticket` box styles before editing
- `isolation: isolate` creates a stacking context per card; check the agent-status badge and any absolutely positioned children still paint above the `::before` layer (they will: z-index −1 stays inside the card's context)

## Out of scope
- Width growth or uniform scaling
- Changing the setting range/default
- Lane hover grow (#255)

## Open questions
- None. "Container grows, contents same" read literally; layout stays overlay-style (no neighbour push), matching #264/#272
