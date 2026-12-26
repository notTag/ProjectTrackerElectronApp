# #315 — Ticket Full auto button decides

## What
A ticket's saved Full auto value is the only thing that decides whether automation runs on it. The lane's Full auto becomes the starting value for tickets created in that lane, copied once at creation.

## Who
Anyone running agents on a board, mainly people who keep Full auto on for a lane but want to hold back one ticket, or the reverse.

## Problem
`isFullAuto` in `src/shared/moveRules.ts` returns `lane.fullAuto || ticket.fullAuto`. In an enabled lane:
- The ticket button can read **Off** while the agent gets Full auto instructions and the ticket hands off.
- Turning the ticket off does nothing.
- The card's **auto** badge and the hint in the ticket modal disagree with the button beside them.

## How it should work
| Lane | Ticket | Result |
|---|---|---|
| On | Off | No Full auto instructions, no handoff, no completion move. A completed ticket stays and shows **ready →** |
| Off | On | Full auto instructions, completion move, handoff when otherwise eligible |
| Same | Same | The shared value |

- **Creation:** no explicit value → copy the lane's current value. No lane setting, or No status → off. An explicit `true` or `false` is kept.
- **After creation:** only the ticket button changes the value. Moving the ticket or toggling a lane does not.
- **Clones** keep the source ticket's value: it is explicit, even when the lane differs.
- **GitHub imports** have no explicit value, so they take the import lane's.
- **Lane toggle:** affects tickets created from then on, not tickets already in the lane.
- **Layout:** no new control or third state. Only tooltip text changes.

## Implementation
1. `src/shared/moveRules.ts`: `isFullAuto` takes only the ticket and returns `Boolean(ticket.fullAuto)`. Replace the comment above it. Update its callers:
   - `moveRules.ts`: `fullAutoHandoffs`, `resumeOffViewMoves`, `completionMoves`
   - `src/shared/agents.ts`: the prompt's Full auto instructions
   - `src/stores/agentRuns.ts`: the "Full auto paused" notice (its lane lookup is then unused)
   - `src/components/board/BoardLanes.vue`: the **auto** badge
   - `src/components/board/TicketModal.vue`: `openTicketIsFullAuto`, and `:pressed` on the button, so both use one value
2. `src/shared/orchestrator.ts`, `orchestratorPromptParts`: `handsOff` is true when *any* lane on the board has Full auto. It bypasses `isFullAuto`, so step 1 alone misses it. Use `isFullAuto(ticket)` and delete `fullAutoLanes`.
3. `electron/storage/stateRepository.ts`, `insertTicketRow`: when `ticket.fullAuto` is `undefined`, read `full_auto` from `swim_lanes` by `project_path` + `lane_id`; no row → off. Every app insert passes through here inside a transaction (New ticket, GitHub import, web bridge, whole-state save), so it reads the latest saved lane value. Test for `undefined`, not falsy: an explicit `false` must survive.
   - `ticketFromRow` always returns a boolean, so clones and existing tickets already carry an explicit value.
   - `createTicket` returns the stored row and the store patches it in, so the button is right without renderer changes.
4. Text:
   - `LANE_FULL_AUTO_EXPLANATION` (`LaneSettingsModal.vue`): "Full auto: new tickets created in this lane start with Full auto on. Tickets already on the board keep their own setting. Next Lane rules (and their Otherwise lane) set where a ticket moves when its checklist is done."
   - `TICKET_FULL_AUTO_EXPLANATION` (`TicketModal.vue`): "When an agent moves this ticket on, the next lane's agent starts on it. Applies in every lane, whatever the lane's own Full auto says."
   - The `fullAuto` comment on `Ticket` in `src/shared/tickets.ts`.
5. `feature-map.md`: ready badge, New ticket's Next Lane bullet, ticket Full auto toggle, Full auto hint and lane Full auto toggle all describe either-toggle behavior. No ticket numbers in that file.

No schema change, migration or backfill.

## Effect on existing boards
Tickets saved as off in an enabled lane stop running automatically once this ships. That follows from honoring saved values. On this project's board at the time of writing it covers all 4 tickets in PRD and In Development, and the 24 in Backlog when they reach an enabled lane. Turn the ticket button on for any that should keep going, and say so in the release notes.

## Known limit
A ticket inserted with raw SQL that omits `full_auto` gets the column default, off. The column is `NOT NULL DEFAULT 0`, so SQLite cannot tell "omitted" from "off". Scripts that insert tickets directly must set it.

## Tests
- `moveRules.test.ts`: replace the either-toggle truth table. Cover lane on + ticket off and lane off + ticket on for `fullAutoHandoffs`, `resumeOffViewMoves` and `completionMoves`. "moves a ticket in a Full auto lane without its own Full auto" inverts: no move, `readyLaneId` set. The handoff tests that arm only the lane must arm the ticket.
- `agents.test.ts` or `moveRules.test.ts`: `ticketAgentPrompt` leaves out the instructions with lane on + ticket off, and includes them the other way round.
- `orchestrator.test.ts`: an off ticket gets no `handoff tabs` even when lanes are on; an on ticket gets them with every lane off.
- `stateRepository.test.ts`: `createTicket` without a value in an on lane, an off lane and No status; explicit `false` in an on lane and `true` in an off lane; a lane toggled between two creates; a later move or lane toggle leaves the value alone; both override directions survive reopening the repository. Check that fixtures which omit `fullAuto` still expect the right value.
- `TicketModal.test.ts`: "says the ticket moves when the lane's Full auto is on" inverts to the off hint.
- `projects.test.ts`: the `laneFullAuto` cases of `armedStore` pair lane on with ticket off, so their expectations change.
- Review `evals/static` snapshots: `evals/fixtures/board.json` has lanes with Full auto on, so the non-"full auto" variants should lose the instructions.
- `bun run test`, `bun run typecheck` and the static evals pass.
- In the running app, on an isolated database copy: set both override directions, restart, and check the button, badge, hint and agent prompt agree.

## Acceptance criteria
- [ ] A new ticket without an explicit value starts on in an enabled lane, off in a disabled lane, and off when the lane has no setting
- [ ] An explicit value is saved even when it differs from the lane, and toggling a ticket changes only that ticket
- [ ] Lane on + ticket off: no Full auto instructions and no handoff or completion move
- [ ] Lane off + ticket on: instructions included and eligible handoffs start
- [ ] Button, **auto** badge, hint, agent prompt, orchestrator prompt and handoffs all follow the saved ticket value, including after a restart
- [ ] Moves and lane changes leave saved values alone; new tickets use the latest lane value
- [ ] Tooltips and `feature-map.md` describe the new behavior

## Out of scope
- Rewriting existing ticket settings or adding a third button state
- Changing agent selection, move rules or other prerequisites for automatic runs
- A Full auto control in the New ticket dialog

## Design
Next Lane rule 1 matches (UI element: the Full auto buttons), so the ticket goes to Design. No mockup is needed: layout and styling stay the same. Design only needs to confirm the two tooltip texts.

## Branch / worktree
- Branch: `t315-ticket-full-auto`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t315`

## Open questions
None
