# PRD — Ticket #221: Orchestrator must not close a tab the user is typing in

| Field | Value |
|---|---|
| Ticket | #221 |
| Status | PRD (was Idea) |
| Next status | In Development |
| Labels | bug, orchestrator |
| Priority | High: it loses user input and steals focus |
| Effort | About 2 hours: one source file, tests, one feature-map paragraph |
| Branch | `t221-orchestrator-must-not` |
| Worktree | `.worktrees/t221` |
| Open questions | 0 |

## Context
The orchestrator closed a ticket tab while the user was partway through typing in it. The agent had reported done with 0 open questions, and the close recipe ran without checking for user activity. Terminals don't tell anyone when the user is typing, and Claude Code has no keystroke hook (`UserPromptSubmit` only fires on submit), so typing has to be estimated from other signals.

Terminal.app is worse. Its recipe selects the tab, brings Terminal to the front and sends ⌘W through System Events. That takes focus away from whatever the user is typing in, and the keystroke can close the wrong tab if the front tab changes between `activate` and the keystroke.

## Where the code lives (checked 2026-12-08 on `a0ec581`)
- `src/shared/orchestrator.ts:66-102`: `TerminalTabRecipes` (`listTabs`, `closeTab`) and `TERMINAL_TAB_RECIPES` for `ghostty`, `iterm2` and `terminal`.
- `src/shared/orchestrator.ts:186-204`: `warpTabSection`. Warp closes a tab by running `kill -TERM <pid>` on its agent. Each tab runs `<agent>; exit 0`, so the tab closes when the agent exits.
- `src/shared/orchestrator.ts:206-227`: `tabSection`. This holds the close rule ("Close this lane's tab once the ticket has left this lane …") followed by `recipes.closeTab`. A remote orchestrator returns early because it can't reach the tabs, so this change doesn't affect it.
- `src/shared/orchestrator.test.ts:337-345`: test "carries the chosen terminal's list and close recipes". Lines `:183` and `:377` cover Warp.
- `feature-map.md:617-618`: the orchestrator's tab-close bullets.
- The generated prompt is only used when a lane's current and default orchestrator prompts are both blank (`feature-map.md:543`). A saved custom prompt keeps whatever close text it already has. See Out of scope.

## Goal
The orchestrator never closes a tab the user is actively using. It skips the close and tries again on a later loop pass.

## Decisions
- **D1. Guard for Ghostty and iTerm.** Skip the close when both of these are true: the target tab is the focused tab of a frontmost terminal app, and system input has been idle for less than 30 s. If either one is false, close the tab as today. Unfocused tabs close as today.
- **D2. Guard for Terminal (⌘W).** ⌘W steals focus no matter which tab or app the user is in, so the focus test doesn't help here. Close only when input has been idle for at least 30 s. The close recipe also checks the front tab after `activate` and before sending the keystroke: if `custom title of selected tab of front window` isn't `<TAB>`, it doesn't send ⌘W and returns, so the close is retried on the next pass. That way ⌘W can never land on a different tab.
- **D3. Warp gets a guard too.** Killing the agent also throws away a half-typed prompt. Warp can't be scripted, so per-tab focus isn't available. Skip the `kill -TERM` when Warp is the frontmost app and input has been idle for less than 30 s. This is conservative: it may hold back a close for a Warp tab the user isn't in, but it never loses typing.
- **D4. Idle check.** It's system-wide, keyboard and mouse together, in whole seconds:
  `ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1e9); exit}'`
  The threshold is one constant, `TAB_CLOSE_IDLE_SECONDS = 30`, used in the prompt text.
- **D5. Focus checks.** Each command prints the focused tab's title, or nothing when the app isn't frontmost:
  - iTerm: `osascript -e 'tell application "iTerm" to if frontmost then get name of current session of current window'` (the same session `name` that `listTabs` uses)
  - Terminal (only used inside the D2 pre-keystroke check): `custom title of selected tab of front window`
  - Ghostty: `osascript -e 'tell application "Ghostty" to if frontmost then get name of selected tab of front window'`. Before coding, confirm the property name with `sdef /Applications/Ghostty.app` on the Mac. If Ghostty has no selected or focused tab property, fall back to "Ghostty is frontmost" (every Ghostty tab counts as focused while Ghostty is in front). That stays safe.
  - Warp: `osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true'`, compared with `Warp`. Check the real process name on the Mac.
