# #305 — Lead Orchestrator rules: typing keeps focus and saves only what was typed

## What
Fix the Rules view in Settings → Lead Orchestrator so a rule can be typed normally: focus stays in the input, and one rule typed is one rule saved.

## Who
Anyone who edits the board's lead orchestrator prompt in Rules view.

## Problem
Both cases were reproduced in a throwaway component test on this branch.

| Action | Today |
|---|---|
| Edit an existing rule | The input is replaced after 1 character and focus is lost |
| Type "abc" in + Add rule | Focus stays, but each keystroke adds a rule. Saved prompt: `Saved.`, `a`, `ab`, `abc`, `abc` |

The second row corrects the ticket description, which reports lost focus there. It is worse: junk rules reach the saved prompt, which the lead orchestrator then follows.

## Cause
`LeadOrchestratorSettings.vue` passes `:prompt="draft"` and sets `draft` on every `@draft`. The unsaved text loops back into `PromptRulesEditor` as if it were saved:
- Row keys include the rule text, so an edited row remounts.
- `draftNewRule` appends the typed text to the rules in `prompt`, which already hold the previous keystroke.

`LaneSettingsModal.vue` avoids this: `holdRulesDraft` stores the draft without touching `prompt`. `TicketGraph.vue` doesn't listen to `@draft`.

## How it should work
- Typing in a rule or the new-rule input keeps focus and every character.
- Enter or blur saves, as today. One new rule adds exactly one rule.
- Switching to Text, closing Settings or leaving the section mid-edit still saves the edit. Text view then shows it.
- Reset to default discards any unsaved rule edit.
- No visual change.

## Implementation
Only `src/components/board/LeadOrchestratorSettings.vue` changes:
1. Add a pending rules prompt (`string | null`), separate from `draft`. `@draft` sets it; `:prompt` stays bound to `draft`.
2. `commitDraft` saves the pending prompt if there is one, else `draft`, when it differs from `savedPrompt`.
3. `save` clears the pending prompt, so a later unmount can't write an older draft over it.

**Do not drop `row.text` from the row key** in `PromptRulesEditor.vue` (the ticket's optional hardening). Arrow-key reorder relies on the remount: `vFocusWhen` only runs on `mounted`, and that is how focus follows the moved rule. It also wouldn't fix the junk rules.

## Acceptance criteria
- [ ] Typing several characters into an existing rule keeps the same focused element and the full text
- [ ] Typing "abc" into + Add rule and blurring saves the existing rules plus one `abc`
- [ ] An unsaved rule edit is saved on switch to Text and on unmount
- [ ] An unsaved new rule is saved once on unmount
- [ ] After a save or Reset to default, unmounting doesn't write an older draft
- [ ] Text view edits still save on blur and unmount (existing test)
- [ ] `PromptRulesEditor.vue` and Lane Settings are unchanged; their tests pass

## Tests
Add to `LeadOrchestratorSettings.test.ts`, with `leadPromptView` set to `rules` and the component attached to `document.body`:
- Edit: several `setValue` calls, then assert same element, still `document.activeElement`, full value.
- New rule: `a`, `ab`, `abc`, blur, then assert the saved prompt is `- Saved.\n- abc`.
- Unmount mid-edit saves the edit.

Then type into both inputs in the running app, on an isolated DB copy.

## Out of scope
- Rules editor redesign
- Graph sidebar not saving a rule edit when it unmounts mid-edit (it ignores `@draft`)

## Cleanup for users
Boards edited this way may already hold junk rules. They can't be told apart from real ones, so nothing is removed automatically; delete them with ×.

## Design
Next Lane rule 1 matches (UI element), so the ticket goes to Design. No mockup is needed: layout, copy and styling stay the same.

## Branch / worktree
- Branch: `t305-bug-lead-orchestrator`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t305`

## Open questions
None
