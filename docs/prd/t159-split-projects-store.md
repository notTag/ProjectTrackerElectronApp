# PRD — Ticket #159: Split src/stores/projects.ts: extract agent run + GitHub logic

## Work location
- Branch: `t159-split-src-stores` (off `main` @ `00c1f45`, PR #219)
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t159`
- PRD file: `docs/prd/t159-split-projects-store.md` (committed with the first dev commit)

## Goal
`src/stores/projects.ts` loses its agent-run and GitHub code to two helper modules. Every caller (components, tests, `$onAction`, `vi.spyOn(store, …)`) sees the same store: same action names, same signatures, same behavior. Pure move, zero behavior change.

## Current state (line numbers re-measured on `00c1f45`, the ticket's are stale)
- `projects.ts` = 1624 lines, `projects.test.ts` = 1342 lines
- Options-API Pinia store (`defineStore('projects', { state, getters, actions })`); only export is `useProjectsStore`
- Agent-run actions: `startFullAutoHandoffs` 833, `autoRunLane` 1212, `autoRunLaneHeadless` 1316, `placeInTicketWorktrees` 1356, `startDeferredHandoffs` 1377, `runTicketAgent` 1393, `noteAgentRetry` 1471, `tabLivenessFor` 1483, `reconcileAgentRuns` 1517, `resumeTicketAgent` 1549 (~400 lines)
- Agent-run module helpers/state (top of file): `groupByLaunch` 163, `autoRunKey` 176, `deferredHandoffs` + `deferHandoffs` + `takeDeferredHandoffs` 178-195, `agentRunsUpdate` 196, `WorktreePlacement` + `withWorktreePlacement` 205-211, `isSameRun` 213, `INTERRUPTED_OUTPUT` + `interruptedRun` 216-225, `appStartedAtPromise` + `appStartedAt` 227-239
- GitHub actions: `pullGithubIssues` 648, `refreshPullRequest` 699, `refreshBoardPullRequests` 735, `autoPullGithubIssues` 757, `fetchGithub` 1581 (~150 lines); module state `autoPulledProjects` 241
- Board write dispatch (`dispatchBoardWrites` 907 … `persist` 1037) stays: see Out of scope

## Design

### D1. Helpers take the store as first argument; the store action is a one-line delegate
```ts
// src/stores/agentRuns.ts
import type { ProjectsStore } from './projects'
export async function autoRunLane(store: ProjectsStore, path: string, laneId: string, …): Promise<boolean> { …body with `this.` → `store.`… }

// src/stores/projects.ts, inside actions
autoRunLane(path: string, laneId: string, …): Promise<boolean> {
  return agentRuns.autoRunLane(this, path, laneId, …)
}
```
- `export type ProjectsStore = ReturnType<typeof useProjectsStore>` added to `projects.ts`
- Helpers import it with `import type` only → erased at runtime, no runtime import cycle
- Store imports helpers as namespaces (`import * as agentRuns from './agentRuns'`, `import * as githubSync from './githubSync'`) so delegate and helper can share a name without aliasing
- Delegates keep the full parameter list and defaults (e.g. `runTicketAgent`'s `{ model = ticket.model, cwd } = {}`, `pullGithubIssues`'s `{ quiet = false } = {}`): copy the signature, move only the body

### D2. Every helper declares an explicit return type
Store type is inferred from action return types; a helper whose return type is inferred from `ProjectsStore` makes the type reference itself (TS7022/TS7023). Explicit `Promise<boolean>` / `Promise<void>` / `Promise<'offline' | undefined>` (pullGithubIssues) / `Record<string, TabLiveness>` breaks the cycle.
- Fallback if `vue-tsc` still reports a circular type: replace `ProjectsStore` with a narrow `interface` listing only the members each module touches. [~80% confidence the plain `ReturnType` route type-checks — would need a `bun run typecheck` on the first extracted action to be certain; do that before moving the rest]

### D3. Cross-action calls inside helpers go through the store, never module-direct
- `autoRunLane` → `store.startDeferredHandoffs`, `autoRunLaneHeadless` → `store.runTicketAgent` / `store.placeInTicketWorktrees`, `startDeferredHandoffs` → `store.startFullAutoHandoffs`, `resumeTicketAgent` → `store.openIn`, `autoPullGithubIssues` → `store.pullGithubIssues`, `refreshBoardPullRequests` → `store.refreshPullRequest`, all writes → `store.updateBoard` / `store.updateTicket` / `store.save`
- Why: keeps `vi.spyOn(store, …)`, Pinia `$onAction` and devtools seeing every call exactly as today

### D4. Module-level state moves with its owner
- `deferredHandoffs`, `appStartedAtPromise` → `agentRuns.ts`
- `autoPulledProjects` → `githubSync.ts`
- Still module-scoped (not Pinia state) so it is never persisted; lifetime unchanged (one renderer load)

### D5. What moves where
- `src/stores/agentRuns.ts`: the 10 agent-run actions + all agent-run helpers/state listed above. `startFullAutoHandoffs` goes here: it owns `deferredHandoffs`, `groupByLaunch`, `autoRunKey` and only launches runs
- `src/stores/githubSync.ts`: the 5 GitHub actions + `autoPulledProjects`
- Stays in `projects.ts`: `handoffsBetween`, completion-move helpers (`completionMovesNotice` etc.), `boardUpdate`, write dispatch, `promptContextFor`, `markAgentRunSeen` (a 9-line board write, not run logic), `boardAgentsRunning`
- `startFullAutoHandoffs` calls `store.promptContextFor`, `store.readLaneMarkdownContext`, `store.lanesWithAgentFileText`, `store.board`, `store.autoRunning` → all already public on the store
- Imports from `@/shared/projectTypes` / `@/shared/openInTargets` / `@/stores/openIn` follow the code; drop the ones `projects.ts` no longer uses (vue-tsc / eslint `no-unused-vars` will list them)
- Expected sizes: `projects.ts` ≈ 1050, `agentRuns.ts` ≈ 480, `githubSync.ts` ≈ 170

### D6. Test split
Shared setup moves to `src/stores/projectsApiMock.ts` (`api` mock, `offlineError`, `localStorage` stub) and `src/stores/projectsStoreHarness.ts` (the rest) (no `.test` suffix → vitest default include skips it; `vite.config.ts` only excludes `evals/behavioral/**`, `.worktrees/**`):
- `api` mock object (today `vi.hoisted` at `projects.test.ts:16`), `offlineError`, `REPO_TICKET_NUMBER`, `allTickets`, `allLanes`, `mockEntityWrites`, `PROJECT_PATH`, `stateWithTicketIn`, `flushLaunches`, `storeWithProject` (:608)
- `vi.mock` is hoisted per file, so each test file keeps its own line, pulling the shared object:
  ```ts
  vi.mock('@/services/projectTrackerApi', async () => ({ projectTrackerApi: (await import('@/stores/projectsApiMock')).api }))
  ```
  plus `await import('./projects')`; the `localStorage` stub loads with the mock module
- The harness builds `api` with plain `vi.fn()` (no `vi.hoisted`; it's not inside a mock factory any more)

File mapping (describe blocks move whole, bodies untouched):
- `src/stores/agentRuns.test.ts`: `full auto handoff` (:156), `mid-session failure recovery` (:1041, runTicketAgent / reconcileAgentRuns / autoRunLane failure), `autoRunLaneHeadless` (:1266)
- `src/stores/githubSync.test.ts`: `refreshPullRequest` (:542), `autoPullGithubIssues` (:611, also covers pullGithubIssues), `refreshBoardPullRequests` (:771)
- stays in `projects.test.ts`: `markAgentRunSeen`, `placeLane`, `Move to on completion` (drives runTicketAgent but asserts the store's completion-move write path), `dropTickets`, `per-entity writes`, `scan progress and cancel`
- Tests still drive through `useProjectsStore()`, not the helper functions directly: that is what proves "public API unchanged"
- `autoPullGithubIssues` tests rely on distinct project paths because `autoPulledProjects` lives for the module lifetime; unchanged by the move, keep the paths

## Steps
1. Before touching anything: `bunx vitest run src/stores` → record pass count per file (baseline)
2. Add `export type ProjectsStore`; extract `fetchGithub` into `githubSync.ts` with a delegate; `bun run typecheck` (proves D1/D2, else switch to the D2 fallback)
3. Move remaining GitHub actions + `autoPulledProjects`
4. Move agent-run helpers/state, then the 10 actions
5. Split tests per D6
6. `bun run typecheck`, `bunx vitest run` (whole suite), eslint on the 6 touched files
7. Manual check in the running app (memory: run app before merge, isolated DB copy, CDP recipe): ▶ Auto Run on a lane with a ticket (tab opens, ticket shows running, worktree recorded); headless Run on a ticket; Pull issues button on a project with a GitHub repo (notice shows); open a board → quiet auto-pull fires once

## Acceptance criteria
- [ ] `src/stores/agentRuns.ts` and `src/stores/githubSync.ts` hold the logic in D5; `projects.ts` keeps one-line delegates for every moved action
- [ ] No action added, removed, renamed, or re-signatured on `useProjectsStore` (diff the `actions` key list before/after)
- [ ] No behavior change: no edits to moved bodies beyond `this.` → `store.` and moved-symbol imports
- [ ] `projects.test.ts` split into `projects.test.ts`, `agentRuns.test.ts`, `githubSync.test.ts` + `projectsApiMock.ts` + `projectsStoreHarness.ts`; total test count equals the step-1 baseline
- [ ] `bun run typecheck` clean, full `bunx vitest run` green
- [ ] Auto Run lane + Pull issues verified in the running app (step 7)

## Out of scope
- Splitting into multiple Pinia stores
- Changing persistence or write batching — so board write dispatch (`dispatchBoardWrites` … `persist`) stays in `projects.ts` even though the ticket's Context lists it
- Refactoring the moved code itself (renames, decomposition): separate ticket if wanted

## Risks
- Circular type inference (D2) — mitigated by explicit return types, fallback interface
- A helper calling a sibling module function directly instead of `store.x` silently bypasses spies; tests that spy (`dropTickets` spies `updateBoard`) would still pass, so review each moved body for D3
