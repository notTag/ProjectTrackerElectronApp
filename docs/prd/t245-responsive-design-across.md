# PRD — #245 Responsive design across the whole UI

## PRD needed?
Yes. The change touches every view and ~3,200 lines of CSS across 8 files, so the dev lane needs a fixed scope, an inventory of the known fixed widths, and a test matrix to know when it's done.

## Design needed?
No separate mockups. The layout decisions (what wraps, what collapses, where things go) are listed below so development can work from this PRD. The one visual choice is how the titlebar collapses at 960px (see "Titlebar"). Note: the ticket was already in the **Design** lane when this PRD was written (moved there 2026-12-13T06:42:12Z, 6 s after it entered PRD), so it was left there. If Design has nothing to add, it can go straight to In Development.

## What
Every screen, modal and floating panel adapts to any window width from the 960px minimum (`electron/main.ts` `minWidth: 960`, `minHeight: 680`) up to full screen on a large display. Nothing overflows, overlaps, gets clipped, or adds a page-level horizontal scrollbar. Fixed pixel widths give way to flexible sizing (`min()`, `clamp()`, `flex`, `minmax()`), wrapping, or collapsing.

## Who
Anyone running Project Tracker in a window narrower than the 1280px default: split screen, a laptop display, a window next to a terminal or editor. That is the normal setup for this app's main user, who runs many agent tabs side by side.

## Problem
Layouts were tuned at about 1280px. Below that:
- Titlebar actions crowd the project title (base.css already has a 1180px band-aid that shrinks button padding).
- The UI demo panel can't be narrower than 688px (`min-width: 688px`).
- The ticket graph details panel is a fixed 340px and squeezes the graph.
- Some breakpoints can never fire because they sit below the 960px minimum (`modal.css` 760px, `ticket-modal.css` 640px). They are dead code that misleads readers.

## How it should work

### Global rules
- No page-level horizontal scroll at any width ≥ 960px. Only the board's lane strip scrolls sideways, inside its own container.
- Every modal and floating panel is clamped to the viewport (`max-width: calc(100vw - <gutter>)`, `max-height: calc(100vh - <gutter>)`). Its body scrolls inside it, and its header and footer stay visible.
- Live resize re-flows the layout without a reload. Prefer CSS. Any JS-computed size (modal edge-drag width, graph panel width, UI demo panel inline `max-width`/`max-height`, popover placement) is clamped again on `resize`.
- Add no breakpoint below 960px. Prefer intrinsic sizing over new `@media` rules. If a breakpoint is needed, put it at 960px or above.
- Button groups wrap as whole buttons and never break a label across lines: `white-space: nowrap` on labels, `flex-wrap` on the group, and `min-width: 0` plus ellipsis on titles.

