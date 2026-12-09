# PRD — #220 Remote machine runs honor Next Lane rules

Branch: `t220-remote-machine-runs` · Worktree: `.worktrees/t220`
Status: PRD (open questions: 0) · Labels: feature, agents · Follow-up to #218 (PR #256)

## Problem
`ticketAgentPrompt` builds the Next Lane rules section only for local runs (`src/shared/agents.ts:353`, `const nextLaneRules = isLocal ? … : ''`). The section carries a `sqlite3` command, and a remote agent can't reach the tracker DB. The remote prompts also say "Ignore any instruction to update or move the ticket" (`remoteRunInstruction` / `sameHostOrchestratorInstruction`, agents.ts:193-197). So a ticket run on a remote machine always goes to its default Next Lane, whatever rules are set.

## Goal
Remote runs evaluate Next Lane rules too. The agent reports its pick in its output. The app, running locally, checks the pick and writes it to `tickets.move_to_lane_id` before the completion auto-move runs.

## Decisions
- **The agent picks, the app writes.** A remote agent gets the same rule list as a local one, but no `sqlite3` command. Instead it prints one line: `NEXT LANE: <lane id>`, or `NEXT LANE: none` when no rule matches. The app reads that line from the headless run output and writes the override.
- **Precedence is unchanged.** The rows and their order are the same as for local runs: `routedNextLaneRules(ticket, lane, board)` gives ticket rules first, then lane rules, and the first match wins. Without a match, the ticket's override, then the lane's Next Lane, apply as before (`effectiveNextLaneId`, unchanged).
- **Only listed targets count.** The reported id has to be one of the `laneId`s in `routedNextLaneRules(...)` for the lane the run started in (`agentRun.laneId`). This is the same set the prompt listed, worked out again from the board at the end of the run. An unknown or off-board id, a rule removed mid-run, `none`, garbage or a missing line all leave `move_to_lane_id` as it is, so the default Next Lane applies.
- **Same lane guard as local.** The local SQL only writes `WHERE lane_id = <prompt lane>`. The app does the same: the override is written only when the ticket is still in `agentRun.laneId` when the run ends. A ticket dragged elsewhere mid-run is left alone.
- **Only successful runs are applied.** The line is used only when `result.succeeded` is true. Blocked, failed or interrupted runs write nothing, because they don't complete the ticket anyway, and a half-finished run's pick shouldn't persist.
- **Arming is unchanged.** Writing `move_to_lane_id` never sets `move_on_complete`. An unarmed ticket gets its target set but doesn't move (same as #218 and as a hand pick).
- **Local runs are unchanged.** They keep the `sqlite3` command and get no report line. The app doesn't parse local output, because the local agent already wrote the DB, and parsing on top of that could give two sources of truth.
- **Terminal remote runs (⌁ Run in / terminal Auto Run / Full auto handoff in a tab): auto-apply is out of scope.** This resolves the open question. Terminal runs have no captured output: `autoRunLane` records `agentRun.output = ''`, and a run ends only through tab liveness (`reconcileAgentRuns` → interrupted or closed out). It never completes through `updateTicket(…, true)`, so there is nothing to parse and no completion hook to write before. The orchestrator can't relay the pick either:
  - A same-host orchestrator is remote as well and can't reach the DB (`sameHostOrchestratorInstruction`).
  - A local orchestrator gets no messages from remote agents (`remoteRunInstruction` says "send no messages").

  Remote terminal runs still get the rules section and print the `NEXT LANE:` line, so whoever watches the tab can see where the ticket should go and pick it by hand in the Ticket modal. A remote ticket in a tab is moved by hand today anyway. Capturing remote tab output, for example a run log file pulled over ssh on tab close, is a possible follow-up ticket and isn't part of #220.

## Prompt (`src/shared/agents.ts`)
- Split `nextLaneRulesInstruction` into a shared header and rule lines, plus a tail for each placement:
  - Local (unchanged): the `sqlite3` UPDATE command + "If you move the ticket yourself, move it to that lane."
  - Remote: a report tail, replacing the command:
    ```
    Next Lane rules: pick where this ticket goes next. Check the rules in order; the first one that matches wins.
    1. If <rule> → move to <lane name> (<lane id>)
    ...
    If none match, leave the Next Lane as it is (<default name>).
    You can't update the tracker from this machine, so report your pick instead. Near the end of your reply, before any RUN STATUS line, print exactly one line:
    NEXT LANE: <lane id>
    using the matching rule's lane id, or "NEXT LANE: none" if no rule matches.
    ```
- `ticketAgentPrompt` line 353: `const nextLaneRules = nextLaneRulesInstruction(ticket, lane, context, nextLane, { remote: !isLocal })`. The `''` result when there are no usable rules stays, so a remote prompt without rules is byte-identical to today's.
- Wording of `remoteRunInstruction` / `sameHostOrchestratorInstruction`: change "Ignore any instruction to update or move the ticket" to "Ignore any instruction to update or move the ticket yourself (report a Next Lane pick instead, if asked above)". Without this, the remote notice reads as cancelling the report. Keep the rest of the text.
- Placement: the headless runner appends `RUN_STATUS_INSTRUCTION` after the prompt, and `reportsBlocked` reads only the **last** non-fence line. So the `NEXT LANE:` line has to come before `RUN STATUS:`, and the prompt says so. `RUN_STATUS_INSTRUCTION` and `reportsBlocked` are unchanged.

