# PRD — Ticket #228: Auto-Run section in Board Settings

Status: Idea → **PRD** (no open questions)

## Problem
Every lane's Auto-Run confirm modal (`AutoRunConfirmModal.vue`) seeds its pickers from that lane's own settings. When a lane leaves a setting unset, the modal falls back to built-in values: the first agent, the CLI-default model, the Open In picker's terminal, and the local machine. To change the starting picks you have to set each lane separately. The board has no single place to say "Auto Run on this board normally uses agent X, model Y, shell Z, on machine M".

## Done when
- Settings → **Board Settings** has an **Auto-Run** sidebar entry, next to Display and Metrics.
- That section has the same controls as the Auto-Run modal, in the same two-column layout:
  - **Ticket agents:** Agent, Model, Ticket agents run on (machine), Shell (the terminal list plus Headless).
  - **Orchestrator:** Agent ("Same as ticket agent" + agents), Model, Machine. It is hidden when Shell = Headless, as in the modal.
- A value picked there becomes the modal's starting value for any lane that has not set that field itself.
- The modal can still change any pick for a single run, and that run's picks do not write back into the board defaults.

## Code today (verified 2026-12-08 on `a0ec581`)
- Modal: `src/components/board/AutoRunConfirmModal.vue` seeds its refs from the lane:
  - `findAgent(agents, lane.autoRunAgentId)`
  - `lane.autoRunModel || agent.defaultModel`
  - `lane.orchestratorAgentId ?? ''` and `lane.orchestratorModel ?? ''`
  - `autoRunTerminal(lane)`
  - `effectiveMachine({}, lane)` (from `lane.autoRunHost`)
  - `lane.orchestratorHost ?? LOCAL_MACHINE`
- `autoRunTerminal` lives in `src/components/board/boardContext.ts:90` and calls `resolveAutoRunTerminal(lane.autoRunTerminalId, openInStore.selectedId)`.
- On confirm, `src/views/BoardView.vue:377` `rememberMachines` writes changed machine picks back to the **lane** (`autoRunHost`, `orchestratorHost`).
- Auto Run triggered by a lane move uses the same lane fields with no modal: `src/stores/agentRuns.ts:208-209` (`findAgent(agents, toLane.autoRunAgentId)` and `resolveAutoRunTerminal(toLane.autoRunTerminalId, …)`).
- Lane fields (`src/shared/tickets.ts:32-45`) are all optional, and new lanes leave them unset, so a board-level fallback would actually take effect.
- Settings panel: in `src/components/UiSettingsPanel.vue` the `SECTION_GROUPS` "Board Settings" group holds `display` and `metrics`. `SettingsSection` (`src/uiDemo.ts:128`) is `'metrics' | 'display' | 'ui' | 'machine'`. The section content is passed in through named slots (`<slot name="metrics">`).
- Per-board UI state goes in `BoardPreferences` (`src/shared/preferences.ts:91`) via `store.boardPreferences(projectPath)` / `savePreferences`. Lane config goes in SQLite (`electron/storage/stateRepository.ts`, `rowMappers.ts`).

## Requirements
### R1 Data: `BoardAutoRunDefaults`
- New optional type with the same fields as `AutoRunPicks`:
  - `agentId?`, `model?`, `terminalId?` (a terminal id or `'headless'`), `machine?`
  - `orchestratorAgentId?`, `orchestratorModel?`, `orchestratorMachine?`
- Store it per board as `BoardPreferences.autoRunDefaults?`. It is persisted the same way as the other board preferences, with no DB migration. Normalise it on load:
  - drop unknown keys
  - an agent id that no longer exists drops to unset
  - a machine ref that no longer exists drops to unset, matching how `MachineSelect` handles a removed machine
- Add a pure helper in `src/shared/autoRun.ts`, `autoRunStartPicks(lane, boardDefaults, agents, pickerTerminalId)`. It returns the starting `AutoRunPicks`. For each field, the first value that is set wins:
  1. **lane** field
  2. **board default**
  3. today's built-in fallback
