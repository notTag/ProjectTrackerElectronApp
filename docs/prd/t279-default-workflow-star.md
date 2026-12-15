# PRD — #279 Show the default workflow with a star icon

Branch `t279-the-default-dashboard` · worktree `.worktrees/t279`
Labels: ui, workflows · Design: small (one inline SVG icon, existing theme tokens)

## What we're building
A star next to each workflow's name marks the board's default workflow. The default workflow gets a solid star in the accent color. Every other workflow gets a hollow star in the muted (inactive) theme color. In ⚙ Settings → Workflows the star is the toggle: click a hollow star to make that workflow the default, click the solid star to clear it. This replaces the `Default` badge and the `Set as default` button.

## Who it's for
Anyone using more than one workflow on a board. A star is the familiar "favorite/default" signal, takes less room than a badge plus a button, and shows the default where the workflow name already appears.

## Current state (verified)
- One default per board is already enforced by the data model: `projects.default_workflow_id` is a single nullable column (#247). Setting a new default replaces the old one (`stateRepository.setDefaultWorkflow`); deleting the default workflow clears it
- `src/components/WorkflowsSettings.vue:310-329`: default row → `full-auto-badge` button `Default` (clears, #271); other rows → `Set as default` button. Both call `store.setDefaultWorkflow(projectPath, id | null)`
- `src/components/WorkflowPicker.vue:103-105`: menu rows show a `Default` badge span on the default workflow
- `src/components/board/BoardFilters.vue:109-112`: the board's workflow label (`activeWorkflowSummary.name`) shows no default marker
- No icon library in the project. Theme tokens: `--color-text-muted` (inactive), `--color-accent-yellow` / `--color-accent`

## How it should work
1. **Star icon**: one small component `src/components/DefaultWorkflowStar.vue`, an inline SVG star, prop `filled: boolean`
   - filled → `fill: var(--color-accent-yellow)`, same stroke
   - hollow → `fill: none; stroke: var(--color-text-muted)`
   - Sized to the text (`1em`), sits before the workflow name
2. **Settings → Workflows rows** (the toggle)
   - The star is its own `<button type="button">` before the row's name button (not nested in it)
   - Hollow: `aria-label="Set <name> as default"`, `title="Open the board on this workflow"`, click → `store.setDefaultWorkflow(projectPath, workflow.id)`
   - Solid: `aria-label="Clear default (<name>)"`, `title="Stop opening the board on this workflow"`, click → `store.setDefaultWorkflow(projectPath, null)`
   - `aria-pressed` reflects default state
   - Remove the `Default` badge button and the `Set as default` button
3. **Titlebar WorkflowPicker menu rows**: star before each name, display-only (the row is already a button, so no nested button). Replaces the `Default` badge span; keep `title="The board opens on this workflow"` on the solid star
4. **Board workflow label (BoardFilters)**: star before the active workflow's name, display-only, solid when the active workflow is the default
5. **One default only**: no new logic. Selecting a new star moves the solid star off the old default in the same render, because the state holds a single `defaultWorkflowId`

## Implementation notes
- No store, bridge, IPC or DB changes
- Hover on the hollow toggle star in Settings may switch to the accent stroke so it reads as clickable
- Reuse the existing `full-auto-badge` class nowhere new; drop it from these two spots only

## Acceptance criteria
- Each workflow name in Settings → Workflows, the WorkflowPicker menu and the board workflow label shows a star
- The default workflow's star is solid in the accent color; all others are hollow in `--color-text-muted`
- In Settings, clicking a hollow star sets that workflow as default and the previous default's star turns hollow; clicking the solid star clears the default (all hollow)
- At most one solid star per board at any time
- No `Default` badge or `Set as default` button remains
- Stars are visible in light and dark themes
- `WorkflowsSettings.test.ts`: replace the badge case (line 127) with star cases: one solid star on the default row, hollow on others; click hollow → `setDefaultWorkflow(projectPath, id)`; click solid → `setDefaultWorkflow(projectPath, null)`
- `bun run test` and typecheck pass

## Assumptions (flag if wrong)
- "Active" in the ticket means "is the default workflow", not "is the currently selected workflow"
- "Title of the workflow" covers every place the workflow name is the label: Settings rows, picker rows, board label

## Out of scope
- How the default is applied when the board opens (unchanged, #247)
- Starring tickets, lanes or projects