## Parsing (`src/shared/board.ts`, next to `routedNextLaneRules`)
- `export const NEXT_LANE_REPORT_PATTERN = /^[\s*`_>-]*NEXT LANE:\s*[*`]*\s*([^\s*`]+)[\s*`.]*$/i`. The decoration it allows matches the leniency of `BLOCKED_MARKER_PATTERN` (bold, inline code, quote or list markers).
- `export const reportedNextLaneId = (output: string, allowedLaneIds: string[]): string | undefined`
  - It scans the lines, skips fence lines, and takes the **last** line that matches (an agent may restate its pick).
  - It returns the captured id only when it's in `allowedLaneIds` (exact, case-sensitive match). `none` and everything else give `undefined`.
- The app never evaluates rule text. It checks membership only.

## Applying (`src/stores/agentRuns.ts` `runTicketAgent`)
- `▶ Run`, headless Auto Run (`autoRunLaneHeadless`) and headless Full auto handoffs all pass through `runTicketAgent`, so this is the only place that changes.
- After the result arrives, when `remote` is set and `result.succeeded`:
  1. `const board = store.board(projectPath)`, `const ticketNow = board.tickets.find(id)`, `const runLane = boardLaneById(board, runningRecord.laneId)`.
  2. `const allowed = routedNextLaneRules(ticketNow, runLane, board).map((row) => row.laneId)`.
  3. `const pick = ticketNow?.laneId === runningRecord.laneId ? reportedNextLaneId(result.output, allowed) : undefined`.
- Merge `{ moveToLaneId: pick }` into the **same** `store.updateTicket(projectPath, ticket.id, { agentRun, …(pick ? { moveToLaneId: pick } : {}) }, result.succeeded)` call. The override then lands in the same board update that `completionMoves` evaluates, and `effectiveNextLaneId` sees it. This doesn't add a second save or a race with the auto-move.
- Optional notice: when a pick moved the ticket, the existing completion-move notice already names the lane. Nothing new is needed.

## Data / IPC
None. `moveToLaneId` is already an allowed ticket patch field (`ipcValidators.ts` `TICKET_PATCH_FIELDS`) and maps to `move_to_lane_id`.

## Tests
- `src/shared/agents.test.ts`
  - The remote prompt with usable rules has the rules section: same rows, ticket rows before lane rows, the default-lane fallback, the `NEXT LANE:` report instruction, and no `sqlite3` / DB path.
  - The remote prompt with no usable rules has no section (unchanged).
  - The local prompt is unchanged: it still has the `sqlite3` command and no `NEXT LANE:` report line. Update the #218 test "absent for remote runs" to the new expectation.
  - The remote notice mentions the report exception.
- `src/shared/board.test.ts` `reportedNextLaneId`
  - It accepts a valid id, a decorated line (`**NEXT LANE:** \`id\``), and a line inside or after a code fence.
  - The last of several lines wins.
  - It rejects an unknown id, the current lane / an off-board id (not in the allowed list), `none`, an empty value, garbage (`NEXT LANE: In Dev please`), and a missing line.
- `src/stores/agentRuns.test.ts` (projects store harness)
  - A remote successful run that reports a routed lane writes `moveToLaneId`. With `moveOnComplete` armed, the ticket ends up in the reported lane, not the default Next Lane.
  - Unknown id / missing line → the default Next Lane move.
  - A blocked or failed remote run → no `moveToLaneId` write.
  - A ticket dragged out of the run lane mid-run → no write.
  - A local run with a `NEXT LANE:` line in its output → ignored (no write from the app).
  - Unarmed + reported pick → `moveToLaneId` set, the ticket stays put.

## Docs
- `feature-map.md`:
  - 3.8 (Next Lane rules bullet): "Remote headless runs report their pick (`NEXT LANE: <id>`) and the app writes it. Remote terminal runs print it only."
  - 3.11 (remote prompt sentence, line ~612): replace "drops … " with "carries Next Lane rules as a report-back line instead of sqlite3". Add the parse / validate / write step for headless remote runs.

## Acceptance criteria
- Remote headless runs (▶ Run / headless Auto Run / headless Full auto on a remote machine) honor Next Lane rules with the same precedence as local runs.
- Local runs are unchanged (they still write through sqlite3, and the app parses nothing).
- An unknown or off-board lane id, `none`, garbage or a missing line leaves the ticket on its default Next Lane. Blocked or failed runs write nothing.
- Writing the target never arms the ticket.
- Remote terminal runs print the pick only. Auto-apply is documented as out of scope.
- The tests above pass, and `feature-map.md` is updated (3.8 / 3.11).

## Open questions
None. The one open item (terminal remote runs) is decided above: they print the pick only, and auto-apply is out of scope and could be a follow-up ticket.
