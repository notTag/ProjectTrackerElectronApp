# #278 Project Dashboard settings show only Project Dashboard settings

## Problem

Settings on the Project Dashboard (`DashboardView.vue:461` → `<UiSettingsPanel />`) opens with the Board group hidden (no slots, `UiSettingsPanel.vue:60-61`), but its **UI Settings** section still lists all of `UI_DEMO_CONTROLS` (`UiSettingsPanel.vue:302`). Most of those controls only style the Ticket board (`src/styles/board.css`):

| Control | CSS var | Styles |
|---|---|---|
| Swimlane radius / opacity % | `--ui-radius-lane`, `--ui-alpha-lane` | board only |
| Ticket card radius / opacity % | `--ui-radius-card`, `--ui-alpha-card` | board only |
| Swimlane hover grow % | `--ui-lane-hover-grow` | board only |
| Ticket hover grow % | `--ui-card-hover-grow` | board only |
| Card text justify / content align | `--ui-card-text-align`, `--ui-card-align-items` | board only |
| Button radius | `--ui-radius-button` | app-wide (`base.css:196`) |
| Modal radius / opacity % | `--ui-radius-modal`, `--ui-alpha-modal` | app-wide (`modal.css:21-22`) |

So on the Project Dashboard you can change settings that do nothing there. They only show up after you open a project's Ticket board.

## Requirements

1. Settings opened from the Project Dashboard lists only controls that affect the Project Dashboard: Button radius, Modal radius, Modal opacity %, plus App Settings (Machine, API Keys).
2. Settings opened from the Ticket board is unchanged: every UI control, plus the Board group.
3. Values stay per machine in the same localStorage key (`project-tracker-ui-demo`). Hiding a control on the dashboard does not reset or change its value.
4. "Reset" in UI Settings resets only the controls listed in that view.

## Approach

- Tag each control in `UI_DEMO_CONTROLS` with its scope (`'board' | 'app'`). The `radius()`/`alpha()` helpers take the scope.
- `UiSettingsPanel` already knows when it is on the board (`hasBoard`). Filter the rendered controls (`UiSettingsPanel.vue:302`) to app-scoped ones when `hasBoard` is false.
- `resetUiDemo` resets the listed controls only.

## Acceptance

- Project Dashboard → Settings → UI Settings shows no Swimlane or Ticket card controls.
- Ticket board → Settings → UI Settings shows all controls, as today.
- A board-only value set on the board is unchanged after Reset on the dashboard.
- Unit test in `UiSettingsPanel.test.ts`: dashboard mount (no slots) renders only app-scoped controls.

## Out of scope

- New knobs for dashboard-only surfaces (project cards, metrics). Add them in a new ticket if wanted.
- Separate per-view values for app-wide knobs (button/modal). They style both views, so one value is correct.

## Assumption

"Should not reflect changes on the Ticket dashboard" is read as: the dashboard panel must not show or carry Ticket-board settings. If it means the dashboard needs its own copy of the shared knobs, reopen.
