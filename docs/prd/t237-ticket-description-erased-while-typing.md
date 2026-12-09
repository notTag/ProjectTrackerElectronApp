# PRD: Ticket #237, ticket descriptions erased while the user is typing

| Field | Value |
|---|---|
| Ticket | #237 |
| Status | PRD |
| Next status | In Development (no design needed: no visual change) |
| Labels | bug, ui |
| Priority | High. It silently loses user input, and gets worse the more agents run |
| Effort | About 2–3 hours: one component, one regression test, one feature-map line |
| Branch | `t237-bug-ticket-descriptions` |
| Worktree | `.worktrees/t237` |
| Open questions | 0 |

## What we're building
The ticket modal's text fields keep what the user types until the user leaves the field, even when the board refreshes from the database in the meantime.

## Who it's for
Anyone who edits tickets in the modal while agents are running. Agents write to the DB all the time (`sqlite3` updates, `agent_run_json`, lane moves, a second window), so the more agents run, the more often a refresh lands mid-edit.

## Problem
While the user types in Description (or another text field), part of the text disappears. The field snaps back to the last saved value. Nothing warns the user, and the lost text is gone for good.

## Root cause (checked in code)
The ticket guessed it was the 10 s `external-change` poll. That path is already guarded: `src/App.vue:20-24` `refreshUnlessTyping` skips the refresh while `document.activeElement` is an input or textarea. The real paths are these:

1. **Modal focus refresh races with typing.** `src/components/board/TicketModal.vue:502` has `@focusin="store.refresh()"` and no guard. `refresh()` (`src/stores/projects.ts:696`) waits behind `saveQueue`. When the user blurs one field and clicks into Description, the blur's save goes on the queue first, then the refresh. If any outside write landed since the last read, the refresh replaces `this.state` a moment later, after the user has started typing.
2. **Any re-render of the modal resets uncontrolled fields.** Text fields bind `:value="ticket.x"` and save only on `@change` (blur). Until blur, the typed text lives only in the DOM. Vue 3 patches the `value` DOM prop on every re-render of the element and writes `el.value` whenever it differs from the bound value. So whatever re-renders the modal while the user types wipes the draft. Triggers include:
   - a state replace from (1)
   - in-app store writes: `reconcileAgentRuns` (60 s), agent retries, handoffs
   - `pullRequestRefreshing` flipping just after open
   - an `updateTicket` from another field

   [~90% confidence on the Vue patch detail. The regression test confirms it either way.]

Affected fields, all `:value` + `@change` in `TicketModal.vue`:
| Line | Field |
|---|---|
| 546 | title |
| 607 | description |
| 616 | labels |
| 627 | version |
| 648 | branchName |
| 658 | worktreePath |
| 693 | pullRequestUrl |
| 897 | moveRules |

The checklist and link drafts already use local refs, so they aren't affected. Selects (lane, workflow, assignee) save on pick, so they have no in-progress text to lose.

## How it should work
- R1. While a text field has focus, the modal renders the user's draft, never the store value. A refresh or re-render can't change what's in a focused field.
- R2. Save timing stays the same: on `change` (blur, or Enter in an input). The saved value is the draft.
- R3. A field without focus always shows the store value, so outside writes still show up live in fields the user isn't editing.
- R4. If an outside write changes the same field while the user is editing it, the user's draft wins on save. Last writer wins, which matches the DB contract. When the field loses focus without a change, it shows the store value again.
- R5. Cancel still restores the values from before the edit (`valuesBeforeEdit`). Opening a different ticket drops any draft, as the `props.ticket.id` watch at `:219` already does for other drafts.
- R6. Version keeps its current behavior: invalid text stays in the field with an error, and valid text is rewritten in normalized form (`editTicketVersion`, `:203`).
- R7. Fix this once, in one place that all eight fields use, not with a patch on Description only.

## Suggested approach (dev may pick another that meets R1–R7)
- One `focusedField` ref and one `draft` ref in the modal, or a small `useFieldDraft` helper in the same file. Don't add a new file unless it's reused.
- On `focus`, copy the store value into `draft`. Render `focusedField === 'x' ? draft : storeValue`, updating `draft` on `input`. On `change`, save `draft` the way it saves today. On `blur`, clear `focusedField`.
- Optional, low cost: keep the `@focusin` refresh (feature-map line 92: "Focusing any field … triggers a refresh before you start typing"). With R1 in place it's harmless. Don't remove it.

## Acceptance criteria
- AC1. Type in Description without blurring, then cause an outside write (`sqlite3 <db> "UPDATE tickets SET updated_at=… WHERE id=<any>"`, or this ticket's `agent_run_json`) and wait at least 10 s, or focus another window and come back. The text stays.
- AC2. Blur, close, and reopen the modal: the saved description shows.
- AC3. AC1 passes for title, labels, version, branch, worktree, PR URL, and move rules.
- AC4. A field the user isn't editing picks up an outside write live.
- AC5. Cancel after editing restores the values from before the edit.
- AC6. Regression test in `src/components/board/TicketModal.test.ts`: mount the modal, focus the description and set a draft value, replace the `ticket` prop with a new object holding the old description (which simulates a refresh), `await nextTick()`, and assert the textarea still holds the draft. Then blur/change and assert that `updateTicket` got the draft. Add a second case: an unfocused field updates when the prop changes.
- AC7. Manual run per the run-app-before-merge rule: isolated DB copy, repro from the ticket, confirm the text survives.

## Repro (before the fix)
1. Open a ticket modal and click into Description. Start typing and don't blur.
2. Within a second, run an outside write: `sqlite3 <db> "UPDATE tickets SET updated_at='…' WHERE id='<any>'"`. Or click another field first, then Description, so that the focusin refresh queues behind the save.
3. The text typed after focus reverts.

## Out of scope
- Autosave while typing (debounced save). Save on blur stays.
- Merge or conflict UI when an outside write and a draft touch the same field.
- NewTicketModal and other views. They use local state, not live store bindings.

## Open questions
None.
