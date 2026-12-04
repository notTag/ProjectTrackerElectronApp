# PRD — #218 Next Lane rules (1:N lane routing)

Branch: `t218-allow-for-a` · Worktree: `.worktrees/t218`

## Problem
A lane hands off to exactly one lane (`swim_lanes.next_lane_id`), optionally overridden per ticket (`tickets.move_to_lane_id`), resolved by `effectiveNextLaneId` (`src/shared/board.ts:15`). There is no way to say "bug → In Development, needs design → Design".

## Goal
Lanes and tickets carry an ordered table of **Next Lane rules** (free-text rule → target lane). The lane agent reads them, picks the first that matches, and writes the target to `tickets.move_to_lane_id`. The existing completion auto-move does the rest. The single Next Lane stays as the default / fallback.

## Decisions
- PRD needed: yes. New columns on two tables, migration, IPC allow-list, prompt section, two UI tables.
- Design lane: not needed. The UI is a two-column row table (text input + lane select + delete, plus an add button) built from controls both modals already use. Goes straight to In Development.
- **The app never evaluates rules.** Rules are free text for the agent. No keyword or regex matching.
- **No new move code.** The agent writes `move_to_lane_id`, and `completionMoves` → `effectiveNextLaneId` moves the ticket. `effectiveNextLaneId` is unchanged.
- **Arming is unchanged.** Writing `move_to_lane_id` never sets `move_on_complete`. An unarmed ticket gets its target picked but doesn't move, the same as a hand-picked override today. Full-auto lanes whose prompt tells the agent to move the ticket itself must move it to the routed lane (the prompt says so, see Prompt).
- After a move the override is cleared (existing behavior, feature-map 3.8), so in its new lane the ticket starts from that lane's rules again.
- **Precedence:** ticket rules (top → bottom), then lane rules (top → bottom), then the ticket's Next Lane override, then the lane's Next Lane. The first matching rule wins. A matched rule overwrites an existing ticket override. That is intended, because ticket rules rank above the override.
- **Local runs only**, like Move rules: the section carries a `sqlite3` command, so remote (machine) runs omit it. Remote routing is a follow-up.
- Rule rows store as typed, and partial rows persist so a user can type the rule first and pick the lane second. "Ignored" means they're left out of the prompt, not deleted.

## Data
- Type (`src/shared/tickets.ts`):
  - `export interface NextLaneRule { rule: string; laneId: string }`
  - `SwimLane.nextLaneRules?: NextLaneRule[]`
  - `Ticket.nextLaneRules?: NextLaneRule[]`
- Column `next_lane_rules_json TEXT` on `swim_lanes` and `tickets`:
  - `schema.ts`: add it to both `CREATE TABLE`s and to the add-column migration list (next to `next_lane_id` / `move_rules`, line ~238).
  - `rowMappers.ts`: parse on read. Null, invalid JSON or a non-array gives `undefined`. Drop entries that aren't `{rule: string, laneId: string}`. Write `JSON.stringify` or null when empty.
  - `stateRepository.ts`: add it to the lane upsert (~1104) and the ticket upsert (~1401).
  - `ipcValidators.ts`: add `nextLaneRules: true` to `TICKET_PATCH_FIELDS` and `LANE_PATCH_FIELDS`. Validate it as an array of `{rule: string, laneId: string}` objects. Reject anything else.
- Older DBs: the column is null, so there are no rules.

## Shared logic (`src/shared/board.ts`)
- `usableNextLaneRules(rules, board, currentLaneId): NextLaneRule[]` keeps rows whose trimmed rule is non-empty and whose `laneId` is a lane on the board or `UNASSIGNED_LANE_ID`, and isn't `currentLaneId`.
- `routedNextLaneRules(ticket, lane, board): NextLaneRule[]` = usable ticket rules, then usable lane rules, in precedence order.
- `removeLaneFromBoard` (~425): also filter rule rows pointing at the deleted lane, from every lane (incl. `unassignedLane`) and every ticket. Reuse the existing `withoutNextLane` / `withoutLane` mappers by extending them. Don't add a parallel pass.
  - Its disarm check (`targetBefore !== targetAfter`) stays as is, because rules don't change `effectiveNextLaneId`.

