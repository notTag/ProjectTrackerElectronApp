# #308 — Lane prompts survive a workflow switch

## What
Bug fix. A prompt typed in Lane Settings is always saved to the workflow it was typed in, even if the board switches to another workflow before the box loses focus.

## Who
Anyone with two or more workflows on a board, most of all those who cloned one.

## Problem
Lane Settings holds typed text until blur, lane step or close. If the workflow changes first, the held text is saved to whatever lane has that id on the board *now*.

Reproduced on this branch with a throwaway test: real `LaneSettingsModal`, real store, real SQLite repository. Text was typed in both prompt boxes in workflow A, then the board switched to B without a blur.

| Workflow B | A's prompts afterwards | B's prompts afterwards | Error shown |
|---|---|---|---|
| Clone of A | Lost | **Overwritten with A's text** | None |
| Empty | Lost | No such lane | None |

The result is the same whether this window switches (`store.switchWorkflow`) or something else does and the window refreshes.

## Cause
- Clones keep their source's lane ids, so a lane id alone doesn't identify a lane. `lane:update` sends only project path + lane id.
- `LaneSettingsModal.vue`: `uncommittedPrompts` holds the lane and patch, not the workflow. `commitTypedPrompts` runs on blur, lane id change, or unmount. By then the board shows B.
- `updateLaneInBoard` finds the id in B and writes there, or finds nothing and drops the text silently.

The ticket's suspects:

| Suspect | Finding |
|---|---|
| Unflushed draft | **Confirmed.** This is the bug |
| Swap itself | Ruled out. Saved prompts round-tripped A → B → A → B in the same test |
| Store pull on switch | No fault found by reading the code: the edit check covers the prompt columns and prompt files. An existing test covers local file edits. Not reproduced |
| Shared prompt files | Real, but documented (feature-map 3.1) and not caused by switching. Out of scope |

**Reach:** with the mouse, clicking away blurs the box and saves first. The loss needs a switch with no blur: a board opening on its default workflow, or another window or an agent switching it. The ticket doesn't say which route was used.

## How it should work
1. Typed text belongs to the workflow that was active when it was typed.
2. On a switch, held text is saved to that workflow. Switching back shows it.
3. The other workflow's lanes are never changed by that save.
4. If Lane Settings stays open because B has the same lane id, it shows B's saved prompts, never A's typed text.
5. The two markdown file path fields follow the same rules. Today they save only on `change`, so an unblurred path is lost on any unmount.
6. If the original workflow or lane is gone, the existing error banner says so. Nothing is written elsewhere.
7. No new controls, prompts or visual changes.

## Implementation
1. **`LaneSettingsModal.vue`**
   - Store the active workflow id with each held edit (`board.activeWorkflowId ?? DEFAULT_WORKFLOW_ID`).
   - Commit and reset drafts when the lane id **or** active workflow id changes. The reset matters when A and B have the same saved prompt, since the source watch won't fire.
   - Hold the two path fields on `input`, through the same mechanism.
2. **`boardContext.editLane` → `store.updateLane` → `lane:update`**: accept an optional `workflowId`. Without it, behavior is unchanged.
3. **`projects.ts`**: decide inside the queued write, not before it. If `workflowId` is still active, use today's path. Otherwise send the patch to main without patching the live board, then refresh workflow summaries.
4. **`stateRepository.ts`**: in one transaction, if the workflow is active, call `updateSwimLane`; otherwise patch that lane's row in `workflows.lanes_json`. Main must recheck, because another window may have switched.
   - Columns needed: `agent_prompt`, `current_agent_orchestrator_prompt`, `orchestrator_prompt` (cleared by `orchestratorPromptPatch`), `agent_file_path`, `orchestrator_file_path`. Reject other fields for an inactive workflow.
   - Validate `workflowId` in the IPC handler like the other ids.

Flushing drafts inside `switchWorkflow` is not enough: it misses switches made outside the window.

No schema change. Log new queries in `docs/dbQueryList.md`; update feature-map 3.1 and Lane Settings.

## Acceptance criteria
- [ ] Type both prompts in A, switch to a **clone** without blurring, switch back: A has both, B is unchanged
- [ ] Same with a workflow that lacks the lane: A has both, no error
- [ ] Same when the switch comes from outside and arrives through `refresh()`
- [ ] Same for text held in the Rules view, and for both file path fields
- [ ] With the modal still open after the switch, it shows B's prompts, including when A and B had the same saved prompt
- [ ] Saved prompts in A and B survive A → B → A → B
- [ ] A linked workflow or lane with saved local prompt edits is not overwritten by a switch
- [ ] Original lane or workflow deleted: error banner, no other lane changed
- [ ] Blur, lane step and close still save as today; store pull, clone and publish tests pass unchanged

## Tests
- `stateRepository.test.ts`: round trip of the prompt and path columns; write to an inactive workflow leaves live lanes alone; missing lane or workflow throws.
- `ipcHandlers.test.ts`: `lane:update` with and without `workflowId`; `workflow:activate` keeps local edits on a linked workflow with an update waiting.
- `LaneSettingsModal.test.ts`: held edits commit with the original workflow id; drafts reset on workflow change.
- One store-level test for a queued write whose workflow is no longer active.

Then check in the running app on an isolated DB copy: type without blurring, switch the workflow from a second connection, switch back.

## Out of scope
- Same-named lanes in different workflows sharing `SwimlaneAgentPrompt/<lane>/` files
- Clones sharing the source's file path when both prompt files are empty (`copyLane` skips them)
- The Output field and other lane fields
- Recovering text already lost: it was never stored. A clone may hold text typed in its source; that can't be detected, so check cloned lanes by hand

## Design
Not needed: a data-saving fix with no UI or UX change. Next Lane rule 2 applies → In Development.

## Branch / worktree
- Branch: `t308-bug-when-switching`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t308`
- This PRD and `docs/dbQueryList.md` are uncommitted there; include them in the PR.

## Open questions
None
