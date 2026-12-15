# PRD — #272 Ticket hover grow % as a UI Setting

Branch `t272-add-swimlane-percentage` · worktree `.worktrees/t272`

## Verdicts
- PRD required: yes, light. One new slider, but it changes a #264 CSS rule and the lane padding that keeps cards from clipping
- Design lane: not needed. One more row in the existing UI Settings list, same range-slider row as **Swimlane hover grow %**. Next lane: In Development

## What we're building
A **Ticket hover grow %** slider in UI Settings that sets how much a hovered ticket card grows vertically. It sits right after **Swimlane hover grow %** so both hover percentages are together.

## Who it's for
The board owner, who already tunes the lane hover grow and wants the same control over the card hover grow (hard-coded at 5% since #264).

## Problem it solves
- Lanes and cards both grow on hover, but only the lane amount can be changed
- #264 D2 deferred the card setting ("Add one later only if asked"); this ticket asks for it
- Users who find the card grow distracting can't turn it off; users who want more emphasis can't raise it

## Interpretation
"Swimlane percentage" and "ticket percentage" = the two hover-grow percentages (#255 lane, #264 card). The lane slider already exists, so the work is the ticket slider plus placing the two together. [~80% confidence: the title doesn't say "hover"; ticket filed right after #264, whose PRD deferred exactly this]

## How it works

### Control (`src/uiDemo.ts`)
Add to `UI_DEMO_CONTROLS`, directly after the `laneHoverGrow` entry:
- kind `range`, key `cardHoverGrow`, label `Ticket hover grow %`
- cssVar `--ui-card-hover-grow`, min 0, max 25, default 5, unit `''`

Everything else is existing plumbing: `UiSettingsPanel.vue` renders the row, `clampValue` clamps, `saveUiDemo` persists, `applyUiDemo` sets the var on `:root`. Saved settings without the key fall back to the default (5), so existing users see no change.

### CSS (`src/styles/board.css`)
- Ticket hover rule (line ~487), suppressions unchanged:
  `.board:not(.board-ticket-dragging) .ticket:not(.ticket-carried):hover { transform: scaleY(calc(1 + var(--ui-card-hover-grow, 5) / 100)); }`
- `.lane-body` (line ~422): `padding-block: calc(var(--ui-card-hover-grow, 5) * 1.2px);`
  - Why: `scaleY` grows from the centre, so a card of height h gains h·p/200 on each edge. 1.2px per % covers cards up to 240px tall at any %, same as #264's 6px at 5%
  - At 0% padding is 0 (no grow, nothing to clip); at 25% it is 30px

### Behaviour
- 0 = card grow off; hover border colour still shows
- Default 5 = today's `scaleY(1.05)` and 6px padding exactly
- Lane hover grow slider untouched (same key `laneHoverGrow`, saved values carry over)
- #264 suppressions hold: no grow on `.ticket-carried`, none while `.board-ticket-dragging`, reduced motion snaps (transition removed, transform still applies)

## Acceptance criteria
- [ ] `cardHoverGrow` control exists with the values above, listed right after `laneHoverGrow`
- [ ] Hovered card scales by the setting; 0 disables, 5 matches current look
- [ ] `.lane-body` block padding scales with the setting; first/last card don't clip at 25%
- [ ] Carried cards, active ticket drag, reduced motion behave as in #264
- [ ] `src/uiDemo.test.ts`: key, cssVar, clamp to 0–25, default 5, order (right after `laneHoverGrow`)
- [ ] `feature-map.md`: UI Settings list (near line 403) gains "Ticket hover grow 0–25% (default 5, 0 = off)"; card hover description references the setting
- [ ] Manual check: drop indicator at top and bottom of a lane at 0% and 25% (`indicatorViewportY` in `src/components/board/useTicketDrag.ts`, falls back to `viewport.top`)

## Risks / notes
- At 25% the lane body has 30px empty space above the first and below the last card, always, not just on hover. Accepted: it's the cost of not clipping, and only users who pick a high % see it
- Cards taller than 240px may clip slightly at the very top/bottom of a lane, same limit as #264
- At high % a hovered card overlaps its neighbours (8px gap); `z-index: 1` already keeps it on top

## Out of scope
- Width/uniform card scaling (stays `scaleY`, #264 D1)
- Per-lane ticket grow amount
- Changing the lane hover grow range or default

## Open questions
- None. Interpretation above chosen in full auto