## Prompt (`src/shared/agents.ts`)
- New `nextLaneRulesInstruction(ticket, lane, context)` next to `moveRulesInstruction`. It is local-only and slots into `sections` right after `moveRules`. It returns `''` when `routedNextLaneRules` is empty.
- `ticketAgentPrompt` needs the board lanes, which come from `context.lanes` (already passed for `{{next_lane}}`). Use them for lane names and the on-board check.
- Text shape:
  ```
  Next Lane rules: pick where this ticket goes next. Check the rules in order; the first one that matches wins.
  1. If <rule> → move to <lane name> (<lane id>)
  2. ...
  If none match, leave the Next Lane as it is (<resolved default name>).
  When one matches, set it before you move or complete the ticket:
  sqlite3 '<db>' 'UPDATE tickets SET move_to_lane_id = '<id>', updated_at = strftime(...) WHERE id = '<ticket id>';'
  If you move the ticket yourself, move it to that lane.
  ```
  - Give one command template with a `<lane id>` placeholder, or one command per row. Pick whichever reads cleaner, using the same `sqlStringLiteral` / `shellQuote` helpers as `moveRulesInstruction`.
- `{{next_lane}}` tokens are unchanged (they still show the default target).

## UI
Shared component `src/components/board/NextLaneRulesTable.vue`. Props: `rules`, `lanes` (selectable targets), `excludeLaneId`. Emits `update:rules`.
- Header row: **Rules** | **Next Lane**.
- Each row: text input (rule, saved on `change`), select (None, No status, every lane except `excludeLaneId`), and a delete button (×, `aria-label="Delete rule"`).
- **+ Add rule** button appends `{rule: '', laneId: ''}`.
- ⓘ InfoTip: "The agent checks these in order and sends the ticket to the first lane whose rule matches. Ticket rules come before lane rules. No match → Next Lane."
- Lane settings modal (`LaneSettingsModal.vue`, ~line 615): a new block under the Next Lane select, with an `<hr>` above it and the caption "Next Lane rules". It is gated by the same `showsLaneField('nextLane', …)` and saves via `editLane(lane, { nextLaneRules })`. It covers the unassigned (No status) lane too.
- Ticket modal (`TicketModal.vue`, "When it's done" group, ~line 832): its own section below the Next Lane / Move rules rows, with an `<hr>` above it and the caption "Next Lane rules". It is gated by `!hidesModalField('nextLane')` and saves via `editTicket(ticket, { nextLaneRules })`. `excludeLaneId` = the ticket's current lane.
- The existing Next Lane select is unchanged. A hand pick is still the override.

## Copy paths
- Ticket clone (`cloneTicketOnBoard`): copies `nextLaneRules`. Deep-copy the rows like `checklist`.
- Workflow save / clone / switch: `lanes_json` is `SELECT *` lane rows, so the column travels with no code change. Add a test to prove it.
- Swimlane Store add (`addLaneFromStore`, ~790): filter `next_lane_rules_json` rows to lanes on the target board (or No status), the same way `next_lane_id` is filtered.

## Tests
- `board.test.ts`:
  - `routedNextLaneRules` returns ticket rules before lane rules, in row order.
  - It drops empty rule text, empty lane, the current lane and off-board lanes.
  - `removeLaneFromBoard` drops rows pointing at the removed lane on lanes, the unassigned lane and tickets.
  - `cloneTicketOnBoard` copies the rows without sharing references.
- `agents.test.ts`:
  - The section is absent with no usable rules and present with them, with ticket rows listed before lane rows.
  - It names the default Next Lane as the fallback.
  - It is absent for remote runs.
- `stateRepository` test:
  - Ticket and lane round-trip.
  - A DB without the column migrates and loads with no rules.
  - Workflow save → switch keeps lane rules.
  - Store add filters off-board rows.
- `ipcValidators` test: rejects a non-array and malformed rows, and accepts valid rows.

## Docs
`feature-map.md`:
- 3.8 Ticket modal: describe the Next Lane rules section. Add Next Lane rules to the clone copy list.
- 3.9 Lane settings modal: the Next Lane rules table.
- 4.2 Storage: list the new column if the section lists columns.

## Out of scope
- Graph view (`TicketGraph.vue`) edges for rule routes. It keeps drawing only the default Next Lane. Multi-edge drawing is a follow-up.
- The app matching rules itself.
- Changes to the Move rules gate (`tickets.move_rules`).
- Remote-run routing.
- New ticket modal rules entry. Add them after creation in the ticket modal.

## Acceptance (from ticket)
- Two columns, Rules | Next Lane. Free-text rule and a lane dropdown per row. Rows can be added and deleted. Empty rows are ignored.
- Rules appear in lane settings and in the ticket modal, each in its own separated section.
- The default Next Lane is the fallback. Precedence is as above.
- The lane agent evaluates the rules through the prompt section and writes `move_to_lane_id`. The existing auto-move handles the move.
- A deleted lane's rows are dropped. Workflow save/clone and ticket clone copy the rows.
- Persistence, migration, IPC, tests and feature-map are updated as listed.
