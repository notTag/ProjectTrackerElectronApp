# PRD — #273 Go to the agent's tab from the ticket modal

Branch `t273-every-ticket-should` · worktree `.worktrees/t273` (`/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t273`)
Labels: ui, feature, agents · Design: none needed (one `secondary` button in the existing footer style); PRD → In Development

## What we're building
A **↗ Go to tab** button in the ticket modal footer. One click brings the terminal tab that is running (or ran) this ticket's agent to the front.

## Who it's for
The board user running agents in terminal mode, often many at once (Auto Run / Full auto spawns one tab per ticket per lane, across Ghostty / iTerm2 / Terminal / Warp windows and macOS Spaces).

## Problem it solves
The ticket already knows its tab (`agentRun.terminalId` + `agentRun.tabTitle`), but the app gives no way to get there. The user hunts through windows and Spaces for a tab title like `273-Product-Requirements-Document-Every… · ba14a28e`. That's slowest exactly when it matters: an agent stopped on open questions and the user needs to answer it.

## How it works

### Visibility (pure fn, unit-tested)
`canGoToAgentTab(ticket)` in `src/shared/agents.ts` (next to `canResume`) → true only when `ticket.agentRun` has:
- `mode === 'terminal'`
- non-empty `tabTitle`
- `terminalId` in `TERMINAL_TARGETS` (`src/shared/openInTargets.ts`)
- no `host` (local run)

Shown for `running` and ended runs alike (a finished agent keeps its tab open until the orchestrator closes it). Hidden in the web build (no desktop bridge), for headless runs, remote-host runs, and tickets with no run.

### UI — `src/components/board/TicketModal.vue` `.modal-actions`
- Order: Delete · Cancel · Done · ▶ Run · ⏯ Resume · **↗ Go to tab**
- `class="secondary"`; ▶ Run stays the only primary button
- Tooltip: `Bring this ticket's agent tab to the front` (Warp: `Open Warp — Warp can't focus a specific tab`)
- Disabled while the request is in flight (no double-fire)
- Result `not-found` → inline notice under the footer, same pattern as `imageError` / `pullRequestError` (local ref, cleared on next click / ticket change): **"That tab is no longer open."** No dialog, no new tab
- IPC error → same inline slot, `ipcErrorMessage(error)`

### IPC — `terminal:focus-tab` in `electron/ipcHandlers.ts`
- Payload `{ targetId, title }`; validate like `terminal:tabs-alive`: both strings, `targetId` must be a `TERMINAL_TARGETS` id, else throw `Invalid tab focus.`
- Non-darwin → `{ result: 'unsupported' }`
- Returns `'focused' | 'not-found'`
- Expose through the preload bridge beside `terminal:tabs-alive`

### osascript builder — `electron/terminalLaunch.ts`
`focusTabOsascriptArgs(targetId)` beside `tabTitlesOsascriptArgs`, reusing its `appName` table. Title arrives as `item 1 of argv` (`on run argv`) — never interpolated into script text, so quotes in a ticket title can't break or inject. Script returns `"focused"` or `"not-found"`; starts with `if application "<app>" is not running then return "not-found"` so it never launches the app.
- Ghostty: loop `windows` → `tabs of w`; on `name of t = wanted` → `select tab t`, `activate window w`, `activate`
- iTerm2: loop windows → tabs → sessions; on `name of s = wanted` → `select t`, `select s`, `set index of w to 1`, `activate`
- Terminal: loop windows → tabs; on `custom title of t = wanted` → `set selected of t to true`, `set index of w to 1`, `activate`
- Warp: no dictionary → `run('open', ['-a', 'Warp'])`, return `'focused'`

Exact match, first hit wins — same rule as the orchestrator's close recipes (`TERMINAL_TAB_RECIPES` in `src/shared/orchestrator.ts`; those are agent-prompt shell strings, so the main-process builder is new code, not a reuse).

macOS Spaces: activating the window lets macOS switch Spaces; `agentRun.spaceId` unused.

## Acceptance criteria
1. Button visible exactly per the visibility rule above; hidden in web build
2. Ghostty / iTerm2 / Terminal: click brings the exact-title tab's window to front and selects the tab, including when the window is on another Space
3. Warp: click activates Warp only; tooltip says so
4. Tab closed, renamed, or app not running → inline "That tab is no longer open.", app not launched, no new tab
5. Title with `"`, `\`, `'` and emoji round-trips as an argv item (unit test asserts no title text in the script lines)
6. Unknown `targetId` rejected by the IPC handler
7. Unit tests: `canGoToAgentTab` (terminal / headless / remote host / no run / missing title / unknown terminal), `focusTabOsascriptArgs` per terminal (argv-based, contains the right select/activate verbs, `undefined` for unknown ids)

## Known risk (no action needed now)
`electron/terminalLaunch.ts` notes Claude Code can retitle Ghostty / iTerm2 tabs, so an exact-title miss there can mean "renamed", not "closed". The notice wording covers both; fuzzy matching is out of scope (would risk focusing the wrong ticket's tab).

## Out of scope
- Orchestrator tabs (no ticket owns them)
- Remote-host runs (`host` set)
- Warp exact-tab focus (needs a Warp scripting API)
- Card-level button on the board
