# PRD — Ticket #238: Headless Auto Run can run the lane orchestrator

## What we're building
An option in Headless Auto Run to also start the lane's orchestrator as a background (`-p`) agent. It runs next to the headless ticket agents, and they reach each other through the agent protocol (`--name` + SendMessage / ListAgents). No terminal tabs are needed for any of it.

## Who it's for
Users who run Auto Run in Headless mode on lanes where the orchestrator does the work, such as In Dev Env (merge → release → Done). It also covers anyone who wants a lane handled end to end in the background without a pile of terminal tabs.

## Problem it solves
Headless Auto Run starts only ticket agents and never the orchestrator. When a lane prompt says "Wait for a message from the agent orchestrator", the agent is also told "No orchestrator is watching this ticket", so every ticket ends blocked. Seen 2026-12-10 on In Dev Env: #216, #235 and #237 all ended blocked. The modal also hides the Orchestrator column in headless mode, so the user has no way to pick one. The gap has been there since #181 and is not a regression from #234.

## Decisions (made by the user, 2026-12-10)
- D1 Messaging: use the agent protocol (SendMessage / ListAgents). Resume-by-sessionId and DB-state-driven lanes are dropped.
- D2 Machine: the orchestrator runs on whichever machine the user picks in the modal, local by default, the same as for ticket agents.
- D3 Only agents with `sessionNameArgs` (Claude Code today) can be picked as a headless orchestrator. Codex has no SendMessage.

## How it should work

### UI
- R1 `AutoRunConfirmModal.vue` and `AutoRunDefaultsSettings.vue` stop hiding the Orchestrator agent/model column when Headless is picked (drop `v-if="!isHeadless"`).
  - In headless mode, the list offers only agents with `sessionNameArgs`, plus "None".
  - "None" (the default) keeps today's behaviour exactly.
- R2 The orchestrator machine pick is honoured in headless mode. Remove the forced `LOCAL_MACHINE` (`AutoRunConfirmModal.vue:86`) and the empty `orchestratorMachinesInRun` (`:42`).
- R3 While a headless orchestrator runs, the board shows it on the lane (running, finished or failed, plus its output) and offers a Stop control.

### Launch
- R4 When an orchestrator is picked, `autoRunLaneHeadless` (`src/stores/agentRuns.ts`) starts one headless orchestrator run for the lane, next to the ticket runs. It reuses the orchestrator prompt and the name that the terminal path builds (`BoardView.vue:546`, `agentRuns.ts:229`).
- R5 Headless runs get `--name` (`electron/agentRun.ts`, where today only `headlessArgs` is used):
  - ticket runs use `ticketSessionName` (`<N>-<Lane>`)
  - the orchestrator run uses `orchestratorSessionName`
- R6 `buildHeadlessAutoRunEntry` (`src/shared/autoRun.ts:329`) passes `orchestratorName` when an orchestrator runs. The prompt then names it and drops the `NO_ORCHESTRATOR_INSTRUCTION` line.
- R7 The orchestrator run is not subject to the 30-minute headless timeout, because its polling loop runs longer than that. Stop (R3) and the end of its own turn are what end it.

### Prompts
- R8 Headless ticket prompts that wait for the orchestrator tell the agent to keep waiting with tool calls (a poll or Monitor loop) and not to end its turn. A `-p` process exits when its turn ends, and after that it can't be reached.
- R9 The orchestrator prompt gets headless wording in place of tab-specific steps:
  - "Close each ticket's session tab" → skip; headless runs end on their own
  - "its tab is gone while still in the lane" → check the ticket's `agent_run_json` status instead
  - "Leave your own tab open" / "Never … close your own tab" → "Finish your turn once every ticket has left the lane"

## Acceptance criteria
- With Headless picked, the Orchestrator column is visible and an agent/model can be picked.
- Headless Auto Run on In Dev Env with merged-PR tickets: the orchestrator runs headless, releases the batch and moves the tickets to Done.
- Ticket prompts in that run name the orchestrator and do not include the "No orchestrator is watching" line.
- Headless with Orchestrator = None behaves exactly as it does today.
- A running headless orchestrator shows on the board and can be stopped.
- Tests: `autoRunLaneHeadless` launches the orchestrator when one is picked, and there is a prompt snapshot for headless + orchestrator.
- Manual run on an isolated DB copy: headless Auto Run on In Dev Env works end to end.

## Risks / notes for development
- `--name '<N>-<Lane>'` makes headless runs match `TICKET_SESSION_PATTERN` (`electron/metrics.ts:187`), so they count as ticket agents in metrics. That is accepted as correct: they are ticket agents.
- Permission modes: a peer in a different mode may hold messages for approval, and a headless run can't approve them. A probe from auto mode to acceptEdits delivered fine; other combinations are untested [~70% confidence]. Keep the orchestrator and ticket runs in the same mode (`acceptEdits`, from `headlessArgs`).
- If the orchestrator and ticket agents run on different machines, messages probably need Remote Control [~75% confidence; untested headless]. Default to local and note the limit in the UI hint.
- Store the orchestrator run record per lane (a lane-level record shaped like a ticket `agentRun`). Don't attach it to any one ticket.

## Out of scope
- Orchestrator support for agents without SendMessage (codex).
- Resuming sessions by sessionId.

## Branch / worktree
- Branch: `t238-headless-auto-run`
- Worktree: `.worktrees/t238`
