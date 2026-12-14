# PRD — #266 Ticket modal updates

Branch `t266-ticket-modal-updates` · worktree `.worktrees/t266` · labels ui, feature

## Verdicts
- PRD required: yes. Nine UI changes in one modal, plus a data change (ticket Next Lane select → Next Lane rules) that touches move resolution in `src/shared/board.ts`, `moveRules.ts`, `agents.ts` and the Auto Run flow in `BoardView.vue`
- Design lane: not needed. The ticket says "Design needed: light", but every change is a removal or reuses a component that already exists (`AutoRunConfirmModal`, `NextLaneRulesTable`). The layout rules below cover it. Next lane: In Development

## What we're building
A simpler ticket modal:
- Footer: drop the redundant "Done" button and the "⌁ Run in <terminal>" button. "▶ Run" opens the Auto Run modal for this one ticket
- Body: the Action Item List (renamed from Checklist) and Time in lanes stay out of the way until they're useful
- Routing: one per-ticket control (Next Lane rules) replaces three overlapping ones (Next Lane select, Move rules textarea, Move rules pass checkbox)

## Who it's for
The board owner, who opens tickets all day to read, edit and launch agents. The agents that read ticket routing (Next Lane rules, `NEXT LANE:` report) also benefit.

## Problem it solves
- Footer noise: "Done" and "Cancel" both just close, since edits already save on change. "Run" and "Run in <terminal>" are two launch paths with different options, and neither one matches the lane Auto Run the user actually relies on (machine, agent, model, terminal, worktrees)
- Clutter: an empty Checklist section and the Time in lanes table show on every ticket
- Routing confusion: a ticket's destination can come from the Next Lane select, the Move rules text and Next Lane rules, all in one "When it's done" group. Live data (2026-12-13): 24 tickets use `move_to_lane_id`, 0 use `move_rules`, 1 uses `next_lane_rules_json`

## How it should work

### 1. Footer (`TicketModal.vue` ~:1020-1064)
- Remove `<button @click="emit('close')">Done</button>`. Cancel and the header ✕ still close; edits keep saving on change
- Remove the "⌁ Run in <terminal>" button and its `openTicketRunInBlocker` hint `<p>`. Delete `openTicketInShell` / `openTicketRunInBlocker` if nothing else uses them
- Keep: Delete, Cancel, ⏯ Resume (when `ticketCanResume`), ▶ Run
- Footer order after the change: `Delete …… Cancel · ▶ Run · ⏯ Resume`

### 2. ▶ Run opens Auto Run for this ticket
- Click: the TicketModal emits `autoRun` with the ticket. BoardView closes the ticket modal and opens `AutoRunConfirmModal` with `lane = the ticket's current lane` and `tickets = [ticket]`
- BoardView state goes from `autoRunConfirmLaneId` to `{ laneId, ticketIds?: string[] }`. With `ticketIds` set, `confirmAutoRunLane` launches exactly those tickets instead of `autoRunSplit(lane).runnable`; skipped-ticket handling (`splitRunnable`) still applies to that list. Lane Auto Run (no `ticketIds`) stays as it is
- Confirm starts the run (headless or terminal, as picked). Close/Cancel returns to the board, not to the ticket modal
- Disabled state and tooltip stay as today: agent already running, live agent in the lane, `openTicketRunBlocker`
- The old in-modal background `runTicketAgent` path is no longer reachable from the modal. Remove it from the modal; keep the store function if other callers use it

