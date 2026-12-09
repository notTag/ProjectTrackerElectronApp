# PRD — #234 Ticket agents message only their own orchestrator

Branch: `t234-bug-ticket-agents` · Worktree: `.worktrees/t234` · Design: not needed (prompt text only, no UI)

## What

A bug fix to the ticket-agent prompt. Each ticket agent gets the exact address of the orchestrator watching its run, or is told that no orchestrator is watching. It sends status messages ("started", "done", "may close my tab") only to that address and to no other session.

## Who

- People running Auto Run / Full auto while they use other Claude sessions on the same Mac
- The lane orchestrator, which needs every completion message from its own tickets and none from other lanes' tickets

## Problem

Today ticket agents spam unrelated sessions:

- The lane prompt says "send a message to the Orchestrator agent" but never says which one. `sessionIdentityInstruction` (`src/shared/agents.ts:142`) gives the agent its own session id and tab, nothing about the orchestrator.
- The agent runs `ListAgents`, sees every local session (other ticket agents, other lanes' orchestrators, the user's own unrelated sessions) and guesses. Any of them can get the messages.
- The orchestrator's name is deterministic: `orchestratorTabTitle(lane, projectPath)` (`src/shared/orchestrator.ts:59`), launched as its session name (`buildOrchestratorLaunch` → `agentShellCommand(..., { sessionName: title })`). The ticket prompt never includes it.
- The user-written Idea lane prompt says "If the Orchestrator Agent session is inactive, resume it", which lets the agent pick and wake any session.
- **Found while writing this PRD:** the bare name is not always unique. On 2026-12-09 `ListAgents` showed two live sessions both named `AUTORUN-ORCHESTRATOR-PRODUCT-REQUIREMENTS-DOCUMENT · electron-app#43875c` (refs `449abd` and `6b3fd0`). This happens when a new run of a lane starts before the old orchestrator's session ends. With the name alone, an agent still can't tell which one launched it.

## How it should work

### R1 — Orchestrator address in the ticket prompt (auto runs)

- `buildAutoRunLaunch` (`src/shared/autoRun.ts:340`) is the only path that launches a ticket under an orchestrator. Both callers (`BoardView.vue:548` manual Auto Run, `stores/agentRuns.ts:227` Full-auto handoff) go through it, so set the address there once.
- Add `orchestratorName?: string` to `TicketPromptContext`. `buildAutoRunLaunch` fills it with the orchestrator's session name (R3).
- Import cycle: `orchestrator.ts` already imports `autoRun.ts`, so `autoRun.ts` can't import `orchestratorTabTitle`. Move `orchestratorTabTitle` and its helpers (`projectTitleSuffix`, `shortPathHash`, `firstCodePoints`, the title constants) into `autoRun.ts` next to `ticketTabTitle`, and have `orchestrator.ts` import them from there. That keeps one source for both sides.
- Extend `sessionIdentityInstruction` (same section position) to:
  `Your session id is <id>; your tab is "<tab>". Your orchestrator is "<orchestratorName>": send orchestrator messages only to it, and never message, resume or wake any other session. Include both in every message to the orchestrator.`
  The "never resume" clause overrides user lane text like the Idea lane's "resume it".

### R2 — No orchestrator, no messages

- A ticket prompt built with no `orchestratorName` (single-ticket Run, Copy prompt, any non-auto launch) gets one line instead: `No orchestrator is watching this ticket: send no messages to other sessions.`
- The line is emitted only when the lane's prompt or agent file would otherwise ask the agent to message someone. Simplest acceptable form is to emit it on every local ticket prompt without an orchestrator, since it costs one line.
- Remote placement stays as it is: `placementNotice` already says "send it none" when the orchestrator is on another machine. When the ticket and orchestrator share a remote host, R1 applies there unchanged.

### R3 — Unique per-run orchestrator session name

- The tab title stays `orchestratorTabTitle(lane, projectPath)`, because tab discovery and closing depend on it (out of scope).
- The orchestrator's session name gets a per-run tag: `<title> · run-<6 hex>`, generated once per Auto Run launch. `buildOrchestratorLaunch` uses it for `sessionName`, and every ticket launch in that run gets the same string as `orchestratorName`.
- Because the tag is created before both the ticket launches and the orchestrator launch, it has to be passed into `buildAutoRunLaunch` (for example `context.orchestratorName`, built by the caller from a shared helper `orchestratorSessionName(lane, projectPath, runTag)`). Both callers already create the orchestrator in the same function.
- Dev must verify that Claude Code shows the session name in `ListAgents` unchanged and that the terminal tab title doesn't come from the session name. If the tab title does follow the session name, fall back to R1 without the tag and record that duplicates remain a known limit (see open question 1).

### R4 — Tests

- Prompt snapshot test (`evals/static/snapshots.test.ts` or `src/shared/agents.test.ts`) covering:
  - an auto-run launch: the prompt contains `Your orchestrator is "<exact name>"` and "never message, resume or wake any other session"
  - a manual launch: the prompt contains "No orchestrator is watching this ticket" and no orchestrator name
  - a remote orchestrator on another machine: the existing "send it none" line, with no orchestrator name
- Unit test: the `orchestratorName` that `buildAutoRunLaunch` puts in the prompt equals the `sessionName` used by `buildOrchestratorLaunch` for the same run.
- Update existing snapshots that contain the identity line.

## Acceptance

1. Start an Auto Run on a lane while an unrelated Claude session is open. Every ticket agent message goes to that run's orchestrator only (check the orchestrator's transcript and confirm the unrelated session got nothing).
2. Run a single ticket by hand. The agent sends no cross-session messages.
3. Start two runs of the same lane back to back. Each run's agents message their own orchestrator (R3).
4. `bun test` and the static eval snapshots pass.

## Out of scope

- How orchestrators find and close tabs
- Addressing an orchestrator on another machine
- Cross-session messaging permissions in Claude Code itself
- Rewriting the user's lane prompts. The R1 wording overrides them. Removing "If the Orchestrator Agent session is inactive, resume it" from the Idea lane prompt is a one-line cleanup the user can do in Lane settings.

## Decisions

- R3 adds a per-run session-name tag by default. If dev checks show it changes the tab title, ship R1 + R2 alone and note in the PR that duplicate orchestrator names remain a known limit.
- Review (2026-12-09): R3 dropped. Auto Run reuses an already-open orchestrator tab (`isTabOpen` in `stores/agentRuns.ts`), so a fresh per-run tag would name a session that doesn't exist. The session name stays the tab title; duplicate live orchestrators of one lane remain a known limit.
- Review: `orchestratorName` is set only when the orchestrator agent takes a session name (`sessionNameArgs`); otherwise tickets get the R2 line.
