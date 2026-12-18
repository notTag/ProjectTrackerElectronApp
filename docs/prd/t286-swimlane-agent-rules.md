# PRD — #286 Swimlane agent rules: global rules toggle

Branch `t286-swimlane-agent-rules` · worktree `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t286`

## Verdicts
- PRD required: yes. New board-level data (DB columns + migration), prompt assembly changes in two builders, and editor behavior shared by two screens
- Design lane: needed. New globe toggle control on every rule row, an active state, and a grouped "global then lane" rules list. Next lane after PRD: Design

## What we're building
A globe toggle on each rule row of the lane rules editor (`PromptRulesEditor.vue`). Turning it on makes that rule global: it applies to every lane on the board, for its kind (agent rules or orchestrator rules). Global rules are stored once per board and shown at the top of every lane's rules list.

## Who it's for
Anyone setting up a board's swimlane agents and orchestrators, especially boards running full-auto lane chains where every lane must follow the same house rules (e.g. "record every DB query in docs/dbQueryList.md").

## Problem it solves
Rules are per-lane today. A rule every lane needs has to be retyped in each lane and kept in sync by hand. Copies drift, new lanes miss them, and agents end up following different rules per lane.

## How it should work

### UI (Lane Settings + Ticket Graph lane details panel)
- Each rule row: ☰ handle, textarea, `×` delete, and a globe icon button stacked under the `×`
- Globe is a toggle button
	- `aria-label`: `Make rule N global` when off, `Make rule N lane-only` when on
	- `aria-pressed` reflects state; tooltip explains it ("Apply to every lane" / "Global: applies to every lane")
	- Active state visibly different (accent color/fill), not color-only
- List order: global rules first (globe active), then the lane's own rules
- Drag reorders within a group only (globals among globals, lane rules among lane rules)
- Raw-markdown view: shows only the lane's own prompt plus a note "N global rules also apply" (globals editable only in rules view)

### Behavior
- Globe on (lane rule): rule is removed from this lane's prompt and appended to the board's global list for that kind
- Edit text of a global rule in any lane: updates the single board copy, so every lane shows it
- `×` on a global rule: removes it from the board list (every lane)
- Globe off (global rule) in lane X: rule is removed from the global list and added to lane X's own rules; other lanes lose it
- New lanes show/apply existing globals automatically (no copying)
- Agent and orchestrator globals are separate lists; neither leaks into the other's prompts
- Same save/draft flow as the editor today: `@draft` while typing, `@save` on commit (lane switch, modal close, blur)

### Data
- `ProjectBoard` (`src/shared/board.ts`) gains `globalAgentRules?: string[]` and `globalOrchestratorRules?: string[]`
- Persisted on `projects` as `global_agent_rules_json` / `global_orchestrator_rules_json` TEXT columns, added via the column-migration list in `electron/storage/schema.ts` (same pattern as `default_workflow_id`); read in `stateRepository.ts` `boardFor`, written in the board save path; `normalizeBoard` defaults to `[]`
- Lane rows (`swim_lanes.agent_prompt`, `orchestrator_prompt*`) keep only lane-own rules

### Prompt assembly
- Agent: `src/shared/agents.ts` (~L434) builds the lane prompt from `rulesToPrompt([...globalAgentRules, ...promptRules(lane.agentPrompt)])`, then token fill as today
- Orchestrator: `laneOrchestratorPrompt` (`src/shared/orchestrator.ts` ~L495) prepends `globalOrchestratorRules` to the saved prompt or the app default. Lanes on the app default stay on it (`matchesAppDefault` compares lane-own text only, so globals never fork them)
- Helpers stay in `src/shared/moveRules.ts` (`promptRules` / `rulesToPrompt`); add one pure helper for "combine globals + lane rules" and the toggle/edit/delete transforms, unit-tested

## Acceptance criteria
- Globe button under `×` on every agent and orchestrator rule row, in Lane Settings and the Ticket Graph details panel
- Toggle has accessible name `Make rule N global` / `Make rule N lane-only`, `aria-pressed`, tooltip, distinct active state
- Global rule shows in every lane's list with globe active; edit and delete in any lane propagate to all lanes
- Globe off in a lane makes it lane-only there and removes it elsewhere
- Lanes created after a rule went global get it
- Agent/orchestrator prompts include their own kind's globals only
- Globals persist in the DB, survive restart, follow `@save` / `@draft`
- Unit tests: toggle on/off, edit + delete propagation, new-lane inheritance, prompt assembly for both kinds, app-default orchestrator lane stays default

## Out of scope
- Global rules across projects or in app preferences
- Including globals in lane-store publish/update (`laneStoreLinks`): only lane-own rules publish
- Editing globals in the raw-markdown view
- Globals for lane `agentFilePath` markdown files
- Dragging a rule between global and lane groups

## Open questions for Design
- Globe icon source (existing icon set vs inline SVG) and exact active styling
- Whether the global group needs a small "Global rules" header/divider or the globe state alone is enough
