# PRD #188 — No agent closes itself

## Goal

No agent ends its own session, process or tab. A finished run leaves exactly one thing open: that run's orchestrator, still running. Only an orchestrator closes tabs, and only other agents' tabs.

## How a lane prompt reaches an agent (verified)

| Prompt | Live source | Repo file |
|---|---|---|
| Orchestrator | `current_agent_orchestrator_prompt`, else `default_agent_orchestrator_prompt`, else generated (`orchestratorPrompt`, `src/shared/projectTypes.ts`) | Appended only if `orchestrator_file_path` is set and the file has no `{{ticket_numbers}}`. Every committed orchestrator file is a template copy, so all are inert |
| Ticket agent | `agent_prompt`, plus `FULL_AUTO_INSTRUCTION` when full auto | Appended only if `agent_file_path` is set and differs from `agent_prompt` (only Design does) |

`orchestrator_prompt_override` is dormant since #168. Editing a repo file alone changes nothing at launch.

## Requirements

### R1 — `FULL_AUTO_INSTRUCTION` (`projectTypes.ts:710`)
- Replace "Exit only when … leave the session open" with: never exit, kill your own process or close your tab, even with zero open questions; the orchestrator closes tabs. With open questions, stop with them as the last thing on screen.
- Keep the finish order (move, footer, message orchestrator). Replace "Nothing but exiting comes after that message" with "Nothing comes after that message".

### R2 — Generated orchestrator template (`renderOrchestratorPrompt`)
- Step 5: when every ticket is done, print the final summary, stop polling and any background processes you started, and stay open. Never exit, `kill` your own process or close your own tab.
- Step 4: closing applies to ticket and handoff tabs only, never the orchestrator's own (any `AUTORUN-ORCHESTRATOR-` title).
- Drop the "in some terminals exiting closes your tab" rationale.
- Unchanged: Warp `kill -TERM <pid>` on ticket agents, the scripted close recipes, and the "tell the user to close by hand" fallback.

### R3 — DB lane prompts for this project
Edit `current_agent_orchestrator_prompt` (and `agent_prompt` where noted).

| Lane | Change |
|---|---|
| `idea`, `prd`, `in-development`, `in-pr` | Step 5 → R2 wording |
| `idea`, `in-development`, `in-pr` | Delete the `kill $PPID` lane instruction |
| `idea` | Duplicate orchestrator: send the ticket list to the active one, then stop and stay open. The active one closes the duplicate's tab. This is the one case an orchestrator tab may be closed |
| `idea`, `prd`, `in-development` | "close the agent session and shell tab" → close only after the ticket has left the lane (#106) |
| `in-dev` | Step 6 "and exit. Leave your own tab open." → R2 wording |
| `in-pr` agent prompt | New last post-merge step: message every running orchestrator watching this ticket that the PR is merged. Its orchestrator has polling off, so without a message the tabs are never closed |

`idea`, `prd`, `in-development` agent prompts: keep the meaning of "Say your session and tab can be closed only if…", reword so it reads as a report, e.g. "Never exit or close your tab yourself. Tell the orchestrator whether it may close your tab: yes only if your final footer shows `Open Questions: 0`."

### R4 — Repo files and lane store
- Every `SwimlaneAgentPrompt/*/*.md` for a lane touched in R3 matches the new DB text. Orchestrator files keep `{{ticket_numbers}}`, so they stay inert.
- `In-Dev-Env/AgentOrchestratorPrompt.md`: also match the DB's DB-path lines only if `evals/static/lint.test.ts` allows it (it rejects a hard-coded real DB path). Otherwise that difference stays.
- `lane_store` preset "Idea" holds the old self-close text in `lane_json` and `orchestrator_markdown`. Update it, or adding the preset brings the text back.
- `Design/AgentPrompt.md` drift has no close instruction: leave it.

### R5 — Tests and docs
- `projectTypes.test.ts`: rewrite the full auto exit tests (~1680–1703) and "exits only when nothing needs the user" (~2390). Assert the new never-exit text for both, in Warp and Ghostty, and that neither contains `kill $PPID` or "exit only".
- Refresh `evals/static/__snapshots__/snapshots.test.ts.snap`.
- `feature-map.md:563` (orchestrator never exits).
- `terminalLaunch.ts` unchanged: `<agent>; exit` is what lets a `kill -TERM` close a Warp ticket tab (#123), and it never fires for an orchestrator that stays running.

## Decisions
- Ticket agents never exit. With no orchestrator (manual launch) the tab stays for the user.
- An agent with open questions stays open; the run is not finished.
- "Done" is unchanged: lane with no agent work, or PR merged.
- Report-only / no-write rules and who may message whom are unchanged.
- Headless runs ending naturally are not self-closing.

## Acceptance criteria
- [ ] No generated text, DB lane prompt, store preset or `SwimlaneAgentPrompt` file tells an agent to exit, kill its own process or close its own tab.
- [ ] Unit tests cover the generated orchestrator and full auto text; `bun run test` and typecheck pass.
- [ ] A finished auto-run on Ghostty leaves only the orchestrator tab, still running.
- [ ] The orchestrator closes every ticket and handoff tab of finished tickets, never its own.
- [ ] DB and repo files agree for every lane touched (except the DB-path line in R4).

## Status after implementation (2026-11-28)
- Met: no self-close text in generated prompts, DB lanes, store preset or prompt files; 864 tests, typecheck and build pass; DB and files agree (DB-path line aside).
- Not verified: the two live Ghostty auto-run criteria (finished run leaves only the orchestrator; it closes every ticket and handoff tab). Run before merging.
- R4 overwrote `Merge-Request/AgentPrompt.md` and `In-Dev-Env/AgentPrompt.md` with the DB text; the earlier file text is in git history.

## Verification notes
- Back up the DB (`.backup`) before editing; run `PRAGMA integrity_check`.
- DB edits apply to the live board as soon as they are written, before the code merges. Make them close to merge time.
- Run the app on an isolated DB copy for the auto-run check.

## Out of scope
- Global `~/.claude` config and workflow docs outside the repo.
- Other projects' lane prompts.
- Which lanes run agents, Next Lane wiring, orchestrator poll settings.
- Linking the unlinked prompt files (PRD orchestrator, Merge Request agent).
