# T193 — Agent prompts use the app's real DB path

Ticket #193 · Branch `t193-bug-orchestrator-prompt` · Worktree `.worktrees/t193` (off main `f0a5c84`)

## Problem

Agent prompts tell agents to run `sqlite3` against the default DB
(`$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite`), whatever DB the app has open.
With `PROJECT_TRACKER_USER_DATA=<dir>` (smoke tests, evals, scalability harness) the orchestrator queries the
real DB, finds no rows for the test project, and reports every ticket as lane unknown forever.
Ticket agents have the same gap: no production code sets `TicketPromptContext.databasePath`.

## Verified current state (2026-11-30, this worktree)

- `src/shared/orchestrator.ts:117` handoff query and `:222` ticket query hardcode `"${TRACKER_DATABASE_PATH}"`
- `OrchestratorPromptContext` (`src/shared/orchestrator.ts:80`) has no DB path field
- `src/shared/agents.ts:202` `quotedTrackerDatabasePath(context)` already does the right thing for ticket prompts:
  `shellQuote(databasePath)` when set, else `"$HOME/…"` (double quotes so `$HOME` expands)
- Only tests/evals set `databasePath`. The renderer never learns the real path.
- Real path is main-process only: `electron/main.ts:254` `app.getPath('userData')` (override applied at `:32`);
  web mode `electron/web/server.ts:362` `userDataPathFromEnv()`. Both build the same
  `createIpcHandlers` table (`electron/ipcHandlers.ts:174`), and `src/services/webBridge.ts` forwards channels generically.
- Prompt context builders in the renderer (all four must get the path):
  - ticket: `src/components/board/boardContext.ts:81` `promptContext` (used by `BoardView.vue:370,394`, `TicketModal.vue:375`)
  - ticket: `src/stores/projects.ts:613` `promptContextFor` (used by `src/stores/agentRuns.ts:153`)
  - orchestrator: `src/components/board/boardContext.ts:92` and `src/stores/agentRuns.ts:156`, both via `orchestratorPromptContext()`

## Requirements

1. **One read-only value, one channel.** Add IPC channel `app:database-path` to `createIpcHandlers`, returning
   `path.join(userDataPath, DATABASE_FILE_NAME)`. Pass `userDataPath` (or the path) in `HandlerDependencies` from both
   `electron/main.ts` and `electron/web/server.ts` — the shared table means one handler serves desktop and web.
   Add `getDatabasePath(): Promise<string>` to `ProjectTrackerBridge` (`src/shared/bridgeApi.ts`), `electron/preload.cts`
   and `src/services/webBridge.ts`.
2. **Fetch once.** Projects store reads it alongside the initial `getProjectState` load and keeps it in store state
   (not persisted). Value never changes for the life of the process.
3. **Shared quoting helper.** Move `quotedTrackerDatabasePath` to take `databasePath?: string` and export it from
   `src/shared/agents.ts`. Ticket prompt keeps calling it; orchestrator uses it for both queries.
4. **Orchestrator context.** Add `databasePath?: string` to `OrchestratorPromptContext`; `orchestratorPromptContext()`
   gains a `databasePath` argument (or callers spread it in) at `boardContext.ts:92` and `agentRuns.ts:156`.
5. **Ticket context.** `promptContext` (`boardContext.ts:81`) and `promptContextFor` (`projects.ts:613`) include
   `databasePath` from the store, so Auto Run, Full Auto handoffs and the modal's copied prompt all match.
6. **Fallback unchanged.** No `databasePath` → exact current output (`"$HOME/…"` in double quotes). Injected path →
   `shellQuote` (paths with spaces like `Application Support` must survive).

Decision: the app always passes its real path, override or not. No "only when it differs from default" branch — one
code path, and a resolved absolute path is equally correct for the default DB. Prompts in the running app will
therefore show the absolute path instead of `$HOME/…`; evals/tests without `databasePath` are unchanged.

## Acceptance

- Unit: orchestrator prompt with `databasePath: '/tmp/x y/project-tracker.sqlite'` → both `sqlite3 -readonly` lines use
  `shellQuote`d path; neither contains `TRACKER_DATABASE_PATH`'s text.
- Unit: orchestrator prompt without `databasePath` → byte-identical to today (existing snapshots pass untouched).
- Unit: `app:database-path` handler returns `<userDataPath>/project-tracker.sqlite`.
- Manual (isolated DB per memory "Drive app via CDP"): launch with `PROJECT_TRACKER_USER_DATA=<dir>`; copied ticket
  prompt and generated orchestrator prompt both name `<dir>/project-tracker.sqlite`.
- Eval prompt snapshots refreshed only if their text changes (expected: no change, evals pass the path explicitly or not at all).
- `bun run` typecheck + test suite green.

## Out of scope

- Ending orchestrator/ticket agents during smoke-test teardown (`pgrep -f -- '--(session-id|resume) <id>'` + `kill -TERM`)
  — separate ticket.
- Any change to the default DB location.

## Risks

- Prompt reaches the renderer before `getDatabasePath` resolves → falls back to default path. Load it in the same
  awaited startup step as project state so no launch can race it.
