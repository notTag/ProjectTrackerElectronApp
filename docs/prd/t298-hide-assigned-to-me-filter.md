# #298 — Hide the "Assigned to me" filter by default

## What
The board filter bar (`src/components/board/BoardFilters.vue:146`) shows an "Assigned to me" toggle. It becomes hidden by default on every board, new or existing. It is not deleted: Display Settings → filter controls can still turn it back on.

## Who
Single-user boards today (the user is the only assignee). The filter returns once boards go multi-user (cloud RBAC direction), which is why it is hidden rather than removed.

## Problem
On a one-person board "Assigned to me" filters nothing useful and takes space in the filter bar. A per-board hide switch already exists, but every control defaults to shown, so each board needs a manual toggle.

## How it works
Follow the `MODAL_FIELDS_HIDDEN_BY_DEFAULT` / `knownModalFields` pattern in `src/shared/preferences.ts` (how `laneTimes` became hidden by default, :118 and :144-156):

- `FILTER_CONTROLS_HIDDEN_BY_DEFAULT: BoardFilterControl[] = ['mine']`
- `BoardPreferences.knownFilterControls?: BoardFilterControl[]` — ids from `BOARD_FILTER_CONTROLS` that existed when prefs were saved
- `createDefaultBoardPreferences()` — `hiddenFilterControls: [...FILTER_CONTROLS_HIDDEN_BY_DEFAULT]`, `knownFilterControls: all ids`
- `getBoardPreferences()` — saved prefs get each default-hidden control added to `hiddenFilterControls` when `saved.knownFilterControls` is missing or does not list it, then `knownFilterControls` is set to all ids. Generalize/reuse the `withNewDefaultHiddenModalFields` shape; don't copy-paste a second near-identical function if one helper covers both
- Saved prefs with no `hiddenFilterControls` at all fall through to the defaults (already hidden)
- User re-shows it in Display Settings → `toggleFilterControl` removes `mine`; `knownFilterControls` already lists `mine`, so the next load does not re-hide it

### "Only mine" while hidden
`showOnlyMine` (`useBoardFilters.ts:23`) is an in-memory `ref(false)`, never persisted. After the upgrade the app restarts, so the filter starts off and cannot be stuck on with no visible button. Hiding the control from Display Settings already clears it (`DisplaySettings.vue:31` → `clearFilterOf('mine')`, `useBoardFilters.ts:87`). No extra code needed; verify with a manual check.

## Acceptance criteria
- Board with no saved preferences: filter bar has no "Assigned to me" button
- Board with preferences saved before this change: button hidden on first load after upgrade
- Display Settings → filter controls lists "Assigned to me", unchecked; checking it shows the button; choice persists across reloads
- "Only mine" filter never applies while the control is hidden
- Other filter controls (query, lanes, No status, GitHub Issues, column toggles) unchanged
- Tests in `src/shared/preferences.test.ts`:
  - default prefs hide `mine`
  - legacy saved prefs (no `knownFilterControls`) get `mine` hidden once, keeping other saved hidden controls
  - user re-show (saved with `knownFilterControls` listing `mine`, `hiddenFilterControls` without it) survives reload

## Out of scope
- Removing assignee data, the assignee card field, or the modal Assignee field
- Deleting the "Assigned to me" filter logic or its Display Settings toggle
- Other filter bar layout/styling changes

## Design notes
Only visible change: one fewer button in the filter bar by default. Design lane should confirm the remaining controls' spacing still reads well and that the Display Settings unchecked state is clear.

## Branch / worktree
- Branch: `t298-ticket-dashboard-filter`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t298`
