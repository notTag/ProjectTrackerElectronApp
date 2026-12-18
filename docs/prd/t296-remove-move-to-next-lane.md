# PRD — #296 Remove the "Move to Next Lane" checkbox; Full auto arms the completion move

Branch `t296-remove-move-to` · worktree `.worktrees/t296` · reference diff: PR #258 (`feat/full-auto-arming`, open, stale)

## Verdicts
- PRD required: yes. The UI change is one checkbox, but `moveOnComplete` runs through the type, storage, IPC, board helpers, new-ticket flow and the completion engine. Removing it also changes what moves on its own: new tickets stop starting armed, and Full auto lanes move with no checkbox. Dev needs that contract written down.
- Design lane: yes, by Next Lane rule 1. A visible control in the ticket modal goes away and the "When it's done" section changes. Design's job here is small: confirm the section still reads well with the rules table alone (spacing, caption, empty state) and that the `ready → <lane>` badge plus the Full auto toggle explain the behavior with the checkbox gone.

## What we're building
The ticket modal's **When it's done** section (`src/components/board/TicketModal.vue:912-913`) loses its `Move to Next Lane: <lane>` checkbox and label (see attachment). Full auto becomes the only switch that arms the completion move. Today two switches govern one behavior:
- the checkbox (`ticket.moveOnComplete`) arms the move when the checklist completes
- Full auto (ticket header toggle or lane toggle) drives agent handoffs

Full auto already means "move this ticket on without me", so the checkbox is redundant.

## Who it's for
- Board users running agent lanes. They set Full auto once per lane or ticket and no longer have to remember a second checkbox per ticket.
- Manual-board users. They lose a surprise: tickets no longer move on their own just because a Next Lane resolved when the ticket was created.

## Problem it solves
- Two controls for one decision. Either one can disagree with the other: Full auto on with the checkbox off stalls a handoff, and the checkbox on with Full auto off moves tickets the user drives by hand.
- New tickets start armed without the user choosing it (`NewTicketModal.vue:91` sets `moveOnComplete: Boolean(resolvedNextLaneId)`).

## How it should work
- Arming = `isFullAuto(ticket, lane)` (`src/shared/moveRules.ts:7`: lane toggle OR ticket toggle).
- `completionMoves` (`src/shared/moveRules.ts:159-167`): when a ticket just completes:
  - Full auto ON → move to `effectiveNextLaneId(ticket, lane)` as today. Clear `moveToLaneId`, apply `nextLaneRulesAfterLanding`, clear `readyLaneId`. Do **not** touch `fullAuto`: the ticket and lane toggles persist through the move.
  - Full auto OFF → no move. Set `readyLaneId` so the `ready → <lane>` badge shows (the existing `!moveOnComplete` branch).
  - No resolvable Next Lane → no move, ticket unchanged (no "disarm" step any more).
- Never auto-enable Full auto: not on lane entry, Next Lane pick, clone, new ticket or lane delete.
- Waiting lanes (#96, PR-merge gate) keep their gate. Full auto only replaces the armed flag, not `moveGatePasses`.

## Code changes (remove `moveOnComplete` everywhere)
- `src/shared/projectTypes.ts` — `Ticket.moveOnComplete`
- `electron/storage/rowMappers.ts:113,197` — read + write. Write a constant `0` or drop it from the upsert column list, whichever keeps the statement simplest.
- `electron/storage/stateRepository` upsert
- `electron/ipcValidators.ts:71` — allow-list key
- `src/shared/board.ts` — `addTicketToBoard`, `cloneTicketOnBoard`, the `removeLaneFromBoard` disarm
- `src/components/board/NewTicketModal.vue:19,91` — completion payload
- `src/stores/projects.ts` — `addTicket` signature
- `src/components/board/TicketModal.vue:912-913` — checkbox + label
- `src/components/TicketGraph.vue` / ▶ armed badge (#71 D6) — if it reads `moveOnComplete`, switch it to `isFullAuto`
- Tests: `moveRules.test.ts` (`armed()` helper → Full auto), `board.test.ts`, `stateRepository.test.ts`, `TicketModal.test.ts:279-285` (replace with "no checkbox rendered")
- `feature-map.md:426,516,532` — rewrite: Full auto arms the completion move, no checkbox, new tickets don't start armed
- Schema: `move_on_complete` column **stays** (migrations are additive-only). It becomes dormant: never read, never written meaningfully.

## Behavior changes (accepted by the ticket)
- New tickets no longer start armed.
- Tickets armed by the old checkbox, without Full auto, stop auto-moving. They get the ready badge instead.
- Tickets in Full auto lanes auto-move on completion with no checkbox.

## Acceptance criteria
- AC1: The ticket modal shows no "Move to Next Lane" checkbox in any lane, with or without a resolved Next Lane.
- AC2: Full auto ON (ticket or lane) and the checklist completes → the ticket moves to its Next Lane, the ticket's rule override is cleared, and both Full auto toggles keep their values.
- AC3: Full auto OFF and the checklist completes → the ticket stays and shows `ready → <lane>`.
- AC4: Waiting lane with an open PR and Full auto ON → no move until the PR merges (#96 unchanged).
- AC5: `moveOnComplete` has no remaining references in `src/` or `electron/`. Only the `move_on_complete` schema column remains.
- AC6: `bun run typecheck` and `bun run test` pass. The change is exercised in the running app on an isolated DB copy before merge.

## Out of scope
- Dropping the `move_on_complete` column
- Changing Full auto's toggle UI or the agent handoff logic
- Migrating old armed tickets to Full auto (that would auto-enable Full auto, which this ticket forbids)

## Follow-up
- Close PR #258 as superseded once #296's PR merges.

## Design (Design 1 — `Design/t296-when-its-done.html`, attached to the ticket as "Design 1")
- Stitch generation (project 11619235795664756494) timed out with no screen; Design 1 is an HTML mock on DESIGN.md tokens (#286/#294 fallback)
- Checkbox's slot after `NextLaneRulesTable` becomes one `<p class="field-hint">`, same `v-if="openTicketNextLaneId"`, so the section still names where the ticket goes
  - Full auto ON (`isFullAuto(ticket, lane)`): `Full auto is on: moves to <b>{lane}</b> when the checklist completes.`
  - Full auto OFF: `Full auto is off: when the checklist completes, the ticket stays here and shows ready → {lane}.`
- No Next Lane → no hint; section ends at the rules table
- No new control, colors or spacing tokens; header Full auto toggle unchanged
- Test: `TicketModal.test.ts` asserts no checkbox, and the hint text flips with ticket/lane Full auto
