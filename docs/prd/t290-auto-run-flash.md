# PRD — #290 Auto Run makes the app flash while tickets launch

Branch `t290-bug-the-app` · worktree `.worktrees/t290`

## Verdicts
- PRD required: yes, light. Cause is unconfirmed and the fix may land in the renderer (`src/`), in main (`electron/terminalLaunch.ts`), or both. Dev needs the reproduce-first plan and the regression boundaries written down.
- Design lane: not needed. Nothing new to see. The fix removes an unwanted flash and adds no new screen, control, or wording. Next lane after PRD: In Development.

## What we're building
A fix so that launching N tickets from the Auto Run confirm modal (`AutoRunConfirmModal.vue` → `lane:auto-run`, `electron/ipcHandlers.ts`) does not make the Project Tracker window blink or re-render while the terminal tabs open.

## Who it's for
Anyone who uses Auto Run, which is the main way to start a batch of agents. The flash happens every time they launch one, and the app looks broken right when they want to watch the agents start.

## Problem it solves
Two causes are likely, and they make each other worse:

1. OS-level focus ping-pong (`electron/terminalLaunch.ts`)
   - `ghosttyOsascriptArgs` opens every ticket tab plus the orchestrator tab. Ghostty raises itself while doing this (`waitForGhosttyToRaiseItself`), then `restoreFocus` / `handFocusBackIfGhosttyTookIt` (~l.224–307) activate Project Tracker again.
   - Terminal and iTerm2 `activate`, and Terminal also sets `frontmost` before each ⌘T (~l.173–209, 370–399).
   - Result: the window loses and regains focus at least once per launch, and maybe once per tab.
2. A full renderer refresh on every focus (`src/App.vue:22–26`, `src/stores/projects.ts:757`)
   - `refreshUnlessTyping` runs on every window `focus` event and on every `project-state:external-change` poll hit (`electron/main.ts:395–399`, which fires when `PRAGMA data_version` moves).
   - `refresh()` always calls `refreshProjectState()`, even when nothing changed, and then sets `this.state = freshState`. That swaps in a brand-new state object, so every lane and card computed value re-runs, and the board and modal may re-render. That re-render is the likely visible flash.
   - During a launch, each agent writes `agent_run_json` when it starts and then moves lanes. Those count as outside writes, and every focus regain adds one more. The result is a burst of overlapping full refreshes, all queued on `saveQueue`.

## How it should work

### Step 1: Reproduce and classify (required, written up in the PR)
- Use an isolated DB copy and a throwaway project (memory: run-app-before-merge, drive-app-via-cdp). Auto Run 3+ tickets with Ghostty. If possible, repeat with Terminal.
- Instrument with a temporary log: count `refresh()` calls and `focus` / `external-change` events per launch. Then label the flash:
  - OS-level: the window loses focus (blur/focus pair, traffic lights dim), or
  - renderer-level: board or modal content repaints or jumps with no focus change.
- The PR states which one (or both) it was, with the event counts before and after.

### Step 2: Fix the renderer (expected in every case)
- Coalesce refreshes in `projectsStore.refresh()`, the shared function, so every caller gets the fix (focus, external-change, and any others):
  - At most one refresh is in flight. Calls that arrive during it set a `pending` flag, and one trailing refresh runs after the current one finishes. N triggers give at most 2 runs.
  - Callers that `await refresh()` must still resolve after a refresh that started *after* their call. They must not resolve after a stale refresh that was already in flight.
- Skip work when nothing changed. For example, a focus event with an unchanged `data_version` should not replace state. Either main reports "unchanged" from `project-state:refresh` (`ipcHandlers.ts:522`, using `repository.hasExternalChanges()`), or the renderer gets the same result another way. The dev picks the simplest option.
- When a refresh does bring changes, avoid swapping out unchanged boards or tickets if that is what causes the visible re-render. Confirm with step 1 data before adding any patch/merge logic. Do not add it on speculation.

### Step 3: Fix focus handling in main (only if step 1 shows an OS-level flash)
- Keep Project Tracker from losing focus more than the OS requires. For example, hand focus back once at the end of the script, not after each tab, and drop the extra `activate` / `frontmost` calls where ⌘T does not need them.
- A short terminal activation is acceptable. Project Tracker must not blink repeatedly.

## Acceptance criteria
- An Auto Run of N ≥ 3 tickets (Ghostty) does not visibly blink or re-render the board or the Auto Run modal.
- A burst of focus / external-change events during a launch causes at most one in-flight `refresh()` plus one trailing refresh, not one refresh per event.
- The board still shows the new agent runs (`agent_run_json`) and lane moves that the launched agents write.
- No regressions:
  - #53: tabs go only into a terminal window that Project Tracker opened.
  - Focus hand-back: Project Tracker ends up frontmost if it was frontmost before the launch.
  - Outside-write pickup: a DB edit made while the app is in the background shows when the window is focused.
  - The `userIsTyping` guard still blocks refreshes while a field has focus.
- Regression test for the chosen fix: refresh coalescing in the projects store tests (fire N `refresh()` calls → assert `refreshProjectState` runs ≤ 2 times and the final state is the latest), and/or focus handling in the `terminalLaunch` tests.
- The PR notes the confirmed cause (OS-level, renderer-level, or both).

## Out of scope
- Tab titles, worktree preparation, and remote (SSH) launch logic.
- Terminal session restore that reopens old windows.
- Changing `EXTERNAL_CHANGE_POLL_MS` or the polling design.

## Files likely touched
- `src/stores/projects.ts` — `refresh()` coalescing and a no-change skip
- `src/App.vue` — only if the trigger wiring changes
- `electron/ipcHandlers.ts` — `project-state:refresh`, if it starts returning "unchanged"
- `electron/terminalLaunch.ts` — only if step 1 confirms OS-level focus churn
- Tests: projects store spec and/or `terminalLaunch` spec
