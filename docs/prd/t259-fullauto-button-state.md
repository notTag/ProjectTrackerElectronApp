# PRD — #259 Full auto button shows its state

## What we're building
The shared Full auto toggle (`src/components/board/FullAutoToggle.vue`) states on/off in its label, its hover tooltip and its styling. Today it always reads "Full auto", the tooltip is the same in both states, and the only state cue is an accent fill (`src/styles/ticket-modal.css`). Off looks like disabled.

## Who it's for
Anyone running agents from the board: they set Full auto on a ticket (ticket modal header) or on a lane (lane settings modal header) and need to know at a glance whether the next lane's agent will start on its own.

## Problem it solves
Full auto starts agents with no confirmation. A misread state means agents run when the user thought they wouldn't, or a pipeline stalls when the user thought it was armed. Color alone carries the state today, which fails at a glance, in muted themes, and for color-blind users.

## How it should work
All changes live in `FullAutoToggle.vue` + its CSS, so both placements match. Callers (`TicketModal.vue`, `LaneSettingsModal.vue`) don't change; they already pass `pressed` and `explanation`.

### Label
- On: `● Full auto: On`
- Off: `○ Full auto: Off`
- Dot is decorative: wrap it in `aria-hidden="true"` so readers hear "Full auto: On".

### Tooltip (`title`)
- On: `Full auto is ON — click to turn off.` + blank line + explanation
- Off: `Full auto is OFF — click to turn on.` + blank line + explanation
- One computed from `pressed` + `explanation`.

### Screen readers
- Keep `aria-pressed`.
- Keep the hidden `aria-describedby` span, holding the explanation only (state is already in the label and `aria-pressed`; repeating it is noise).

### Styling (`src/styles/ticket-modal.css`)
- Off: unchanged neutral look (transparent, border, muted text), normal weight. Text reads "Off", so it no longer looks disabled.
- On: existing accent fill + `font-weight: 600` + a soft ring, e.g. `box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 35%, transparent)`. Use existing tokens only; no new colors.
- Button width may change between states; `white-space: nowrap` stays. Header layout must not wrap or jump in either modal at the default modal width.

## Acceptance criteria
1. Hovering the button says whether Full auto is on or off, and what clicking does.
2. Button text reads "Full auto: On" / "Full auto: Off" — state readable without color.
3. On state is visibly stronger than plain fill (weight + ring + filled dot).
4. Ticket modal and lane settings modal behave identically.
5. `aria-pressed` and the hidden explanation span remain.
6. Tests updated:
   - `TicketModal.test.ts`, `LaneSettingsModal.test.ts`: `title` contains `is ON` / `is OFF` per state and still contains the explanation; label text contains `On` / `Off`; hidden span text equals the explanation (no longer equals `title`).
7. `bun run test` and type check pass.

## Out of scope
- Ticket card `auto` badge (`TicketCard.vue`)
- What Full auto does (arming, lane handoff)
- Board-wide Full auto controls

## Design
No Design lane: one existing component, existing tokens, behavior fully specified above.

## Open questions
None.

## Worktree
- Branch `t259-fullauto-button`
- `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t259`
