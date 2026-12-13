# PRD — #261 Cross-project ticket collisions are confusing agents

## PRD needed?
Yes. The change spans two prompt builders (`agents.ts`, `orchestrator.ts`), three identity variants (terminal, headless, remote), the orchestrator token set, and app-generated SQL. Dev needs one list of what changes and what deliberately stays.

## Design needed?
No. Prompt text and SQL only, no UI. Goes straight to In Development.

## What
Every prompt the app writes for a ticket agent or an orchestrator names the ticket by identifiers that are unique across all projects:
- Project name (`projects.name`)
- Project id (`projects.path`, the DB's project primary key)
- Ticket id (`tickets.id`, UUID)

`#N` stays as the human-readable label. It is no longer the only handle an agent has.

## Who
- Lane agents and orchestrators the app launches. They read and write the shared tracker DB and report on tickets.
- The user, who runs many boards in parallel and reads agent messages and footers.

## Problem
`tickets.number` is unique per project only. The live DB has duplicates across boards (`#1` ×9, `#2` ×7, every number up to ~#41 at least twice, #100–#104 twice). Today:
- The ticket prompt (`ticketMetadataLines`, `src/shared/agents.ts:184`) says `Ticket #N: <title>` with no project or ticket id.
- Messages to the orchestrator carry only `"ticket #N"` (`sessionIdentityInstruction` :172, `headlessIdentityInstruction` :164).
- The orchestrator's `{{tickets}}` lines (`orchestratorPromptParts`, `orchestrator.ts`) give number/title/tab/branch. The ticket UUID never reaches it.
- The version instruction's SQL (`versionInstruction`, `agents.ts:267`) filters `project_path + number`. Correct today, but it's the one single-ticket write still keyed on number.

An agent or orchestrator that keys on `#N` alone (in its own SQL, in memory, in cross-session messages) can read, update or report on another board's ticket.

## How it should work

### Ticket agent prompt (`ticketMetadataLines`)
Insert right after the `Ticket #N: <title>` line, before `Status:`:
```
Ticket #261: Cross-project ticket collisions are confusing agents.
Project: ProjectTracker/electron-app
Project id: /Users/nicktag/Code/Projects/ProjectTracker/electron-app
Ticket id: b5027bf6-eef5-4085-a844-aea44cd68f1a
Status: Product Requirements Document
…
```
- `Project:` and `Project id:` only when the context has them (same "only fields with a value" rule as the rest of the block). `Ticket id:` always (every ticket has one).
- New `TicketPromptContext.projectName?: string`, filled where `projectPath` is filled today:
  - `promptContext` in `src/components/board/boardContext.ts:89` (terminal + TicketModal + remote path).
  - The headless context in `src/shared/autoRun.ts` (~:370).
  - Source: `project.name` from app state, the value `BoardView.vue:102` `projectTitle` already shows (`project?.name ?? last path segment`).
- Remote runs: `withoutLocalPaths` (agents.ts:248) strips `worktreePath`/`images` only. The project id is passed through as-is. It's an identifier string the remote agent reports back, not a path it opens.
- All other existing lines unchanged.

### Orchestrator-message instructions
Name the ticket by all three ids. One shared helper builds the phrase so all variants match:
`"ticket #261 (ticket id <uuid>, project <name>)"`
- Terminal (`sessionIdentityInstruction`): `Include both, and "ticket #N (ticket id …, project …)", in every message to the orchestrator.`
- Headless (`headlessIdentityInstruction`): same phrase.
- Remote: no change needed. Remote agents are told to send no messages (`remoteRunInstruction`, `remoteOrchestratorInstruction`), and they get the ids through the ticket block.
- Project name missing from context → the phrase drops the `project …` part, never prints `undefined`.

### Orchestrator prompt
- Each `{{tickets}}` line gains the ticket id right after the title:
  `- #261 Cross-project … — id b5027bf6-… — session … — tab "…" — branch …`
- New tokens in `ORCHESTRATOR_PROMPT_TOKENS`, with meanings in `ORCHESTRATOR_TOKEN_MEANINGS` (typecheck enforces this) so they show in the ⓘ token help:
  - `{{project_name}}`: the board's project name
  - `{{ticket_ids}}`: comma-separated ticket ids of launched tickets, quoted for SQL `IN (…)`
- `OrchestratorPromptContext.projectName?: string`, filled by the orchestrator launch caller from the same project record.
- Both default prompts in `src/shared/orchestratorDefaultPrompts.ts` state the project: e.g. `You watch the {{lane_name}} lane of project {{project_name}} (project id {{project_path}}).` They also tell the orchestrator to match incoming agent messages on ticket id, not `#N`.
- `{{ticket_numbers}}` stays a required token. Saved user prompts and `isAppWrittenOrchestratorCopy` (agents.ts:616) depend on it. `{{ticket_ids}}` is optional.

### App-generated SQL
- `versionInstruction`: `WHERE id = '<ticket id>'` instead of `project_path = … AND number = …`. It still needs `context.projectPath` only as the "app context present" gate; keep that gate or switch it to the database path, the dev's choice.
- Move-rules confirm SQL and next-lane SQL already use `tickets.id`. No change.
- Orchestrator watched-tickets query (`watchedTicketsWhere`, orchestrator.ts:229): **keep as-is.** It targets a set, not one ticket, and is already scoped by `project_path`, so `number IN (…)` cannot cross boards. Add `id` to its SELECT lists (ticket state + Warp handoff) so the orchestrator sees ids for every followed ticket, including ones handed in after launch.

## Acceptance criteria
1. Ticket prompt contains `Project: <name>`, `Project id: <path>`, `Ticket id: <uuid>` directly under `Ticket #N: <title>`; other lines unchanged. Same for remote prompts (project id kept, worktree still stripped).
2. Terminal and headless orchestrator-message instructions include ticket id and project name next to `ticket #N`.
3. `{{tickets}}` lines include `id <uuid>`; `{{project_name}}` and `{{ticket_ids}}` fill correctly and appear in `orchestratorPromptTokenHelp()`.
4. Default orchestrator prompts name the project (name + id).
5. `versionInstruction` SQL filters `WHERE id = …`; no app-generated single-ticket SQL filters on `number`.
6. Ticket state + handoff queries select `id`.
7. Tests: `agents.test.ts` and `orchestrator.test.ts` assert the new lines/tokens (terminal, headless, remote); existing expectations and `__snapshots__/orchestrator.test.ts.snap` updated; `evals/` fixtures that pin prompt text updated if any break.

## Out of scope
- A surrogate `projects.id` column / migration (path is already the unique key).
- Globally unique ticket numbers or renumbering.
- Rewriting user-authored lane prompts (`SwimlaneAgentPrompt/*`). They get ids through the auto-appended ticket block.
- Tab titles (`#261-…`): unchanged.
- Multi-user/cloud project ids (revisit with the RBAC move server-side).

## Test plan
- `bun test src/shared/agents.test.ts src/shared/orchestrator.test.ts`, then the full suite + typecheck.
- Run the app on an isolated DB copy (memory: drive app via CDP), launch a ticket in a full-auto lane on a throwaway board whose ticket number collides with another board's. Check that the agent prompt shows the right project + ticket id and that the orchestrator prompt lists the id.

## Work tracking
- Branch: `t261-cross-project-ticket`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t261`
