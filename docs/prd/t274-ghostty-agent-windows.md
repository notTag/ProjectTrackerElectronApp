# PRD — #274 Ticket Agents, Orchestrator Agents and Unique Windows

Branch `t274-ticket-agents-orchestrator` · worktree `.worktrees/t274` · Labels: agents, feature, terminal
Design needed: no (window placement only, no UI change)

## What we're building
Ghostty launches from Project Tracker get a stable window per **project × Mission Control Space × role**:
one window holds every ticket agent tab, a second window holds every orchestrator tab. New windows/tabs open
without pulling Ghostty to the front.

## Who it's for
Users running Auto Run / Full auto handoffs in Ghostty across several projects and Spaces, often with many
agent tabs live at once.

## Problem
`electron/launchers.ts` keeps one in-memory `ghosttyWindowId` for the whole app. Every launch — any project,
any Space, ticket agent or orchestrator — piles tabs into that one window (or opens a new one when it's gone).
Result: orchestrator tabs mixed with ticket tabs, project A's agents in the window on project B's Space, and
each launch ends with `activate`, stealing focus from whatever the user is doing.

## Acceptance criteria
1. Ticket agents all run in the same Ghostty window, identified by window id.
2. Orchestrator agents all run in the same Ghostty window, identified by window id.
3. Ticket agents and orchestrator agents never share a window id.
4. Window ids are unique per project and per Mission Control Space id.
5. New windows/tabs are not brought to the foreground.

## How it works
- **Map, not a single id.** Replace `let ghosttyWindowId = ''` with `Map<string, string>` keyed
  `` `${projectPath}|${spaceId ?? 'none'}|${role}` `` → Ghostty window id. `role` = `ticket` | `orchestrator`.
- **Space id** = `readActiveSpaceId()` (`electron/spaces.ts`) read inside the queued launch, i.e. the Space the
  window would open on. `null` → `none`. Not `agentRun.spaceId` of older runs: a new window can only open on the
  active Space.
- **Role split inside the Ghostty runner.** `ipcHandlers.ts:1026` calls the runner once with
  `[...ticketTabs, ...orchestratorTabs()]`, and Open In / handoffs call it with ticket tabs only. Keep that
  runner signature (`(projectPath, tabs)`, shared with Terminal/iTerm2) and have `openGhosttyWithCommands`
  partition `tabs` by role: a tab is orchestrator when its title starts with `ORCHESTRATOR_TAB_TITLE_PREFIX`
  (`src/shared/orchestrator.ts`) — the title is already the one thing that tells it apart (`orchestratorTab()`
  comment). Each non-empty group → its own `ghosttyOsascriptArgs(projectPath, groupTabs, map.get(key))` run;
  returned id → `map.set(key, id)`. Both runs stay inside the existing serial `ghosttyLaunchQueue`.
  - Alternative if title-matching feels fragile in review: add optional `role` to `TerminalTab` set by the
    handler. Not needed for the AC; prefix match is the smaller diff.
- **Closed window.** Stored id errors → existing fallback in `ghosttyOsascriptArgs` opens a new window; the
  returned id overwrites the map entry. No change.
- **No focus steal.** Drop the `activate` line from the Ghostty launch script only (`terminalLaunch.ts`,
  Ghostty builder). Keep `LAUNCH_WITHOUT_DEFAULT_WINDOW` (`launch`) so a not-running Ghostty starts without its
  default blank window. Update the comment above `LAUNCH_WITHOUT_DEFAULT_WINDOW` that says `activate` then
  brings the window forward (no longer true for Ghostty). Tab-focus script (`TAB_FOCUS_MATCHES.ghostty`, #273)
  keeps its `activate` — focusing is its job.
- **Implementation note (In Development).** Live test showed Ghostty raises itself a moment after any
  `new window` / `new tab`, with or without `activate`. The script now records
  `path to frontmost application` before the launch, waits (≤1s, Ghostty's own `frontmost`) for Ghostty to
  come forward, and re-activates the recorded app after `end tell`. Verified: Finder stayed frontmost across a
  new window, a tab into an existing window and a second role window.
- **Lifetime.** Map lives in memory like #53; app restart → fresh windows.

## Tests
- Unit (`launchers` or extracted pure helper): key builder — project × space × role; `null` space → `none`.
- Unit: one launch with ticket + orchestrator tabs → two osascript runs with different keys / reuse ids;
  same project+space+role reuses stored id; different project or space doesn't; returned id updates the map.
  Inject `run` / `readActiveSpaceId` (or test the pure partition + key helpers) rather than spawning osascript.
- Unit (`terminalLaunch.test.ts`): Ghostty launch script has no `activate` line; Terminal/iTerm2 scripts
  unchanged.
- Manual (run-app-before-merge, isolated DB): Auto Run on Space A → one ticket window + one orchestrator
  window; second run same project/Space → tabs join those; run from Space B → new pair on B; another project
  → own pair; frontmost app unchanged throughout.

## Out of scope
- Terminal, iTerm2, Warp behavior
- Moving existing windows between Spaces (AppleScript can't)
- Persisting window ids across restarts
- Focusing a tab on demand (#273)

## Risks
- Ghostty may still raise itself on `new window` without `activate`; AppleScript can't prevent it → AC 5
  best-effort for Ghostty; confirm in manual test.
- `com.apple.spaces` plist can lag a Space switch (#262); a launch right after switching may key to the
  previous Space. Accepted.
- Map grows by one entry per project×Space×role ever launched in a session — tiny, no eviction needed.

## Open questions
None.
