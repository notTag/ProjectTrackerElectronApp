# PRD — Delete a lane's prompt folder along with the lane

Ticket #216 · Branch `t216-when-a-swimlane` · Worktree `.worktrees/t216`

## Problem

Deleting a swimlane removes only its DB row. The lane's prompt folder
`<project>/SwimlaneAgentPrompt/<lane>/` (`AgentPrompt.md`, `AgentOrchestratorPrompt.md`)
stays on disk with nothing pointing at it. The user has to find and delete it by hand.

## Goal

The Delete lane confirm can delete the lane's prompt folder in the same step. The user
chooses each time, and the folder goes to the OS Trash so it can be recovered.

## Non-goals

- No setting, and no automatic cleanup. The user opts in on each delete.
- No permanent delete (`rmSync`).
- Custom prompt files (`agent_file_path` / `orchestrator_file_path` outside the default folder) are never touched.
- No sweep of folders that are already orphaned.

## Design needed?

No. This is one checkbox and one hint line inside the existing `ConfirmDeleteModal`, using
the classes the modal already has (`field-hint`, checkbox label). It does not go to the Design lane.

## Current code (verified 2026-12-04)

| Piece | Where |
|---|---|
| Confirm UI | `src/views/BoardView.vue`: `ConfirmDeleteModal` (eyebrow "Delete lane"), `confirmDeleteLane` → `store.removeLane` |
| Modal | `src/components/board/ConfirmDeleteModal.vue`: the default slot holds the question and detail lines; it emits only `confirm` / `cancel` |
| Store | `src/stores/projects.ts:398` `removeLane` → `updateBoard(removeLaneFromBoard)` → diffed `BoardWrite` `'lane:delete'` (`projects.ts:191`) |
| API / bridges | `projectTrackerApi.deleteLane`, `bridgeApi.ts:122`, `preload.cts:62`, `webBridge.ts:108` |
| IPC | `electron/ipcHandlers.ts:523` `'lane:delete'` → `repository.deleteSwimLane` (`stateRepository.ts:549`, DB only) |
| Folder path | `resolveAgentMarkdownPath` (`electron/agentMarkdown.ts`) = `<project>/SWIMLANE_PROMPT_DIRECTORY/laneFolderName(name)/` (`src/shared/agents.ts:344,373`) |
| Workflows | `repository.workflowSummaries(projectPath)` (`stateRepository.ts:611`): each workflow's lanes. The active workflow's come from live rows, the others from `lanes_json` |

## Behavior

1. The Delete lane modal shows a checkbox:
   `Also delete its prompt folder SwimlaneAgentPrompt/<folder>/`. It is **unchecked** by default.
2. **Folder missing** → no checkbox. The modal looks the same as it does today.
3. **Folder shared** → the checkbox is shown but disabled, with the hint `Still used by workflow <name>`
   (or `Still used by lane <name>` when it is a live lane on this board). The folder is shared when any of these resolve to the same folder:
   - another live lane on this board whose `laneFolderName` matches, or
   - any lane in a **non-active** workflow's `lanes_json` whose `laneFolderName` matches, or
   - any other lane's custom agent/orchestrator path that points inside the folder.
4. Checkbox checked + Delete → the lane is deleted exactly as it is today, then the folder goes to Trash (`shell.trashItem`).
5. Trash fails → the lane stays deleted, and the existing message banner shows
   `Lane deleted; couldn't remove SwimlaneAgentPrompt/<folder>/: <error>`.
6. Checkbox unchecked → today's behavior, byte for byte.

## Implementation shape

Lane deletes go through the diffed `BoardWrite` queue, so the folder step is a **separate
IPC call made after `removeLane` resolves**. That keeps `'lane:delete'` and the diff path unchanged.

- New `electron/lanePromptFolder.ts`:
  - `promptFolderStatus(repository, projectPath, laneName, excludeLaneId?)` → `{ folder: string, exists: boolean, sharedWith?: { kind: 'workflow' | 'lane', name: string } }`
  - `trashPromptFolder(repository, projectPath, laneName)`: re-runs the status check
    **server side** (trust boundary), refuses when the folder is shared or missing, then calls `shell.trashItem(folder)`.
  - Path guard: `path.dirname(resolvedFolder) === path.join(resolvedProject, SWIMLANE_PROMPT_DIRECTORY)`.
    Refuse anything else. (`laneFolderName` already strips `..`; this guard backs it up.)
  - Build the folder path with `laneFolderName` + `SWIMLANE_PROMPT_DIRECTORY`. Reuse the folder half of
    `resolveAgentMarkdownPath`; don't write a second resolver.
- IPC (`ipcHandlers.ts`), both validated with `typeof` checks like `'lane:delete'`:
  - `'lane:promptFolderStatus'` `{ projectPath, laneId }` → reads the lane's name from the live row
  - `'lane:trashPromptFolder'` `{ projectPath, laneName }` → the lane row is already gone by now, so it takes the name.
    The server-side shared check covers a stale name.
- Bridges: add both to `bridgeApi.ts`, `preload.cts`, `webBridge.ts`, `projectTrackerApi.ts`.
- `BoardView.vue`:
  - When `lanePendingDeletionId` is set, fetch the status and keep it in a ref.
  - Put a checkbox (`v-model` ref, reset to `false` each time the modal opens) in the modal slot.
  - `confirmDeleteLane`: `await store.removeLane(...)`; if the box is checked, call `trashPromptFolder`. On failure, show the banner.
- The active workflow's own `lanes_json` still lists the deleted lane until it is saved, so it is **excluded** from
  the shared check. Otherwise the box would always be disabled. Edge case: the user deletes the lane, trashes the folder, then
  swaps workflows without saving and gets the lane back without its folder. Trash covers it, and the agent falls
  back to an empty prompt (`readIfExists`).

## Acceptance criteria

- [ ] Box unchecked → lane deleted, folder untouched
- [ ] Box checked → lane deleted, folder in the OS Trash
- [ ] Folder missing → no checkbox
- [ ] Same folder name in another workflow → checkbox disabled with the workflow name; `'lane:trashPromptFolder'` rejects it too
- [ ] Same folder name on another live lane (for example "In Review" and "In-Review") → disabled with the lane name
- [ ] Lane with a custom prompt path outside the default folder → that file is never touched
- [ ] Trash failure → lane deleted, error banner names the folder and the error
- [ ] Unit test (`electron/lanePromptFolder.test.ts`, `shell.trashItem` mocked): trashes only `SwimlaneAgentPrompt/<folder>`,
      refuses when shared, refuses a path that escapes the prompt directory
- [ ] Run the app on an isolated DB copy with a throwaway project, delete a throwaway lane with the box checked, and confirm the folder is in the Trash

## Assumptions (no open questions; flip if wrong)

- Opt-in for each delete, unchecked by default
- Trash, not a permanent delete
- The web/remote bridge gets the same calls; the trash runs in the Electron main process that hosts the server
