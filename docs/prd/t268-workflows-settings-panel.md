# PRD: Workflows as a Settings panel (#268)

Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t268`
Branch: `t268-workflow-settings-should` (off main @ `c5f07c7`)

## What we're building
Move the standalone Workflows modal into the Settings panel as a new **Workflows** section under **Board Settings** (after Auto-Run, icon 🔀). The board filter bar's workflow label becomes a shortcut that opens Settings on that section. The modal goes away.

## Who it's for
Anyone running a board in Project Tracker who manages workflows: switching boards' workflows, creating, cloning, renaming, publishing, or pulling from the Workflow/Swimlane Stores.

## Problem it solves
- Workflows are board settings but live in a separate centered modal, so board config is split across two surfaces.
- The modal blocks the board. Switching a workflow closes it, so you can't compare workflows side by side with the board behind.
- The Settings panel already has the right frame for this: board-scoped groups, a floating non-modal panel, resizable.

## How it should work
1. Settings sidebar → Board Settings group: Display, Metrics, Auto-Run, **Workflows** (🔀).
2. Selecting Workflows shows the full existing UI in the right pane:
   - workflow list + row actions: switch, Get update, Set as default, Publish/Republish, History, Rename, Delete
   - Create / Save / Clone
   - Workflow Store section, Swimlane Store section
   - Behavior identical to today's modal
3. Clicking the workflow label in the board filter bar:
   - Settings closed → opens Settings with Workflows selected
   - Settings open → switches to Workflows
4. Switch / create / clone never closes anything. The panel stays open; the board updates behind it.
5. Closing: Settings ✕ or Esc. No separate Close button.
6. Esc inside an inline rename or confirm cancels only that action (existing `.stop` handlers), not the panel.
7. Board-only: the Dashboard's Settings doesn't show Workflows (same rule as Display/Metrics/Auto-Run).

## Current code (verified)
- `BoardFilters.vue:109`: workflow label emits `openWorkflows`
- `BoardView.vue:116`: `workflowsModalOpen` ref; also referenced in the modal-open check (~:167) and `closeModals` (:307); template renders `<WorkflowsModal>`
- `UiSettingsPanel.vue:25`: `SECTION_GROUPS`; `:51` `hasBoard` checks `slots.display || slots.metrics || slots.autoRun`
- `uiDemo.ts:137-140`: `uiDemoPanelOpen`, `SettingsSection` type, `selectedSettingsSection`
- Tests: `WorkflowsModal.test.ts`, `WorkflowStoreSection.test.ts` mount `WorkflowsModal`

## Implementation sketch
- `src/uiDemo.ts`: add `'workflows'` to `SettingsSection`
- `src/components/UiSettingsPanel.vue`:
  - Board group: `{ id: 'workflows', icon: '🔀', label: 'Workflows' }` after Auto-Run
  - `<slot v-else-if="activeSection === 'workflows'" name="workflows" />`
  - `hasBoard` also checks `slots.workflows`
- `src/components/WorkflowsModal.vue` → rename to `WorkflowsSettings.vue`:
  - drop backdrop, `section.modal`, `role="dialog"`, Close button, `close` emit
  - keep title as section heading + InfoTip
- `src/views/BoardView.vue`:
  - `#workflows` slot renders `<WorkflowsSettings :project-path>`
  - `@open-workflows` → `selectedSettingsSection = 'workflows'; uiDemoPanelOpen = true`
  - delete `workflowsModalOpen` (ref, modal-open check, `closeModals`, template)
- CSS: move `.workflows-modal` width rules to the settings body; rows must fit the 688px default panel width (panel is resizable)
- Tests: point both test files at `WorkflowsSettings`; add a `UiSettingsPanel` test that Workflows shows only when the slot is provided
- `feature-map.md`: Workflows entry → lives in Settings → Board Settings → Workflows

## Acceptance criteria
- [ ] "Workflows" item in Board Settings, after Auto-Run, icon 🔀
- [ ] Right pane shows list + row actions, Create/Save/Clone, Workflow Store, Swimlane Store; same behavior as before
- [ ] Workflow label opens Settings on Workflows (closed) or switches to it (open)
- [ ] No `modal-backdrop`, no `workflowsModalOpen`, no Close button for workflows
- [ ] Esc in rename/confirm cancels only that inline action
- [ ] Not shown on Dashboard Settings
- [ ] Switch/create/clone leaves the panel open; board updates behind it
- [ ] `WorkflowsModal.test.ts` / `WorkflowStoreSection.test.ts` pass against the new component (renamed as needed)
- [ ] Exercised on an isolated DB copy: label → Settings on Workflows; switch, rename, publish, Esc behavior

## Out of scope
- Any change to workflow action behavior or the store sections
- Settings panel size/position
- Workflows on the Dashboard
- Ticket context menu "pick workflow" dialog (`WorkflowMoveDialog`)

## Design
Not needed. Existing UI moves into an existing panel with established section chrome. No new visual language.

## Decisions (defaulted under full auto)
- Group: Board Settings, last item (workflows are per-board)
- Panel stays open after switching workflow (non-modal, board visible)
- Workflow label in the filter bar stays as the shortcut

## Open questions
None
