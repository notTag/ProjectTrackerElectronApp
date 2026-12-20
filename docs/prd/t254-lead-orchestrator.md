# #254 — Lead orchestrator option in the Auto Run modal

## What
A project-wide **Lead orchestrator**: one agent session per project that sits above the per-lane orchestrators. It is launched from the Auto Run modal by a new checkbox, and its prompt is edited in board Settings with the same Text / Rules editor the lane prompts use.

## Who
The board owner running several lanes on Auto Run / Full auto at once. Today each lane has its own `AUTORUN-ORCHESTRATOR-<LANE>` tab and nobody watches the board as a whole.

## Problem
- Orchestrators are per lane only (`orchestratorTabTitle` / `orchestratorSessionName`, `src/shared/orchestrator.ts:62-77`). Cross-lane work (stuck handoffs, lanes waiting on each other, one summary of the board) falls to the user.
- No place to define what a board-level coordinator should do.
- The Auto Run modal mixes the session/shell choice ("Each opens in its own <shell> tab" / Headless, `AutoRunConfirmModal.vue:128`) into the "Ticket agents" column, so there is nowhere natural for a board-level session option.

## How it works

### Auto Run modal (`src/components/board/AutoRunConfirmModal.vue`)
- New full-width section **Sessions** below the two columns (Ticket agents / Orchestrator).
- Move into it, unchanged in behavior: the "Each opens in its own <shell> tab." / "Each runs Headless in the background." picker and its `placementHint`.
- Add checkbox **Start a Lead orchestrator**.
  - Unchecked by default. Not remembered between runs (v1).
  - When a Lead orchestrator is already live for this project: shown checked + disabled, hint "Lead orchestrator already running".
  - Headless shell: follows the headless lane orchestrator rule (`canRunInBackground` / "messageable agents only"); disabled with a hint when the chosen agent can't run that way.
- Unchecked → lane run is byte-for-byte the same as today.

### Launch (`src/views/BoardView.vue` `launchTerminalAutoRun` / `launchHeadlessAutoRun`)
- Checked → after the lane run launches, open exactly one Lead orchestrator session.
- Agent / model / machine: same as the lane orchestrator choice (`orchestratorAgentChoice`). No separate pickers in v1.
- Title / session name: `AUTORUN-LEAD-ORCHESTRATOR · <folder>#<hash>` — build with the same `projectTitleSuffix` + code-point cap as `orchestratorTabTitle`, so two boards never share it. Add `leadOrchestratorTabTitle(projectPath)` + `leadOrchestratorSessionName(agent, projectPath)` beside the lane ones.
- Dedupe: reuse the lane orchestrator's "only when that tab isn't already open" path (terminal tab list) and `isOrchestratorAlive` for headless (`src/stores/agentRuns.ts:507`). Same fallbacks: terminals that can't list tabs launch a new one; a failed check is reported in the notice.
- Modal liveness: on open, the modal asks the same check whether the Lead tab/session is live and sets the checkbox state from it.
- Full auto handoffs never start a Lead orchestrator (only the modal checkbox does).

### Prompt
- Prompt = Lead prompt (from Settings) + generated project context: project path + name, DB path, lane list (ids + names), lane orchestrator session names for lanes with a live run, shell recipes (`listTabs` etc. from `TERMINAL_TAB_RECIPES`).
- Reuse `orchestratorPromptContext` pieces; no new token system. Missing Lead prompt → app default.
- Lead follows the same safety rules as lane orchestrators: never exits/closes its own tab, never closes a tab the user may be typing in, messages only sessions named in its context.

### Settings (`src/components/UiSettingsPanel.vue`, `src/views/BoardView.vue`)
- New Board Settings sidebar entry **Lead Orchestrator** (after Auto-Run), slot `leadOrchestrator`, added to `hasBoard`.
- Body: one prompt field with `PromptViewToggle` (Text / Rules) + `PromptRulesEditor`, same as `LaneSettingsModal.vue:364,448`. View state stored like `lanePromptView` (`src/modalWidth.ts:16`).
- Storage: per project, board-level, synced with the board like lane prompts. App default fallback like `defaultAgentOrchestratorPrompt` (`src/shared/projects.ts:76`). Blank counts as unset.
- Save → reopen shows the saved prompt; next Lead launch receives it.

## Acceptance
- Auto Run modal shows a Sessions section holding the shell picker + hint and the Lead checkbox; with the box unchecked a lane run behaves exactly as before.
- Checking it launches exactly one Lead orchestrator; a second Auto Run on another lane shows it checked + disabled "already running" and launches none.
- Two boards each get their own Lead (titles differ by folder#hash).
- Settings → Lead Orchestrator: Text / Rules toggle edits and saves; reopening shows the saved prompt; the launched session's prompt contains it plus the project context.
- Headless: checkbox obeys the headless orchestrator rule.
- Tests: title/session-name helpers (cap + suffix), modal section render + disabled state, prompt contains saved Lead prompt and lane list.
- `feature-map.md` updated (Auto Run modal, orchestrators, Settings).

## Out of scope (v1)
- Separate agent/model/machine pickers for the Lead.
- Auto-starting the Lead from Full auto handoffs.
- Any change to the "Project Orchestrator" swim lane on this board.
- Remembering the checkbox per lane.

## Assumptions (full auto defaults)
- "Project Orchestrator" in the ask = this Lead orchestrator configured in board Settings, not the existing "Project Orchestrator" swim lane.
- One Lead per project; its job is whatever its prompt says — the app only launches, dedupes and feeds the prompt.

## Workflow
- Branch: `t254-add-a-lead` · Worktree: `.worktrees/t254`
- Next lane: Design (Next Lane rule 1 — new modal section, checkbox states, new Settings page)
