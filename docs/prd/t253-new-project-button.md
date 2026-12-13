# PRD — #253 New project button

## What
A `+ New project` button in the dashboard header. It opens a modal that asks for a project name and a parent directory. Create makes `<parent>/<name>`, runs `git init` in it, and the new project appears on the dashboard without a manual Scan.

## Who
Anyone using Project Tracker to start a new repo, in the desktop app or the web build.

## Problem
The only way to get a project onto the dashboard today is to leave the app, make the folder, `git init` it, come back, and click Scan. This button does all of that from inside the app.

## Design needed?
No. The modal reuses the app's existing pieces: `.modal-backdrop` from `src/styles/modal.css`, plus the "New swim lane" name modal (`src/views/BoardView.vue:694`) and the `NewTicketModal.vue` layout. A design pass would only restate those. → goes straight to In Development.

## Verified code facts (2026-12-13)
- Header: `src/views/DashboardView.vue:416` `.titlebar-actions` holds OfflineBadge, Metrics, Open In, Theme, Add, Dirs, the scan progress, and Scan. Scan is disabled with `store.scanning || store.state.scanDirectories.length === 0`.
- Folder picker: `store.pickDirectory()` (`src/stores/projects.ts:898`) → `dialog:pick-scan-directory`. The web server provides it too (`electron/web/server.ts:161`, osascript), and the web build also takes a typed path (`DashboardView.vue` `isWebBuild` form).
- Trust boundary: `isInsideAny` and `assertScannedProjectPath` in `electron/ipcHandlers.ts:209-220`.
- Channel allowlist: `src/shared/bridgeApi.ts`. Bridges: `electron/preload.cts`, `src/services/webBridge.ts`. Payload validators: `electron/ipcValidators.ts`.
- Git exec pattern: `execFile` + `GIT_TIMEOUT_MS` + `GIT_TERMINAL_PROMPT=0` in `electron/ticketWorktree.ts`.
- Scanner rules that affect discovery (`electron/scanner/projectScanner.ts:120-188`):
  - It **stops descending at a folder that is already a project**: any marker counts, `.git`, `package.json`, and so on.
  - It skips dot-folders and `SKIP_NAMES` such as `dist` and `coverage`, plus hidden directories.
  - It only goes **4 levels** below a scan root.
  - A folder that breaks any of these rules would be created but never show up after the rescan, so validation must reject it up front.

## How it works

### UI
1. `+ New project` button in `.titlebar-actions`, just before `Add`.
   - Disabled while `store.scanning` or when there are no scan directories.
   - Its `title` says why when disabled ("Scanning…" / "Add a scan directory first"). Otherwise: "Create a folder + git repo in a scan directory".
2. Modal (new `src/components/NewProjectModal.vue`, rendered by DashboardView):
   - **Name**: text input, autofocused.
   - **Parent directory**: absolute path, prefilled with `store.state.scanDirectories[0]` (D1). It has a `Browse` button that calls `store.pickDirectory()`. Typing in the field always works, and that typed path is the web build's main input.
   - **Preview**: `<parent>/<name>` updates live as you type.
   - Inline error area. Create is disabled until both fields pass the client-side checks: a name exists and the parent is absolute.
   - Enter submits. Esc, Cancel, or a backdrop click closes the modal with no side effects.
3. While creating: the buttons are disabled and Create reads "Creating…". On success: the modal closes and `store.scan()` runs, so the project shows up without a manual Scan.
4. On failure: the server's error message shows inline, the modal stays open, and nothing is created.

### IPC `project:create` `{ name: string, parentDirectory: string }` → `{ path: string }`
Add it to the bridgeApi allowlist, preload, webBridge, and ipcValidators, with the handler in `electron/ipcHandlers.ts`. It runs these checks in order and throws a user-readable message on the first one that fails:
1. `name` is trimmed and non-empty. It is a single path segment: no `/` or `\`, not `.` or `..`, no leading `.`, no NUL. Max 255 bytes.
2. `parentDirectory` is absolute (`path.isAbsolute`) and gets normalized.
3. The parent exists and is a directory. Its **realpath** must be inside a realpath'd scan directory (`isInsideAny`), so a symlink can't escape the boundary (D4).
4. The target `<parent>/<name>` is discoverable by the scanner:
   - It is at most 4 segments below the scan root it falls under.
   - No path segment between the root and the target starts with `.` or is in `SKIP_NAMES`.
   - It is not inside a hidden directory.
   - It is not inside an existing project (any `state.projects[].path` that is an ancestor), because the scanner would never reach it. Error: "<parent> is inside project <x>; it would not be scanned."
5. The target doesn't exist yet (`lstat` → ENOENT). Otherwise: "<target> already exists."
6. `mkdir(target)` without `recursive`, so a race fails cleanly with EEXIST.
7. `git init` with `cwd: target` (execFile, timeout, no prompt). **If git fails, `rm -r` the folder just created** so no half-made project is left behind. Error: "git init failed: <stderr>".
8. Return `{ path: normalized target }`.

Export the validation as a pure function (for example `validateNewProjectTarget(name, parent, scanDirectories, projectPaths)` in `electron/newProject.ts`) so it can be unit tested without the filesystem. The handler adds the fs steps on top.

### Scope (D5)
Nothing beyond `git init`: no README, package.json, remote, or initial commit.

## Acceptance criteria
- AC1. `+ New project` sits in the dashboard `.titlebar-actions`. It is disabled while scanning or with no scan directories, and the tooltip explains why.
- AC2. Clicking it opens a modal with Name, Parent directory (prefilled with the first scan dir, with Browse), and a live `<parent>/<name>` preview.
- AC3. Create makes the folder and runs `git init`, then the modal closes and the project appears in the dashboard list without a manual Scan.
- AC4. Each of these shows an inline error and creates nothing: an invalid name (`a/b`, `..`, `.hidden`, empty), a non-absolute parent, a parent outside the scan dirs (including through a symlink), a parent inside an existing project or too deep or under a dot/skip folder, or a target that already exists.
- AC5. Works in Electron with the native picker and in the web build with a typed path or the osascript picker.
- AC6. Esc, Cancel, or a backdrop click closes the modal with no side effects.
- AC7. Unit tests for `project:create` cover traversal names, an existing target, a parent outside the scan dirs, symlink escape, a parent inside an existing project, depth > 4, cleanup after git fails, and the happy path (a real temp dir with `.git` created).

## Out of scope
Templates and scaffolding, creating a GitHub remote, a separate "default project directory" setting, and creating projects on remote (SSH) machines.

## Verification
- `bun run test` and typecheck.
- Launch the app on an isolated DB copy, per the CDP recipe:
  - Add a scratch scan dir, click `+ New project`, and create `demo`. Check that it shows up on the dashboard and that `demo/.git` exists.
  - Retry `demo` → "already exists". Try `../x` → name error. Try `/tmp` as the parent → outside-scan-dirs error.

## Worktree
- Branch `t253-new-project-button`
- `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t253`
