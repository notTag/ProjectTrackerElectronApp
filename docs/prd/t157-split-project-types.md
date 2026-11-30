# PRD — #157 Split src/shared/projectTypes.ts into domain modules

## Why a PRD
- Pure move, but 2720 lines / 230 exports, imported by 58 files across electron (NodeNext, `.js` specifiers) and renderer (Vite, `@/shared/projectTypes`)
- Naive domain split creates runtime import cycles → one eager const (`ORCHESTRATOR_PROMPT_TOKENS` spreads `NEXT_LANE_TOKENS`) would hit a TDZ `ReferenceError` at load. Placement below is chosen so the runtime import graph is acyclic

## Baseline (verified at HEAD `00c1f45`, 2026-11-29)
- `src/shared/projectTypes.ts` = 2720 lines (ticket said 2365, file grew), 230 `export` lines, zero imports (self-contained)
- `src/shared/projectTypes.test.ts` = 2855 lines, 43 top-level `describe`s, one shared fixture `boardWithTickets` (L125) used in board/github/tickets describes
- Import sites: `'../src/shared/projectTypes.js'` (electron), `'../../src/shared/projectTypes.js'`, `'@/shared/projectTypes'`, `'./shared/projectTypes'`, `'./projectTypes(.js)'` in `src/shared/metrics.ts`, `projectFilters.ts`, `groupTicketsByLane.test.ts` — none change
- `tsconfig.electron.json` compiles `src/shared/**/*.ts` with `module: NodeNext` → relative specifiers need `.js`. Precedent: `metrics.ts` imports `./projectTypes.js` and is used by renderer components, so `.js` works in Vite + vitest too

## Module map
- Line ranges = current file at `00c1f45`. Runtime import order, lowest first; a module may only value-import modules above it. Type-only imports (`import type`) may go any direction
1. `projects.ts` — L1–219: ProjectStatus/Record/Snapshot, User, ProjectTrackerState, scan types + `createSeedState`, `mergeScannedProjects`, scan dir add/remove, metric types
2. `tickets.ts` — L220–536: SwimLane, ChecklistItem, agent run types + badges, Ticket, TicketPatch, description template, labels, checklist + external link helpers, search text, lane order, `groupTicketsByLane`, `placeTicketsInLane`, `clearStaleLanePositions`
	- plus `isWebUrl` (from L2302) — `addExternalLink` calls it; leaving it in github.ts makes tickets↔github a cycle
3. `board.ts` — L1771–2097: ProjectBoard, workflows, LaneStoreEntry, default/unassigned lanes, lane columns + placement, `createDefaultBoard`, ticket numbering, `normalizeBoard`, add/clone ticket, `getBoard`, `removeLaneFromBoard`
	- plus `boardLaneById`, `currentLaneOf`, `effectiveNextLaneId` (from L1604–1625) — board needs them; they only need board
	- `insertForPlacement` becomes exported (github.ts uses it)
4. `moveRules.ts` — L1598–1753 minus the three above: FullAutoHandoff, `fullAutoHandoffs`, `moveRulesList`, `moveGatePasses`, `isReadyToMove`, CompletionMove, `completionMoves`
	- plus `isFullAuto` (L708), `promptRules`/`rulesToPrompt`/`moveRule` + `BULLET_RULE`/`NUMBERED_RULE` (L873–907), `laneHasAgentWork`/`laneMayHaveAgentWork` (L1217–1222) — moveRules uses them; leaving them in agents/orchestrator makes cycles
5. `agents.ts` — L537–1031 minus items moved to moveRules: Agent + built-ins, prompt context, `ticketAgentPrompt`, tokens, lane prompt file names, shell quoting, `ticketShellCommand`, session names/ids, resume
	- plus `TRACKER_DATABASE_PATH`, `sqlStringLiteral`, `isAppWrittenAgentCopy`, `isAppWrittenOrchestratorCopy`, `LaneMarkdownContext`, `additionalContextBlock`, `withAdditionalContext` (from orchestrator range) — agents uses them
