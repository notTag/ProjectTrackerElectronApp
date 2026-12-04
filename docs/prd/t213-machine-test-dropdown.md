# PRD — #213 Machine drop-down for Test connection

Branch: `t213-machine-drop-down` · Worktree: `.worktrees/t213`

## Problem
Machine Settings (`src/components/machines/MachineSettings.vue`) has a "Test connection" button plus an inline result on every saved-machine row and every SSH config host row. With a handful of machines the panel becomes a tall stack of buttons, and long multi-line red errors wrap and push the layout around.

## Goal
One "Test connection" row: pick a machine, press one button, read the result in a small console box that never moves the rest of the panel.

## Decisions
- PRD needed: yes, but small. It is one component, so this doc only pins down edge cases the ticket leaves open.
- Design lane: not needed. The ticket fully specifies the UI: a plain `<select>`, a button and a fixed-height monospace box, all built from existing `.secondary` / `.field-hint` styles. Goes straight to In Development.
- No store, IPC or `electron/` changes. Reuse `machines.remoteOptions` (`{ ref, label }[]`, saved machines first, then config hosts) and `machines.testMachine(ref)`.
- Not `MachineSelect.vue`: it lists Local / force-local, which have nothing to SSH-test.

## UX
- New `<h3>Test connection</h3>` section, placed after the SSH config host list and before the `actionError` alert, so it sits under the lists it tests.
- Row: `<select aria-label="Machine to test">` + `Test connection` button (`.secondary`) to its right.
- Options: `machines.remoteOptions`, value = `ref`, text = `label`.
- Empty list: select disabled, button disabled, hint `No machines yet.` in place of the console.
- Console box under the row: `<pre>` or `<div>` with `white-space: pre-wrap`, monospace, dark background, fixed height of about 4 lines, `overflow-y: auto`, and `aria-live="polite"`. It is empty and still rendered before the first test, so nothing shifts when output arrives.
- Output text:
	- while running: `Testing <label>…`
	- `ok: true`: `Success!`
	- `ok: false`: `Err: <result.message>`
	- thrown error: `Err: <messageOf(error)>` (existing helper)
- Failure text may use the error color; the box itself stays the same size.

## Behavior / edge cases
- Selection state: `selectedRef = ref<string>('')`. Default it to the first option once `machines.load()` resolves, and again whenever `remoteOptions` changes so the current ref is no longer listed (machine removed, config path changed). A `watch` on `remoteOptions` handles both. A ref that is still listed is kept.
- Changing the selection clears the output (a user change or the fallback above).
- Button is disabled while a test runs. The select stays enabled.
- Stale result guard: if the selection changes while a test is in flight, drop that test's result when it returns (compare the ref the test started with against `selectedRef`, or use a run counter). Otherwise an old machine's `Success!` lands under the new selection.
- Remove `testResults`, `testResultOf` and the per-row buttons and results from both lists. Saved rows keep Edit / Remove. The config host list becomes a read-only list of alias names.
- Remove the `.machine-test-result` CSS if nothing else uses it.

## Tests
New `src/components/machines/MachineSettings.test.ts` (Vitest + @vue/test-utils with Pinia, following existing component tests and stubbing `projectTrackerApi` the same way the `machines.test.ts` store tests do):
- The select lists saved machines and config hosts, in `remoteOptions` order, with the first selected.
- Choosing an option and clicking the button calls `testMachine` with that ref, and the button is disabled while the test runs.
- `{ ok: true }` → console reads `Success!`; `{ ok: false, message: 'x' }` → `Err: x`; a thrown error → `Err: <message>`.
- Changing the selection clears the console.
- Empty list → select disabled and `No machines yet.` shown.
- No per-row `Test connection` buttons remain.

## Out of scope
- Testing Local
- Remembering the last selection or result across panel opens
- Test-all
- Changes to SSH test logic in `electron/machines.ts`

## Docs
- `feature-map.md` Machine Settings bullet: change the per-row testing wording to the single drop-down + console (no ticket numbers).
