# PRD — #263 BUG: Ticket cloning is failing

Branch `t263-bug-ticket-cloning` · worktree `.worktrees/t263`
Design needed: no (no UI change; existing clone button and flow stay as they are).

## What we're building
A fix that makes the clone ticket button work again. Today it fails with:
`Error invoking remote method 'ticket:create': Error: Invalid ticket create payload.`

## Who it's for
Anyone using the board who clones a ticket to start a similar one: the user directly, and agents/lanes that rely on the clone workflow (#110).

## Problem
#214 (time metrics per swimlane) added the read-only `laneVisits` field to `Ticket`. Since then nearly every ticket has lane visits, and cloning any of them fails:

1. `cloneTicketOnBoard` (`src/shared/board.ts:452`) copies every field it doesn't explicitly drop. `laneVisits` isn't in the drop list, so the clone carries the source's visit history.
2. `diffBoardWrites` (`src/shared/boardWrites.ts:90`) sends the whole ticket on `ticket:create`. The update path (`:94`) strips `laneVisits` with `withoutLaneVisits`; the create path doesn't.
3. `isTicket` (`electron/ipcValidators.ts:141`) only accepts `TicketWritePatch` keys (`TICKET_PATCH_FIELDS`, `:67`), which don't include `laneVisits`. `ticket:create` (`electron/ipcHandlers.ts:538`) throws.

## How it should work
- Clicking clone on any ticket, with or without lane visits, creates `CLONE OF T#<N> <title>` and opens it, same as before #214.
- The clone starts with no time history. It never visited the source's lanes; the repository records its own visits from creation on.
- No `ticket:create` write ever carries `laneVisits`, whatever produced the new ticket.

## Fix
- `src/shared/boardWrites.ts`: `ticket:create` sends `withoutLaneVisits(ticket)`. One guard where every create flows through, matching the update path.
- `src/shared/board.ts`: `cloneTicketOnBoard` adds `laneVisits` to its destructured drop list, so the local clone row has no copied history either (the store pushes `write.ticket` into the board optimistically, `src/stores/projects.ts:251`).
- Keep `isTicket` strict. `laneVisits` stays server-owned.

## Tests
- `src/shared/board.test.ts`: clone of a source with `laneVisits` has no `laneVisits`.
- `src/shared/boardWrites.test.ts` (or nearest existing suite): a board diff with a new ticket carrying `laneVisits` yields a `ticket:create` whose ticket has no `laneVisits`, and that ticket passes `isTicket`.

## Acceptance criteria
- Clone on a ticket with lane visits creates and opens the clone; no "Invalid ticket create payload" error.
- The clone shows none of the source's lane visits / time metrics.
- A `ticket:create` write never includes `laneVisits`.
- A regression test covers cloning a ticket with lane visits through the create write path.
- Verified in the running app on an isolated DB copy before merge.

## Out of scope
- Changing which other fields a clone copies.
- Loosening `isTicket` to accept `laneVisits`.
- Time-metric (#214) display changes.

## Open questions
None.
