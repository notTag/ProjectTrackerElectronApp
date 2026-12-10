# PRD — #207 App-wide design animations

Branch `t207-app-wide-design` · worktree `.worktrees/t207` · base `main @ 90b4e1e`
**Merge: end user only. No agent merges this branch to main.**

## Problem
Two biggest state changes have no motion: modals pop in instantly, Dashboard → Board is a hard route swap. `<details>` sections snap open/shut. App feels abrupt; user loses track of where a modal/board came from.

## Goals
1. Modal grows out of the element that was clicked, shrinks back into it on close.
2. No clicked element (lane background dblclick, programmatic open) → modal grows from screen centre.
3. Project card morphs into its ticket board; Board → Dashboard morphs back into the card.
4. Accordions (`<details class="modal-section">`) animate height on open and close.
5. One motion token set (duration + easing) used by everything.
6. `prefers-reduced-motion: reduce` → no grow/morph/height animation (instant, or plain ≤120 ms fade).

## Non-goals
- Drag-and-drop, lane reorder, list add/remove animation.
- Converting modals to `<dialog>` / `<Teleport>`.
- Animating the dashboard project-card expand/collapse (grid reflow + splice). Follow-up ticket if wanted.
- Web build (`bun run web`) parity: browsers without View Transitions just navigate with no animation.

## Animation library evaluation

| Option | Size | Modal grow from origin | Card → board morph | Accordion | Verdict |
|---|---|---|---|---|---|
| Native View Transitions API | 0 KB | Possible but awkward (snapshot-based, freezes modal content during anim) | **Best**: shared-element morph across route change is exactly what it does. Chromium 111+ (Electron 35 = 134) | n/a | **Use for card → board** |
| Vue `<Transition>` + CSS | 0 KB (in Vue) | **Best**: enter/leave hooks, leave animation before unmount, origin via CSS vars | Can't morph across routes | n/a | **Use for modals** |
| CSS `interpolate-size` + `::details-content` | 0 KB | n/a | n/a | **Best**: pure CSS height-to-auto. Chromium 129/131+, we have 134 | **Use for accordions** |
| GSAP + Flip | ~25–45 KB | Excellent | Excellent (manual FLIP across mount) | Yes | Fallback only — strongest tool but adds a dep for what native covers |
| Motion for Vue (`motion-v`) | ~15–30 KB | Good (`AnimatePresence`) | Good (`layoutId`) | Yes | Duplicates native; extra dep + API surface |
| `@vueuse/motion` | ~8 KB | Presets only, origin by hand | No shared-element/layout | No | Not a fit |
| `@formkit/auto-animate` | ~2 KB | No | No | Partial (child add/remove) | Not a fit |

**Decision: no new dependency.** All three features are native in Chromium 134 + Vue 3.5. GSAP Flip is the fallback only if the View Transition morph proves janky in real use (measure before swapping).

## Current state (code facts)
- Shared styles: `src/styles/modal.css` — `.modal-backdrop` (fixed, `inset:0`, grid `place-items:center`, padding 24 px → modal centred on viewport centre), `.modal`.
- 11 `.modal-backdrop` mount sites, all `v-if`, none wrapped in `<Transition>`:
  - `NewTicketModal.vue:104`, `AutoRunConfirmModal.vue:104`, `TicketModal.vue:475` + nested workflow-move `:949`, `LaneSettingsModal.vue:256`, `ConfirmDeleteModal.vue:15`, `WorkflowsModal.vue:143`, `UnsavedWorkflowPrompt.vue:31`
  - inline: `BoardView.vue:537` (lane name), `DashboardView.vue:693` (onboarding), `:716` (remove directory)
  - `MachineSettings` per ticket context — confirm in dev
- Openers: buttons (most), ticket card `article.ticket` click (`openTicketId = ticket.id`), lane-body / lane-heading `@dblclick` → `newTicket` (`BoardLanes.vue:220,233,277`), programmatic (`UnsavedWorkflowPrompt`, onboarding).
- Routes `src/main.ts:21`: `/` Dashboard, `/board/:projectPath` Board. `App.vue` renders bare `<RouterView />`.
- Navigation: `DashboardView.vue:278 openBoard()` (from `▤` icon button `:528`); back via `BoardTitlebar.vue:32` button and `BoardView.vue:247` (Escape handler).
- Accordions: `<details class="modal-section">` — `TicketModal.vue` ×5, `LaneSettingsModal.vue` ×3; styled `ticket-modal.css:8-46`.
- Motion today: `MessageBanners` fade; `prefers-reduced-motion` already handled in `toasts.css`, `ticket-modal.css`, `board.css` ×3. No easing/duration tokens exist.

## Requirements

### R1 Motion tokens
- Add to the global stylesheet (`base.css` `:root`): `--motion-duration` (default 240 ms), `--motion-duration-fast` (~120 ms, fades/backdrop), `--motion-ease` (e.g. `cubic-bezier(0.2, 0, 0, 1)`).
- Every animation in this ticket reads these. Values are the single tuning knob.
- `@media (prefers-reduced-motion: reduce)`: grow/morph/height animations disabled; fades allowed at fast duration.

