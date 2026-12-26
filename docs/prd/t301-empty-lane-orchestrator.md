# #301 — Auto Run on an empty lane opens its orchestrator

## What
▶ Auto Run on a lane with 0 runnable tickets starts that lane's orchestrator alone: no ticket tabs, no worktrees, no ticket writes. The orchestrator then watches the lane and picks up tickets handed in later.

## Who
Anyone running a board on Full auto who wants later lanes watched before the first ticket reaches them.

## Problem
- `confirmAutoRunLane` (`src/views/BoardView.vue`) returns early when `runnable.length === 0`. The dialog opens reading "Run 0 ticket agents, one per ticket", and Run then does nothing.
- An orchestrator can only start alongside a ticket, although its prompt already watches the lane, not a fixed list (`watchedTicketsWhere`, `src/shared/orchestrator.ts`).

## How it works
"Empty run" = a lane-level Auto Run with 0 runnable tickets: the lane is empty, filters hide every ticket, or every ticket is skipped because its agent is already running there.

1. ▶ tooltip and `aria-label` say it opens the orchestrator, not "Auto Run 0".
2. The dialog opens in orchestrator-only form:
	- Title: `Start <lane> orchestrator`.
	- Hidden: Ticket agents column, `--yolo`, worktree placement hint, "On another machine than the ticket agents" hint.
	- Shown: Orchestrator agent / model / machine, Sessions shell picker, Lead orchestrator checkbox, remote path fields and blockers for the orchestrator's machine.
	- "Same as ticket agent" / "Same as ticket model" have no visible referent here: name the agent and model they resolve to.
3. Run starts the orchestrator in a terminal tab or as a headless session, per the picks.
4. Already alive → reused, not duplicated. Same checks as today: tab title for terminals, background id for headless.
5. Lead box ticked → the Lead starts too, under today's rules, even when the lane orchestrator is reused.
6. The lane is held (`autoRunning`) during the launch and released after, as today.

### Notices
| Case | Text |
|---|---|
| Terminal, opened | `Auto Run opened the orchestrator in <terminal>[ on <machine>].` |
| Terminal, reused | `The <lane> orchestrator is already open in <terminal>.` |
| Terminal, open-tab check failed | `Auto Run opened the orchestrator in <terminal> (couldn't check for an open one).` |
| Headless, started | `Auto Run started the headless orchestrator.` |
| Headless, reused | `The <lane> headless orchestrator is already running.` |
| Headless, failed | `store.error` with today's failure text; no success notice |

Lead note and `Skipped #N…` notice are appended as today.

## Correction to the ticket's Idea-lane decision
The ticket said a lane with `orchestratorPollActive === false` has its orchestrator off, so an empty run should launch nothing. That flag means **never polls** (`∞` in lane settings), not off: `feature-map.md` says Auto Run still opens the orchestrator, and it waits for agent messages. So:
- A never-polls lane launches its orchestrator on an empty run like any other. The "orchestrator is off" notice is dropped.
- The only real "no orchestrator" is Headless + Orchestrator agent **None**. There, Run is disabled with the hint `Pick an orchestrator agent to start.`

## Implementation notes
- `src/views/BoardView.vue` `confirmAutoRunLane`: drop the early return for lane-level runs. Keep it for ticket-level runs (`autoRunConfirmRequest.ticketIds` set, ▶ Run in the ticket modal): if that ticket became skipped, show the notice only. Read `ticketIds` before the request is cleared. Launch helpers already map over `runnable`.
- `src/components/board/AutoRunConfirmModal.vue`: orchestrator-only form when `ticketCount === 0`.
- `src/components/board/BoardLanes.vue` `autoRunTooltip` + `aria-label`: wording for 0.
- `src/stores/agentRuns.ts`:
	- `autoRunLane`: notice text for empty `launches`; skip `projectTrackerApi.autoRunLane` when there is no ticket, orchestrator or Lead tab to open (orchestrator reused).
	- `autoRunLaneHeadless`: the `startable.length === 0` early return must let an empty `entries` with an orchestrator through. Non-empty `entries` that are all already running keep today's return.