- **D6. Deferred closes aren't dropped.** A skipped close stays pending and the next loop pass runs the same checks again. With poll at `∞` (no loop), the orchestrator retries pending closes the next time it wakes on a ticket-agent message. It also lists still-deferred tabs ("#N tab left open: you were typing in it") in its once-printed summary, so the user can close them.
- **D7. Code shape.** Add `focusCheck: string` to `TerminalTabRecipes` (the Terminal entry uses its pre-keystroke check instead). Add one shared `IDLE_CHECK` constant and one guard paragraph that `tabSection` puts just before `recipes.closeTab`, and that `warpTabSection` puts before `kill -TERM <pid>`. Recipes stay static strings. Don't add new helpers beyond the guard text builder.

Example guard text (the dev can tighten the wording but must keep the condition, the skip and the retry):
> Before closing a tab, run the idle check and the focus check. If input has been idle less than 30 seconds and the focus check prints this tab's exact title, the user may be typing in it: don't close it this pass, and try again next pass.

## Acceptance criteria
- [ ] The Ghostty and iTerm close instructions skip a tab that is focused in the frontmost terminal while input has been idle for less than 30 s, and close it on a later pass once either condition no longer holds.
- [ ] Terminal's ⌘W path only runs after at least 30 s of idle input, and never sends ⌘W unless the selected tab of the front window is the target tab.
- [ ] Warp's `kill -TERM` is skipped while Warp is frontmost and input has been idle for less than 30 s.
- [ ] Unfocused tabs (or any tab, once idle ≥ 30 s) close as today. The rules "only after the ticket leaves the lane" and "skip ambiguous titles" are unchanged.
- [ ] A deferred close is retried, not dropped (D6).
- [ ] Tests in `src/shared/orchestrator.test.ts`:
  - For each of `ghostty`, `iterm2`, `terminal` and `warp`, the generated prompt contains `HIDIdleTime` and the 30-second threshold.
  - Ghostty contains its `selected tab of front window` focus check, iTerm contains `current session of current window`, and Terminal contains the `selected tab of front window` check before the `keystroke "w"`.
  - Warp contains the frontmost-process check.
  - A remote orchestrator and an unscriptable terminal produce the same prompt as today (no guard text).
  - The existing recipe assertions (`:337-345`) still pass.
- [ ] `feature-map.md` has a new bullet under the orchestrator tab-close bullets (`:617-618`) that describes the focus + idle guard, Terminal's guarded ⌘W, Warp's frontmost guard and the deferred retry.
- [ ] `bun test` passes.

## Implementation
1. On the Mac, run `sdef /Applications/Ghostty.app | grep -i -E 'selected|focused|current'` and pick the property for D5 (or the frontmost-only fallback).
2. `orchestrator.ts`: add the `IDLE_CHECK` constant, `focusCheck` per recipe, Terminal's pre-keystroke title check inside `closeTab`, and the guard paragraph in `tabSection` and `warpTabSection`.
3. Add or extend the tests listed above.
4. Update `feature-map.md`.
5. Try it by hand on the Mac with one terminal (iTerm is easiest): type in a finished ticket's tab and check that the orchestrator skips it, then stop typing for 30 s and check that it closes it on the next pass.

## Out of scope
- Reading what's on screen (for example iTerm `contents of session`) to spot a half-typed line in Claude's input box. It breaks easily when the TUI redraws. Revisit only if focus + idle gets it wrong.
- Replacing Terminal's ⌘W with a close that steals no focus (for example killing the agent on the tab's `tty`, which relies on the profile's "close on clean exit" setting). This would be a better long-term fix, but it's a separate ticket.
- Lanes with a saved custom orchestrator prompt. They keep their own close text, and the user re-saves from the generated prompt to pick up the guard.
- Remote orchestrators (they don't control tabs).

## Open questions
None. The Ghostty property name (D5) is checked during implementation and has a safe fallback.