### R2 Modal grow from origin
- Each modal mount wrapped in `<Transition name="modal">` (component or inline `v-if` element). Backdrop fades; `.modal` animates `transform: translate(dx, dy) scale(s₀)` + opacity → identity.
- Origin = centre of the clicked element's rect. Offset relative to viewport centre (modal is viewport-centred): `dx = originX − 50vw`, `dy = originY − 50vh`, passed as CSS custom props on the backdrop element (`--modal-origin-x/y`). Default (unset) = centre → pure scale-up from middle.
- Origin capture: one capture-phase `click` listener (registered once, e.g. in `App.vue`) records the rect of `event.target.closest('button, a, [role=button], summary, article.ticket, .project-card')` + timestamp. Lane bodies/headings are not in the selector → centre, per AC.
- One shared enter hook (e.g. `applyModalOrigin(el)` in a small `src/modalOrigin.ts`) applied via `@before-enter`: uses the recorded rect only if it's fresh (< ~500 ms old), else centre. Prevents a stale origin for programmatic opens.
- Close reverses: leave animation goes back to the same origin vars already on the element (no re-capture). If the trigger has scrolled/vanished, still fine — it shrinks to the stored point.
- Nested modal (TicketModal → workflow-move `:949`) follows the same rule from its own trigger.
- Must not break: backdrop press-start guard (`backdropPress.ts`), focus/autofocus on open, Escape handling, `PageFind`, existing `ticket-modal.css` expanded-width modes (`ExpandToggle`).
- Modal content is live during the animation (not a snapshot) — inputs focusable immediately.

### R3 Project card → board morph
- Use `document.startViewTransition` around the route change; feature-detect, else plain navigation.
- Hook once at router level (`router.beforeResolve` start transition / resolve after `afterEach` + `nextTick`), scoped to `/` ↔ `/board/:path` only, so the `▤` button, titlebar back button, and Escape back all animate without per-call wrappers.
- Shared element: set `view-transition-name: project-board` on the clicked project's card (only that one — names must be unique) and on the board view root. Forward: card → board. Back: board → the card for that `projectPath` (find by path; if the card isn't rendered/visible, fall back to the default root cross-fade).
- Animation timing via `::view-transition-group(project-board)` using R1 tokens. Root cross-fade at fast duration.
- Board data load must not block the morph indefinitely: if the board isn't ready, morph to its shell/loading state.
- Reduced motion: skip `startViewTransition` entirely.

### R4 Accordion open/close
- CSS only in `ticket-modal.css`: `interpolate-size: allow-keywords` (on `:root` or `.modal-section`), `.modal-section::details-content { block-size: 0; overflow: clip; transition: block-size, content-visibility allow-discrete; }`, `[open]::details-content { block-size: auto; }`. Duration/ease from R1.
- Existing summary chevron rotation should use the same tokens.
- Must keep `@toggle` → `rememberTicketSectionOpen` persistence working (native toggle event, unaffected).
- Reduced motion: transition none.

## Acceptance criteria (test plan)
1. Click any modal-opening button → modal visibly grows from that button; close (button, Escape, backdrop) → shrinks back to it.
2. Click a ticket card → TicketModal grows from the card.
3. Double-click empty lane body or lane heading → NewTicketModal grows from screen centre.
4. Programmatic modal (unsaved-workflow prompt, onboarding) → grows from centre, never from a stale earlier click.
5. Dashboard `▤` → card morphs into the board. Titlebar "← Projects" and Escape → board morphs back into that card.
6. Expand/collapse every `<details>` in TicketModal and LaneSettingsModal → smooth height animation both ways; open state still remembered.
7. macOS "Reduce motion" on → no grow, morph, or height animation; everything opens instantly (fade ≤120 ms OK).
8. Changing `--motion-duration` in one place changes all three animation types.
9. `bun run web` in a browser without View Transitions → navigation still works, no errors.
10. No regressions: backdrop drag-select-release doesn't close modals; first input autofocus still works; `bun run typecheck` + tests green.
11. Verify in the running app on an isolated DB copy (per repo practice), screenshots/GIF in PR.

## Risks
- Rapid open/close mid-animation: Vue `<Transition>` handles interrupt; verify no orphaned backdrop.
- View Transition snapshots freeze the page ~240 ms — inputs are not interactive during the morph. Acceptable for navigation.
- Large board (many tickets) may make the "new" snapshot slow to capture → if visibly janky, that's the GSAP Flip trigger.
- Scrolled modal (`overflow-y: auto`) — animation is on transform only, no layout cost.

## Design decision
No Design (Stitch) pass needed: no new screens or layout; motion is specified here as tokens and is tuned in the running app, which static mockups can't express.
