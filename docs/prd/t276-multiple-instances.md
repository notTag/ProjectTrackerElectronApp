# PRD — #276 Multiple Instances (Cmd+Shift+N new window)

Branch `t276-multiple-instances` · worktree `.worktrees/t276` (`/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t276`)
Design: none needed (one native menu item; each window reuses the existing UI) · PRD → In Development

## What we're building
A second, third, … Project Tracker window in the same Electron process, opened with Cmd+Shift+N (Ctrl+Shift+N off macOS) or `File > New Window`. It works like a browser's New Window. We are not starting a second app process.

## Who it's for
Users who work on several projects at once: one board per project, side by side or on separate Spaces/monitors.

## Problem it solves
Today the app has a single global `mainWindow`. To switch projects you have to leave the current board. You can't watch project A's agents while you triage project B.

## How it works

### Window registry — `electron/main.ts`
- Replace `let mainWindow` with per-window state: `Map<number /* webContents.id */, { window, repository }>`
- `createWindow()` takes no project argument. It always loads `appPageUrl`, so the window opens on the home route (project list)
- Cascade: when a window is focused (`BrowserWindow.getFocusedWindow()`), open the new one at its `x + 24, y + 24` with the same size. Otherwise use the current defaults
- Move the per-window wiring that `createWindow` already does into the per-window path: the `found-in-page` → `page-find:result` handler (send to *that* window's webContents, not `mainWindow`), `setWindowOpenHandler`, `will-navigate`, and `showOnOriginSpace` for test instances
- On `closed`: `repository.close()` and remove the entry from the map

### One `StateRepository` per window (reuse the web-server model, PRD t85 D1)
- Each window gets `new StateRepository(userDataPath)` when it is created. This mirrors `clientFor()` in `electron/web/server.ts:201`
- Keep the startup `new StateRepository(...)` in `whenReady` as the fail-fast DB open plus menu-level repository (`backUpDatabaseNow` / `showBackupsInFinder`). Its open-error dialog and quit path stay unchanged
- The constructor is safe to run repeatedly: migrations are `*Once` and the snapshot is `snapshotIfStale`. The web server already opens one repository per tab
- IPC dispatch loop: `context.repository` = the repository of `BrowserWindow.fromWebContents(event.sender)`, looked up by `event.sender.id`. If the sender is unknown, throw (no fallback to a shared repository, since that is the stale-write bug this ticket exists to prevent)

### External-change poll
- Replace the single-window `setInterval` with a loop over the map, like `server.ts:355`: for each open window, if `repository.hasExternalChanges()`, send `project-state:external-change` to that window
- Because each window has its own repository, a write in window A counts as an outside change for window B. B reloads on its next tick, and B's later diff-based saves are based on A's write

### Dialogs attach to the requesting window
- `pickDirectory` and `pickSavePath` in `createIpcHandlers` deps currently close over `mainWindow`. They need the caller's window, so either:
  - pass the owner through `CallContext` (preferred: add `ownerWindow?: BrowserWindow` or a `dialogOwner` callback), or
  - change the dep signatures to take the sender
- `ticket-images:pick` already uses `BrowserWindow.fromWebContents(event.sender)`. Copy that pattern
- Find-in-page already uses `event.sender.findInPage`. Only the result handler (above) needs to change

### Menu + shortcut
- `File` submenu, first item: `{ label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow() }`
- An application-menu accelerator fires even when no window is open (macOS, app still in the Dock), so there's no need for `globalShortcut`
- No renderer conflict: no existing Cmd/Ctrl+Shift+N handler in `src/` (checked)

### Lifecycle (unchanged behavior)
- `window-all-closed`: unchanged. macOS stays alive with zero windows; dev and non-macOS quit
- `activate`: unchanged (`getAllWindows().length === 0` → `createWindow()`)
- Agent runs, scan progress and page-gone watchers are already keyed on `event.sender`, so closing window B doesn't affect window A's runs

### Renderer
- No change expected. The board project comes from `route.params.projectPath` (`src/components/board/boardContext.ts`), so it is already per window

## Acceptance criteria
- Cmd+Shift+N (Ctrl+Shift+N off macOS) opens a new window from any window, and also with no window open (app in the Dock)
- `File > New Window` menu item with the same accelerator
- The new window opens on the project list (home route), not a copy of the current board
- The new window is offset from the focused one (cascade), not stacked exactly on top of it
- Each window can show a different project, and navigating in one never changes another
- Each window has its own `StateRepository` on the same DB file, closed when the window closes
- An edit in window A (ticket move, field edit, lane change) appears in window B on B's next external-change poll without a reload, and B's later saves don't overwrite A's edit
- The external-change poll covers every open window
- Find-in-page results, the folder picker and the save-report dialog attach to the window that triggered them
- Closing one window leaves the others running. macOS keeps the app alive with zero windows, and a Dock click with zero windows opens one window
- Agent runs, scan progress and page-gone watchers stay tied to their own window
- Test-instance / isolated-DB launch (`PROJECT_TRACKER_USER_DATA`) still works with multiple windows
- Unit test (`electron/storage`): two repositories on one temp DB. A write through one makes `hasExternalChanges()` true on the other, and the other's next save keeps the first write
- Manual check before merge: run on an isolated DB copy, open 2 windows on 2 projects, move a ticket in A, and confirm it shows in B within about 10 s

## Known risk
- N windows means N DB handles and N polls every 10 s (`EXTERNAL_CHANGE_POLL_MS`). That's fine for a handful of windows. If someone opens dozens, consider one shared `data_version` check that fans out

## Out of scope
- Separate app processes (`requestSingleInstanceLock` changes)
- Restoring the open windows and their projects on relaunch
- "Open in New Window" for a specific project (right-click, Cmd+click). Make that a follow-up ticket if wanted
- Tabs inside one window
- Web build (browser tabs already cover this)
