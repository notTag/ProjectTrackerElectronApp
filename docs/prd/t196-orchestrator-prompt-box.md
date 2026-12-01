# PRD #196 — The Orchestrator prompt box is what the orchestrator gets

## Goal

What the user types in a lane's Orchestrator prompt box is the whole prompt that lane's orchestrator runs. No agent puts back lane prompt text the user removed.

## Verified (2026-11-30, `main` @ f0a5c84)

- `orchestratorPrompt()` (`src/shared/orchestrator.ts:331`) uses `current_agent_orchestrator_prompt`, else `default_agent_orchestrator_prompt`, else the generated template. The box → launch path works. No app code bug
- The generated template's no-write line (`orchestrator.ts:226`) only runs when both saved prompts are blank
- Live DB (`swim_lanes`, project `/Users/nicktag/Code/Projects/ProjectTracker/electron-app`):
  - `idea` `current_agent_orchestrator_prompt` still has "Never write to the database…" (char 117) and "the no-write rule or" (char 2347)
  - `prd` has the same two strings (116, 2439). Left alone, see Decisions
- Cause: #188 (commit 49aed2d, "Idea gets its no-write rule back") rewrote the Idea DB text and restored the line the user had removed, because PRD #188 said no-write rules were "unchanged"
- Repo mirrors with the same text: `SwimlaneAgentPrompt/Idea/AgentOrchestratorPrompt.md` lines 3 and 34

## Requirements

### R1 — Restore the user's Idea prompt (data)

1. Back up the DB to the scratchpad (`sqlite3 <db> ".backup …"`)
2. One `UPDATE swim_lanes` on `project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id = 'idea'`, `current_agent_orchestrator_prompt` only:
   - Remove the line `Never write to the database, never move tickets, never edit files.` and its line break. Keep the rest of the paragraph it sits in
   - `…, but never the no-write rule or the rule to close a tab only after its ticket has left this lane.` → `…, but never the rule to close a tab only after its ticket has left this lane.`
   - Use `replace()` on the exact strings. Read the row first and check each string appears exactly once
3. Check `default_agent_orchestrator_prompt` for `idea`: if it has the same line, leave it (the box text wins; only change what the ticket names) and mention it in the PR
4. `PRAGMA integrity_check` → `ok`, then delete the backup
5. Sync `SwimlaneAgentPrompt/Idea/AgentOrchestratorPrompt.md` to the DB text. The DB wins, so this also takes the user's other edits (`{{lane_name}}` tokens, new opening lines). It must match the DB except for the `<db>` placeholder that the prompt lint requires

Note: this DB write is user data, not code. Do it once in the dev phase; the PR carries the file mirror only.

### R2 — Guard against a repeat (docs)

- Repo `CLAUDE.md` (gitignored globally, so local only; `feature-map.md` holds the tracked copy): add a short section above or below the context-mode block (every agent in this repo loads it):
  - Lane prompt text in the DB (`swim_lanes.*_prompt`) belongs to the user
  - Change only the lines a ticket names
  - Never restore text from a repo file, an older copy, git history or a PRD
  - DB and `SwimlaneAgentPrompt/` file differ → the DB wins; update the file to match, never the other way
- `feature-map.md`, Orchestrator prompt section: the box text is the whole prompt the orchestrator gets. The generated template (with its no-write rule) only applies while both the box and the saved default are blank

### R3 — Test

- `src/shared/orchestrator.test.ts`, next to the existing generated-template test (line ~272): a lane whose `currentAgentOrchestratorPrompt` has no no-write line → `orchestratorPrompt()` output does not contain `Never write to the database`
- Reuse the file's existing lane/entry/context fixtures

## Acceptance criteria

- [ ] Idea `current_agent_orchestrator_prompt` has neither "Never write to the database" nor "the no-write rule"
- [ ] `SwimlaneAgentPrompt/Idea/AgentOrchestratorPrompt.md` equals the DB text (apart from the `<db>` placeholder)
- [ ] A new Idea orchestrator launch prompt has no "Never write to the database"
- [ ] `CLAUDE.md` rule and `feature-map.md` note from R2 are in
- [ ] R3 test passes; `bun run test` green (refresh eval prompt snapshots only if they include the Idea file)

## Decisions

- No app code change. Resolution order (current → default → generated) is correct
- PRD lane keeps its no-write rule: the user never removed it there. Remove it in the PRD lane's box if wanted
- Generated template keeps its no-write rule (blank-box lanes only)
- Guard lives in repo `CLAUDE.md`, not in lane prompts: every agent reads it, and editing lane prompts to add it would be the same kind of unasked lane-text change

## Out of scope

- Changing prompt resolution
- Syncing all `SwimlaneAgentPrompt/` files to the DB
- The PRD lane's prompt text

## Open questions

None
