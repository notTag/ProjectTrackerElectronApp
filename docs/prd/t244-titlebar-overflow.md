# PRD — #244 Titlebar overflow at 960px

Labels: bug, ui · Branch `t244-titlebar-overflow` · Worktree `.worktrees/t244`

## Needs a PRD? Needs design?
- PRD: a short one. The ticket already scopes the fix; this file pins the measured facts, decisions, and checks for the dev lane.
- Design lane: not needed. The visual change is one CSS breakpoint with existing glyphs (⇣ + ⚙ ⌁). No new components, colors or layout.

## What we're building
A CSS-only narrow-width mode for the window's title strip, so every control on the board titlebar (and the Dashboard titlebar) stays visible and clickable down to the 960px minimum window width.

## Who it's for
Anyone running Project Tracker in a narrow window: split-screen, a small laptop display, or a window snapped to half of a 1920px screen (960px, which is the minimum width).

## Problem
- Min window size is 960×680 (`electron/main.ts:58-59`). The titlebar pads 80px left (traffic lights) and 12px right, leaving ~868px for content.
- The board strip needs ~1070px (comment above `@media (max-width: 1180px)` in `src/styles/base.css`). That media query only trims padding and gap. Nothing handles widths below that.
- `.titlebar-actions > :not(.scan-progress) { flex-shrink: 0 }` plus `white-space: nowrap` means only `.titlebar-title` can shrink. When it reaches 0px the right cluster runs past the window edge. `.titlebar` has no overflow handling, so ⚙ Settings and + Swim lane get clipped first.
- It gets worse with the Offline badge showing, a long workflow name, a long Open In label, or "Pulling…".
- Dashboard (`src/views/DashboardView.vue`, `<header class="titlebar">`) shares the same styles. Its actions need ~850px, which barely fits 868px and breaks once the Offline badge or scan progress shows.

## Controls in scope
Board (`src/components/board/BoardTitlebar.vue`):
- Left: ← Projects · project title · OpenInPicker (`Open In <label>`) · ⌁ Open
- Right: OfflineBadge · WorkflowPicker (`Workflow <name>`) · + Ticket · ⇣ Pull issues · + Swim lane · ⚙ Settings

Dashboard: OfflineBadge · MetricsPanel · OpenInPicker · ThemePicker · Add · Dirs · scan progress · Cancel · Scan

## How it should work
1. Add a narrower breakpoint (≈ `max-width: 1080px`; tune it against measurements) in `src/styles/base.css`, after the 1180px block.
2. Inside it, collapse secondary labels to icon-only:
   - `⇣ Pull issues` → `⇣`, `+ Swim lane` → `+` (or `+≡`), `⚙ Settings` → `⚙`, `⌁ Open` → `⌁`. `+ Ticket` keeps its text; it's the main action.
   - Implementation: wrap each label's text in a `<span class="titlebar-label">` and hide it with `display: none` at the breakpoint. Don't change the button text through JS.
   - Every collapsed button keeps its `title` and gets an `aria-label` with the full label, so the accessible name stays the same when the text is hidden.
   - "Pulling…" keeps showing as text (it's transient). It's fine to shorten it to `⇣…` if it doesn't fit.
3. Picker triggers (`.filter-trigger` in WorkflowPicker and OpenInPicker):
   - Hide the `Workflow` / `Open In` prefix span at the breakpoint.
   - Cap the `<strong>` value with `max-width` (≈120px), `overflow: hidden`, `text-overflow: ellipsis`.
   - The trigger's `title` must carry the full value. Check WorkflowPicker's `triggerTitle` includes the workflow name, and add a `title` to OpenInPicker's trigger.
4. The project title still yields first (existing `.titlebar-title` ellipsis). Don't change its flex rules.
5. Safety net: let the right `.titlebar-actions` cluster shrink (`min-width: 0`) only if measurements still show overflow after steps 2–3. A JS overflow menu is out of scope unless CSS provably can't meet R1.
6. Dashboard: apply the same rules. Its buttons share `.titlebar-actions` styles. If it still overflows at 960px with the Offline badge and scanning showing, collapse the MetricsPanel/ThemePicker trigger prefixes the same way.
7. Popovers: `.filter-popover` anchors stay as they are (`.titlebar-lead .filter-popover` opens left-aligned). Check each popover opens fully on screen at 960px.

## Requirements
- R1 At 960px every titlebar control is fully visible and clickable, including with the Offline badge showing and a ~30-char workflow name.
- R2 No horizontal overflow or clipping of the header at any width ≥ 960px.
- R3 Labels never wrap. Buttons stay 28px high. The project title still ellipsizes first.
- R4 The WorkflowPicker name may ellipsize. The full name stays in the trigger's tooltip.
- R5 The Open In and Workflow popovers open fully on screen at 960px.
- R6 Windows ≥ 1180px look the same as before (no visual diff).
- R7 The Dashboard titlebar doesn't regress and fits at 960px.

## Out of scope
- An overflow / "more" menu.
- Changing the 960px minimum window size.
- Filter bar layout (`.board-filters` already wraps to a second row).

## Acceptance
- [ ] Launch the app at 960×680 on a board: all 10 controls are visible and clickable, including with the Offline badge and a long workflow name.
- [ ] Resize from 960 to 1400px: nothing clips and no label wraps. Check right at the breakpoint edge too.
- [ ] Icon-only buttons keep their tooltip and accessible name (`aria-label`).
- [ ] The Dashboard titlebar fits at 960px, with the Offline badge and while scanning.
- [ ] `feature-map.md` §1.1 "Narrow windows" bullet updated (mention the icon-only breakpoint and the picker ellipsis).
- [ ] The PR includes 960px screenshots of the board and the Dashboard. Drive the app on an isolated DB copy, and force the Offline badge plus a long workflow name.

## Risks
- Breakpoint numbers are estimates. Measure in-app (CDP: `document.querySelector('.titlebar').scrollWidth > clientWidth`) and tune.
- `+` alone is ambiguous next to `+ Ticket`. Keep the `title` text explicit ("Create swim lane").

## Open questions
None.
