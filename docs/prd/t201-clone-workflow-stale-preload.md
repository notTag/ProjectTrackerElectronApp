# PRD #201 — Cloning a workflow fails: `bridge(...).cloneWorkflow is not a function`

## Goal

When the renderer is newer than the preload (dev session left running across a pull), the user gets a clear "restart Project Tracker" message instead of a raw `... is not a function` TypeError. Clone works after a restart.

## Verified (2026-12-02, branch `t201-bug-cloning-a` @ 4fdd9be)

- Source is wired end to end — not a missing-method bug:
  - `src/services/projectTrackerApi.ts:88-90` → `bridge().cloneWorkflow(projectPath, name)`
  - `electron/preload.cts:68` → `cloneWorkflow` → IPC `workflow:clone`
  - `electron/ipcHandlers.ts` → `stateRepository.cloneWorkflow` (covered in `stateRepository.test.ts`)
  - `src/services/webBridge.ts` + `src/shared/bridgeApi.ts` also define it
- Root cause = stale compiled preload in a long-running `bun run dev`:
  - `scripts/dev.mjs:97` runs `tsc -p tsconfig.electron.json && electron .` ONCE at launch — no watch
  - Vite HMR keeps updating the renderer; preload stays at launch-time build
  - #110 (216c1eb) renamed preload `createWorkflow` → `cloneWorkflow`
  - Main checkout `out/main/electron/preload.cjs` still has `createWorkflow: ... 'workflow:create'`, no `cloneWorkflow`
  - Pull main → renderer calls `cloneWorkflow`, preload lacks it → `undefined is not a function`
- Packaged builds unaffected: installed 0.8.0 and tag v0.10.0 predate #110
- Workaround today: quit + rerun `bun run dev`

## Fix

One guard where every renderer call already routes: `bridge()` in `src/services/projectTrackerApi.ts:32-35`.

- Today: throws only when `window.projectTracker` is absent
- Change: when a requested method is missing on `window.projectTracker`, throw
  `App bridge is out of date (missing "<method>") — restart Project Tracker.`
- Suggested shape (pick whichever is smaller once in the code):
  - Return a `Proxy` over `window.projectTracker` whose `get` throws the message above for an `undefined` property — zero call-site changes
  - Or `bridge(method)` that checks `typeof window.projectTracker[method] === 'function'` — touches every call site, so Proxy preferred
- Proxy caveat: don't throw for `then` / symbol keys (keeps it safe if a bridge ever lands in a Promise or devtools inspection)
- Error surfaces through the existing clone error path in WorkflowPicker / WorkflowsModal — no new UI

## Tests

- New `src/services/projectTrackerApi.test.ts`:
  - `window.projectTracker` lacking `cloneWorkflow` → `projectTrackerApi.cloneWorkflow(...)` rejects/throws with "restart Project Tracker" and the method name
  - Bridge with the method → call passes through with args
  - No bridge at all → existing "not installed" error unchanged
- `bun run test` + typecheck pass

## Acceptance criteria

- Clone workflow works after a fresh `bun run dev` (verify on isolated DB copy, per run-app-before-merge)
- Renderer newer than preload → user sees the "restart" message, not `bridge(...).cloneWorkflow is not a function`
- No change to IPC channel names, preload surface, or repository behavior

## Design

Not needed — error text only, shown through the existing error display.

## Verify

- Run app on isolated DB copy, clone a workflow → new workflow appears
- Simulate skew: in devtools `delete`/shadow is not possible on the contextBridge object, so rely on the unit test for the missing-method path; optionally run renderer against an old `out/main/electron/preload.cjs` to see the message in-app

## Out of scope

- Auto rebuild/relaunch of Electron main + preload in dev (`tsc --watch` + restart) — separate ticket if wanted
- Changes to clone semantics (#110)

## Work location

- Branch: `t201-bug-cloning-a`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t201`
