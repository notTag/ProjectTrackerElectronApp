# Bugs

## Found Patterns

- A lane id alone does not name a workflow, because clones share lane ids (#308, both causes and the review finding below). A window that has not refreshed can write to the wrong workflow. Mitigation: #313, send the workflow id with every lane write and refuse stale ones.

## #308 — Lane prompts lost when switching workflows (fixed 2026-12-26)

- Symptom: text typed in Lane Settings and not yet blurred was lost when the board switched workflow. If the other workflow was a clone, its lane was overwritten with that text, with no error.
- Cause: clones keep their source's lane ids, and a held edit was saved by lane id alone, so it landed on whichever workflow was active by then.
- Second cause: Chromium blurs a focused "+ Add rule" box while removing it, so a replaced Rules editor saved its text to the new workflow's lane.
- Fix: each held edit carries the workflow it was typed in, and `StateRepository.updateWorkflowLane` writes to that workflow whether or not it is active. A replaced Rules editor is ignored.
- Found in review: a write that main stored off the board was still drawn on a stale window's board, and the next save copied it into the clone. Main now returns `null` for such a write and the window reloads. A saved value arriving mid-typing no longer replaces the typed text.
- Covers: agent prompt, orchestrator prompt, both markdown file paths, Rules view.
- Tests: `LaneSettingsModal.test.ts`, `workflowLaneEdit.test.ts`, `stateRepository.test.ts`, `ipcHandlers.test.ts`.
- Not recoverable: text lost before the fix was never stored. A clone may hold text typed in its source; check cloned lanes by hand.
