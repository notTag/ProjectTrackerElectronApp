# PRD #198 — Rule drag indicator sits between rules, spans only the text

## Goal

When a prompt rule is dragged, the accent drop line shows in the gap between two rules and only as wide as the rule text column. Today it reads as an underline of the "×" button and runs from ☰ to ×.

## Verified (2026-12-01, `t198-ui-when-dragging` @ 622715c)

- `src/styles/ticket-modal.css:667` — `.graph-rule { display: flex; gap: 6px; align-items: flex-start; padding-top: 6px; }`. Row spacing is the TOP padding of each row → the visual gap between rule N and N+1 belongs to row N+1
- `ticket-modal.css:672-673` — `.drop-before` / `.drop-after` = `box-shadow: 0 ∓2px 0 var(--color-accent)` on the whole row box
  - `drop-after` → line flush under row's textarea + "×"
  - `drop-before` → line at top edge of row's padding = flush under previous row's "×"
  - Full flex-row width: handle + textarea + delete
- `src/components/PromptRulesEditor.vue:76-80` — `dropIndicatorClass(index)` returns `drop-before` (dragging up) / `drop-after` (dragging down) for the `.graph-rule` row (template ~L102-110). Logic is correct; only the paint is wrong
- One shared component: `LaneSettingsModal.vue:313,392` (both rule lists) + `TicketGraph.vue:345` → one CSS fix covers all three
- Reference pattern: `.ticket-drop-indicator` (`src/styles/board.css:242`, #178) — absolute bar, `height: 3px`, `border-radius: 2px`, accent bg, `pointer-events: none`

## Scope

CSS only, `src/styles/ticket-modal.css`. No Vue/TS change expected.

### Change

1. Delete the two `box-shadow` rules (L672-673)
2. `.graph-rule { position: relative; }`
3. Shared indicator pseudo-element on drop rows:
   - `.graph-rule.drop-before::before, .graph-rule.drop-after::after { content: ''; position: absolute; height: 2px; border-radius: 2px; background: var(--color-accent); pointer-events: none; }`
4. Vertical — centre the 2px line in the 6px gap:
   - `drop-before` → `top: 2px` (inside this row's own padding-top)
   - `drop-after` → `bottom: -4px` (inside next row's padding-top; last row → space above `.graph-rule-add`, which has `margin-top: 8px`)
5. Horizontal — text column only:
   - `left` = handle width + 6px gap, `right` = delete width + 6px gap
   - Handle/delete widths are content-sized today (`padding: 2px 6px` / `2px 8px`, single glyph) → give both a fixed width via CSS custom props on `.graph-rule` (e.g. `--rule-handle-width`, `--rule-delete-width`, plus `--rule-gap`) and reuse those props in `left`/`right` calc, so inset can't drift from the buttons
   - Alternative if fixed widths change the look: measure in devtools, hard-code insets with a `ponytail:` comment naming the coupling

## Acceptance criteria

- Drag a rule over another → accent line renders in the gap between two rules, visually separate from both rows' "×"
- Line spans only the textarea column — not under ☰ or ×
- Holds for drop-before (drag up) and drop-after (drag down), incl. first rule (before) and last rule (after)
- Identical in Lane Settings (both rule lists) and TicketGraph lane details panel
- No row layout shift while dragging (pseudo-element is absolute; no padding/margin toggled)
- Keyboard reorder (ArrowUp/ArrowDown on ☰) unchanged; existing `PromptRulesEditor.test.ts` passes

## Verification

- `bun run test` (PromptRulesEditor tests) + typecheck
- Run app on isolated DB copy (see memory: drive app via CDP), drag rules up/down in Lane Settings + Graph panel, screenshot both directions for the PR (`docs/pr-screenshots/`)

## Out of scope

- Drag logic / `dropIndicatorClass` behaviour
- Ticket drag indicator on the board (#178)

## Design

Not needed — fixes placement of an existing indicator; reuses existing accent colour + #178 bar style.

## Branch / worktree

- Branch: `t198-ui-when-dragging`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t198`
