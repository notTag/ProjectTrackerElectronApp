# PRD: Holding a shortcut repeats it at a set pace (#252)

## What we're building
A shared key-repeat gate for the renderer's keyboard shortcuts plus one app setting:
- Step/move shortcuts repeat while held, at a fixed user-set interval (default 0.2s).
- One-shot shortcuts fire once per press, however long the key is held.
- New Settings > App Settings > General panel with a "Shortcut repeat interval" number input.

## Who it's for
Keyboard users of the board: people reordering cards and lanes, resizing the graph panel, reordering prompt rules, and stepping through find matches without the mouse.

## Problem
- No handler checks `event.repeat`, so a held key fires at the macOS key-repeat rate. That rate differs per machine and is often too fast to follow.
- Async handlers stack: `moveLaneByKeyboard` (`src/components/board/useLaneDrag.ts:208`) awaits `placeLane` per keydown, so a held Alt+Arrow queues saves faster than they finish.
- Destructive/one-shot keys re-fire when held: Delete on a graph edge, Escape walking up the close chain in `handleBoardKeydown` (`src/views/BoardView.vue:299`) and then leaving the board.

## How it works

### Behaviour
- First keydown: action fires at once.
- Held key (`event.repeat === true`), repeatable shortcut: fires only when at least the interval has passed since that shortcut last fired. Early repeats get `preventDefault()` and no action.
- Held key, one-shot shortcut: every `event.repeat` keydown is ignored (still `preventDefault()` where the handler already claims the key).
- Releasing the key and pressing again fires at once (a fresh keydown has `repeat === false`, so the timer resets naturally; no keyup listener needed).
- Repeats start after one interval, not after the OS "delay until repeat". Caveat: the browser only sends repeat keydowns after the OS delay, so the first repeat lands at max(interval, OS delay). Accepted; see open notes.
- Typing in inputs/textareas is untouched: only the shortcut handlers route through the gate.

### Repeatable shortcuts
| Shortcut | Handler |
|---|---|
| Alt+ArrowUp/Down on focused card (move card) | `src/components/TicketCard.vue` `handleCardKey` |
| Alt+Arrow on focused lane heading (move lane) | `src/components/board/useLaneDrag.ts` `moveLaneByKeyboard` |
| ArrowLeft/Right on graph resize handle | `src/components/GraphPanelResizeHandle.vue` `resizeByKey` |
| Arrows on a prompt rule (reorder) | `src/components/PromptRulesEditor.vue` `moveRuleByKey` |
| Enter / Shift+Enter in page find (next/prev) | `src/components/PageFind.vue` `reclaimKeystroke` |

### One-shot shortcuts (drop `event.repeat`)
- Escape: `BoardView.vue` `handleBoardKeydown`
- Cmd/Ctrl+F (`PageFind.vue` `keydown`), Cmd/Ctrl+Shift+F (`isFilterShortcut` in `handleBoardKeydown`)
- Enter/Space open card, Shift+F10 context menu: `TicketCard.vue` `handleCardKey`
- Delete/Backspace on a graph edge: `src/components/TicketGraph.vue` (~line 225)

### Helper: `src/keyRepeat.ts`
Small module, no new dependency:
- `repeatIntervalSeconds` — Vue `ref<number>`, loaded from localStorage on import, default 0.2.
- `setRepeatInterval(seconds)` — clamps to [0.05, 2.0], snaps to 0.05 steps, saves to localStorage.
- `allowKeyRepeat(event, shortcutId, now = performance.now())` → boolean. Returns true for a non-repeat keydown (records the time); for a repeat, true only if `now - lastFired[shortcutId] >= interval`. Keyed per shortcut id so a held card move doesn't block a lane move.
- `isHeldRepeat(event)` → `event.repeat`, used by one-shot handlers as an early return.

Each repeatable handler: once it knows the key is its shortcut, `if (!allowKeyRepeat(event, '<id>')) { event.preventDefault(); return }` before acting.

No stacking: since a gated repeat never reaches `placeLane` / `emit('move')` sooner than the interval, saves are spaced by the interval. If a save is slower than the interval, moves still queue at that pace; good enough at 0.05s+ (a busy flag is not needed now).

### Persistence
- localStorage key `project-tracker-key-repeat`, same pattern as `src/uiDemo.ts` (`readStored` / try-catch save). App-wide, per machine, not per board, not in the DB.
- Invalid/missing stored value → 0.2.

### Settings UI
- `src/uiDemo.ts`: add `'general'` to `SettingsSection`.
- `src/components/UiSettingsPanel.vue` `SECTION_GROUPS`: App Settings gets `{ id: 'general', icon: '⚙', label: 'General' }` before Machine.
- General section body: label "Shortcut repeat interval", `<input type="number" min="0.05" max="2" step="0.05">` with "seconds" suffix and an `InfoTip` ("How often a held shortcut, such as Alt+Arrow to move a card, repeats."). On change, `setRepeatInterval`; the input shows the clamped value. Reuse existing settings-row styles; no new design.
- Applies immediately (the gate reads the ref on every keydown); survives relaunch via localStorage.

## Acceptance criteria
- Holding any repeatable shortcut repeats its action at the set interval.
- First press fires immediately.
- Default interval 0.2s.
- Interval set in Settings > App Settings > General; number input 0.05–2.0, step 0.05; out-of-range values clamp.
- Change applies without restart and survives relaunch.
- One-shot shortcuts (Escape, Cmd/Ctrl+F, Cmd/Ctrl+Shift+F, Enter/Space open card, Shift+F10, Delete edge) fire once per press however long held.
- Held lane/card moves never fire faster than the interval, even when OS repeat is faster.
- Typing in inputs/textareas unaffected.
- `src/keyRepeat.test.ts` covers: first fire, swallowed early repeat, fire after interval, reset on new press (non-repeat keydown), clamp of out-of-range values, per-shortcut independence.

## Testing
- Unit: `src/keyRepeat.test.ts` (inject `now`, fake `{ repeat }` events).
- Update existing component tests if any assert per-keydown behaviour for the touched handlers.
- Manual in the real app on an isolated DB copy: hold Alt+Down on a card and on a lane heading at 0.2s and 1.0s; hold Escape with a modal open (closes modal only, stays on board); hold Delete on a selected edge; change the interval and relaunch.

## Out of scope
- Electron menu accelerators (undo, zoom, etc.); handled natively.
- Global/system-wide shortcuts (none registered).
- Separate "delay before repeat" setting.
- Rebinding keys, per-shortcut intervals.

## Design
Not needed: one number input in an existing settings panel, using existing row/InfoTip styles.

## Open questions
None. Note: the first repeat cannot come sooner than the OS "delay until repeat" (browser limitation); intervals shorter than that delay only affect later repeats.

## Branch / worktree
- Branch `t252-holding-a-shortcut`
- Worktree `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t252`
