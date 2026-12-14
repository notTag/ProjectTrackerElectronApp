# PRD — #270 Ticket modal "Done" button

Branch `t270-add-the-ticket` · worktree `.worktrees/t270`

## Verdicts
- PRD required: yes, light. One button, but it sits next to Cancel's revert logic and has to be wired so it never sends a restore patch
- Design lane: not needed. Reuses the existing `secondary` button style in an existing footer; ▶ Run stays the single primary action. Next lane: In Development

## History
- #266 removed a footer "Done" because Done and Cancel both just closed
- Cancel has since become a revert (`cancelTicketEdits` restores `valuesBeforeEdit`), so the two actions now differ and "keep and close" needs its own button again

## What we're building
A "Done" button in the ticket modal footer that closes the modal and keeps every edit made this session.

Footer order after the change: Delete · Cancel · **Done** · ▶ Run · (Resume, when resumable)

## Who it's for
The board owner, who opens tickets to edit them and expects an obvious "I'm finished" button.

## Problem it solves
- Fields save on change; there's no draft
- Cancel reverts every field edited this session, then closes
- The only way to close and keep edits today is a backdrop click or Escape. Neither is discoverable, so users click Cancel and lose their edits

## How it should work
- Click Done → `emit('close')`. Same path as a backdrop close. No `store.updateTicket` restore call, `valuesBeforeEdit` is left alone (it's cleared on next open, `TicketModal.vue:288`)
- Text field focused at click time: the browser fires the field's `change`/`blur` before the button's `click`, so `editTicket` saves the value first. No extra code; the test proves it
- Invalid Version text (red, `versionInvalid`) isn't saved by its change handler today; Done closes without saving it, same as a backdrop close. Not a new behaviour
- Always enabled, including while an agent runs on the ticket (no `:disabled`)
- Style: `class="secondary"`. No title tooltip needed; optional `title="Close and keep your edits"` is fine
- Cancel unchanged
- Graph-view side panel renders the same `TicketModal` footer, so Done appears and works there with no extra wiring. Verify by opening a ticket in graph view

## Implementation pointers
- `src/components/board/TicketModal.vue:916` — add after the Cancel button:
  `<button class="secondary" @click="emit('close')">Done</button>`
- `src/components/board/TicketModal.test.ts` — new case, alongside the existing `mountTicket`/`shallowMount` helpers:
  - mount, change a field (e.g. title input `setValue` + `trigger('change')`), reset the `updateTicket` spy
  - click Done → `close` emitted once, `updateTicket` not called again (no revert patch)
  - optional: focused-field case — set value on the focused title input, trigger `change` then click Done → the saved patch carries the new title

## Acceptance criteria
- Done sits between Cancel and ▶ Run
- Done closes and keeps every edit; no restore patch sent
- Done is `secondary`; ▶ Run remains the only primary footer button
- A still-focused text field keeps its value when Done is clicked
- Done is enabled while an agent runs on the ticket
- Cancel still reverts this session's edits
- Works in the graph-view side panel
- TicketModal test covers edit → Done → `close`, no revert `updateTicket`

## Out of scope
- Changing Cancel's revert semantics
- Unsaved-change prompts or a draft/save model
- Keyboard shortcut for Done
- Other modals' footers (New Ticket, Auto Run confirm)
