# PRD — #158 Split src/styles.css into per-area stylesheets

Branch `t158-split-src-styles` · Worktree `.worktrees/t158` · Base `00c1f45`

## Problem
`src/styles.css` is one global stylesheet, now 2815 lines (the ticket's 2630 and its line numbers are stale). Finding a rule means scrolling or searching the whole file. Split it into per-area files with zero change to the cascade.

## Hard constraint: byte-identical concatenation
Cascade order = source order. The safe split is mechanical: cut the file into **contiguous line ranges**, one per file, and import them in their original order. Concatenating the new files in import order must reproduce today's `styles.css` exactly. No rule moves, no selector or value changes, no comments rewritten.

## Decisions
- **7 files, not 8. No separate `lane-modal.css`.** Lane modal rules have no contiguous block. They are mixed in with ticket modal rules and often share a selector (`.ticket-modal, .lane-modal {` L1671, `.ticket-modal .checkbox-label, .lane-modal .checkbox-label` L2356-2360). Pulling them into their own file means moving rules out of order or splitting comma selectors, and both are out of scope. `ticket-modal.css` holds ticket + lane modals, which is how the ticket's own seam list grouped them ("ticket + lane modals").
- **Files are named for most of what they hold.** Some ranges carry neighbours that sit there in source order (listed in the table). Moving them is a later, separate ticket.
- **Entry: `src/styles/index.css`, holding only `@import`s in order.** `src/main.ts` changes `import './styles.css'` → `import './styles/index.css'`. Vite inlines CSS `@import` (built-in postcss-import) in dev and build. Fallback, used only if the build-output check below fails: drop `index.css` and import the 7 files from `main.ts` in the same order.
- `src/styles.css` is deleted (`git mv` it to `src/styles/base.css` and then trim, so `git log --follow` keeps the history of the biggest chunk).
- No `url()` paths to fix: the only `url()`s are a `data:` URI (L1192) and `url(#ticket-graph-arrow)` (L2214). Neither depends on the file's location.

## Split map (line ranges of today's `src/styles.css` at `00c1f45`)
Each range ends on the blank line before the next file's first rule, so concatenation is exact.

| # | File | Lines | First line | Holds | Also carries (source-order neighbours) |
|---|---|---|---|---|---|
| 1 | `base.css` | 1–685 | file header comment / `:root {` | theme tokens, reset, `body`, titlebar, buttons + hover, app shell, toolbar, filter menu/popover, theme picker, form controls (`select`, `textarea`), `.failures`, `.path-list`, `code` | `.metric`/`.metrics` cards (L290-338) |
| 2 | `dashboard.css` | 686–908 | `.project-list {` | project list/cards, `.icon-button`, project meta, tabs, project controls, GitHub link, README panel, `.markdown-body` | — |
| 3 | `toasts.css` | 909–992 | `.message-row {` | message row, `.error`, `.notice`, fade transition | `.failures div`, `.empty-state` (L976-991) |
| 4 | `modal.css` | 993–1078 | `.modal-backdrop {` | modal backdrop/shell, `.modal-actions` | responsive `@media (max-width: 760px)` and `(761–1040px)` blocks for app shell/toolbar/metrics (L1038-1077) |
| 5 | `board.css` | 1079–1670 | `/* Ticket board */` | board shell, board filters, workflows, lanes, ticket cards, drag/drop, agent status, lane resize, card field list | — |
| 6 | `ticket-modal.css` | 1671–2366 | `.ticket-modal,` | ticket + lane modal shell, `.modal-section` accordion, expand/resize, fields, info tips, labels, PR status, branch, images, checklist, agent run, Auto Run, `.checkbox-label` | board view switch + graph view (L2175-2294), `.page-find` (L2295-2312) |
| 7 | `panels.css` | 2367–2815 | `/* Metrics panel (#27)… */` | metrics menu/table/tiles/bars, orchestrator poll stepper, UI Demo panel, Settings layout, swimlane store | — |

`src/styles/index.css`:
```css
@import './base.css';
@import './dashboard.css';
@import './toasts.css';
@import './modal.css';
@import './board.css';
@import './ticket-modal.css';
@import './panels.css';
```

Before cutting, re-check that each boundary line is still blank and the next line matches the "First line" column. If `main` moved `styles.css` after `00c1f45`, rebase first and re-derive the ranges.

## Change
1. `mkdir src/styles`, `git mv src/styles.css src/styles/base.css`, then write ranges 2–7 from the original into their files with `sed -n 'A,Bp'` and trim `base.css` to 1–685. Hand edits are not allowed.
2. Add `src/styles/index.css` (above).
3. `src/main.ts`: import path → `./styles/index.css`.
4. Update comment references only:
   - `src/uiDemo.ts`, `src/uiDemo.test.ts`: "styles.css" → "src/styles/" (the `--ui-*` fallbacks are in base, modal and board).
   - `src/components/board/BoardLanes.vue`: "styles.css" → "styles/board.css" (`.ticket-drag-stack`, L1483).
   - `feature-map.md:347`: `styles.css` → `src/styles/`.
   - `uiDemo.test.ts` has a test named "defaults reproduce the hardcoded styles.css values". Check whether it reads the file from disk. If it does, point it at the new files. If not, only the name changes.
5. No new tests. The concatenation check below is the guard.

## Verification
1. **Concatenation identity** (the main proof):
   `cat src/styles/{base,dashboard,toasts,modal,board,ticket-modal,panels}.css | cmp - <(git show 00c1f45:src/styles.css)` → no output.
2. **Build output identity:** `bun run build` on `00c1f45` and on the branch. Diff the renderer CSS asset under `out/renderer/assets/*.css`. It must be byte-identical; the hashed filename should match too. If not, switch to the `main.ts`-imports fallback and re-check.
3. `bun run typecheck`, `bun run test` (plain Bash, not ctx sandbox: see the TMPDIR gotcha).
4. **Screenshots (AC):** use the run-app recipe (isolated DB copy, throwaway project, CDP on a free port; `env -u VITE_DEV_SERVER_URL`). Capture **Dashboard, Board, Ticket modal, Lane settings modal, Settings** in **two themes** (default solarized-light + one dark theme) on `00c1f45` and on the branch, same window size. Compare pixel-for-pixel (any diff = fail). With checks 1–2 passing this cannot differ, so the screenshots confirm the result rather than search for problems.
5. Dev mode smoke check: `bun run dev`, open Board + a ticket modal, and confirm styles load (proves `@import` works under the dev server too).

## Acceptance criteria
- AC1: `src/styles.css` is gone. `src/styles/` holds `index.css` + the 7 files above, imported once from `src/main.ts` via `index.css`, in table order.
- AC2: concatenating the 7 files in order is byte-identical to `src/styles.css` at the base commit (check 1).
- AC3: the built renderer CSS is byte-identical before and after (check 2).
- AC4: screenshots of Dashboard, Board, Ticket modal, Lane modal and Settings in 2 themes show no diff (check 4).
- AC5: typecheck + tests pass. Code comments and `feature-map.md` no longer point at `styles.css`.
- Deviation from the ticket: no `lane-modal.css` (see Decisions). Lane modal styles live in `ticket-modal.css`.

## Out of scope
- Moving styles into scoped component `<style>` blocks.
- Any selector, value, order or comment change, including moving misplaced rules (the "Also carries" column) to better files. Do that as a follow-up ticket if wanted.

## Open questions
None.
