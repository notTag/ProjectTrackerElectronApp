# Bugs

## Found Patterns

- Raw IPC error text reaches the user (#239, #263, #309). Each catch block has to strip the `Error invoking remote method` prefix itself. Mitigation: #311, strip it once at the bridge.
- Renderer and main apply different rules to the same action (#263, #309). The UI offers something main then refuses. Mitigation: #312, use main's running-agents check for the workflow actions that stay blocked.
- A lane id alone does not name a workflow, because clones share lane ids (#308, both causes and the review finding below). A window that has not refreshed can write to the wrong workflow. Mitigation: #313, send the workflow id with every lane write and refuse stale ones.

## #308 — Lane prompts lost when switching workflows (fixed 2026-12-26)

- Symptom: text typed in Lane Settings and not yet blurred was lost when the board switched workflow. If the other workflow was a clone, its lane was overwritten with that text, with no error.
- Cause: clones keep their source's lane ids, and a held edit was saved by lane id alone, so it landed on whichever workflow was active by then.
- Second cause: Chromium blurs a focused "+ Add rule" box while removing it, so a replaced Rules editor saved its text to the new workflow's lane.
- Fix: each held edit carries the workflow it was typed in, and `StateRepository.updateWorkflowLane` writes to that workflow whether or not it is active. A replaced Rules editor is ignored.
- Found in review: a write that main stored off the board was still drawn on a stale window's board, and the next save copied it into the clone. Main now returns `null` for such a write and the window reloads, keeping agent ticket moves that arrive with it. A saved value arriving mid-typing no longer replaces the typed text, typing that is undone is not held, and each held edit also carries its project, so browser Back cannot send it to another board.
- Covers: agent prompt, orchestrator prompt, both markdown file paths, Rules view.
- Tests: `LaneSettingsModal.test.ts`, `workflowLaneEdit.test.ts`, `stateRepository.test.ts`, `ipcHandlers.test.ts`.
- Not recoverable: text lost before the fix was never stored. A clone may hold text typed in its source; check cloned lanes by hand.

## #309 — Adding a published lane fails while agents run (2026-12-26)

- Symptom: Settings → Workflows → Swimlane Store → **+** or **Add as new lane** showed `Error invoking remote method 'lane-store:add': Error: Adding a lane is unavailable while agents are running on this board.`
- Cause: `lane-store:add` refused whenever any agent session was open under the project, idle tabs included. The renderer only tracks its own runs, so the button looked enabled. Appending a lane moves nothing, so the guard protected nothing. The store's `persist` also showed the raw IPC prefix.
- Fix: removed the guard from `lane-store:add` and from the two buttons. `persist` now strips the IPC prefix. Restore and Get update stay blocked while agents run.
- Found in review: a workflow write returns a fresh read, and an agent's lane move inside it was adopted without starting the next Full auto lane. `writeWorkflow` and `refresh` now share `adoptFreshState`.
- Tests: `electron/ipcHandlers.test.ts`, `src/components/SwimlaneStoreSection.test.ts`, `src/stores/projects.test.ts`, `src/stores/agentRuns.test.ts`

## #307 — App icon garbled at small sizes (2026-12-26)

- Symptom: Finder list view showed coloured noise instead of the stopwatch icon for the installed 0.12.0 app.
- Cause: electron-builder 26.15.2 wrote corrupt 16 px and 32 px entries when converting `assets/app-icon.png` to `.icns`.
- Fix: electron-builder 26.18.0, and `build.mac.icon` points at a committed `assets/app-icon.icns` built with `sips` and `iconutil`.
- Check: the packaged smoke test looks at the icon in Finder list view.
