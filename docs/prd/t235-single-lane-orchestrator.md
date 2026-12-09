# PRD — #235 One orchestrator per lane, polling or not

Branch `t235-bug-multiple-merge` · worktree `.worktrees/t235` · Design: not needed (no UI change, one notice string reused)

## What
Auto Run into a lane hands new tickets to the lane's orchestrator tab when one is already open, whether or not the lane polls. Today only polling lanes reuse; non-polling lanes (`prd`, `in-pr`, `in-production` on this board) stack a fresh `AUTORUN-ORCHESTRATOR-<LANE> · <project>` tab per Auto Run.

## Who
- The user running Full auto across many tickets: one orchestrator tab per lane to read and close.
- Ticket agents: they message "the lane orchestrator" by tab title; duplicates with identical titles make that ambiguous.
- Orchestrators themselves: duplicates watch and close the same tabs independently, and the prompt's "never close when more than one open tab matches the title" rule blocks them.

## Problem
`src/stores/agentRuns.ts` `autoRunLane()`:
```ts
const canReuseOrchestrator = runsAllLocal && lane !== undefined && orchestratorPollActive(lane)
const reusesOpenOrchestrator = canReuseOrchestrator && (await isTabOpen(targetId, builtOrchestrator?.title))
```
The open-tab check never runs for a non-polling lane, so every Auto Run launches another orchestrator. Added in 02a4fa7 on the assumption that a waiting orchestrator never sees later tickets.

That assumption no longer holds. The non-polling loop step (`orchestratorPollStep`, `src/shared/orchestrator.ts:360`) says: "Gather the state again only when a message from a ticket agent arrives." Gathering = the ticket query, and every pass "each ticket the ticket query shows in the {{lane_id}} lane joins" the followed list (V1/V2 prompt). So a waiting orchestrator adopts the new ticket the first time any ticket agent messages it. The prompt already states "while your tab is open the app hands later tickets to you instead of opening another" — the code just doesn't do it for non-polling lanes.

Secondary: `isTabOpen()` collapses `'unknown'` and IPC errors to `false`, so the caller can't tell "gone" from "can't tell".

## How it should work
1. `autoRunLane()` checks for the open lane orchestrator on every all-local launch, polling or not:
   - `canReuseOrchestrator = runsAllLocal && lane !== undefined` (drop `orchestratorPollActive(lane)`).
2. Liveness of the orchestrator tab title:
   - `alive` → pass `undefined` orchestrator to `projectTrackerApi.autoRunLane`; notice: `… (handed to the lane orchestrator already open) …` (existing string).
   - `gone` → launch as today.
   - `unknown` / IPC error → launch as today, and the notice says so, e.g. `plus an orchestrator tab (couldn't check for an open one)`. Minimal shape: have `isTabOpen` return the liveness value (`'alive' | 'gone' | 'unknown'`, error → `'unknown'`) instead of a boolean.
3. Remote launches (`runsAllLocal` false): unchanged, always launch. Out of scope.
4. Orchestrator prompt: V3 adds "a ticket whose agent messages you (`ticket #<N>`) joins them too, even if it already left this lane". Full auto agents message only after moving the ticket out, so the lane query alone misses them. Ticket agents now include `ticket #<N>` in every orchestrator message (`sessionIdentityInstruction`).
5. `feature-map.md` line ~634 (orchestrator per lane): update the reuse sentence if it mentions polling-only reuse.

## Acceptance
- Two Full auto moves into `in-pr` (poll off), first orchestrator tab still open → exactly one `AUTORUN-ORCHESTRATOR-MERGE-REQUEST-REVIEW · …` tab.
- Second launch notice contains `(handed to the lane orchestrator already open)`.
- Second ticket's agent messages the existing orchestrator; it re-gathers, lists the ticket, and closes its tab once the ticket leaves the lane.
- Orchestrator tab closed before the second move → a new orchestrator opens as today.
- Liveness `unknown` (Ghostty/iTerm report a missing title this way) → orchestrator launches, plain notice. Check error → launches, notice says the check failed.
- Polling lanes: unchanged.

## Tests (`src/stores/agentRuns.test.ts`)
- Replace "opens a new orchestrator when the lane never polls…" with: non-polling lane + `terminalTabsAlive` → `['alive']` → `autoRunLane` IPC call gets `undefined` orchestrator, notice has the hand-off text.
- Non-polling + `['gone']` → orchestrator launched.
- `['unknown']` (and rejected promise) → orchestrator launched, notice mentions the failed check.

## Out of scope
- Remote-machine orchestrator reuse.
- Retitling/merging duplicate orchestrator tabs already open.

## Open questions
None.
