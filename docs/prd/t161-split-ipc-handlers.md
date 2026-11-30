# PRD — Ticket #161: Split electron/ipcHandlers.ts: payload validators + launch helpers

## Work location
- Branch: `t161-split-electron-ipchandlers`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t161`
- PRD file: `docs/prd/t161-split-ipc-handlers.md`

## Goal
Pure move refactor. `electron/ipcHandlers.ts` (now 991 lines, not 804 — the ticket's line numbers are stale) loses its trust-boundary validators and its launcher / GitHub helpers to their own modules. `createIpcHandlers` keeps only channel wiring. No channel, payload, validation rule or error message changes.

## Current layout (checked at `00c1f45`)
- L117-167 launchers: `openWithApp`, `LAUNCH_TIMEOUT_MS`, `openUri`, `WARP_CONFIG_LIFETIME_MS`, `run`, `openTerminalWithCommands`, `openItermWithCommands`, `ghosttyWindowId` + `ghosttyLaunchQueue` + `openGhosttyWithCommands`
- L169-208 GitHub: `GH_BIN_CANDIDATES`, `runGhAuthToken`, `cachedGithubToken` + `resolveGithubToken`, `parseGithubRepo`, `requestGithub`
- L237-257, L269-377 validators: `isAutoRunTicketLaunch`, `isTicketWorktreeRequest`, `isStringArray`, `isProjectTrackerState`, `isPlainObject`, `TICKET_PATCH_FIELDS`, `LANE_PATCH_FIELDS`, `TICKET_PATCH_KEYS`, `LANE_PATCH_KEYS`, `REQUIRED_TEXT_KEYS`, `OPTIONAL_TEXT_KEYS`, `PROJECT_STATUSES`, `PROJECT_PRIORITIES`, `isGraphPosition`, `isPatchFieldValid`, `MAX_QUOTED_KEY_LENGTH`, `patchRejection`, `isPatchOf`, `isTicketPatch`, `isLanePatch`, `invalidPatchError`, `isTicket`, `isSwimLane`, `isProjectPatch`
- L382 `warpLaunchQueue`, L384 `createIpcHandlers`. Warp helpers (L389-443) live inside it because they read `dependencies.homeDirectory`

## Changes

### 1. New `electron/ipcValidators.ts`
- Move every validator listed above, verbatim, in the same order, with their comments
- Export only what `ipcHandlers.ts` calls: `isProjectTrackerState`, `isTicket`, `isSwimLane`, `isProjectPatch`, `isAutoRunTicketLaunch`, `isTicketWorktreeRequest`, `isStringArray`, `patchRejection`, `invalidPatchError`, `TICKET_PATCH_KEYS`, `LANE_PATCH_KEYS`
- Everything else stays module-private (`isPlainObject`, field records, key sets, `isPatchFieldValid`, `isPatchOf`, `isTicketPatch`, `isLanePatch`)
- Imports: types only from `../src/shared/projectTypes.js`. No Node, no Electron
- File header: one line saying these are the trust-boundary guards for IPC / web payloads

### 2. New `electron/launchers.ts` (sibling of `terminalLaunch.ts`)
- Why not inside `terminalLaunch.ts`: that file is pure arg/config builders with no process spawning, which is what lets its tests run without mocks. Keep it that way
- Move: `LAUNCH_TIMEOUT_MS`, `openWithApp`, `openUri`, `run`, `openTerminalWithCommands`, `openItermWithCommands`, Ghostty window id + queue + `openGhosttyWithCommands`
- Export: `openWithApp`, `openUri`, `run`, `openTerminalWithCommands`, `openItermWithCommands`, `openGhosttyWithCommands`
- Ghostty state stays module-level, so it stays one per process as today (main and web server each create handlers in their own process; same as now)
- Stays in `ipcHandlers.ts`: `WARP_CONFIG_LIFETIME_MS`, `warpLaunchQueue`, and the Warp closures inside `createIpcHandlers`. They need `dependencies.homeDirectory`; moving them means a factory, which is extra design, not a move. Out of scope

### 3. New `electron/github.ts`
- Move: `GH_BIN_CANDIDATES`, `runGhAuthToken`, cached token + `resolveGithubToken`, `parseGithubRepo`
- Export: `resolveGithubToken`, `parseGithubRepo`
- `requestGithub = createGithubRequest(fetch, resolveGithubToken, APP_NAME)` STAYS in `ipcHandlers.ts`. Reason: `APP_NAME` is exported from `ipcHandlers.ts` (imported by `main.ts` and `web/server.ts`); building `requestGithub` in `github.ts` would need `github.ts → ipcHandlers.ts`, an import cycle evaluated at module load → TDZ crash risk. Do not move `APP_NAME` either (wider diff, no gain)
- `githubRequest.ts` (injected-fetch factory + its test) untouched

### 4. `electron/ipcHandlers.ts`
- Delete moved code, add three imports
- Drop now-unused imports (`execFile` likely; `typecheck` will flag the rest). Keep `randomUUID`, fs fns, `TerminalTab` etc. only if still referenced
- No edits inside handler bodies

## Tests
- New `electron/ipcValidators.test.ts` (vitest, same style as `terminalLaunch.test.ts`). Smallest set that fails if a rule breaks:
	- `isProjectTrackerState`: valid seed state (`createSeedState()`) → true; missing `snapshot.projects` / non-string in `hiddenPaths` → false
	- `patchRejection(TICKET_PATCH_KEYS, …)`: `{ title: 'x' }` → undefined; non-object / array → `'patch must be an object'`; unknown key → `rejected key "<k>"`; key over 64 chars quoted truncated to 64; `title: null` rejected (required text); `outputTarget: null` accepted on lanes (optional text); `graphPosition` `{x:1,y:2}` / null accepted, `{x:'a'}` rejected
	- `isTicket`: needs `id`, `createdAt`, `laneId`, `title`, `description`; ignores `number`; unknown key → false
	- `isSwimLane`: needs `id`, `name`, `agentPrompt`, `agentFilePath`
	- `isProjectPatch`: only `notes` / `priority` / `status`; bad enum or extra key → false
	- `isAutoRunTicketLaunch` / `isTicketWorktreeRequest`: integer `number` + string `branchName` required; `title` optional string
	- `invalidPatchError('ticket', 'r').message` === `'Invalid ticket update payload: r.'`
- No new tests for `launchers.ts` / `github.ts`: process-spawning wrappers with no logic of their own; existing `ipcHandlers.test.ts` + `terminalLaunch.test.ts` cover callers
- `bun run test` and `bun run typecheck` pass. Existing tests need no edits (they import only `createIpcHandlers` / `CallContext`)

## Acceptance
- `ipcHandlers.ts` imports validators from `./ipcValidators.js`, launchers from `./launchers.js`, token/repo helpers from `./github.js`
- No line inside `createIpcHandlers` changes; moved code is byte-identical apart from added `export` keywords
- Manual smoke: Open In a terminal target + a PR status refresh still work in `bun run start:dev` (exercises launchers + GitHub token path)

## Out of scope
- Any validation rule change
- Moving Warp launchers / `warpLaunchQueue` / `APP_NAME`
- Splitting `createIpcHandlers` by channel group
