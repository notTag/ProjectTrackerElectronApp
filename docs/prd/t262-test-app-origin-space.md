# PRD — #262 Test windows stay on the run's Space

Branch `t262-project-testing-should` · worktree `.worktrees/t262`
Labels: testing, dx, agents · Design needed: no (no UI; window placement + a dev script)

## What we're building
1. **Origin Space per run.** When the app launches an agent run, it records the macOS Mission Control Space the user is on (`spaceId` in `agent_run_json`).
2. **Space-pinned, focus-free test windows.** A test instance of the app only shows its window on that run's origin Space, and never takes focus.
3. **One repo-owned launcher**, `bun run test-app`, that starts an isolated test instance (DB copy, free CDP port, no dev-server leak). It replaces the recipe that today lives only in agent memory.

## Who it's for
- **The user**, who starts a run (Run / Auto Run) on one Space and moves to another Space to keep working.
- **Agents** in the In Development / Merge Request lanes, which must launch the real app before merging (run-app-before-merge) and drive it over CDP.

## Problem it solves
- macOS opens a new window on the *currently active* Space. A long run's test window pops up on whatever Space the user is on by then and steals focus.
- Each agent rebuilds the isolated-DB launch by hand. Some hit the wrong app: shared CDP port 9333, an inherited `VITE_DEV_SERVER_URL` pointing at another checkout's dev server.

## Definition
**Dedicated space** = the Mission Control Space the run was started on (user, 2026-12-13). Every test window the run opens belongs there, whatever Space the user is on when the agent tests.

## How it works

### 1. Record the origin Space (run start)
- Main process exposes `app:active-space` (IPC). It returns the active Space id, or `null` off macOS / on failure.
- `src/stores/agentRuns.ts` (where `TicketAgentRun` is built, around `tabTitle: launch.title`) adds `spaceId` to the record. Add the optional field to the `TicketAgentRun` type.
- `null` → field omitted; nothing else changes.

### 2. Read the active Space id (spike first, half a day max)
- Primary: `defaults read com.apple.spaces SpacesDisplayConfiguration` → `Management Data › Monitors[] › Current Space › ManagedSpaceID`. Verified readable on this machine with no native code: two monitors report `4` and `36`.
- Spike must answer:
  - Does the plist update as soon as the Space changes, or only lazily? If it lags more than ~1 s, use the fallback.
  - Multiple displays: which monitor is "the" Space? Rule: the monitor holding the Project Tracker window at run start (match by `Display Identifier`), or the main display when it can't be matched. With "Displays have separate Spaces" off there is only one entry.
- Fallback: tiny native helper calling `CGSGetActiveSpace` (private, read-only, no SIP change).
- Out: moving windows between Spaces after creation (needs SIP changes).

### 3. Show the window only on the origin Space (test instances only)
Trigger: env `PROJECT_TRACKER_TEST_INSTANCE=1` (set by the launcher). Optional `PROJECT_TRACKER_ORIGIN_SPACE=<id>`.
- `createWindow` in `electron/main.ts` passes `show: false` under the flag. The window gets its Space when first shown.
- Origin Space set and active → `showInactive()` at once.
- Origin Space set, not active → stay hidden. Poll the active Space every 1 s (`ponytail:` polling; event-based if the spike finds a cheap notification). Call `showInactive()` on the first match, then stop polling.
- No origin Space (manual run, non-macOS, read failure) → `showInactive()` at once. Same as today but no focus steal.
- Hidden windows still render, so CDP driving works. Spike check: if Chromium throttles a hidden window (timers, rAF), set `webPreferences.backgroundThrottling: false` under the flag.
- Without the flag, nothing changes: `bun run dev`, `start:dev`, and the installed app behave as today.