### Titlebar / ProjectToolbar (`ProjectToolbar.vue`, `base.css`)
- At 960px every action can still be reached: no overflow, no overlap with the title, and the window-drag region stays intact (#137 drag/no-drag rules).
- The title ellipsizes first (`min-width: 0`, already the pattern). The 1180px tightening rule stays only if it's still needed after the flexible fixes, and keeps a comment saying why.
- If the actions still don't fit at 960px on the Dashboard (measured about 850px of actions), the lowest-priority actions move into a "⋯" overflow menu instead of wrapping onto a second titlebar row. The overflow menu reuses the existing popover pattern (`.filter-popover` / `.theme-popover`), not a new component. The dev lane chooses which items move, starting with the rarely used ones (UI demo, theme, open-in) and never the filter, search or primary actions.
- `.filter-popover` `min-width: 190px` and `.theme-popover` `min-width: 220px` become `min-width: min(<n>px, 100vw - 24px)` and are anchored so they never open off-screen.
- `.scan-progress` `max-width: 320px` → `clamp()`, and the path keeps its ellipsis.

### Board (`BoardView.vue`, `board.css`)
- The lane strip scrolls horizontally inside its own container. The page itself never scrolls sideways.
- Cards: long titles, labels and branch names wrap or ellipsize inside the card and never widen the lane.
- The add-lane zone stays reachable at the end of the strip.
- `board.css` `max-width: 280px` / `260px` (tooltips or popovers at lines ~653/677): keep them, but clamp to the viewport.

### Dashboard (`DashboardView.vue`, `dashboard.css`)
- The metrics grid uses `repeat(auto-fit, minmax(<n>px, 1fr))` so the column count follows the width.
- Metric bars and card metrics shrink their labels (ellipsis) before the bar. Numbers never get clipped.

### Projects home (`modal.css` `.app-shell`, `.project-list`, `.metrics`)
- The `max-width: 760px` block is dead and gets removed. Anything in it that's still wanted at 960px moves into flexible base rules.
- The `761–1040px` `.metrics` 3-column rule becomes part of the `auto-fit` grid above, or stays if that's clearly simpler.

### Ticket modal (`modalWidth.ts`, `ticket-modal.css`)
- Default, expanded and edge-dragged widths are all clamped to the viewport, both on load (a width stored at a larger window size) and on window resize.
- The header filter menu stays on-screen.
- Ticket graph (`TicketGraph.vue`): the details panel width becomes `clamp(280px, 30%, 340px)` style sizing. When `clampGraphPanelWidth` can't keep `GRAPH_CANVAS_MIN_PX` (320) for the canvas, the panel collapses to a toggle (or stacks below the canvas) instead of squeezing it. Reuse `clampGraphPanelWidth` and keep its unit test passing. Extend the test for the collapse threshold.
- `.graph-lane-node` `width: 180px` → `clamp()` or `max-content` with a max, so lane labels ellipsize instead of overlapping.
- `.page-find input` `width: 220px` → `min(220px, 40vw)` or flex.
- The `max-width: 640px` auto-run-columns block is dead. Remove it, or re-target it to a container query if the auto-run columns really do need to stack inside a narrow modal.
- `min-width: 140px` (~line 595): check it at 960px.

### Other modals
Swimlane settings, the Workflows modal, the store sections (`SwimlaneStoreSection`, `WorkflowStoreSection`) and the prompt rules editor (`PromptRulesEditor`) follow the same clamp-and-scroll rule. Form rows wrap and textareas use `width: 100%`.

### Floating panels
- UI settings, toasts, message banners, page find, theme picker and open-in picker are clamped to the viewport and never sit off-screen after a resize.
- UI demo panel (`panels.css`): `width: 688px; min-width: 688px` → `width: min(688px, 100vw - 24px)`, with a `min-width` small enough to fit at 960px. Its inline `max-width`/`max-height` gets recomputed on window resize, not only when it moves.
- `panels.css` `max-width: 220px` / `min-width: 180px` are checked and clamped.

## Out of scope
- Window widths below 960px, and Cmd +/- page zoom pushing the CSS viewport under 960px. There's no app zoom setting today.
- Mobile or touch layouts, and visual redesign of components.
- Changing `minWidth`/`minHeight` in `electron/main.ts`.

## Acceptance criteria
At 960px, about 1280px (default), and full screen on a large display, in light and dark themes, for every view and panel listed:
- No page-level horizontal scrollbar. Only the board lane strip scrolls sideways.
- No text or controls clipped, overlapping, or pushed off-screen.
- No buttons wrapping into unreadable stacks or breaking labels mid-word.
- Titlebar actions wrap or collapse into an overflow menu at 960px instead of overflowing.
- Modals and floating panels never go past the window. Their content scrolls inside them.
- The graph details panel shrinks or collapses, and the canvas keeps at least 320px.
- The listed fixed widths are replaced with flexible sizing. There's no new breakpoint under 960px, and the dead 760/640 breakpoints are removed or re-targeted.
- Live window resize re-flows the layout without a reload, including a stored modal width and an open UI demo panel.
- `bun run test` passes. `clampGraphPanelWidth` has a test for the collapse threshold.
- The PR includes screenshots at 960px and at full width for Board, Dashboard, Projects home, Ticket modal (form + graph), Swimlane settings, Workflows, and the UI demo panel.

## Verification
Run the app on an isolated DB copy (see memory: drive app via CDP) and step the window through 960, 1280 and full width, both by resizing live and by relaunching. On each view, run `document.documentElement.scrollWidth > innerWidth` through CDP to catch horizontal overflow.

## Worktree
- Branch `t245-responsive-design-across`
- `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t245`
