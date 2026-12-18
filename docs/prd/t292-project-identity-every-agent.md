# PRD — #292 Every launched agent is told which project it works on

Branch `t292-when-launching-any` · worktree `.worktrees/t292`

## Verdicts
- PRD required: yes, light. Small fix in one shared function, but the gap is not where the ticket title suggests, so the scope is written down.
- Design lane: not needed. Prompt text only, no UI. Next lane after PRD: In Development.

## Problem
Agents launched from the board sometimes ask which project/board they belong to, or confuse same-numbered tickets across projects (ticket numbers are unique per project only).

What already works (#261):
- Ticket agents: `ticketMetadataLines` (`src/shared/agents.ts:228`) puts `Project: <name>` and `Project id: <path>` under the ticket header, and `ticketReference` adds the project to every orchestrator message.
- App-default orchestrator prompt V4 (`src/shared/orchestratorDefaultPrompts.ts:73`) opens with "lane of project {{project_name}} (project id {{project_path}})".

The gap — orchestrators with a saved lane prompt:
- `orchestratorPrompt` (`src/shared/orchestrator.ts:~546`) only names the project when the saved prompt contains `{{project_name}}` or `{{project_path}}`.
- Live DB: 15 of 23 lanes with a saved orchestrator prompt contain neither token — including all 5 auto-run lanes on this board (Idea, PRD, In Development, Merge Request Review, In Dev Env), plus syzr and Space-Tag-App. Those orchestrators get ticket numbers and a DB path but no project, and their DB queries are scoped by `project_path` they were never given.

## How it should work
- `orchestratorPrompt` always opens with the same identity lines ticket agents get:
  - `Project: <name>` (fallback: path, as `projectName` already does at `orchestrator.ts:464`)
  - `Project id: <path>`
- Applied in the shared function so every caller gets it: terminal launch (`buildOrchestratorLaunch`), headless launch (`buildHeadlessOrchestratorLaunch`), BoardView and agentRuns store paths.
- Unconditional, even when the saved prompt already has the tokens — a duplicate line is harmless; a missing one is the bug. No token detection.
- Saved lane prompts are not rewritten; no DB migration.
- Ticket agent path: verify every `ticketAgentPrompt` caller passes `projectName` (terminal `agents.ts:523`, headless `autoRun.ts:371`, BoardView/agentRuns contexts). Any that only pass `projectPath` get `projectName` added.

## Out of scope
- Rewording lane prompts / app-default prompt (V4 stays).
- Ticket agent cwd (agent_run_json shows the main checkout as cwd even when a worktree exists) — separate concern.

## Acceptance criteria
- An orchestrator launched for a lane whose saved prompt has no project token states `Project:` and `Project id:` at the top of its prompt.
- Same for headless orchestrators.
- Ticket agent prompts from every launch path contain both `Project:` and `Project id:`.
- Test: `orchestrator.test.ts` — custom saved prompt without tokens → prompt starts with the identity lines.
- Existing orchestrator/agents tests pass.
