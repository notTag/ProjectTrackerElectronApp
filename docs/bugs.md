# Bugs

## #309 — Adding a published lane fails while agents run (2026-12-26)

- Symptom: Settings → Workflows → Swimlane Store → **+** or **Add as new lane** showed `Error invoking remote method 'lane-store:add': Error: Adding a lane is unavailable while agents are running on this board.`
- Cause: `lane-store:add` refused whenever any agent session was open under the project, idle tabs included. The renderer only tracks its own runs, so the button looked enabled. Appending a lane moves nothing, so the guard protected nothing. The store's `persist` also showed the raw IPC prefix.
- Fix: removed the guard from `lane-store:add` and from the two buttons. `persist` now strips the IPC prefix. Restore and Get update stay blocked while agents run.
- Tests: `electron/ipcHandlers.test.ts`, `src/components/SwimlaneStoreSection.test.ts`, `src/stores/projects.test.ts`
