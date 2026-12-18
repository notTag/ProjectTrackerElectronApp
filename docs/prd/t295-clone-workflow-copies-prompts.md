# PRD — #295 Cloning a workflow copies its lane prompts

Branch `t295-cloning-a-workflow` · worktree `.worktrees/t295`

## Verdicts
- PRD required: yes. The fix touches prompt files on disk, the DB, and rollback. Dev needs folder naming, path rewriting and the all-or-nothing rule written down.
- Design lane: no. Clone keeps the same button, dialog and result. Only what it copies changes. Next Lane rule 2 (no UI/UX component) → **In Development**.

## What we're building
Clone a workflow gives the new workflow its own copy of every lane's Agent prompt and Agent Orchestrator prompt file, with the same text. Today the clone points at the source's files.

## Who it's for
Users who clone a workflow to try a variant (for example, "PRD Flow" from "Default") and then tune prompts in it. They expect the original to stay as it was.

## Problem it solves
`workflow:clone` → `StateRepository.cloneWorkflow` (`electron/storage/stateRepository.ts:707`) copies the live `swim_lanes` rows into the new `workflows.lanes_json` (`laneRowsJson`). It copies no prompt files.
- Lane prompts live on disk: `SwimlaneAgentPrompt/<Lane-Folder>/AgentPrompt.md` + `AgentOrchestratorPrompt.md`.
- `agent_file_path` / `orchestrator_file_path` hold the path. Blank means the default folder from the lane name (`resolveAgentMarkdownPath`, `defaultLaneFolderPath` in `electron/agentMarkdown.ts`).
- The clone keeps the same lane names and paths, so both workflows read and write the same files:
  - Editing a prompt in the clone changes the source's prompt, and the reverse.
  - Deleting or renaming a lane in either workflow touches the folder both use. `promptFolderStatus` already reports it as shared with the other workflow.
- Already fine: DB-held prompt fields (`agent_prompt`, `orchestrator_prompt`, `current_agent_orchestrator_prompt`, rules columns) are row columns and copy today. Project-wide global rules (`projects.global_*_rules_json`) stay shared by design.

## How it should work
1. Clone source stays the live (active) working copy, unsaved edits included, as today.
2. For each lane in the source (the no-status lane too), read its prompts through `readLanePrompts(scanDirectories, projectPath, lane)` (`electron/ipcHandlers.ts:234`), the same reader publish uses.
   - A custom path outside the default folder copies too.
   - A path outside the scan directories is refused, as today.
3. A lane with no prompt file on disk gets none. Nothing empty is created, and its paths stay as they are.
4. For a lane with at least one prompt, create one new folder directly under `SwimlaneAgentPrompt/`:
   - Name: `<laneFolderName(lane.name)>-<laneFolderName(workflowName)>`, e.g. `In-Review-PRD-Flow`.
   - Name taken → add `-2`, `-3`, … until free.
   - Directly under the prompt root keeps `assertDirectlyUnderPromptDirectory` (`electron/lanePromptFolder.ts:57`) and folder status working.
5. Write `AgentPrompt.md` / `AgentOrchestratorPrompt.md` there with the source text. Write only the kinds that exist.
6. In the new `lanes_json`, set `agent_file_path` / `orchestrator_file_path` on those lanes to the new files. Use explicit paths, because the default folder from the lane name would point back at the source.
7. Source workflow, its files and its rows are untouched.
8. All or nothing: write the files, then run the DB transaction. On any error, remove the created folders. Reuse the `withPromptFiles` / `restore` pattern (`electron/ipcHandlers.ts:275-340`), which already tracks `createdFolders`.

### Plumbing
- `'workflow:clone'` handler (`electron/ipcHandlers.ts:700`) wraps the call in `withPromptFiles` and passes a prompt-files helper to `cloneWorkflow`.
- `cloneWorkflow(projectPath, name, promptFiles)` computes the target folders, has the helper read and write, and rewrites the paths in the rows before `insertWorkflowRow`.
- Extend `WorkflowPromptFiles` only as much as needed (e.g. a `copy(lanes, workflowName)` that returns `laneId → { agentFilePath, orchestratorFilePath }`). Don't add a second rollback mechanism.
- `src/services/projectsApiMock.ts` / `webBridge.ts`: mirror only if they model prompt files. The bridge signature doesn't change.

## Acceptance criteria
- After Clone, each cloned lane's agent and orchestrator prompts show the source's text.
- Editing a cloned lane's prompt does not change the source lane's prompt, and the reverse.
- Deleting or renaming a lane in the clone leaves the source's prompt folder alone. Folder status no longer reports it as shared.
- A lane with no prompt files gets no new folder.
- A failed clone (duplicate name, write error, path outside the scan directories) leaves no new workflow row and no new prompt folders.

## Tests
- `electron/storage/stateRepository.test.ts`: clone rewrites `agent_file_path` / `orchestrator_file_path` in the new `lanes_json` to the new folders. Source rows stay unchanged. A name collision gets a `-2` suffix.
- `electron/ipcHandlers.test.ts` (temp project dir; `cloneWorkflow` helper at line 282 exists): `workflow:clone` writes copies with the same content. Editing a copy leaves the source file as it was. A DB failure (duplicate name) removes the created folders.
- Run the app on an isolated DB copy (memory "drive-app-via-cdp"): clone, edit a prompt in the clone, switch back, and check that the source prompt didn't change.

## Assumptions
- [~80%] "Copy" means independent copies, not the shared files clone uses today.
- [~70%] Folder name `<Lane>-<Workflow>` directly under `SwimlaneAgentPrompt/`. Any other naming works the same way, so change it in review if preferred.

## Out of scope
- New lane ids for the clone. Lanes keep the source's ids, so tickets show in both, as since #285.
- Copying prompts on Create (empty workflow) or Add-from-store (that already writes from the store payload).
- Moving copied folders when a cloned lane is renamed.

## Open questions
None