- `electron/ipcHandlers.ts` `lane:auto-run` (:1065): throws `No tickets to run.` on `[]` today. Accept an empty array when an orchestrator or Lead launch is present; still reject a non-array, and `[]` with neither. Leave the worktree handler's identical guard (:1152) alone.
- Prompt unchanged. The default prompt handles no followed tickets (`0 when none`); a custom prompt that yields `number IN ()` is valid SQLite.
- `feature-map.md`: update ▶ Auto Run (3.4 lane header) and 3.11.

## Acceptance
- [ ] Empty lane: ▶ → dialog titled `Start <lane> orchestrator`, no ticket-agent fields.
- [ ] Terminal run opens exactly one tab (the orchestrator); no worktree created, no `agent_run_json` written.
- [ ] Headless run starts exactly one background session.
- [ ] Second empty run with the orchestrator alive opens nothing and shows the "already" notice.
- [ ] Lead box works on an empty run, both with a new and a reused lane orchestrator.
- [ ] Lane with only skipped tickets: orchestrator starts and the `Skipped #N…` notice shows.
- [ ] Never-polls (`∞`) lane: orchestrator starts.
- [ ] Headless + orchestrator agent None: Run disabled with hint.
- [ ] A ticket handed into the lane afterwards is picked up by the open orchestrator; no second one opens.
- [ ] Lanes with runnable tickets: dialog, launch and notices unchanged.

## Tests
- `ipcHandlers.test.ts`: `[]` + orchestrator launches one tab and returns `runDirectories: []`; `[]` with nothing to launch throws.
- `agentRuns.test.ts`: empty terminal run (opened, reused with no launch call, reused + Lead); empty headless run (started, reused, failed); no `updateBoard` agent-run write.
- `AutoRunConfirmModal.test.ts`: title and fields for 0 tickets; Run disabled for headless None; 1 and N tickets unchanged.

## Out of scope
- Orchestrator prompt changes.
- Starting orchestrators without a click.
- Existing reuse limits: terminals that can't list tabs (Warp) and remote machines still get a new orchestrator on every run.
- A headless orchestrator still ends its turn when it has nothing to follow and resumes when an agent messages it.

## Design (Design 1 — `Design/t301-empty-lane-auto-run.html`, attached to the ticket as "Design 1")
- Stitch generation (project 11619235795664756494) timed out with no screen; Design 1 is an HTML mock on the app's real CSS (#287/#296 fallback). Where it differs from strings above, this section wins.
- Layout: drop `is-two-column` when `ticketCount === 0`, so the modal falls back to the 560px default. One `.auto-run-column`, no "Orchestrator" eyebrow (the title says it). No new CSS.
- Title: `Start <lane> orchestrator`. First line of the column, `field-hint`: `No tickets to run in this lane. The orchestrator starts alone and picks up tickets handed to it later.` True for empty, filtered and all-skipped lanes.
- Fields: Agent, Model, Machine. The inherit option names what it resolves to: `Claude Code (default)`, `opus (default)`; `CLI default` when no model resolves.
- Eyebrow `Session` (singular). Label: `Opens in its own [Warp] tab.` / `Runs [Headless] in the background.` No worktree hint.
- Lead hint: `One board-wide session that watches every lane orchestrator. Uses the agent, model and machine above. Prompt: Settings → Lead Orchestrator.` "Already running" hint unchanged.
- Headless + Agent None: Model and Machine hidden (as today), Lead box disabled, Run disabled. One hint above the buttons, in `auto-run-launch-checks`: `Pick an orchestrator agent to start.` It replaces the "Headless needs an orchestrator agent…" Lead hint here. Tie it to Run with `aria-describedby`.
- ▶ tooltip: `Auto Run — opens the orchestrator in <terminal>, running <agent>` / `Auto Run — starts the headless orchestrator, running <agent>`. Headless + None: `Auto Run — pick an orchestrator agent to start`. `<agent>` is the orchestrator's agent, not the ticket agent. `aria-label`: `Start <lane> orchestrator`.
- Notices: strings in the table above, existing cyan toast.
- Seen in the mock, not part of this ticket: `.modal p:not(.eyebrow)` outranks `.field-hint.field-error`, so blocker text in this dialog renders muted, not red.

## Branch / worktree
- Branch `t301-running-a-lane` · Worktree `.worktrees/t301`

## Open questions
None

## Next lane
In Development (Design done).
