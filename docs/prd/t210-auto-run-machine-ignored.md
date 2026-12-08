# PRD — #210 BUG: Auto Run ignores the selected machine

Branch: `t210-bug-sessions-are` · Worktree: `.worktrees/t210` · Labels: bug · Design: not needed (no UI change)

## Problem

Auto Run confirm dialog → "Ticket agents run on" → PC → Run. Every ticket tab opens on this Mac. The pick is also not remembered as the lane default.

## Evidence (prod DB, read 2026-12-04, after the 22:12Z PRD-lane run of #205–#210)

- `tickets.machine = ''` and `agent_run_json.host` absent for #205–#210 (terminal mode, ghostty, lane `prd`) → launched local
- `swim_lanes.auto_run_host = ''` and `orchestrator_host = ''` on **every** lane of this board
- `user_settings.remote_repo_paths` **does** hold paths for `pc` and `pc-win` on this project → the dialog's `RemotePathField` was shown and saved, i.e. PC *was* picked in the dialog at some point
- So: the remote-path write landed, but neither the lane write (`autoRunHost`) nor the launch (`launch.machine`) saw the pick

## Static trace (main @ 90b4e1e) — every hop reads correct

| Hop | File | Reads pick from |
|---|---|---|
| Select | `src/components/board/MachineSelect.vue` | `@change` → `update:modelValue` |
| Dialog | `src/components/board/AutoRunConfirmModal.vue:51,98` | `laneMachine` ref → `picks.machine` |
| Remember | `src/views/BoardView.vue:345 rememberMachines` | `editLane(lane, { autoRunHost })` |
| Launch | `src/views/BoardView.vue:356 machineForRun` → `launchOnMachine` (`src/shared/autoRun.ts:184`) | `picks.machine` |
| Record | `src/stores/agentRuns.ts:271` | `launch.machine` → `agentRun.host` |
| Main | `electron/ipcHandlers.ts:746 machineRefOf` → `sshTabCommand` | `ticket.machine` (the launch entry, validated in `ipcValidators.ts:14`) |
| Persist | `electron/storage/stateRepository.ts:1098 upsertLaneRow` | writes `auto_run_host` |
| Full-auto handoff | `src/stores/agentRuns.ts:178` | `toLane.autoRunHost` (persisted lane default only — no dialog) |

Root cause is not visible statically → needs a live repro (dev build, isolated DB, a fake ssh-config host).

## Hypotheses, in order to check

1. **Run did not come from the dialog.** The #205–#210 runs may be full-auto handoffs (`startFullAutoHandoffs`) or orchestrator-triggered, which use `toLane.autoRunHost` — empty because of (2)/(3). Check how the 22:12Z run was started; if so the user-visible bug is really "the dialog pick is never persisted to the lane".
2. **`picks.machine` is `''` at confirm.** Dialog remounted/reset before Run (e.g. board reload after the remote-path save re-renders `BoardView` / re-creates the modal), or `MachineSelect` `:value` binding loses the option when `machines.remoteOptions` re-renders after `loadOnce()`. Log `picks` in `confirmAutoRunLane`.
3. **Lane write lost.** `editLane` patch for `autoRunHost` is dropped or overwritten — e.g. a later full-board save from a stale snapshot, or workflow sync (#204, `sharedWorkflowLanes` strips `MACHINE_LANE_COLUMNS`) re-applying lanes with `auto_run_host = ''`. Check `orchestrator_host` too — also empty on every lane.
4. **Terminal vs headless** path difference — both use `machineForRun`; verify headless with the same repro.
5. Ticket `machine = 'local'` override — ruled out (DB shows `''`).

## Requirements

- R1 A remote pick in the Auto Run dialog launches every ticket **without its own Machine** on that machine — terminal and headless paths.
- R2 Tickets with their own Machine keep it; dialog keeps listing them ("#N runs on X").
- R3 The pick is saved as the lane default (`swim_lanes.auto_run_host`) and survives reloads, workflow sync and later board saves; the next dialog opens on it.
- R4 Full-auto handoffs into that lane then use the saved default (follows from R3).
- R5 `agent_run.host` records the machine; card shows "last run on PC".
- R6 Fix at the shared root — whichever hop drops the value — not a per-caller patch.

## Acceptance criteria

- Live repro on an isolated DB copy (see memory: drive app via CDP) reproduces the bug on main, passes on the branch
- Dialog → PC → Run → each ticket tab's command is `ssh … pc …` in PC's remote path/worktree
- DB after run: lane `auto_run_host = 'pc'`, each ticket `agent_run_json.host = 'pc'`
- Reopening the dialog shows PC preselected; app restart keeps it
- Ticket with Machine = Local (force) still runs local in the same batch
- Regression test: confirm picks `{ machine: 'pc' }` → `launch.machine === 'pc'` for a ticket without its own machine, and lane patch carries `autoRunHost: 'pc'`; plus a test for whichever hop is found to drop it (persistence or remount)

## Out of scope

- Orchestrator machine (`orchestratorHost`) — fix only if the same root cause drops it (it is also empty on every lane; verify, note in PR)
- New UI

## Refs

- `docs/prd/t162-auto-run-vps-machine.md`, `docs/prd/t167-auto-run-ssh-machine.md`, #165 orchestrator machine

## Findings (live repro, isolated DB, 2026-12-04)

- Dialog path works: pick `pc` → Run → `launch.machine = 'pc'`, `swim_lanes.auto_run_host = 'pc'`; survives outside DB writes while the dialog is open. Picking alone already saves the remote repo path, so that evidence only proves a pick, not a run
- Root cause 1 — `startFullAutoHandoffs` placed each ticket with `effectiveMachine(ticket, toLane)`: a ticket Auto Run on PC moved by its agent into a lane without a machine (PRD, In Development) opened locally, away from its remote worktree. Matches prod: the PRD and In Development runs carry no host. Fix: a lane left on Local falls back to the ticket's last run host
- Root cause 2 — `activateWorkflow` / `replaceLiveLanes` restored lanes from the workflow snapshot, blanking `auto_run_host` / `orchestrator_host` on every lane (matches prod: empty on every lane, snapshots empty too). Fix: machine columns carry over by lane id and no longer count as unsaved workflow edits, like the store sync already does