### 4. Launcher: `scripts/test-app.mjs` → `bun run test-app`
Reuse, don't copy: `scripts/scale-test.mjs` already has `backupLiveDb`, `pointScanAtScratch`, `makeThrowawayProject`, the `LIVE_USER_DATA` guard and the `VITE_DEV_SERVER_URL` strip. Move them to a shared module (for example `scripts/lib/isolated-app.mjs`) that both scripts import.
- Args: `--ticket <ticket-id>` (optional), `--port <n>` (optional), `--dev` (optional; use the worktree's own Vite server instead of `out/`. The default is a build from `out/`).
- Steps:
  1. Scratch dir under `os.tmpdir()` → `<scratch>/userdata`, `<scratch>/projects`.
  2. `.backup` the live DB into `<scratch>/userdata/project-tracker.sqlite`. The live DB is only read, never written.
  3. Point scan paths at `<scratch>/projects`.
  4. Origin Space: `--ticket` → read `agent_run_json.spaceId` for that ticket id from the DB copy. Otherwise use inherited `PROJECT_TRACKER_ORIGIN_SPACE`, otherwise none.
  5. Free CDP port: `--port`, otherwise ask the OS for a free port (listen on port 0, read it, close). Never default to 9333.
  6. Spawn `electron . --remote-debugging-port=<port>` with `VITE_DEV_SERVER_URL` removed (unless `--dev`), `PROJECT_TRACKER_USER_DATA`, `PROJECT_TRACKER_TEST_INSTANCE=1`, `PROJECT_TRACKER_ORIGIN_SPACE`.
  7. Print one machine-readable line: `TEST_APP port=<port> pid=<pid> userData=<path> scratch=<path> space=<id|none>`. Detach so the agent's shell returns, and stop with `kill <pid>`.
- Guard (fail fast, exit non-zero): resolved userData equals `~/Library/Application Support/Project Tracker`. The same guard goes in `electron/main.ts` under `PROJECT_TRACKER_TEST_INSTANCE`, so a hand-rolled launch can't open the real DB either.

### 5. Docs + agent notes
- README testing section: `bun run test-app`, its output line, how to stop it, and the Space behavior.
- `feature-map.md`: add to the testing/isolation entry, near the existing `PROJECT_TRACKER_USER_DATA` line (~713). Write it as a rebuild spec, no ticket numbers.
- Update the agent memory notes `run-app-before-merge` and `drive-app-via-cdp` to say "run `bun run test-app --ticket <id>`" instead of the manual recipe.

## Acceptance criteria
1. Run started on Space 1, user on Space 2. `bun run test-app --ticket <id>` → no window on Space 2, focus unchanged. Switching to Space 1 shows the test window there.
2. User stays on the run's Space → the test window appears there without taking focus (the frontmost app doesn't change).
3. Two worktrees started from different Spaces → each window shows on its own origin Space, with different CDP ports and separate scratch DBs.
4. An agent drives the hidden test window over CDP (e.g. `Runtime.evaluate`, a click via `Input.dispatchMouseEvent`) while the user is on another Space.
5. A test instance never opens the real DB. The launcher and main both exit non-zero when userData resolves to the live path.
6. `bun run dev`, `start:dev` and the packaged app behave as before (window shown and focused normally).
7. Unit tests: Space-id parser (plist text → id, multi-monitor, missing key → null), the show/hide decision (origin set/active/unset), and the live-path guard.
8. `bun run scale-test` still passes after the helper extraction.

## Out of scope
- Creating Spaces, or moving existing windows between Spaces.
- Windows/Linux virtual desktops (field is just `null` there).
- Any behavior change for normal `bun run dev` or the installed app.

## Risks
- The `com.apple.spaces` plist is undocumented and could lag or change shape in a macOS update. The parser returns `null` on anything unexpected, which falls back to "show inactive now".
- Fullscreen app Spaces have `type` ≠ 0. If the run started there, treat it as no origin Space.

## Open questions
None. Q1 answered 2026-12-13: "dedicated space" = the Mission Control Space the initial run was started on.
