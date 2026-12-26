# Ticket #306 — Release button progress bar

## Metadata
- Number: 306
- Title: Add a semi-transparent progress bar that lives on top of the release button during a release.
- Labels: ui, release
- Status: PRD (Idea done 2026-12-26)
- Branch: `t306-add-a-semi` (already exists; build on it)
- Worktree: `.worktrees/t306` (already exists; work there)
- Builds on: lane Release button (`src/components/board/LaneReleaseButton.vue`) and release run state (`src/stores/release.ts`, `src/shared/release.ts`)
- Filled in: 2026-12-26

## Problem
During a release the lane's Release button only shows text: `Releasing v1.2.3 · 3 of 6`. You have to read it to see how far along the release is. The build step is long, so the label can stay the same for minutes.

## What we're building
A semi-transparent fill that sits on top of the lane Release button and grows from left to right as the release moves through its steps. The label stays readable above it.

## Behavior
- Shown only while a release run exists for the project and `run.status` is `running` or `failed`. Hidden when no run exists or the run is `released`. The button then looks like it does today.
- Fill width = done steps / total steps (`RELEASE_STEP_IDS.length`, currently 6). Done steps are the run's steps with state `done`. Steps in `stepsAlreadyDone` (resumed releases) count as done.
- The current step adds half a step to the width, so the bar moves when a step starts, not only when it ends.
- Width changes animate (CSS transition about 300ms).
- The current step's segment pulses or shimmers softly so a long build step doesn't look stuck. Turned off under `prefers-reduced-motion`.
- Failed run: the bar stays at the width where it stopped and uses the existing failed/danger color (pairs with the button's `is-failed` class).
- Semi-transparent: the accent color at roughly 25–35% opacity, below the label in stacking order, so the text keeps its contrast in light and dark themes.
- Purely visual: clicking, double-clicking and pointer handling on the button do not change. The bar takes no pointer events.
- Accessibility: the button gets `aria-valuenow`/`aria-valuemax`, or a `role="progressbar"` child with a label like "Release progress, step 3 of 6", so screen readers get the same info. The visible label text stays unchanged.

## Out of scope
- Percent progress within a step (for example build output parsing). Step granularity only.
- Changes to ReleaseDialog's step list.
- Any main-process/IPC change. `ReleaseRun.steps` already reaches the renderer through `onReleaseProgress`.

## Implementation notes
- Add a small pure helper in `src/shared/release.ts`, for example `releaseProgressFraction(run): number` (0–1), next to `laneReleaseLabel`/`activeReleaseStep`.
- In `LaneReleaseButton.vue`, render an absolutely positioned child span (`.lane-release-progress`) with `width` (or `transform: scaleX`) bound to the fraction. Give the button `position: relative; overflow: hidden`.
- No new dependency. CSS only for the visuals.

## Acceptance criteria
1. Starting a release shows the bar on the lane Release button. It grows as each step starts and finishes, and reaches the full width at the last step.
2. The label text stays readable on top of the bar in both themes.
3. A failed release leaves the bar frozen at the failed step in the failed color.
4. A finished (`released`) run, or no run at all, shows no bar.
5. With reduced motion on, the bar has no pulse or shimmer, and width changes happen without animation.
6. Click and double-click on the button behave as before.

## Tests
- Unit: `releaseProgressFraction` with no run, the first step current, mid-run, a resumed run with `stepsAlreadyDone`, a failed run, and a released run.
- Component: `LaneReleaseButton` renders the progress element with the expected width for a running run and doesn't render it for null and released runs.

## Open questions
None. Defaults chosen above: step-based fill, half credit for the current step, and the bar stays visible in the failed state.