- Unit tests in `autoRun.test.ts` cover each field's precedence, and that an orchestrator model is cleared when the agent in effect changes (the same rule as `changeAgent`).

### R2 Board Settings → Auto-Run section
- Add `'autoRun'` to `SettingsSection` and `{ id: 'autoRun', icon: '▶', label: 'Auto-Run' }` to the Board Settings group, after Metrics. Render it through a new named slot that BoardView fills, as Display and Metrics are filled.
- New component `src/components/board/AutoRunDefaultsSettings.vue`:
  - It reuses `ModelField`, `MachineSelect`, `TERMINAL_TARGETS` and the modal's `.auto-run-columns` / `.auto-run-column` styles.
  - Each control has an unset option ("App default" / "CLI default" / "Open In terminal" / "This Mac"). Choosing it clears the key.
  - Changing the ticket agent clears the ticket model. It also clears the orchestrator model when the orchestrator is "Same as ticket agent", copying `changeAgent` and `changeLaneAutoRunAgent`.
  - Edits save immediately through `savePreferences`. There is no Save button, matching Display.
  - Add a one-line hint: "Starting picks for the Auto-Run dialog. A lane's own Auto Run settings override these."
- Out of this section: remote path fields and launch blockers (`RemotePathField`, `runBlockers`). Those belong to a specific run, and remote paths are already edited per machine.

### R3 Modal and move-triggered runs use the defaults
- `AutoRunConfirmModal.vue` seeds its refs from `autoRunStartPicks(...)` instead of reading the lane directly.
- `boardContext.autoRunTerminal(lane)` falls back to the board default before the Open In picker. Both the modal and `LaneSettingsModal` already call it, so the Lane Settings Shell select shows the value in effect.
- `src/stores/agentRuns.ts:208-209` applies the same lane → board → built-in order to agent and terminal, so moving a ticket into a lane and clicking Run start with the same picks. If the board default shell is Headless, a move-triggered run falls back to the Open In terminal, because that path has no headless branch today.
- `rememberMachines` keeps writing to the lane, unchanged. A per-run pick never edits the board defaults.

### R4 Tests / verify
- Unit tests:
  - `autoRunStartPicks` precedence
  - preference normalisation, including a stale agent or machine
  - `AutoRunDefaultsSettings` renders both columns and hides Orchestrator on Headless
  - `AutoRunConfirmModal.test.ts` with a board default and an empty lane starts on the board default, and with a lane value set starts on the lane value
- Manual check in the app, with screenshots in `docs/pr-screenshots/t228-*.png`:
  1. Set board defaults.
  2. Open Auto Run on a lane with nothing set: the modal shows the board picks.
  3. Set the lane's agent: the modal shows the lane agent and the board values for everything else.

## Decisions (defaulted, no blockers)
- **D1 Precedence: lane > board > built-in.** Lanes already have their own Auto Run fields, and a value set on a lane is more specific than a board-wide one. "Set the defaults for the modal" is read as being the default for anything a lane hasn't set. [~80% confidence. The alternative, board overrides lane, would make the lane Auto Run fields dead and is not done.]
- **D2 Stored in `BoardPreferences`, not SQLite.** These are UI starting values, like the Display settings. They are per board (per project), not app-wide, because the section sits under *Board* Settings.
- **D3 "Same controls" means the modal's pick controls:** agent, model, machine and shell for ticket agents, and agent, model and machine for the orchestrator. Per-run items (remote path fields, launch blockers, the ticket list or count, Cancel/Run) are not controls and are left out.
- **D4 Lane-only Auto Run settings stay on the lane:** worktrees, next lane, closes ticket, sets version, and orchestrator poll. They are not in the modal, so they are outside "same controls".

## Out of scope
- Changing lane Auto Run settings or removing them.
- App-wide (cross-project) Auto-Run defaults.
- Headless support for move-triggered runs.
- Any change to the Auto-Run modal layout (#227 owns that).

## Branch / worktree
- Branch: `t228-create-an-auto`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t228`

## Footer
Status: PRD · Next: In Development · Open Questions: 0
