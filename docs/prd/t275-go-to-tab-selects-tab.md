# PRD — #275 "Go to tab" must select the tab, not just raise the window

Branch `t275-bug-go-to` · worktree `.worktrees/t275` (`/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t275`)
Labels: bug, agents, ui · Design: none needed (no UI change; main-process AppleScript fix) · PRD → In Development

## PRD needed?
Yes, a short one. The fix is small, but the root cause is unconfirmed (~70%) and spans three terminal apps, so the dev lane needs the hypothesis, the test plan and the definition of done in one place.

## What we're building
A fix to **↗ Go to tab** (shipped in #273). Today it raises the right terminal window but leaves the window on whatever tab was showing. After the fix it raises the window AND selects the ticket's agent tab, with keyboard focus in it.

## Who it's for
The board user running many agents in terminal mode (Auto Run / Full auto: one tab per ticket per lane, often several tabs per window). Mainly Ghostty users (the user's terminal, Ghostty 1.4.0); Terminal.app and iTerm2 users if they show the same bug.

## Problem it solves
The button's whole point is "take me to this agent", most often one that stopped on open questions. Landing on the wrong tab of the right window means the user still hunts through tabs by title. Worse, the button reports success, so the user gets no hint that it missed.

## How it works today
- `src/components/board/TicketModal.vue` `goToAgentTab` → IPC `terminal:focus-tab` (`electron/ipcHandlers.ts`)
- → `focusTabOsascriptArgs` in `electron/terminalLaunch.ts` builds an `osascript` script from the shared `TAB_FOCUS_MATCHES` table, title passed via `on run argv`
- Ghostty per-tab match today: `select tab t` → `activate window w` → `activate` → `return "focused"`
- Title match works (no "no longer open" notice), so the bug is in the focus verbs, not the lookup

## Root cause (hypothesis, ~70% — confirm with a live repro first)
Ghostty uses native macOS tabs: each tab is its own NSWindow in a tab group. `activate window w` brings the scripting window's primary NSWindow forward, which re-selects that window's tab and undoes the `select tab t` just before it. App-level `activate` then keeps whichever tab is key.

Ghostty's dictionary (`/Applications/Ghostty.app/Contents/Resources/Ghostty.sdef`) has what we need:
- `focus` (`GhstFcus`) — "Focus a terminal, bringing its window to the front"
- tab property `focused terminal` (`GTfT`) — the terminal in that tab
- `activate window` (`GhstAcWn`), `select tab` (`GhstSlTb`)

Focusing the tab's own terminal targets that tab's NSWindow, so the group's front window can't override it.

## How it should work
1. User clicks ↗ Go to tab with the agent's tab in the background of a multi-tab window (same Space, other Space, or behind another app's window)
2. Script finds the tab by title, exactly as today
3. Script raises the window, then selects/focuses the tab, then activates the app. Tab selection must be the last window-level step
4. Ghostty target order: `activate window w` → `select tab t` → `focus («class GTfT» of t)` → `activate` (raw `«class»`/`«event»` codes, matching the existing `«class GTno»` style, if terms don't resolve outside a `tell` block at compile time). Final order is whatever the live test proves; prefer `focus` over reorder-only if both work
5. Terminal.app and iTerm2: same multi-tab repro by hand. Their scripts already select before raising (`set selected` / `select t` then `set index of w to 1`); fix them the same way only if they show the bug
6. No tab title matches → still `not-found` → inline "That tab is no longer open"

## Implementation notes
- Change only the `ghostty` (and, if needed, `terminal` / `iterm2`) entries of `TAB_FOCUS_MATCHES`: every caller routes through it
- Title stays an `argv` item, never interpolated into script text
- Debug quickly with `osascript` in a shell against a real 3-tab Ghostty window before touching the code
- Add to the existing `focusTabOsascriptArgs` unit tests: the Ghostty script's tab select/focus line comes after its `activate window` line (index comparison), so a reorder regression fails

## Acceptance criteria
- Agent's tab in background of a multi-tab Ghostty window → click → window in front, agent's tab selected and keyboard-focused
- Same with the window on another Space, and with another window in front
- Terminal.app and iTerm2 checked by hand; fixed if broken
- No match → "That tab is no longer open", unchanged
- Title passed via `on run argv` only
- Unit test enforces Ghostty verb order
- Verified in the running app on an isolated DB copy before merge

## Out of scope
- Warp (no tab addressing; still `open -a Warp`)
- Remote-host tabs
- Button visibility, label, tooltip
