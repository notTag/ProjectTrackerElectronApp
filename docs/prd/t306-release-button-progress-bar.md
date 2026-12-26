# T306 — Release button progress bar

Labels: ui, release · Branch: `t306-add-a-semi` · Worktree: `.worktrees/t306` · Next lane: Design

PRD required: yes. Needs design: yes, it is a visible UI element.

## Problem

During a release, the Release lane's button only shows text: `Releasing v1.2.3 · 3 of 6`. You have to read it to know how far along the release is, and during the long build step it doesn't change for minutes, so a working release looks the same as a stuck one.

## Who it's for

Whoever starts a release from the board, closes the dialog and keeps working while it runs.

## What we're building

A semi-transparent bar on top of the lane Release button that fills left to right as the release moves through its steps. The label stays readable. The button's size, text and click behavior don't change.

## How it works

| Run | Bar |
| --- | --- |
| None, or `released` | Not rendered. The button looks like it does today |
| `running` | Accent color, soft pulse |
| `failed` | Stays at the width where it stopped, destructive color, no pulse |

Width = (`done` steps + 0.5 if a step is `current` or `failed`) / `RELEASE_STEP_IDS.length`

- Count only `run.steps[].state`. Don't add `stepsAlreadyDone`: `start()` in `electron/release.ts` already marks those steps `done`.
- The failed step keeps its half credit. Without it the bar would jump back when a step fails.
- Examples: first step current 1/12, build current 5/12, publish failed 7/12, last step current 11/12. It reaches 100% only when the last step finishes, just before the run becomes `released` and the bar disappears.
- A resumed release runs preflight again. With build already done, the bar starts at 5/12 while the label says `1 of 6`, then moves forward. This is expected: the bar shows work done, the label shows the active step.
- Running a failed release again starts a new run, so the bar may move back to that run's starting width.

Motion: width changes animate over about 300ms. The pulse shows that a long step is still running. Under `prefers-reduced-motion: reduce`, both are off.

Accessibility: the bar is decorative, so it gets `aria-hidden="true"`. The label already gives screen readers the step and total. This replaces the idea draft's ARIA suggestion: `aria-valuenow` isn't valid on a button, and a button's children are presentational, so a nested `role="progressbar"` would not be exposed reliably.

## Implementation notes

- `src/shared/release.ts`: add a pure `releaseProgressFraction(run: ReleaseRun): number` next to `laneReleaseLabel`.
- `src/components/board/LaneReleaseButton.vue`: add one `<span class="lane-release-progress" aria-hidden="true">`, rendered when the run is `running` or `failed`, with its width bound to the fraction.
- `src/styles/release.css`: extend `.lane-release` with `position: relative; overflow: hidden`. The bar is absolutely positioned with `pointer-events: none`. The label must paint above it.
- Colors: existing `--color-accent` and `--color-destructive`, at about 25–35% opacity.
- Existing patterns to follow: `agent-status-pulse` and its reduced-motion block in `src/styles/board.css`.
- No new dependency and no main-process or IPC change. `onReleaseProgress` already sends every step change to the store.

## For Design to settle

- Exact opacity in each theme. Label contrast must be at least 4.5:1 over both the filled and unfilled parts, including the failed state, where destructive text sits on a destructive tint.
- Pulse on the whole fill or only on the current step's segment. Default: the whole fill, because it needs no extra element.
- How the bar looks with the button's hover wash and accent ring.

## Out of scope

- Progress within a step, such as parsing build output, and time estimates
- Changes to `ReleaseDialog`, the label text or the release steps
- A completion animation

## Acceptance criteria

1. Starting a release shows the bar. It grows when a step starts and when it finishes, and never moves back during a run.
2. The label meets 4.5:1 contrast over the bar in light and dark themes, running and failed.
3. A failed release leaves the bar at its last width in the destructive color, without a pulse.
4. With no run, or a `released` run, no bar element is rendered.
5. With reduced motion on, there is no pulse and no width animation.
6. Click opens the dialog as before, and double-click and pointer-down still don't reach the lane.
7. The button's size doesn't change when the bar appears or disappears.

## Tests

- `src/shared/release.test.ts`: `releaseProgressFraction` for the first step current, mid-run, between steps, a resumed run with preflight current, and a failed step (same value as when it was current).
- `src/components/board/ReleaseDialog.test.ts`, in the existing `LaneReleaseButton` block: the bar has the expected width for a running run, and is absent for no run and for a released run.
- Run the app on an isolated DB copy and check both themes, the failed state and reduced motion.

## Open questions

None.
