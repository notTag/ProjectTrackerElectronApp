# PRD — #271 Remove redundant Workflow / Default workflow selects from Settings → Display

Branch `t271-settings-workflow-default` · worktree `.worktrees/t271`
Labels: ui, settings, cleanup · Design: not needed (a removal, plus one badge turned into a button that reuses existing classes)

## What we're building
Delete the **Workflow** and **Default workflow** selects at the top of ⚙ Settings → Display. ⚙ Settings → Workflows already does both jobs. The one thing only Display can do today is clear the default (`None`), so that moves to Workflows: the `Default` badge becomes a button that clears it.

## Who it's for
Anyone setting up a board's display or workflows. Today there are two places that set the same thing, and Display opens on workflow controls that have nothing to do with display.

## Problem it solves
- Duplicate controls: three places switch workflows (Display select, Workflows panel rows, titlebar `WorkflowPicker`) and two set the default (Display select, Workflows panel)
- Display is meant for showing and hiding board UI, and workflow selection doesn't belong there
- Keeps behavior intact: if the select were removed with no replacement, a default could never be cleared once set

## Current state (verified)
- `src/components/board/DisplaySettings.vue:97-122`: two `label.display-workflow` selects and an `<hr />`
  - Workflow → `store.switchWorkflow` (`switchWorkflowTo`, line 43); disabled while agents run (`workflowSelectTitle`)
  - Default workflow → `store.setDefaultWorkflow(path, value || null)` (`setDefaultWorkflowTo`, line 49); `None` clears it
- `src/components/WorkflowsSettings.vue:310-322`: the default row shows `<span class="full-auto-badge">Default</span>`, and every other row shows a `Set as default` button
- `setDefaultWorkflow(path, null)` already works end to end: store `projects.ts:481` → `projectTrackerApi.ts:185` → `webBridge.ts:133` (`workflow:setDefault`) → repository (`stateRepository.test.ts:718` covers clearing back to undefined)
- `.display-workflow` has no CSS rule under `src/`, only the class attribute

## How it should work
1. **Display panel**: starts at the Ticket Dashboard `<details>` section. No workflow selects and no `<hr />`. The sections and their stored open state (`display-settings-open:*` in localStorage) work as before.
2. **Workflows panel, default row**: the `Default` badge becomes a button
   - Keeps the badge look (`full-auto-badge`), plus whatever is needed to make it read as clickable (pointer cursor, hover)
   - `aria-label="Clear default (<name>)"`, `title="Stop opening the board on this workflow"`
   - Click → `store.setDefaultWorkflow(projectPath, null)`; the row then shows `Set as default`
3. **With no default**: the board opens on the last active workflow (`openOnDefaultWorkflow` behavior is unchanged)

## Implementation notes
- `DisplaySettings.vue`: delete the template block, `workflows`, `activeWorkflowId`, `runningItems`, `agentsRunning`, `workflowSelectTitle`, `switchWorkflowTo`, `setDefaultWorkflowTo`; drop the `activeWorkflow`, `boardWorkflows`, `workflowBlockedTitle` imports; drop `store`/`projectPath` from the `useBoardContext()` destructure if nothing else uses them (typecheck will tell you)
- `WorkflowsSettings.vue`: swap the `<span>` for a `<button type="button">`
- No changes to the store, bridge, IPC, or DB

## Acceptance criteria
- Display panel shows no Workflow or Default workflow select; sections render and keep their open state
- Workflows panel still switches workflows (row click) and sets a default (`Set as default`)
- Clicking `Default` clears it, the row then shows `Set as default`, and reopening the board stays on the last active workflow
- `DisplaySettings.test.ts`: `findAll('select')` length goes from 2 to 0 (line 32); remove `switchWorkflow`, `setDefaultWorkflow` and `boardRunningItems` from the mock if they're no longer used (line 9)
- `WorkflowsSettings.test.ts`: new case where clicking the Default badge calls `setDefaultWorkflow(projectPath, null)`
- `bun run test` and typecheck pass

## Out of scope
- Titlebar `WorkflowPicker` (stays as the quick switcher)
- How the default is applied when the board opens
