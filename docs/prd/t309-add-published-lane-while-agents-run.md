# #309 — Add a published lane while agents run

## What
Let a published lane be added to a board while agents are running on it, both as a linked lane (**+**) and as an unlinked copy of a history version (**Add as new lane**).

## Who
Anyone who edits a board's workflow while its agents work. With Full auto and orchestrators, that is most of the time.

## Problem
Settings → Workflows → Swimlane Store → **+** fails with:

`Error invoking remote method 'lane-store:add': Error: Adding a lane is unavailable while agents are running on this board. ...`

- Main counts every ticket agent session under the project, idle tabs included. The renderer only knows about runs it tracks. So **+** can look enabled and still be refused.
- The block protects nothing here. `addLaneFromStore` appends a lane after the last one. Existing lanes, their order, their next lanes and all tickets stay as they are.
- The raw IPC prefix shows because the store's shared write path never strips it.

## How it should work
- **+** and **Add as new lane** work whether or not agents run. The lane lands at the end of the active workflow.
- Running agents carry on: no ticket changes lane, no session stops or relaunches.
- The other reasons to disable the buttons stay: already linked on this board, lane id already present, prompt folder already used by another lane.
- **Restore** and **Get update** stay blocked while agents run. When main refuses, the banner shows only the friendly sentence.

## Implementation
1. `electron/ipcHandlers.ts`, `lane-store:add`: remove the `assertNoAgentsRunning` call. Linked add and version copy share this handler.
2. `src/components/SwimlaneStoreSection.vue`: remove the agents check from `copyBlockedReason` and `addBlockedReason`. Only Restore still needs it, so fold `agentsBlockedReason` into `restoreBlockedReason`.
3. `src/shared/board.ts`: remove `'Adding a lane'` from `WorkflowAction`. The two files above are its only non-test uses.
4. `src/stores/projects.ts`, `persist`: set `this.error` with the existing `ipcErrorMessage(error)` from `@/shared/ipcError`. **This is not in the ticket's fix list.** Without it, a Restore or Get update refused by main still shows the raw prefix, which the ticket's acceptance criteria rule out.
5. `feature-map.md`, Swimlane Store section: the **+** bullet lists "or while an agent or orchestrator runs" as a disabled reason. Remove it and say adding is allowed while agents run. No ticket numbers in that file.

Keep the guards on Restore, Get update, Adding a workflow and Deleting a workflow.

## Tests
- `electron/ipcHandlers.test.ts`: with `runningAgentsByProject` mocked to a non-zero count, `lane-store:add` succeeds with and without `versionId`, and the lane is last. If the mock uses `mockResolvedValueOnce`, reset it afterwards: the handler no longer consumes it, so it would leak into the next test.
- `electron/ipcHandlers.test.ts`: `lane-store:restore` still rejects while agents run.
- `src/components/SwimlaneStoreSection.test.ts`: the "disables + while an agent runs" test now expects **+** enabled. Add the same check for **Add as new lane**. The Restore test stays as is.
- `src/stores/projects.test.ts`: a rejected write with the `Error invoking remote method '...': Error: ` prefix leaves only the message in `store.error`.
- `bun run test` and `bun run typecheck` pass.
- In the running app, on an isolated database copy: add a lane while a ticket agent session is open.

## Acceptance criteria
- [x] With tracked or untracked agent sessions on the board, **+** and **Add as new lane** succeed and the lane is last in the active workflow
- [x] No ticket `lane_id` changes and no agent session stops or relaunches
- [x] Restore and Get update are still refused while agents run, with no `Error invoking remote method` prefix
- [x] The other disabled reasons on **+** and **Add as new lane** still apply
- [x] `feature-map.md` matches the new behavior

## Out of scope
- Making the renderer's running-agents check match main's session count for the actions that stay blocked
- Guards on the Published Workflows Add and Restore

## Design
Next Lane rule 1 matches (UI element: the Swimlane Store buttons), so the ticket goes to Design. No mockup is needed: layout, copy and styling stay the same. Only when the two buttons are disabled changes.

## Branch / worktree
- Branch: `t309-bug-when-adding`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t309`

## Open questions
None
