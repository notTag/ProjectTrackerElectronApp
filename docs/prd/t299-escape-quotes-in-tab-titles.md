# #299 — Escape quotes in tab titles when closing orchestrator tabs

## PRD needed?
Yes, small. One prompt-text change plus a test, but the escape order is easy to get wrong, so it is spelled out here.

## What
Fix the tab-title escaping rule the orchestrator agent follows when it fills `<TAB>` into the close-tab AppleScript recipes, so titles containing `"`, `\` or `'` still produce a valid AppleScript string inside a valid shell argument.

## Who
- Users running full auto with an orchestrator per lane (Ghostty, iTerm2, Terminal).
- Indirectly, every ticket whose title contains a quote or backslash: its handoff tabs today never close and pile up.

## Problem
- Recipes (`src/shared/orchestrator.ts:93` Ghostty, `:102` iTerm2, `:112-113` Terminal + front-tab recheck) put the title inside an AppleScript `"..."` literal, inside a shell `-e '...'` argument.
- `<TAB>` is not substituted in code. The orchestrator agent substitutes it, following the instruction at `src/shared/orchestrator.ts:301`: `" written as \"` and `' as '\''`.
- That rule never escapes `\`. A title with `\` (or a literal `\"`) yields a broken or wrong AppleScript literal, so `name of t is "<TAB>"` never matches or the script fails. The tab stays open.
- Nothing tests the rule. The snapshot only captures the current text.

## How it should work
- Line 301 instruction states the full escape, in order:
	1. `\` → `\\` (AppleScript string; must be first, or step 2's backslashes get doubled)
	2. `"` → `\"` (AppleScript string)
	3. `'` → `'\''` (shell single-quoted argument; applied last to the already AppleScript-escaped text)
- One instruction covers all three recipes and the Terminal front-tab recheck; no per-recipe change.
- Include a worked example in the instruction text, e.g. `a "b" \c` → `a \"b\" \\c`, so the agent has a concrete target.
- Keep everything else in the tab-close section unchanged (exact-title matching, skip-if-ambiguous, rerun-until-gone).

## Optional hardening (only if prompt-only proves flaky)
- Export `escapeAppleScriptTabTitle(title)` from `orchestrator.ts` doing the same 3 steps, test it directly. Not needed for this ticket: no code path substitutes `<TAB>` today.

## Acceptance criteria
- Instruction lists backslash → double quote → single quote, in that order, explicitly.
- Unit test asserts the tab-close section contains the ordered escape rule and the worked example (`a "b" \c` → `a \"b\" \\c`).
- Snapshot (`src/shared/__snapshots__/orchestrator.test.ts.snap`) updated.
- Manual: a Ghostty tab titled `299-Idea-Say "hi" · abcd1234` closes using the recipe with the escaped title.

## Out of scope
- Passing the title via `osascript … on run argv` instead of interpolation.
- Warp (closes via agent process, no AppleScript).
- Changing how tab titles are generated or truncated.

## Design
None. Prompt text only, no UI/UX → next lane In Development.

## Branch / worktree
- Branch: `t299-escape-quotes-in`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t299`

## Open questions
None.
