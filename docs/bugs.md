# Bugs

## Found Patterns

- Raw IPC error text reaches the user (#239, #263, #309). Each catch block has to strip the `Error invoking remote method` prefix itself. Mitigation: #311, strip it once at the bridge.
- Renderer and main apply different rules to the same action (#263, #309). The UI offers something main then refuses. Mitigation: #312, use main's running-agents check for the workflow actions that stay blocked.

## #309 — Adding a published lane fails while agents run (2026-12-26)

- Symptom: Settings → Workflows → Swimlane Store → **+** or **Add as new lane** showed `Error invoking remote method 'lane-store:add': Error: Adding a lane is unavailable while agents are running on this board.`
- Cause: `lane-store:add` refused whenever any agent session was open under the project, idle tabs included. The renderer only tracks its own runs, so the button looked enabled. Appending a lane moves nothing, so the guard protected nothing. The store's `persist` also showed the raw IPC prefix.
- Fix: removed the guard from `lane-store:add` and from the two buttons. `persist` now strips the IPC prefix. Restore and Get update stay blocked while agents run.
- Found in review: a workflow write returns a fresh read, and an agent's lane move inside it was adopted without starting the next Full auto lane. `writeWorkflow` and `refresh` now share `adoptFreshState`.
- Tests: `electron/ipcHandlers.test.ts`, `src/components/SwimlaneStoreSection.test.ts`, `src/stores/projects.test.ts`, `src/stores/agentRuns.test.ts`
