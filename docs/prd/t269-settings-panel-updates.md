# PRD — #269 Settings panel updates

Branch `t269-settings-panel-updates` · worktree `.worktrees/t269`
Design: not needed (reuses the existing `<details>` section pattern from TicketModal / LaneSettingsModal; no new visual language)

## What
1. Make the floating Settings panel (⚙, `src/components/UiSettingsPanel.vue`) resizable from any edge or corner, shrinkable, and remembering its size.
2. Turn each group in the Display settings page (`src/components/board/DisplaySettings.vue`) into a collapsible section, collapsed by default.
3. Remember each section's last open/closed state.

## Who
Board users who tune display options. The Display page is a long flat list (4 groups of checkboxes), so finding one control means scrolling; the panel can only grow and forgets its size every open.

## Problem solved
- Long Display page → collapse groups you don't use, only open the one you need
- Panel stuck at ≥688px wide and reset on every open → size it once, it stays

## Current state (verified 2026-12-13)
- `src/styles/panels.css:293` `.ui-demo-panel`: `resize: both` (native bottom-right grip only), `width`/`min-width: min(688px, 100vw - 32px)` → grow-only; `min-height: 280px`
- `UiSettingsPanel.vue:59` panel is component state, `centerInViewport()` on mount (#145) → size + position reset every open
- `UiSettingsPanel.vue:149-153` inline `maxWidth`/`maxHeight` clamp from position stops off-window resize; `keepInViewport` on window resize
- `DisplaySettings.vue`: Workflow + Default workflow selects, then 4 groups split by `<hr />`, each headed by `.eyebrow` + `InfoTip`:
	- Ticket Dashboard (:94, filter bar controls)
	- Swimlane (:113, lane visibility)
	- Ticket Card (:132, card fields)
	- Swim lane Settings (:153, lane modal fields)
- Storage precedent: `MetricsPanel.vue:17` `metrics-panel-open:${scope}` in localStorage

## How it should work

### 1. Resizable panel
- Drag any of the 4 edges or 4 corners to resize; cursor shows the matching resize cursor on hover
- Min size: width 480px (or `100vw - 32px` if smaller), height 280px (unchanged)
- Max size: never past the viewport edge (keep the existing position-based clamp; left/top edges also can't push the panel off-screen)
- Body scrolls when content is taller than the panel (existing behaviour, keep)
- Size persisted to localStorage (`ui-settings-panel-size` → `{ width, height }`) on resize end; next open uses it, clamped to the current viewport, then centres (position still not remembered, per #145)
- Window resize re-clamps size + position (extend `keepInViewport`)
- Implementation hint: replace native `resize: both` with 8 thin absolutely-positioned handle elements using pointer capture, same pattern as the title-bar drag; reuse `clampIntoViewport`

### 2. Collapsible Display sections
- Each of the 4 groups becomes `<details class="…"><summary>…</summary>…</details>`, matching TicketModal / LaneSettingsModal sections
- Summary = chevron + existing eyebrow title + ⓘ InfoTip
- ⓘ click/hover must not toggle the section (`@click.prevent`/stop on the tip inside summary)
- Workflow / Default workflow selects stay always visible above the sections (not collapsible)
- `<hr />` separators removed (section borders/summary rows replace them) — or kept if spacing reads better; dev's call
- Default (no stored state): all 4 collapsed
- Keyboard: summary focusable, Enter/Space toggles (native)

### 3. Remember open/closed per section
- Key per section: `display-settings-open:<section>` with section ids `dashboard`, `swimlane`, `ticketCard`, `laneSettings`; value `"1"`/`"0"`
- Read on mount, write on `toggle` event; storage access wrapped in try/catch (MetricsPanel pattern)
- Global per machine, not per board (matches the panel's "on this machine only" ⓘ)
- Persists across panel close/reopen, board ↔ dashboard switches, app restart

## Acceptance criteria
- [ ] Panel resizes from every edge and corner
- [ ] Panel can be made narrower than 688px, down to 480px; not shorter than 280px
- [ ] Panel can't be resized or dragged off-screen
- [ ] Panel reopens at last user-set size (centred)
- [ ] Fresh install (empty localStorage): all 4 Display sections collapsed
- [ ] Expanding/collapsing a section persists across panel close/reopen and app restart
- [ ] Each section remembers its own state independently
- [ ] Workflow selects always visible
- [ ] Clicking ⓘ in a section header doesn't toggle it
- [ ] Unit tests: default collapsed, stored state restored, toggle writes storage (new `DisplaySettings.test.ts`); stored panel size applied + clamped (`UiSettingsPanel.test.ts`)

## Out of scope
- Collapsible sections on other Settings pages (Metrics, Auto-Run, UI, Machine, API Keys)
- Remembering panel position
- Per-board section state

## Files
- `src/components/UiSettingsPanel.vue` — resize handles, size persistence
- `src/styles/panels.css` — drop `resize: both`, lower `min-width`, handle styles
- `src/components/board/DisplaySettings.vue` — `<details>` sections + storage
- Tests: `src/components/UiSettingsPanel.test.ts`, new `src/components/board/DisplaySettings.test.ts`

## Verify
- `bun run typecheck`, `bun run test`
- Run app on isolated DB copy: resize from each edge, close/reopen panel, restart app, toggle sections

## Open questions
- None. Defaults chosen in full auto: edge+corner resize, 480px min width, Workflow selects not collapsible
