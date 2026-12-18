# PRD — #281 Kill a running ticket agent session

Branch `t281-allow-a-running` · worktree `.worktrees/t281`

## Verdicts
- PRD required: yes. Touches process control (local + ssh), persisted run state, the headless retry path and two UI surfaces
- Design lane: needed. New destructive control on the ticket modal and card, plus confirm + busy/error states. Next lane after PRD: Design

## What we're building
A **Kill** action on any ticket whose agent run is `running`. It terminates the real agent process (terminal tab, headless child, or remote over ssh), then saves the run as `interrupted` so the ticket stops showing as running. Resume still works afterwards.

## Who it's for
Anyone running ticket agents from the board: a run that is stuck, looping, burning tokens, or started on the wrong ticket/lane needs stopping without hunting for the tab or a PID.

## Problem it solves
- Today the app only *reports* a running agent; there is no way to stop it from the ticket
- `TicketAgentRun` (`src/shared/tickets.ts:76`) has sessionId/mode/terminalId/tabTitle/host but no PID or handle
- Headless `runAgentProcess` (`electron/agentRun.ts:91`) builds the `execFile` child but keeps no reference, so nothing can kill it
- A dead run only flips to `interrupted` after tab loss or the 45 min stale window (`runIsOver`, `src/shared/autoRun.ts:201`)

## How it works

### Main process — `agent:kill-ticket-run`
- Payload `{ projectPath, ticketId, sessionId, machine?, remotePath? }`; validate sessionId as a UUID (same guard style as `isBackgroundId`)
- Resolve local vs remote with the existing `backgroundRunPlace` (`electron/ipcHandlers.ts`), as `agent:stop-background` does
- Headless in-flight run: main keeps `Map<ticketId, ChildProcess>` filled in `runAgentProcess`, removed on exit. Kill → `child.kill('SIGTERM')` and mark the attempt `killedByUser` so it is never retried and resolves as `interrupted`, not `failed`
- Every run (terminal, headless, remote): find PIDs whose args contain `--session-id <id>` or `--resume <id>` as a whole token
  - Reuse the `ps -axo pid=,args= -ww` parsing from `parseTicketAgentPids` (`electron/metrics.ts`); remote = same `ps` via ssh
  - Exact token match only: orchestrators and other tickets carry different session ids, so they cannot match
- SIGTERM → wait ~3 s → SIGKILL survivors → re-scan
- Returns `{ outcome: 'killed' | 'not-found' | 'failed', error? }`
  - `killed`: matches existed, none left after re-scan
  - `not-found`: nothing matched at the start (run already dead)
  - `failed`: kill errored, a match survived, or ssh unreachable

### Renderer — `killTicketAgentRun(ticket)` in `src/stores/agentRuns.ts`
- `killed` / `not-found` → persist `status: 'interrupted'`, `endedAt` now, guarded by `isSameRun` so a newer run is never overwritten; clear `agentRunning[ticket.id]`
- `failed` → keep `running`, surface the error (copy the `store.error` pattern from `agent:stop-background`)
- No lane move, no checklist change, no orchestrator notification

### Terminal tab
- The launch command already ends `; exit 0`, so the tab closes itself once the agent dies. No tab-closing code needed

### UI (Design lane to finalize)
- Ticket modal: Kill button next to Run/Resume (`src/components/board/TicketModal.vue`), only while status is `running`
- Card: kill action on the running badge or the card context menu (`src/components/TicketCard.vue`)
- Confirm dialog before killing; button shows busy while in flight; error inline on failure
- Reference: stop control in `HeadlessOrchestratorStatus.vue`

## Acceptance
- Local terminal run: agent process ends, its tab closes, card no longer shows running, badge reads `interrupted`
- Local headless run: child ends; saved `interrupted`; no auto-retry fires
- Remote (`host`) run: remote agent process ends via ssh; saved `interrupted`
- With 2 tickets running + a lane orchestrator, killing one ticket leaves the other ticket and the orchestrator running
- Kill failure (process survives, ssh down): error shown, run stays `running`
- Resume works on a killed run
- Unit tests: session-id PID matching (exact token, no prefix collisions, both `--session-id` and `--resume`); outcome → persisted status mapping; killed headless attempt not retried

## Decisions (defaults)
- Reuse `interrupted`; no new `killed` status
- Kill touches only the agent process; Next Lane move/checklist untouched
- Killing a ticket that an orchestrator is watching does not notify the orchestrator

## Out of scope
- Killing lane orchestrators from the ticket (already covered by `agent:stop-background`)
- Bulk "kill all" for a lane
