# PRD — #202 Stale Electron main in `bun run dev` breaks Auto Run

## Problem

- Terminal-mode Auto Run → `Cannot read properties of undefined (reading '0')`
- Hits: #200 (in-pr), #201 (prd), #202 (idea), 2026-12-02
- Tabs open, agents run; error fires after launch
- Side effects: run marked `failed`, sessionId dropped, ticket `branch_name` / `worktree_path` never written

## Root cause

- Throw: `src/stores/agentRuns.ts:320` → `runDirectories[index]`
- Renderer expects `{ runDirectories }` from `autoRunLane` (:296); source handler `electron/ipcHandlers.ts` returns it
- `scripts/dev.mjs:97` runs `tsc -p tsconfig.electron.json && electron .` ONCE at start
- Contract changed by #162/#165 (merged ~01:30); running app's `out/main/electron/ipcHandlers.js` compiled 23:12 the night before → still returns `{ worktreePaths }`
- Vite hot-reloads the renderer to the new contract; main + preload stay old → `undefined[0]`
- Same class as #201 (`cloneWorkflow is not a function`)
- Not a prod bug: packaged app builds main + renderer together

## Goal

- `bun run dev` never runs a renderer newer than its main/preload

## Requirements

1. Watch-compile main: `tsc -p tsconfig.electron.json --watch --preserveWatchOutput` replaces the one-shot `tsc`
2. Restart Electron when compiled output under `out/main/` changes
   - Debounce (~300 ms) — one tsc pass writes many files
   - Restart only after a successful compile; tsc error → keep old app running, errors visible in the `electron` log
   - First launch waits for the first successful compile (keep the existing `wait-on` for vite)
3. Restart must not end the dev session
   - Today `concurrently` uses `killOthersOn: ['failure','success']` → an Electron exit kills vite
   - The restart loop lives inside the long-lived command (wrapper process owns the Electron child); a user quitting Electron (Cmd+Q, not a restart) still ends `bun run dev` as today
4. Per-worktree dev port (#88) and `VITE_DEV_SERVER_URL` behaviour unchanged
5. No new dependency — `fs.watch(..., { recursive: true })` (macOS supported) + `child_process.spawn` in `scripts/dev.mjs` (or a sibling script it calls). Reach for `electronmon` only if that proves flaky

## Out of scope

- Renderer hardening in `agentRuns.ts` (fallback when `runDirectories` missing)
  - With main always fresh in dev and prod built together, the mismatch can't occur
  - A fallback would write the project path as `worktree_path` → wrong data, worse than a loud error
- Hot-swapping main without restart
- Preserving renderer state across a restart (unsaved edits in an open form are lost — dev only, acceptable)

## Acceptance

- [ ] `bun run dev`, edit any `electron/**/*.ts` → main recompiles, Electron relaunches within a few seconds, vite keeps running
- [ ] Same for `electron/preload*` changes (the #201 path)
- [ ] Type error in `electron/**` → no relaunch, old app keeps running, tsc error printed; fix it → relaunch
- [ ] Quitting the app (Cmd+Q) still stops `bun run dev`
- [ ] Terminal-mode Auto Run from any lane on a fresh `bun run dev` → no `reading '0'` error, run stays `running`, ticket gets `branch_name` + `worktree_path`
- [ ] `bun run test` + `bun run typecheck` pass

## Test

- Pure helper for "should restart" (debounce / compile-success gate) exported from the dev script, one small vitest beside existing dev-script tests if present
- Manual: CDP-driven run on an isolated DB copy — touch `electron/ipcHandlers.ts`, confirm relaunch, run Auto Run on a throwaway project

## Workaround until shipped

- Restart `bun run dev` after pulling main-process changes