6. `autoRun.ts` — L1032–1193 + L2500–2552: stale runs, retry events, `runsToInterrupt`, `ticketBranchName`, tab titles, TerminalTab, auto-run launch builders, `ticketsToRun`, `splitRunnable`, notices, carried tickets
7. `orchestrator.ts` — L1194–1597 minus items moved to agents/moveRules: poll minutes, orchestrator tab title, terminal tab recipes, prompt context/tokens/template/render, `orchestratorPrompt`, `buildOrchestratorLaunch`, AgentChoice
8. `github.ts` — L1754–1770 + L2098–2221 + L2295–2377 minus `isWebUrl`: GithubIssue types, import lane, `syncGithubIssuesToBoard`, sync notice, `worktreeFolderName`, PR number/label/state/status, unreachable/error message
9. `preferences.ts` — L2222–2294 + L2378–2499: card/filter/modal field lists, lane widths, BoardPreferences, defaults, toggles, `setLaneWidth`
10. `boardWrites.ts` — L2553–2694: write patch types, BoardWrite, `boardWrites`, `laneTransitions`
11. `graph.ts` — L2695–end: graph constants, GraphPosition, `laneGraphPosition`, `graphPositionRightOf`
- Exact boundaries: a helper goes with its only/primary caller. Any internal helper used by a later module gets `export`ed from its home module

## Decisions
- D1 — Barrel: `projectTypes.ts` becomes only `export * from './<module>.js'` lines, one per module. No explicit name lists (230+ names; `export *` is the maintenance-free form)
	- Side effect: formerly-internal helpers that now cross modules (`insertForPlacement`, `sqlStringLiteral`, `tabSessionSuffix`, `fillTokens`, `singleLineText`, …) also surface from the barrel. Accepted: additive, no renames, no behaviour change
- D2 — Runtime import graph must be acyclic, in the order above. Cross-module type refs use `import type`. Reason: avoid TDZ on eager consts; ESM cycles only "work" when nothing is read at load
- D3 — Code moves verbatim, comments included. No renames, no reformatting, no logic edits beyond adding `export` and import lines
- D4 — Name collision check: `metrics.ts` already exists (UI helpers), so metric types stay in `projects.ts`; no new module named `metrics`/`agentSession`
- D5 — Tests: one `<module>.test.ts` per module, importing from the module directly (not the barrel), except one smoke test in `projectTypes.test.ts` (see R4)
	- A `describe` is never split; it goes to the module of its primary function under test
	- `boardWithTickets` fixture is copied into each test file that uses it (10 lines). No shared fixture module — a non-`.test.ts` file under src/shared gets compiled into `out/main` by `tsconfig.electron.json`

## Test file mapping (describe → file)
- `projects.test.ts` — scan directory removal
- `tickets.test.ts` — parseLabels, checklist helpers, external link helpers, ticketSearchText, lane order, agentRunBadge
- `board.test.ts` — removeLaneFromBoard, stacked lanes, placeLaneInBoard as a column move, getBoard, createDefaultBoard, normalizeBoard, cloning a ticket, ticket numbering, boardLaneColumns, updateLaneInBoard, currentLaneOf
- `moveRules.test.ts` — full auto, promptRules / rulesToPrompt, moveRule
- `agents.test.ts` — ticketShellCommand, laneTitleToken, ticketSessionName, laneFolderName, semantic version, agent model, isContextFilePath
- `autoRun.test.ts` — ticketTabTitle, ticketsToRun, splitRunnable, carriedTicketIds
- `orchestrator.test.ts` — Auto Run orchestrator
- `github.test.ts` — syncGithubIssuesToBoard, syncing imported tickets with closed GitHub issues, pulling issues onto a board with every lane deleted, ticket card labels (worktreeFolderName/PR labels), isGithubUnreachableError, githubErrorMessage
- `preferences.test.ts` — board preferences
- `boardWrites.test.ts` — boardWrites, laneTransitions
- `graph.test.ts` — graph positions
- If a describe's assertions mostly target another module than listed, follow D5 rule and note it in the PR

## Requirements
- R1: Create the 11 modules per the map; `projectTypes.ts` = barrel only (D1)
- R2: Runtime imports follow the order (D2). Check: no module value-imports a module below it
- R3: Split `projectTypes.test.ts` per mapping; delete the moved describes from it
- R4: `projectTypes.test.ts` keeps one smoke test: every runtime export name recorded before the split is still exported by `./projectTypes` (inline name list or snapshot). Guards the "no import site changes" criterion
- R5: Same test count before/after (record vitest total on `main` first)
- R6: `bun run typecheck` + `bun run test` pass; `bun run build` succeeds (electron NodeNext output)
- R7: Launch the app on an isolated DB copy and open a board + auto-run panel once — a load-order cycle would throw at startup (see memory: run app before merge)

## Out of scope
- Rewriting the 58 import sites to the new modules
- Renaming exports, changing behaviour, tightening which internals are exported

## Open questions
- None

## Branch / worktree
- Branch `t157-split-src-shared`, worktree `.worktrees/t157` (off `00c1f45`) — In Development works off it
