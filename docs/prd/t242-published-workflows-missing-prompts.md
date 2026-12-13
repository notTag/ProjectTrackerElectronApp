# PRD: Ticket #242, published workflows lose lane orchestrator prompts

| Field | Value |
|---|---|
| Ticket | #242 |
| Status | PRD |
| Next status | In Development (no design needed: storage/IPC fix, no new UI; the only visible change is an error message on an existing failure path) |
| Labels | bug, workflow-store |
| Priority | High. Silent data loss: a shared workflow looks complete but arrives without its orchestrator prompts |
| Effort | About 2–3 hours: 1–2 source files, 2 test files |
| Branch | `t242-bug-published-workflows` |
| Worktree | `.worktrees/t242` |
| Open questions | 0 |

## What we're building
A fix so that publishing a workflow (Workflow Store, #204) or a lane (Lane Store) carries **every** lane prompt file as it is on disk, and adding/pulling it writes the same bytes on the target board. Publishing must fail loudly instead of quietly storing an empty prompt.

## Who it's for
Anyone who publishes a board's workflow and re-uses it on another project (or another machine sharing the DB): they expect the new board to run the same agents with the same prompts.

## The problem (root cause, reproduced)
Reproduced with the real IPC handlers and real prompt files (`workflow:clone` → `workflow-store:publish` → `workflow-store:add` → `workflow:activate`):

| What | Result |
|---|---|
| Lane config in `lanes_json` (`agent_prompt`, `orchestrator_prompt`, `current_agent_orchestrator_prompt`, `full_auto`, `next_lane_id`, `next_lane_rules_json`, `auto_run_agent_id`, `output_target`, poll settings) | Round-trips. Live lane on the target matches. |
| `AgentPrompt.md` in a custom folder (`SwimlaneAgentPrompt/PRD/` for lane "Product Requirements Document") | Published and written to `SwimlaneAgentPrompt/Product-Requirements-Document/AgentPrompt.md` on the target. OK. |
| `AgentOrchestratorPrompt.md` containing `{{ticket_numbers}}` | **Published as `""`. Target file never written.** |

Why: `readLanePrompts` (`electron/ipcHandlers.ts:222`) filters what it reads:
- orchestrator: `readLaneMarkdownContext` → `isAppWrittenOrchestratorCopy` (`src/shared/agents.ts:579`) drops any file that *contains* `{{ticket_numbers}}`.
- agent: `isAppWrittenAgentCopy` (`src/shared/agents.ts:574`) drops a file whose text equals the lane's `agent_prompt` box.

`{{ticket_numbers}}` is now a **required** orchestrator token (red hint when missing, feature-map "Missing `{{tickets}}` or `{{ticket_numbers}}`"), so every real orchestrator prompt holds it. On this repo's own board, all 5 non-empty `SwimlaneAgentPrompt/*/AgentOrchestratorPrompt.md` files contain it: a publish today ships **zero** orchestrator prompt files.

Secondary silent-empty paths in the same function:
- Explicit `agent_file_path` / `orchestrator_file_path` outside the scan directories → `''`.
- Existing but unreadable file → `''` (orchestrator) or a raw `EACCES` throw (agent, via `readIfExists`).

The same `readLanePrompts` backs `publishLane` (Lane Store) and every pull/update fingerprint, so lanes published to the Lane Store lose orchestrator files the same way.

Checked and **not** a cause:
- Absolute paths into the main checkout: publish reads with the board's `project_path` (main checkout), which is inside the scan dirs. Worktrees are never boards.
- Blanked file paths on the target: `writePrompt` resolves blank paths to `SwimlaneAgentPrompt/<Lane>/`, and launch does the same.
- Stale orchestrator DB columns: `sameLaneRows` compares `current_agent_orchestrator_prompt`/`orchestrator_prompt`, so an out-of-date snapshot blocks publish with "Save this workflow's lane edits". `orchestrator_prompt_override` is dormant (copied into `current_agent_orchestrator_prompt` on read by `withOrchestratorOverridesCopied`).

## How it should work
1. **Store sync copies files verbatim.** `readLanePrompts` (the store/sync read in `ipcHandlers.ts`) returns the file's text without the `isAppWrittenAgentCopy` / `isAppWrittenOrchestratorCopy` filters. Those filters stay where they belong: at **launch** (`lane:read-markdown-context`, `agents.ts:378`), deciding what goes into the agent's prompt. Publishing is a file copy, not a launch.
2. **Missing file = empty prompt** (unchanged): no file, nothing to share.
3. **Publish fails loudly** when a lane's prompt file is set but can't be shared. Publish-only (`publishWorkflow`, `publishLane`), so board rendering and pull checks never throw:
   - path resolves outside the scan directories → `Can't publish "<Lane>": its <Agent|Agent Orchestrator> markdown file is outside the scan directories (<path>).`
   - file exists but can't be read → `Can't publish "<Lane>": couldn't read <path> (<error code>).`
   - Shape: the lazy way is a second argument, `read(lanes, { strict: true })`, on `WorkflowPromptFiles.read`, passed only by the two publish methods. Non-strict callers keep today's `''`.
4. **Add/pull unchanged** apart from receiving the real content: `writePromptsFromEntry` already writes every lane's agent and orchestrator file and rolls back on failure.

Knock-on behaviour (intended, note in the PR):
- Workflows/lanes published before the fix whose orchestrator files hold `{{ticket_numbers}}` will now show as having unpublished edits (fingerprint now includes the real file text). Republishing ships the prompts. That's the fix surfacing, not a regression.
- Adding over a target folder that holds an old app-written copy now counts it as "another prompt" (existing "Another lane here already has a different prompt" guard) instead of silently overwriting it. Identical content still passes.

## Acceptance criteria
- Publishing a workflow stores every non-empty `AgentPrompt.md` and `AgentOrchestratorPrompt.md` in `workflow_store.prompts_json`, including files containing `{{ticket_numbers}}` and agent files equal to the lane's box text.
- Same for `publishLane` → `lane_store`.
- `workflow-store:add` writes those files on the target board, byte-identical.
- Lane config round-trips publish → add → activate, except `project_path`, machine columns (`auto_run_host`, `auto_run_remote_paths_json`, `orchestrator_host`), store-link columns, board layout columns, and the blanked prompt file paths.
- Publish throws the clear errors above for an out-of-scan-dir or unreadable prompt file; nothing is written to the store.
- Launch behaviour unchanged: an orchestrator file holding `{{ticket_numbers}}` is still skipped at launch.

## Tests
- `electron/ipcHandlers.test.ts` (real files, real handlers; extend the `workflow-store:* handlers (#204)` block):
  - Lane with explicit paths into a custom folder (`SwimlaneAgentPrompt/PRD/`), orchestrator file `Orch {{tickets}} {{ticket_numbers}}`, agent file equal to `agentPrompt`, `currentAgentOrchestratorPrompt`, `fullAuto`, `nextLaneId`, `nextLaneRules`, `autoRunAgentId`, `outputTarget`. Publish → add → `workflow:activate` on the target. Assert both files' contents on the target and the live lane's config fields.
  - Explicit prompt path outside the scan dir → publish rejects with the new message; `workflow-store:list` stays empty.
  - Unreadable file (`chmodSync(file, 0)`, skip on Windows/root) → publish rejects with the new message.
  - Same round trip for `lane-store:publish` → `lane-store:add`.
- Existing `#204` tests and the `stateRepository.test.ts` memory-fake tests keep passing.
- Launch-side test for `isAppWrittenOrchestratorCopy` (if present) still passes, untouched.

## Out of scope
- Workflow Store UI.
- Sharing machine-local lane settings.
- The app-level default orchestrator prompt.
- Rethinking the launch-time `{{ticket_numbers}}` copy detector. It now also skips hand-written orchestrator files at launch; worth its own ticket (suggested: compare against the old per-lane template text instead of token presence).

## Open questions
None.