### 3. Action Item List (was Checklist)
- Rename the label everywhere the user sees it: the modal `<summary>` ("Action Item List"), the `TICKET_MODAL_FIELDS` label in `src/shared/preferences.ts:43`, and the card-field label `Checklist progress` → `Action Item progress` (`preferences.ts:11`) for consistency. Field ids (`checklist`), DB column `checklist_json` and agent prompt wording stay
- Shown only when `ticket.checklist?.length >= 1` (and the field isn't hidden in Display settings). Hidden when empty, which also hides the "add item" input
- Agents keep adding items through `checklist_json`; the section appears once an item exists

### 4. Time in lanes hidden by default
- Add `'laneTimes'` to the default `hiddenModalFields` (`preferences.ts:130`). Users re-enable it in Display settings
- Existing boards: `getBoardPreferences` spreads saved prefs over the defaults, so a saved `hiddenModalFields` array replaces the default (checked against `preferences.ts:138`). To hide it on existing boards too, apply it once: add `knownModalFields` (same pattern as `knownCardFields`). When `laneTimes` isn't in a board's `knownModalFields`, add it to `hiddenModalFields` once and record it as known. Later toggles stick

### 5. "When it's done": Next Lane rules only
- Remove the ticket Next Lane `<select>` (:945-972), the "Move rules" textarea + label (:974-980) and the "Move rules pass" checkbox (:982-993)
- The group keeps its caption "When it's done" and contains only `NextLaneRulesTable`. Show the group unless the `nextLane` field is hidden
- Lane-level Next Lane (Lane settings) stays and is the fallback when no ticket rule applies

### 6. NextLaneRulesTable changes (shared with Lane settings)
- Always render at least one row: no rules → one empty placeholder row (`{rule:'', laneId:''}`) that is not saved until it has text or a lane
- Rule field becomes a `<textarea rows="1">` with `resize: vertical`, saved on `change` like now
- Validation runs on every edit. Errors show inline under the offending row (`field-hint field-error`); the table emits only valid rows:
	- Ignore rows with empty text and no lane (placeholder)
	- Exactly 1 meaningful rule: text may be empty, lane required
	- More than 1 rule: every rule needs non-empty text → "Add a rule, or remove this row"
	- More than 1 rule: no two rules may point to the same Next Lane → "Another rule already goes to <lane>"
	- A rule with text and no lane → "Pick a Next Lane"
- On an invalid state, keep the user's rows on screen (don't snap back) and don't emit until valid
- InfoTip copy update: "Checked in order; the ticket goes to the first lane whose rule matches. One rule with no text = always go there. No match → the lane's Next Lane."

### 7. Routing semantics (`src/shared/board.ts`)
- A ticket with exactly one rule whose text is empty = an unconditional ticket Next Lane. `effectiveNextLaneId` resolves it in place of `moveToLaneId`: `(that rule's laneId, unless it's the current lane) ?? lane.nextLaneId`
- `usableNextLaneRules` keeps dropping empty-text rules, so prompt rules (`routedNextLaneRules`) list only real conditions
- The "stale override naming the current lane falls through" behavior stays

### 8. Migration of existing data
- One-time storage migration: for tickets with `move_to_lane_id` set and empty `next_lane_rules_json`, write `[{"rule":"","laneId":<move_to_lane_id>}]`. Keep the `move_to_lane_id`, `move_on_complete`, `move_rules`, `move_rules_passed_lane_id` columns (no destructive migration)
- After the migration, the modal no longer writes `moveToLaneId` / `moveOnComplete`. Arming stays opt-in: only Full auto (ticket/lane) arms the Next Lane move, as today
- Other `moveToLaneId` writers (`NewTicketModal.vue` :17/:90, `stores/projects.ts`, `orchestrator.ts`, `tickets.ts`) either write the single-empty-rule form or are left alone if they only read. The dev phase audits each
- Drop Move rules gating: `moveRules.ts` gating and `agents.ts` `moveRulesInstruction` stop applying. An existing `move_rules` value is ignored (0 tickets use it)

## Acceptance criteria
- [ ] Footer has no "Done" and no "⌁ Run in …"; Cancel and ✕ close; edits persist
- [ ] ▶ Run closes the ticket modal and opens Auto Run for that ticket only (count = 1, its lane); confirm launches just that ticket; close returns to the board
- [ ] Section reads "Action Item List"; Display settings label reads "Action Item List"
- [ ] Action Item List is hidden with 0 items and shown with ≥1
- [ ] Time in lanes is hidden by default and can be turned on in Display settings
- [ ] No ticket Next Lane select, no Move rules textarea, no Move rules pass checkbox
- [ ] A ticket without rules shows one empty rule row
- [ ] Rule text field is a vertically resizable textarea
- [ ] Validation: a single rule may have empty text; with >1 rules empty text errors; duplicate Next Lanes error; invalid rows aren't saved. Same in Lane settings
- [ ] A ticket that had `moveToLaneId = X` (no rules) shows one rule `("", X)` and still moves to X on completion / ▶ Run success
- [ ] Lane Next Lane is still the fallback when a ticket has no rules

## Tests
- `TicketModal.test.ts`: footer buttons, `autoRun` emit, Action Item List visibility + label, no Next Lane select / Move rules
- `NextLaneRulesTable` (new test file): placeholder row, validation cases, textarea
- `preferences.test.ts`: `laneTimes` in default `hiddenModalFields`, renamed label
- `board` tests: `effectiveNextLaneId` with a single empty-text rule, with the current-lane rule, and the fallback
- `moveRules` / `agents` tests: gating removed
- `AutoRunConfirmModal.test.ts` / BoardView: ticket-scoped confirm launches only the given ticket
- Migration test: `move_to_lane_id` → rules JSON, existing rules untouched

## Out of scope
- Lane settings "Next Lane" select
- Auto Run modal internals (fields, defaults)
- Dropping DB columns
