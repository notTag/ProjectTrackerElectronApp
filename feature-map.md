# Project999 — Feature Map

What the app does, laid out the way you'd meet it on screen, from top to bottom. Every item comes from the current source. File references point to where each feature lives.

The map is a spec: a team with no access to this repo's history or ticket board should be able to rebuild the app from it, in any language, and check a build against it for regressions. Each item says what the user gets and how it behaves. No ticket numbers, no history of how a feature got here.

- [1. App-wide](#1-app-wide)
- [2. Dashboard view (`/`)](#2-dashboard-view-)
- [3. Board view (`/board/:projectPath`)](#3-board-view-boardprojectpath)
- [4. Behind the scenes](#4-behind-the-scenes)
- [5. Known quirks](#5-known-quirks)

---

## 1. App-wide

Features that are present in every view. Sources: `electron/main.ts`, `src/App.vue`, `src/main.ts`.

### 1.1 Window

- Opens at 1280×840 and can't be made smaller than 960×680.
- The native title bar is hidden. Each view draws its own themed title strip, and the macOS window buttons (close, minimize, zoom) sit inside it at (12, 17).
- Narrow windows: every view fits from 960px to full screen with no page-level sideways scroll; only the board's lane strip scrolls horizontally, inside its own container. Title-strip and filter-bar labels never wrap. The title strip's name gives up space first: it shrinks with an ellipsis down to a 6rem floor. When the actions still don't fit, the lowest-priority ones move into a "⋯" overflow menu (measured live as the window resizes, no breakpoint), and move back once there's room. Board: Open In, ⌁ Open, Pull issues and + Swim lane move; Dashboard: Open In, Theme, Add and Dirs move. A long workflow name in the Workflow trigger cuts off with an ellipsis at 12rem, and the trigger's tooltip always starts with the full name. The board's filter bar drops controls to a second row instead of squeezing them. (`TitlebarOverflow.vue`, `.titlebar-title`, `.titlebar-actions`, `.board-filters` in `src/styles/`)
- Modals, popovers and floating panels (filter and theme pickers, UI demo panel, page find, context menus) are clamped to the window and scroll inside it. The ticket graph's details panel shrinks between 280px and 340px and never squeezes the graph canvas under 320px.
- Hardware acceleration is off. Some Apple Silicon GPUs scrambled the text in packaged builds.
- ⌘⇧N / Ctrl+Shift+N (File → New Window) opens another window in the same process, from any window or with none open. It always lands on the Dashboard and sits 24px right and down from the focused window (else the newest one). Each window navigates on its own, so each can show a different project. Closing one window leaves the others running.
- Each window gets its own `StateRepository` connection to the same DB file, closed with the window, so one window's saves reach the others as outside changes (1.8). Find-on-page, folder picker and save-report dialogs attach to the window that asked; agent runs, scan progress and page-gone watchers stay with the window that started them.
- Clicking the Dock icon reopens a window if every window was closed. On macOS, closing all windows doesn't quit the app.
- The Dock icon and the About panel icon come from `assets/app-icon.png`.
- The packaged app icon is `assets/app-icon.icns`, built from that PNG with `sips` and `iconutil` so macOS draws it cleanly at every size. Rebuild it whenever the PNG changes.

### 1.2 Application menu

| Menu | Items |
|------|-------|
| Project999 | About, Services, Hide, Hide Others, Show All, Quit |
| File | New Window (⌘⇧N), Back Up Database Now (reveals the new snapshot in Finder), Show Backups in Finder, Close |
| Edit | Undo, Redo, Cut, Copy, Paste, Select All |
| View | Reload, Force Reload, Toggle DevTools, Reset Zoom, Zoom In, Zoom Out, Toggle Full Screen |
| Window | Minimize, Zoom, Bring All to Front |

### 1.3 Routing

- Hash-based routing, so reloading the packaged app never shows a blank screen.
- `/` is the Dashboard and `/board/<url-encoded project path>` is a project's Board.

### 1.4 Find on page (⌘F / Ctrl+F) — `src/components/PageFind.vue`

- ⌘F opens a find bar, focuses it and selects any existing text.
- The search runs 100 ms after you stop typing and uses Chromium's built-in find-in-page through IPC. Typing starts a new find session; Enter and the arrows step the current one, and the bar's own input is never counted as a match.
- The bar shows a live "N of M" match count.
- Enter goes to the next match and Shift+Enter to the previous one. There are also ↑ and ↓ buttons, disabled when nothing matches.
- Chromium moves focus off the input when it jumps to a match. Until the input gets focus back, Enter and Shift+Enter pressed on the page body still step, and other typing goes back into the input.
- Chromium's find also collapses the input's caret, which leaves macOS typing dead until the caret is set again. Every find result, and clearing the query, re-focuses the input and puts the caret back where the user left it, and characters typed while a find is running are inserted by the bar itself. Stopping the find uses `keepSelection`, because `clearSelection` wipes the caret of whatever input has focus.
- Escape or × closes the bar, clears the highlights and puts focus back where it was.
- The bar closes itself when you switch views.
- While the bar has a query, virtualized lanes mount every card so off-screen tickets match; closing the bar re-virtualizes (`src/pageFind.ts`).

### 1.5 Theme picker — `src/components/ThemePicker.vue`

Shown in the Dashboard title strip.

- A dropdown labeled "Theme" that shows the name of the current theme.
- Themes come from `@nick_tag_tech/themes` and are grouped under **light** and **dark** headings, each with an accent-color swatch.
- Hovering a theme previews it. Moving off the menu, clicking outside it, or closing it reverts the preview.
- Clicking a theme applies it. A ✓ marks the current theme.
- Only a clicked choice is saved, never a hover preview. It goes to SQLite `user_settings` key `theme` (per user), so it survives restarts, dev-server port changes and dev ↔ packaged builds. `localStorage` key `project999-theme` is kept only as a first-paint cache; on boot the DB theme wins, and an existing localStorage theme is adopted into an empty DB once. Unknown ids fall back to the default. (`useThemePersistence` in `src/stores/theme.ts`)
- macOS draws the window buttons light or dark to match the theme type, so they stay readable on dark themes.

### 1.6 Open In picker — `src/components/OpenInPicker.vue`, `src/shared/openInTargets.ts`

Shown in both title strips.

- A dropdown labeled "Open In" that shows the selected app. Clicking outside it closes it.
- Choices: **Warp** (the default), **Terminal**, **Ghostty**, **iTerm2**, **Cursor**, **Zed** and **VSCode**.
- The 4 terminals can run a ticket's command. The 3 editors only open the folder, and any command goes on the clipboard.
- The choice is stored in `localStorage` under `project999-open-in`. A saved id that's no longer valid falls back to Warp.
- Every "Open" and "Run in…" button in the app uses this choice.

### 1.7 Notices and errors

Overlay toasts in the top-right corner, just below the title strip, in both views (`src/components/MessageBanners.vue`). They float over the content, so showing one never pushes the board down.

- A red **error** banner and a neutral **notice** banner, each closed with ×. Both fade in and out.
- Notices close on their own 30 seconds after they appear (timer in `src/App.vue`, so switching views doesn't restart it). A new notice restarts the 30 seconds. Errors stay until you close them.
- Banners are at most 360px wide; long text and line breaks wrap.
- Every store action reports here: scans, saves, GitHub calls, Open In, Auto Run and agent runs.

### 1.8 Picking up outside changes

`src/App.vue` and `electron/storage/stateRepository.ts`.

- The main process checks SQLite every 10 seconds (`PRAGMA data_version`) for writes from other connections, such as another app window, a second app instance or the `sqlite3` CLI, and tells each window whose connection didn't make the write.
- The window also refreshes when it regains focus.
- Both refreshes are skipped while an input, textarea, select or editable element has focus, so text you're typing is never replaced.
- Focusing any field in the ticket modal triggers a refresh before you start typing.
- A ticket modal text field you're editing keeps your typed text through any refresh or outside write until you leave it, then saves it; your text wins over an outside write to the same field. Fields you're not editing still update live.
- Refreshes wait behind any pending saves so they don't conflict with them.

### 1.9 Auto-update — `electron/autoUpdate.ts`

- Packaged builds only. On launch, electron-updater checks GitHub releases for `notTag/ProjectTrackerElectronApp`.
- An update downloads in the background and is installed when you quit. macOS shows a notification when it's ready.
- A failed check (offline, no release published) is logged and otherwise ignored, so the app still launches.
- Publishing a release (`bun run release`): `scripts/ensure-release-draft.mjs` creates or reuses the draft for `v<version>` before electron-builder uploads, so the dmg, zip, zip `.blockmap` and `latest-mac.yml` land on one release. Artifact names have no spaces, so the `.blockmap` name matches the zip.

### 1.10 Hover tooltips — `src/components/TitleTooltip.vue`, `src/components/InfoTip.vue`

- Every element with a `title` shows a themed bubble instead of the OS tooltip, with no per-element code; titles added later get it too. One instance mounted in `App.vue` listens on `document`.
- The bubble is the same `.tooltip-bubble` the ⓘ InfoTip uses: raised surface, border, 6px radius, soft shadow, 0.75rem text, max 280px wide, line breaks kept. Placed below the element, left-aligned, flipping to stay on screen, hidden when the element scrolls out of view.
- Shows after 400 ms of hover or keyboard focus (`:focus-visible`); hides at once on pointer leave, mousedown, window blur or Escape. After Escape or a click it stays hidden until the pointer leaves. Escape only stops propagating when the tooltip came from keyboard focus, so it still closes a modal from hover.
- Works on disabled buttons, where the tooltip explains why the action is blocked.
- While pending or shown, the element's `title` moves to `data-title-tip` and is left empty (so no native tooltip doubles it, and a title the app removes meanwhile stays removed) and `aria-describedby` points at the bubble; both are restored exactly afterwards. A `title` that changes meanwhile updates the bubble. Empty or whitespace titles show nothing.
- Not covered: the drag-region title strip (no pointer events) and native UI outside the page (menu bar, window buttons, file dialogs).

---

## 2. Dashboard view (`/`)

Source: `src/views/DashboardView.vue`, with `src/components/ProjectToolbar.vue`. State is loaded from SQLite when the view mounts.

### 2.1 Title strip

From left to right:

| Control | Behavior |
|---------|----------|
| **Project999** title | Static |
| **Open In** picker | See 1.6 |
| **Theme** picker | See 1.5 |
| **+ New project** | Opens a modal (`src/components/NewProjectModal.vue`) with **Name**, **Parent directory** (prefilled with the first scan directory, typed or picked with **Browse**) and a live `<parent>/<name>` preview. **Create** makes the folder, runs `git init` in it and rescans, so the project shows up without a manual Scan. The main process (`electron/newProject.ts`) refuses, with an inline error and nothing created: a name that isn't one folder (`/`, `\`, leading `.`, over 255 bytes), a parent that isn't absolute or doesn't exist, a real (symlink-resolved) parent outside every scan directory, a target Scan wouldn't find (over 4 levels deep, under a dot or skipped folder, inside an existing project or a hidden path), or a target that already exists. If `git init` fails the new folder is removed. Escape, **Cancel** or a backdrop click closes it. Disabled while scanning ("Scanning…") or with no scan directories ("Add a scan directory first") |
| **Add** | Opens the native folder dialog, adds the chosen folder to the scan directories, then runs a full scan. Disabled while a scan is running |
| **Dirs** | Shows or hides the Scan directories panel (2.2) |
| **📊 Metrics** | Popover table for exactly the projects the filtered list shows (`src/components/MetricsPanel.vue`): tickets closed and PRs merged per time window, PRs open, agents running, plus a totals row. Follows every list filter (metric tiles, status, priority, search, hidden) through the shared `projectMatchesFilters` (`src/shared/projectFilters.ts`); reloads 300 ms after filters settle; a 0-match filter shows "No projects match the current filters." **↻** pulls fresh numbers. Its open state is remembered per view |
| **Scan** / **Scanning...** | Rescans every scan directory. Disabled while scanning or when there are no scan directories. Tooltip: "A '.git' must be present in order for the project to appear." (see 5) |
| Scan progress + **Cancel** | While a scan runs, shows "Scanned N folders" and the folder being read (ellipsized, full path on hover; "Scanning..." until the first update). **Cancel** stops the scan, keeps nothing and shows "Scan cancelled." |
| **⚙ Settings** | Rightmost. Toggles the floating Settings panel (see Settings panel under 3) with only UI Settings and App Settings (Machine); no Board Settings group. Escape closes it |

### 2.2 Scan directories panel (toggled by Dirs)

- Lists each scan directory as a code-formatted path with a **×** button.
- **×** opens a dialog, "Would you like to delete this item?", with **Cancel** and **Delete**. Escape or clicking the backdrop cancels.
- Despite the label, **Delete** only archives. Nothing is destroyed:
  - the directory leaves the scan list
  - its projects stay in SQLite with `projects.archived = 1`, along with their notes, status, priority, Hidden and Third-party marks and ticket boards
  - archived projects are hidden from every view and count, and rescans keep them
- **Add** on the same folder, or a folder that contains it, restores those projects as they were.
- Projects still covered by another scan directory are left alone. For example, a project under both `/a` and `/a/b` stays visible when only one of them is deleted.
- When the list is empty the panel shows "No scan directories selected."

### 2.3 Notices and errors

See 1.7. Dashboard notices include "Scan found N projects.", "Scan finished with N issues.", "Scan cancelled." and "Updated GitHub data for X."

### 2.4 Metric tiles

Eight clickable counters. Clicking a tile applies its filter, and clicking it again turns the filter off.

| Tile | Counts | Clicking it |
|------|--------|-------------|
| Total | every project | clears the status and priority filters |
| Visible | projects that aren't hidden | clears the status and priority filters |
| Active | status = active | sets the status filter to Active |
| Ongoing | status = ongoing | sets the status filter to Ongoing |
| Completed | status = completed | sets the status filter to Completed |
| High Priority | priority = high and not hidden | sets the priority filter to High |
| Third Party | third-party and not hidden | shows only third-party projects |
| Hidden | status hidden or path in the hidden list | sets the status filter to Hidden, which shows the hidden projects |

The selected tile is highlighted. Changing a filter by hand in the toolbar deselects the tile.

**Active** is selected when the Dashboard opens, and again each time you come back from a board, since the view remounts.

### 2.5 Toolbar (search, filter, sort)

From left to right:

- **Search box**: "Search projects, paths, notes". It matches the display name, name, path and notes, ignoring case.
- **All Statuses** dropdown: a checkbox for each status (Active, Ongoing, Paused, Completed, Archived, Hidden, Unknown). The button reads "Any" or "N selected" and is highlighted when a status is selected.
- **All Priorities** dropdown: checkboxes for High, Medium, Low and None, labeled the same way.
- **Sort** select: Priority (the default), Alphabetical, or Status.
  - Status order: active, ongoing, paused, completed, archived, hidden, unknown.
  - Ties are broken by display name.
- **Asc / Desc** toggle: Desc by default. It's highlighted when set to anything but the default.
- **Clear**: resets the search, status filter, priority filter and metric tile. Disabled when no filter is set.
- Clicking outside the toolbar closes both dropdowns.
- Hidden projects are left out unless Hidden is ticked in the status filter.

### 2.6 Project list

The list is a grid of cards. When a card in the right-hand column is expanded, it swaps places with the card to its left so it can span the full row.

#### Collapsed card

- **Display name**: the project's path relative to its scan directory when the project is nested (for example `apps/web`), otherwise the folder name.
- **Full path** in code formatting.
- **Action buttons**, top right:
  - **▤** opens the project's Board (section 3).
  - **⌁** opens the project in the Open In app (1.6). If the launch fails, `cd "<path>"` is copied to the clipboard and a notice says so.
- **Tags**: source (first-party or third-party), status, priority, then where present the package manager (bun, pnpm, yarn or npm), `git`, `package.json` and `readme`.
- **GitHub row**:
  - **GitHub** link to the repo in the system browser, or "No GitHub repo".
  - **Refresh GitHub** button (shows Updating… while loading). It fetches the repo's metadata, using `GITHUB_TOKEN`, `GH_TOKEN` or `gh auth token` so private repos work.
  - Once fetched, the row shows:
    - ⎇ default branch
    - **N open**, linking to `/pulls`; the count is GitHub's `open_issues_count`
    - ★ stars and ⑂ forks
    - "pushed <date>"
  - GitHub errors say what to do: private repo with no token, token rejected, rate limited, other HTTP failure. Error text never includes Electron's "Error invoking remote method" wrapper.
  - **GitHub outage** (any HTTP 5xx): "GitHub is having trouble right now (HTTP <status>). Try again in a while." Manual actions show it; background pulls on board open stay silent and retry on the next board open, and the board PR refresh stops at the first 5xx.
  - **Offline**: every local feature keeps working. An "Offline Mode" badge shows in the header bar while the network is down. Manual GitHub actions say "Offline Mode"; background pulls on board open (issues, PR states) stay silent and retry on the next board open.
- Clicking anywhere else on the card expands or collapses it. Escape collapses it.
- Keyboard: cards are focusable (Tab); arrow keys move focus spatially through the grid (an arrow with nothing focused lands on the first card); Enter/Space expands or collapses the focused card. A keyboard-focused card shows the hover look.

#### Expanded card, Details tab

- **Status** select with the 7 statuses. Choosing Hidden adds the path to the hidden list, and choosing anything else removes it.
- **Priority** select: High, Medium, Low, None.
- **Notes** textarea. It saves when the field loses focus.
- **Third-party** checkbox: adds the path to or removes it from the third-party list.
- **Hidden** checkbox: adds the path to or removes it from the hidden list. Hiding sets the status to hidden, and un-hiding sets it to unknown.

#### Expanded card, README tab

- Reads the first `README*` file in the project folder, ignoring case. It's loaded once and kept for the session.
- States: "Loading README...", an error message, "No README found.", or the rendered file with its filename above it.
- A small built-in renderer handles headings (#, ## and ###), bullet lists, fenced code blocks, inline code, bold, italics and http(s) links. Output is sanitized with DOMPurify.

#### Expanded card, Metrics tab

- `src/components/CardMetrics.vue`, loaded each time the card expands.
- Bar charts for **Tickets closed** and **PRs merged** per time window (plain CSS bars). Without a closing lane it says "No lane counts as closed — set one in lane settings"; without a repo or on a failed fetch it says why.
- Tiles for **PRs open** and **Agents running** ("—" when processes can't be listed), and an "Updated <time>" line.
- **Agents running** (here and in the 📊 panel) = distinct tickets with a live app-launched agent, i.e. a `claude`/`codex`/`hermes` process whose args carry the ticket session name `--name <N>-<Lane>`, attributed to the project (worktrees included) by cwd (`electron/metrics.ts`). Orchestrators, `codex app-server` daemons, manual and headless sessions don't count; agents without `--name` support (Codex, Hermes) aren't counted either.

#### Empty state

When nothing matches: "No projects match the current view. Adjust filters or add another scan directory."

### 2.7 Scan issues panel

- Shown when the last scan recorded failures. Each one lists the path and the error, such as permission denied, path missing, or "Path is not a directory."

### 2.8 First-launch modal

- Shown when there are no scan directories, nothing has been scanned, and the snapshot holds at most the single seed project.
- Header "First launch", title "Choose your projects folder".
- **Path input** (placeholder `/Users/you/Code`) and a **Browse** button that opens the native folder dialog.
- **Skip** closes the modal for the session, and the seed project `sample-app` stays visible.
- **Scan Folder** / **Scanning...** scans the chosen path.
  - While it runs, the same progress line and **Cancel** button as the header replace **Skip**.
  - The modal closes on success.
  - If the scan finds no projects and has failures, an error banner shows the first failure and the modal stays open so you can try again.

---

## 3. Board view (`/board/:projectPath`)

Source: `src/views/BoardView.vue` (orchestration), `src/components/board/` (titlebar, filters, lanes, modals) and `src/components/TicketGraph.vue`. The board files are split by job: `board/LaneSettingsModal.vue` (3.9), `board/TicketModal.vue` and `board/NewTicketModal.vue` with shared attachment logic in `board/ticketImages.ts` (3.8, 3.6), `board/ConfirmDeleteModal.vue`, and the composables `board/useLaneDrag.ts`, `board/useLaneResize.ts`, `board/useTicketDrag.ts` and `board/useBoardFilters.ts`; shared state reaches them through `board/boardContext.ts`. There is one board per project. A new board starts with lanes **Idea, PRD, In Development, In PR, In Dev, In QA, In Production**, plus a virtual **No status** column that always exists.

### 3.1 Title strip

From left to right:

| Control | Behavior |
|---------|----------|
| **← Projects** | Far left, just right of the window buttons. Back to the Dashboard. Escape does the same when no modal is open |
| **Project name** title | The project's folder name, or the last part of its path. Ellipsizes when long |
| **Open In** picker | Right of the title; its menu opens rightward. See 1.6 |
| **⌁ Open** | Right of Open In. Opens the project folder in the Open In app |
| **Workflow** picker | Shows the active workflow (a named set of swim lanes with all their settings and prompts; every board starts with **Development Workflow**; boards whose built-in workflow was stored as "Default" are renamed once, when the database schema is upgraded, unless the name is taken; a later user rename to "Default" sticks). Lists the board's workflows, the active one checked; picking one swaps the board's lanes straight away (lane edits are already saved, see 3.3; text still being typed in Lane settings is saved to the workflow it was typed in, see 3.9). A solid star before the name marks the workflow the board opens on, a hollow star the rest (set in Settings → Workflows or Settings → Display, not here). Tickets keep their lane id: one whose lane only another workflow has is hidden until you swap back or move it; one whose lane is in no workflow shows under No status. **Clone workflow** asks for a name (required, unique on the board), copies the current lanes under the same ids, without switching to it (the board stays on the active workflow). Disabled, with a tooltip, while a lane is launching or a ticket agent is running on the board. Stored in `workflows` and `projects.active_workflow_id`, shared by all members |
| **+ Ticket** | Opens the New ticket modal (3.6) in the first lane, or No status if there are no lanes |
| **⇣ Pull issues** / **Pulling…** | Imports the repo's open GitHub issues (3.10). Disabled when the project has no GitHub URL; the tooltip explains why |
| **+ Swim lane** | Opens the New swim lane modal (3.7) |
| **⚙ Settings** | Toggles the floating Settings panel (see Settings panel below). A sidebar lists, under a **Board Settings** heading, **Display** (3.5), **Metrics** (the Dashboard's panel (2.1) for this project only, inline) **Auto-Run** (3.5a), **Lead Orchestrator** (Lead orchestrator prompt, see 3.5a) and **Workflows** (3.3), then under a **UI Settings** heading, **UI Settings**; the selected one shows on the right. Headings aren't clickable or focusable. The selection lasts for the app session, never saved |

### 3.2 Notices and errors

See 1.7. Board notices include:

- "Imported N issues into X (M already on the board)." Pull results and pull errors ("X: <message>") name the project, so a pull that finishes after you switch boards isn't mistaken for the open board's.
- "Imported N issues into X, moved N to <lane>, removed N closed, kept N closed with local work." (only non-zero parts); a sync with no imports reads "X: Moved N to <lane>, …"
- "Auto Run opened N tabs in X.", or for a lane with no ticket to run "Auto Run opened the orchestrator in X."
- "Agent running on #N…" and "Agent finished #N."
- "Running the agent command in X."

### 3.3 Filter bar

From left to right:

- The active workflow's name (3.1 Workflow picker), as a bold label. Clicking it opens Settings (if closed) on **Settings → Board Settings → 🔀 Workflows**, the right pane showing: a scrollable list of the board's workflows (active one ✓; click another to switch, also while agents or orchestrators run: running sessions keep going, and agent writes to tickets on workflows not in view are saved and show when you switch back) and a row of three equal dashed tiles: **Create**, **Publish**, **Clone**. All three stay enabled while an agent or orchestrator runs and never touch the running agents. Actions that are blocked while agents run (Get update, Restore, Delete) show an agents-running tooltip that names the action and lists what is running (ticket agents as `#<number> <title>`, launching lanes as `<lane> lane (starting)`; first 5, then "and N more"), and says why it is blocked:
  - Each workflow row shows, when ≥1 of the project's tickets sit in its lanes, that count (a ticket in a lane several workflows share counts in each; No status is not counted).
  - **Create** asks for a unique name and adds a workflow with no lanes, without switching to it: the active workflow, live lanes and tickets stay as they are. Switch to it later through the normal switch path.
  - **Publish** (**Republish** once the active workflow is linked to a store entry) publishes the active workflow; hover text "Publishing makes this workflow available to all projects." To publish another workflow, switch to it first. Disabled, with the reason as hover text instead, while the workflow has no lanes ("Add lanes before publishing") or the store holds a newer version ("The store has a newer version (<date>). Get the update first."). See Publishing below.
  - **Clone** asks for a unique name and copies the live lanes into a new workflow, without switching to it. Each lane's agent and orchestrator prompt files are copied into a folder of their own, `SwimlaneAgentPrompt/<Lane>-<Workflow>/` (`-2`, `-3`… when taken), so editing a prompt in the clone never changes the source, and the reverse. Lanes with no prompt files get no folder; a failed clone leaves no new workflow and no new folders.
  - After Create or Clone the new row gets an accent outline and tint and a cyan **New** pill. It also takes focus, so Enter switches to it. A notice says `Created|Cloned "<name>". Board stays on <active name>.` The marks clear when the modal closes.
  - Auto-save: the live `swim_lanes` rows are the active workflow's lanes. Every lane edit (create, rename, prompts, Next Lane, flags, reorder, delete, store pulls) also writes them into the workflow's stored copy (`workflows.lanes_json`) in the same transaction, so there is no Save step and no unsaved state. Switching away and publishing copy the live lanes once more, which also keeps edits an outside writer made straight in the database. Switching (picker, this modal or Settings → Display) never asks. Opening a database from before auto-save copies each board's live lanes into its active workflow once, so edits that were never saved are kept, not discarded.
  - Full auto off view: when an agent moves a ticket into a lane the board isn't showing, the move is saved and its Full auto handoff waits; it starts once that lane's workflow is active again in the same app session.
  - Lane prompt files in `SwimlaneAgentPrompt/<lane>/` are shared by lane name across workflows and written on edit: a stored workflow pointing at a prompt file sees later edits to that file.
  - ⓘ after the title explains workflows and publishing (InfoTip: hover or keyboard focus).
  - Publishing (the **Publish** / **Republish** tile) copies the stored lanes and their prompt files, verbatim, into the shared **Published Workflows** store (a prompt file outside the scan directories or unreadable fails the publish with `Can't publish "<Lane>": …` instead of shipping it empty); **Republish** asks first: **Overwrite existing workflow?** updates that same shared entry (new version, origin unchanged); **Publish as a new workflow** adds a separate entry whose origin is this board and relinks only this workflow to it, leaving the old entry and its other links alone. Esc / Cancel / backdrop does nothing (`RepublishChoiceDialog.vue`).
  - Linked boards pick up a republish when the app loads or when they switch to that workflow: store lanes and prompts overwrite theirs. A board with unpublished lane or prompt edits to it, or with an agent running, is never overwritten: the row shows **Get update** (confirm ✓; replaces local edits).
  - **History** (on each workflow row; disabled with a tooltip until the workflow is published) expands the workflow's publish history inline: every publish kept as a version, newest first, each with v-number, date/time and publishing board name; the current version is marked **Current**. Available from every linked board.
    - **Restore** (confirm ✓) makes that version current by appending it as a new version, replaces this board's lanes and prompts with it, and other linked boards pick it up under the normal republish rules. Blocked while agents run, while the workflow has unpublished edits, or while the store is newer (Get update first).
    - **Copy to board** adds that version as a new, unlinked workflow named `<name> (vN)`. Same blocks as adding from the store, including the prompt-folder clash: on a board whose lanes already hold different prompts under the same lane names, the copy is refused.
    - Deleting the store entry deletes its history too.
  - **Rename** (right of History, on every row including Development Workflow and the active one) swaps the row's name for a text input, prefilled, focused and selected; one row at a time. Enter or ✓ commits; Escape or clicking away cancels (Escape never closes Settings). The name must be non-blank and unique on the board, case-insensitively, ignoring the row itself, so a case-only change is allowed; a problem disables ✓ and shows in its tooltip. An unchanged name writes nothing. Allowed while agents run. Writes only `workflows.name`: lanes, unsaved edits and the store link stay; the store entry's name follows on the next Republish. The new name shows at once in this modal, the titlebar picker and the move dialog.
  - **Default workflow**: a star before each workflow name marks the default: solid in `--color-accent-yellow` on the default, hollow in `--color-text-muted` on the rest (`src/components/DefaultWorkflowStar.vue`). Here the star is an `aria-pressed` toggle: click a hollow star to make that workflow the default (the old default's star turns hollow), click the solid star to clear it (a row can be both active and default). The same star, display-only, sits before the name in the titlebar **Workflow** picker rows (on the highlighted active row it takes the row's text color) (not on the board's workflow label); screen readers announce the solid star as "Default". The board opens on its default: whenever its board is opened, and at app start for boards not yet opened or switched (after agent runs are reconciled), a board whose default differs from the active workflow switches to it; a check that started before a manual switch or an agent launch backs off. Skipped silently while an agent or orchestrator runs on the board or the active workflow has unsaved lane edits; never on the outside-change poll. Switching during a session holds until the next open; switching, cloning or creating never changes the default. Setting it isn't blocked by running agents. Deleting the default workflow clears it in the same transaction; a default pointing at a missing workflow reads as none. Cleared only from the solid star. Stored in `projects.default_workflow_id` (NULL = no default, board reopens on the last-viewed workflow), shared by all members.
  - Every workflow row except **Development Workflow** (id `default`, ships with the app) ends with **Delete**, which swaps to a ✓ that confirms (blur or Escape cancels); its tooltip states how many tickets sit in that workflow's swimlanes and warns that those moved to No status count as open again, even if finished. Deleting the active workflow switches the board to Development Workflow first (unsaved lane edits discarded). Tickets whose lane no remaining workflow has move to No status; tickets in lanes another workflow still has keep their lane. A linked Published Workflows entry stays, so the workflow can be added again. Disabled with the agents-running tooltip while an agent or orchestrator runs.
  - Switching, creating or cloning a workflow leaves Settings open; the board updates behind it. Settings' ✕ or Escape closes it.
  - Below the tile, a **Published Workflows** section: every published workflow, with origin project, lane count and last update. **−** deletes the entry (boards keep their copy, unlinked); **+** adds it to this board as a new workflow without switching to it. **+** is disabled when the name is taken here, when a workflow here is already linked to it, or while an agent or orchestrator runs. Add fails if a lane's prompt folder already holds a different non-empty prompt.
  - Below that, a **Swimlane Store** section (ⓘ InfoTip on the heading explains publish, linking and history): every published lane (global, sorted by name), each row showing its origin project, how many boards it is linked to and when it was last published (hover for unique id, origin path, created and last published). Each row has **History**, **−** and **+**; − and + swap to one ✓ that confirms. Clicking elsewhere, Escape or blur cancels.
    - **−** deletes the entry and its history. Linked lanes on every board (live and in saved workflows) are unlinked and keep their settings and prompts.
    - **+** adds the lane to the end of the active workflow, linked to the entry. Disabled when the board already has a lane linked to it, already has that lane id, or has another lane using the same `SwimlaneAgentPrompt/<lane>/` folder. Adding is allowed while agents or orchestrators run: existing lanes and tickets stay where they are. The added lane keeps its id and drops a next lane the board lacks. Adding fails only if the folder already holds a different non-empty prompt.
    - **History** expands every published version, newest first, with date, time and publishing board; the current one is marked. Each version can be **Restored** as the current store version (a new version; blocked while agents run) or **added** to this board as a new, unlinked lane.
    - Linked boards pick up a Republish or Restore when the app loads or when they switch workflows: store settings and prompts overwrite theirs, keeping the board's layout and machine settings. A lane with unpublished local edits is never overwritten; its settings show **Get update** instead. Each lane updates on its own, so one failing lane doesn't hold back the rest.
    - Existing store entries from before publishing migrated as unlinked entries with one version each; publishing the lane they came from updates that same entry.
- **Filter tickets…** text box. It matches the ticket number (`#12`), title, description, labels and branch, ignoring case.
  - **⌘⇧F** (Ctrl+Shift+F) focuses the box and selects its text, from anywhere on the board. Ignored while a modal is open.
  - A theme-coloured **✕** shows inside the box while it has text. Clicking it empties only the text; the lane and assignee filters stay, and focus stays in the box. Escape leaves the box without clearing it. (`board/BoardFilters.vue`, `.filter-query::-webkit-search-cancel-button` in `styles/board.css`)
  - Non-blank text hides every lane with no matching tickets; the rest keep board order, and Graph view follows the same lanes. A lane shows only if it's picked in the Swim lane filter (when that narrows) and has ≥1 ticket passing every filter. Text that matches nothing shows the shown/picked lanes empty, never a blank board. Blank or spaces-only text shows all lanes. While lanes are hidden this way, lane drag-reorder and the add-lane zone are off. (`visibleLanes` / `lanesNarrowed` in `board/useBoardFilters.ts`)
- **Swim lane** multi-select popover ("All swim lanes", one lane's name, or "N lanes"): check any set of lanes to show only those columns, in board order. None checked, or all checked, shows every lane. Lanes hidden by the Display toggles aren't listed, and a pick is ignored while its lane is hidden. Closes on outside click, focus leaving it, or Escape. Ids of deleted lanes are ignored. Resets when switching to another project's board.
- **Assigned to me** toggle: shows only tickets assigned to the current user. Resets when switching to another project's board. Hidden by default; turn it on in Display → **Ticket Dashboard** (3.5).
- **Column toggles** for **No status (N)** and, once issues have been imported, **GitHub Issues (N)**. Each one shows or hides that column; N is the total number of tickets in it.
- **Swim lane chips**: the same toggle for any other lane of the active workflow, picked in Display → **Ticket Dashboard** (3.5). None by default. They follow the column toggles in workflow order. Names over 24 characters wide end in "…"; the count always shows and the tooltip has the full name. The filter box shrinks from 320px to 180px before chips wrap to another row.
- **"X of Y"** count: visible tickets out of all tickets.
- **Clear**: appears when any filter is set (any text in the box, spaces included) and resets the text, lane and assignee filters. Column toggles aren't touched.
- The text box, Swim lane filter, Assigned to me and each column toggle can be hidden from Display → **Ticket Dashboard** (3.5). Hiding one with a filter set clears that filter. Hiding a column toggle hides only the button, not the column. With the text box hidden, ⌘⇧F does nothing.
- **View switch**: a two-button slider for **Graph view** and **Swimlane view** (the default). Switching closes any open ticket.

### 3.4 Swimlane view

- When the board has no lanes: "No swim lanes yet." with a **Create swim lane** button.
- Otherwise the columns are No status followed by the board's lanes in order. Hidden columns and the lane filter apply.
- **"+" add zone** after the last lane, one lane wide (260 px). Invisible until hovered: a bordered **+** slides in from the right, and stays 3 s after the pointer leaves (re-entering cancels the hide). Clicking it opens the New swim lane modal (3.7). Reachable by Tab (shown on focus). Opacity-only under Reduce Motion. Hidden while any lane filter is set, and inert (but keeps its space, so lanes don't jump) during a lane drag. (`.lane-add-zone` in `board/BoardLanes.vue` / `styles/board.css`)

#### Lane column

- **Header**: lane name, count of matching tickets, and two buttons:
  - **▶ Auto Run** (3.11). The tooltip names the terminal and agent. With no ticket to run it starts the lane's orchestrator alone: the tooltip reads "Auto Run — opens the orchestrator in <terminal>, running <agent>" / "Auto Run — starts the headless orchestrator, running <agent>" / "Auto Run — pick an orchestrator agent to start", and its accessible name "Start <lane> orchestrator".
  - **⚙** opens the Lane settings modal (3.9).
  - Narrow lanes: the buttons and badges keep their size and stay inside the lane. The name gives up space first: it stays on one line and truncates with an ellipsis, with the full name on hover only when truncated (`.lane-heading` in `styles/board.css`).
- **Release…** (3.13): a labelled button on its own row under the header of the lane with id `in-dev`. Desktop app only, and only when the project's `package.json` has a `release` script and a GitHub `build.publish` target. Reads "Releasing v0.13.0 · 3 of 6" during a run and "✕ Release stopped · 4 of 6" after a failure, until the app restarts (`src/components/board/LaneReleaseButton.vue`).
- Double-clicking the header or an empty part of the lane opens the New ticket modal for that lane.
- **Right-click menu** (`src/components/board/LaneContextMenu.vue`): right-click a lane's header, its buttons or any empty part of the lane (not a card), or press Shift+F10 / the ContextMenu key on a focused movable header, to open a menu at the pointer (or the header's corner). Works on every lane, No status included. The header reads the lane name; items: **New ticket** (New ticket modal for that lane) and **Swimlane settings** (Lane settings modal, 3.9). Same keyboard, close and viewport rules as the card menu; Escape returns focus to the header. Only one of the lane and card menus is open at a time, and neither opens while a modal is up (`useBoardContextMenus.ts`, `useFloatingMenu.ts`).
- **Reordering**: drag a lane by its header to a new position, or focus the header and press Alt+← / Alt+→ to move it one column. Escape cancels a drag. No status always stays first and never stacks, and lanes can't move while any lane filter is set.
- **Stacking**: drop a dragged header on the top or bottom third of another lane to stack it above / below that lane in the same column (horizontal drop line). Drop it on a column gap or a lane's middle third for its own column (vertical drop line), which also un-stacks a stacked lane. Alt+↑ / Alt+↓ move a lane up / down inside its stack; Alt+← / Alt+→ pull it out into its own column. Stacked lanes split the column height equally and each scrolls on its own. Stacking is layout only: Next Lane, lane pickers, + Ticket and the graph still follow flat lane order. Stored as `swim_lanes.stacks_below_previous` (`laneColumns` / `placeLaneInBoard` in `board.ts`); not kept by the Swimlane Store.
- **Resize handle** on the right edge: the col-resize cursor is its only hover cue (no tooltip); screen readers announce it as "Resize <lane name>". Width runs from 200 to 900 px (default 260). The width is saved once when you let go, as a per-user preference. A stacked column's width follows its top lane: resizing any lane in the stack sets it.
- **Hover grow**: the column under the pointer widens by the UI Settings "Swimlane hover grow %" of its saved width (default 5%), pushing its neighbours aside, and shrinks back when the pointer leaves. The width eases over 200ms (instant with reduced motion). Visual only: never saved and not capped at 900 px. During a resize or lane drag the column where the gesture began stays grown and other columns don't grow; a resize keeps the grown edge under the pointer and saves the un-grown width (`.lane-column:hover` in `styles/board.css`, `useLaneResize.ts`).
- You can drop a ticket on any lane to move it there, at the drop spot. A line between cards shows where it will land.
- **Lane order**: dragged tickets keep their slot (`lane_position`, valid only in `lane_position_lane_id`), across reload and restart. Every other move (modal lane picker, Next Lane, move rules, GitHub import, agents writing `lane_id`, new tickets) lands at the bottom; unplaced tickets sort by number, so upgraded boards look unchanged (`compareLaneOrder`, `placeTicketsInLane`, `clearStaleLanePositions` in `tickets.ts`; trigger `tickets_lane_position_on_move` in `schema.ts`). A reorder within a lane doesn't stamp `updatedAt`.
  - Filtered lane: the drop lands next to the visible neighbour; hidden tickets keep their order.
  - Keyboard: focus a card (Tab), Alt+ArrowUp/Down moves it one visible slot; Enter/Space opens it. Plain arrows move focus: Up/Down to the previous/next card in the lane (no wrap), Left/Right to the vertically nearest card in the closest lane that has cards; an arrow with nothing focused lands on the first card. A keyboard-focused card shows the hover look. Arrows are left alone while typing, in modals, the context menu, the Find bar, or on a lane heading.
- **Long lanes are virtualized**: a lane over 50 cards mounts only the cards within one screen of its viewport, with spacers for the rest (estimated height, replaced by measured heights). The header count still shows every matching ticket. A card mid-drag stays mounted. Find on page with a query mounts every card so native find sees them (`LaneCardList.vue`, `src/shared/cardWindow.ts`).
- Tickets are grouped by lane once per change (`groupTicketsByLane` in `tickets.ts`); cards, counts, badges and the graph all read that map. Ticket-only writes patch the one row in place, so unchanged cards don't re-render (`TicketCard.vue`).

#### Ticket card

- Draggable between lanes. Clicking a card opens the Ticket modal (3.8).
- **Hover grow**: the card's box (border + background, painted on `.ticket::before`) grows taller by the UI Settings "Ticket hover grow %" (default 5%, 0 = off; `::before` top/bottom each extend `grow × 0.5%`, 180ms, instant with reduced motion) and paints above its neighbours. The contents (title, checkbox, badges) keep their exact size and position. Visual only, no layout shift: `.lane-body` block padding is 1.2px per % (6px at 5%) so the first and last card aren't clipped. Carried cards (`.ticket-carried`) and every card during a ticket drag (`.board-ticket-dragging`) don't grow, so drop-indicator rects stay true (`styles/board.css`, `BoardLanes.vue`).
- **Select checkbox** (title "Select (run / move)"): checked cards feed Auto Run's ticket set and bulk drag. Selection is in memory only and clears when you switch project.
- **Bulk drag**: dragging a checked card moves every checked, visible ticket to the drop lane in one save, all with the same `updatedAt` (`carriedTicketIds` in `autoRun.ts`, `placeTicketsInLane` in `tickets.ts`, `dropTickets` in `stores/projects.ts`).
  - Dragging an unchecked card moves only that card.
  - Checked tickets hidden by search, the assignee filter, a hidden lane or the lane filter don't move. Carried tickets land together as a block at the drop spot, in their board order; only those that changed lane get a new `updatedAt`.
  - Moved tickets stay checked.
  - **Stack ghost** (2+ tickets carried): the drag image is the dragged card with up to 2 offset card edges behind it (3 layers max) and an accent count badge with the carried count. The other carried cards fade and shrink in place (`.ticket-carried`) until `dragend`. The count is every checked visible ticket, including ones already in the drop lane (`carriedTicketIds` in `autoRun.ts`, `startTicketDrag` in `board/useTicketDrag.ts`). Reduce Motion drops the fade/shrink transition; the ghost and dimming stay. An unchecked card, or the only checked one, uses the browser's default drag image.
- **Right-click menu** (`src/components/board/TicketContextMenu.vue`): right-click a card, or press Shift+F10 / the ContextMenu key on a focused card, to open a menu at the pointer (or the card's corner). The native menu never shows. It acts on the same set as bulk drag: a checked card → every checked visible ticket; an unchecked card → only itself. The header reads `#N Title` or `N tickets`.
  - **Move to lane ▸**: No status plus every lane of the active workflow in board order, including lanes hidden by filters. Clicking one moves the set to the bottom of that lane in one save; tickets already there are left alone. A lane holding every target is disabled and marked `(current)`. Moved tickets stay checked.
  - **Move to workflow ▸** (only with 2+ workflows): picking one opens the "Move #N / N tickets to <Workflow>?" dialog with a Lane select defaulting to its first lane (`WorkflowMoveDialog.vue`, shared with the Ticket modal's Workflow select). Tickets already in that workflow or with a running agent are skipped and summarized ("2 skipped: 1 already in this workflow, 1 agent running"); Move is disabled if none are left (`workflowMoveSplit` in `autoRun.ts`). A workflow is disabled in the submenu, with the reason in parentheses, when it has no lanes or every ticket would be skipped. Tickets moved to an inactive workflow leave the board and the selection.
  - **Open** (single ticket only) opens the Ticket modal.
  - Arrow keys move between items, Right/Enter opens a submenu, Left closes it. Escape closes the menu first, before anything else in the Escape chain. It also closes on outside click, mouse-wheel scroll outside the menu, window resize, drag start or after an action, and focus returns to the card. Scrolling caused by layout changes (a lane or card shrinking back from hover-grow and clamping its scroll position) does not close it. The menu stays inside the window; submenus flip left near the right edge.
- The title always shows (a locked, checked **Title** row in Display). These fields show only when switched on in Display:
  - **#number**
  - **Description** preview
  - **Assignee** name
  - **Labels** as chips
  - **☑ done/total** checklist progress
  - **⑂ branch**
  - **⌂ worktree** folder name (full path on hover)
  - **v1.4.0** semantic version
  - **PR #N ↗** link, with a dot for the PR's state (open, draft, merged, closed). Clicking it opens the PR without opening the ticket
  - **◷ 3d 4h** time in the current lane: wall clock since the ticket entered its lane, two largest units (`3d 4h`, `2h 15m`, `12m`, `<1m`). Refreshed once a minute from one shared clock (`laneClock.ts`), and after the outside-change poll for moves made elsewhere (`currentLaneElapsed`, `formatDuration` in `src/shared/laneTime.ts`)
- **Agent run badge**: running, ✓ succeeded, failed, ! blocked, or ⏸ interrupted, for the last run in the ticket's current lane. A finished result clears once you open the ticket; a running one stays (`agentRunBadge` in `tickets.ts`).
- **auto** badge after the title when the ticket's Full auto is on, then a green **ready → <Next lane>** badge when the ticket is ready to move but nothing moved it (`isReadyToMove` in `moveRules.ts`). Always shown, no Display toggle.
  - With move rules: shows while the rules are confirmed in this lane and every checklist item is done. An agent's `sqlite3` confirm shows after the poll refresh.
  - Without rules: shows when the ticket completed (3.8 Next Lane) in this lane with its own Full auto off, whatever the lane's Full auto says. Unticking an item clears it.
  - Never shown when the Next Lane doesn't resolve to another lane on the board, or after the ticket moves.

### 3.5 Display settings (⚙ Settings → Display)

- **Ticket Dashboard** (first): a checkbox per filter bar control (Ticket filter box, Swim lane filter, Assigned to me, No status toggle, GitHub Issues toggle). All on by default except Assigned to me; unchecking hides it from the filter bar (3.3). Saved per user in `BoardPreferences.hiddenFilterControls` (`BOARD_FILTER_CONTROLS` in `preferences.ts`). Boards saved before Assigned to me was hidden by default get it hidden once on load; `knownFilterControls` records which controls existed when saved, so re-checking it sticks (`FILTER_CONTROLS_HIDDEN_BY_DEFAULT`). The GitHub Issues row shows even before issues are imported.
  - **Swim lane chips**: below those, a checkbox per lane of the active workflow, in order, without No status and GitHub Issues. Checking one adds its chip to the filter bar (3.3); neither checking nor unchecking changes whether the column is shown. All off by default, including lanes added later. The group is absent when there are no such lanes. Saved per user and board in `BoardPreferences.laneFilterChipIds`, a list of shown ids. Ids of deleted lanes and of other workflows' lanes stay saved and are skipped, so switching workflow and back keeps the picks. Workflows that contain the same lane id, such as a clone and its original, share that lane's pick.
- **Ticket Card**: first row is **Title**, checked and disabled because the title always shows (a static row, not a `TICKET_CARD_FIELDS` entry, so nothing is saved for it). Below it, a checkbox per optional card field (Ticket number, Description, Assignee, Labels, Action Item progress, Branch, Worktree, GitHub PR, Semantic version, Time in lane). All are on by default.
- **Swim lane settings fields**: a checkbox per Lane settings modal field (flat list, in the modal's order: Agent, then Orchestrator, then Auto Run fields). Hides it in every lane's settings; saved per user in `BoardPreferences.hiddenLaneModalFields`. Display-only: the agent still gets the value.
- **Columns**: a checkbox per column (No status first, then every lane in board order, each with its ticket count) to show or hide it. New lanes start shown.
- No workflow controls: switching and the default live in Settings → Workflows (3.3). Ticket Dashboard, Swimlane (the columns list), Ticket Card and Swim lane Settings are each a collapsible section (summary row = title + ⓘ; clicking ⓘ doesn't toggle it), collapsed by default. Each section's open/closed state is saved separately in `localStorage` `display-settings-open:<dashboard|swimlane|ticketCard|laneSettings>` (`1`/`0`), per machine and not per board, so it survives closing the panel, switching boards and restarting the app.
- Toggles apply live; the section has no Done button.
- These settings are per user and per board. They're kept separate from the board, which is shared.

#### Settings panel (⚙ Settings) — `src/components/UiSettingsPanel.vue`, `src/uiDemo.ts`

- **⚙ Settings** opens a floating panel, centered every time. Left sidebar (icon + label, flat list rows like macOS System Settings: hover tints, selected one is an accent bar) picks 👁 Display (default, top) / 📊 Metrics / ▶ Auto-Run / 🧭 Lead Orchestrator / 🔀 Workflows under a Board Settings heading, then 🎨 UI Settings under a UI Settings heading; Metrics shows its table directly, no toggle button, and fits the pane with no sideways scroll (long project names ellipsize, full path on hover); the content pane on the right fills with the darker overlay color and scrolls. Resizable from every edge and corner (resize cursor on hover; min `min(480px, window width − 32px)` × 280, never past any window edge; shrinking the window clamps it and growing it back restores the size you set). The last size you set is saved to `localStorage` key `ui-settings-panel-size` and reused on reopen, clamped to the window; position is not remembered, so it reopens centered. No backdrop, so the board stays clickable while you tune. The panel stays on top of open modals (z-index 250, above modal backdrops at 200, below toasts at 300), so modal knobs can be tuned live while a modal is open. Open the panel first, then the modal you want to tune: the ⚙ Settings button sits under a full-screen modal's backdrop (graph view's side-panel ticket modal leaves it clickable).
- Also opens from the Dashboard's **⚙ Settings** (2.1). With no board, the Board Settings group is hidden and a board section selection shows UI Settings instead; the board's last selection is kept for the next board visit. Its UI Settings lists only the knobs that reach the Dashboard (Modal radius, Button radius, Modal opacity %); board-only knobs keep their saved values. Open state is shared, so a panel left open on a board stays open after ← Projects.
- Drag it by its title bar; it stays inside the window. ✕ or Escape closes it (Escape closes open modals/menus first). Position isn't remembered.
- **Generate report** under the Metrics table (desktop app only, hidden in web mode): an inline form picks PDF (default) or CSV and an optional start and end date (`<input type="date">`; empty = that side open, start after end blocks Generate), then a native save dialog (default `~/Downloads/<project>-report-<start|all>_<end|all>.<ext>`). Completed items = tickets in a "Counts as closed" lane, dated by PR merge time, else close time, bucketed by local day. CSV: `Day,Items,Summary`, one row per day with items, titles joined with `; `. PDF: title + range, a line chart of every day in range (0 on empty days) with two-week sprint bands counted from the repo's first commit (`Sprint N · start – end`, `SN` when narrow), items completed (blue), PRs opened (orange), PRs merged (red, dashed, square markers) and a legend; then a Summary table with a Total row and Details by day (ticket #, title, PR #). PR opened/merged counts are every repo PR from a paginated GitHub search, split by month past GitHub's 1000-result cap; with no GitHub repo or a failed fetch the chart shows the items line only plus "PR data unavailable: <reason>". The PDF is printed from a hidden, JavaScript-disabled window. Shows "Saved to <path>" or the error. Channel `metrics:report` (`src/shared/metricsReport.ts`, `electron/metrics.ts`).
- 🖥 **Machine** under an App Settings heading (`src/components/machines/MachineSettings.vue`, global, not per board, untouched by Reset): add, edit and remove saved machines (name, host, user, port, key file path — only the path is stored, the app never opens the key), and set an ssh config file path (empty = `~/.ssh/config`; its `Host` aliases replace the default list and every call on them adds `ssh -F <path>`). Saved machine rows have Edit / Remove; config aliases are a read-only list. One **Test connection** row below them: a select of every saved machine and alias (first pre-selected; disabled with "No machines yet." when empty) and one button that runs `ssh -o BatchMode=yes -o ConnectTimeout=10 … true` on the picked machine with a 20 s cap. Output goes to a small fixed-height dark monospace console that scrolls on overflow and is announced to screen readers: `Testing <name>…`, then `Success!` or `Err: <ssh's error>`; changing the selection clears it, and a result that lands after the selection changed is dropped; an unknown host key is not accepted, connect once in a terminal. Host, user, port and paths are validated in main (leading `-` rejected). Stored in `user_settings` (`machines`, `ssh_config_path`, `remote_repo_paths`, the last seeded once from the older per-lane `auto_run_remote_paths_json`). Channels `machines:list|save|remove|set-config|set-remote-path|test`.
- 🔑 **API Keys** under App Settings, after Machine (`src/components/ApiKeysSettings.vue`, desktop only, hidden in web mode): five rows in order — Anthropic (`ANTHROPIC_API_KEY`), Google (Gemini) (`GEMINI_API_KEY`), OpenAI (`OPENAI_API_KEY`), xAI (Grok) (`XAI_API_KEY`), Jev (TypeSafe) (`TYPESAFE_API_KEY`) — from `API_KEY_PROVIDERS` (`src/shared/apiKeys.ts`). Each row: a 16px monochrome `currentColor` brand icon before the label (`src/components/icons/ProviderIcon.vue`, `aria-hidden`; Anthropic and Gemini marks from Simple Icons CC0, letter glyphs O / X / J for OpenAI, xAI, Jev), a password input + Save + Clear and a status line: `Saved · ••••<last 4>`, `Using <ENV> from environment`, or `Not set`. Keys are used only to list models. Lookup: saved key, then env var, then none. Saved keys are encrypted with Electron `safeStorage` into `<userData>/api-keys.json` (base64 ciphertext, mode 600), never in SQLite. No secure storage → Save fails with "Secure storage is unavailable on this machine, so the key was not saved." The renderer never gets a key back: channels `api-keys:status|set|clear` return statuses only. Save/Clear re-run model detection. A **Refresh models** button + "Last checked <time>" sit below (`electron/apiKeys.ts`).
- UI Settings section: each row is a slider plus a number box bound to the same value; typed values clamp to the range, non-numbers revert.
  - Radius 0–24px: swimlanes, ticket cards, modals, buttons.
  - Opacity 0–100%: modals, swimlanes, ticket cards. Fades the background only, text stays solid.
  - Swimlane hover grow 0–25% (default 5, 0 = off): how much a hovered lane column widens.
  - Ticket hover grow 0–25% (default 5, 0 = off): how much a hovered ticket card grows taller.
  - Card text justify (left / center / right) and card content align (top / middle / bottom).
- Each knob writes one `--ui-*` CSS variable on `:root`; `src/styles/` falls back to the original values, so defaults look unchanged in every theme. Button and modal radius also reach the Dashboard, since those styles are shared.
- **Reset** restores the defaults of the knobs listed in that view (on the Dashboard, board-only knobs are untouched). Values and panel position are saved to `localStorage` key `project999-ui-demo` (this machine only, not the DB) and applied before the app first paints. An ⓘ next to the title says this: changes save automatically, this machine only.

### 3.5a Auto-Run defaults (⚙ Settings → Auto-Run) — `src/components/board/AutoRunDefaultsSettings.vue`

- Board-wide starting picks for the Auto Run dialog (3.11), saved per board in `BoardPreferences.autoRunDefaults` on every change. No DB column.
- Same two columns as the dialog. **Ticket agents**: Agent ("App default" + agents), Model ("CLI default" + the agent's models), Machine ("This Mac" + machines), Shell ("Open In terminal" + terminals + Headless). **Orchestrator**: Agent ("Same as ticket agent" + agents), Model, Machine; hidden when Shell is Headless.
- Changing the ticket agent clears its model, and the orchestrator model when the orchestrator follows the ticket agent. Changing the orchestrator agent clears its model.
- On read, an agent or machine that no longer exists counts as unset; the saved value is kept, so it comes back if the agent or machine returns.
- Precedence everywhere (dialog, lane tooltip, Lane settings, full auto handoffs): lane setting > board default > built-in. A board model applies only to the board's agent; a lane model only to the agent it was picked for (the lane's agent, else the built-in one). Picking a lane model while the lane follows the board agent pins that agent on the lane.
- Full auto handoffs use the board agent, model, orchestrator agent and model, and shell; a Headless board shell falls back to the Open In terminal there. Machines for handoffs still come from the lane or the ticket's last run.
- Picks changed in the dialog never write back here. A machine changed from the dialog's starting value is saved to the lane.

### 3.6 New ticket modal

- **Title** input. Enter saves.
- **Status** select: No status or any lane. It defaults to the lane you started from.
- **Next Lane** select: None, No status, or any lane. Prefilled from the Status lane's Next Lane (3.9) and follows Status changes until you pick a value. A pick that matches the lane default is saved as no override, so the ticket keeps inheriting; any other pick is saved as a single Next Lane rule with no text (`[{rule:'', laneId}]`, 3.8). No Full auto control: the new ticket starts with its Status lane's current Full auto value (3.9), off when that lane has none. The lane's value is copied once, when the ticket is saved; GitHub imports take the import lane's the same way, and clones keep the source ticket's.
- **Description** textarea, prefilled with a template:
  ```
  ## Context
  ## Acceptance criteria
  -
  ## Out of scope
  ```
  A template you didn't change is thrown away on save, so the ticket is saved with an empty description.
- **Attachments**: the same dropzone as the Ticket modal (3.8): click to pick, drop files, or Cmd+V. Files wait as previews (blob URLs; same image/video/document thumbs) and are saved to the new ticket's attachments folder after Save; × removes one before saving. Unsupported files are skipped with "Not a supported file: <name>". If a save fails, the new ticket opens so its error shows.
- **Cancel** or **Save**. Save is disabled while the title is blank.
- The ticket gets the next number on the board (highest + 1). Numbers stay fixed after that.

### 3.7 New swim lane modal

- **Name** input. Enter saves.
- **Cancel** or **Add lane**. Add lane is disabled while the name is blank.
- The new lane is added at the end.

### 3.8 Ticket modal (click a ticket)

In graph view this opens as a side panel instead of a centered modal.

**Header:** two groups that wrap rather than clip or overlap. Left, in order: Delete ticket, Expand / Collapse, Clone ticket, Ticket fields, `#N`, Full auto. Right, kept on the right edge when it wraps to its own row: ▶ Run, ↗ Go to tab. Tab order matches. The header stays pinned to the top of the modal while the rest of the ticket scrolls under it: transparent at rest, solid with a thin bottom line once scrolled. A Go to tab failure message shows inside it, so it is visible from anywhere in the ticket. One row at the normal 760px width; two or three in the graph side panel.

**Delete ticket** (trash icon, top left, first in the header, 8px apart from its neighbors' group): 40px outlined icon button in the destructive color, faint destructive wash on hover, browser focus ring like its neighbors. `title` / `aria-label` "Delete ticket"; opens the delete confirm.

**Timestamps:** `Created <date> · Updated <date time>`, small muted line, last in the modal below the footer, outside every section. No Updated part when the ticket has never been updated.

**Expand / Collapse** button (right of Delete ticket, left of Clone; in the New ticket modal top right): widens the modal to 85% of the window, click again for normal width. Shared by both ticket modals (not the Lane settings modal) and kept until the app restarts. Not shown in the graph side panel. (`src/components/ExpandToggle.vue`, state in `src/modalWidth.ts`)

**Clone ticket** button (copy icon, right of Expand / Collapse in board view, right of Delete ticket in the graph side panel): adds a new ticket in the same lane with the next number, titled `CLONE OF T#<N> <title>`, then closes this modal and opens the clone's. Copies description, labels, assignee, checklist (ticks kept), agent, model, Full auto, external links, GitHub issue link, Next Lane, Next Lane rules, move rules, version and images (as the clone's own file copies under its attachments folder, via `ticket-images:copy`, so deleting the original keeps them). Starts fresh on branch, worktree, Merge Request, last agent run, passed rules, Ready badge, the GitHub import key and time history (lane visits; the clone records its own from creation). The original is unchanged. A failed save keeps the original open with the board error; a failed image copy still opens the clone, showing the error there. (`cloneTicketOnBoard` in `src/shared/board.ts`, `store.cloneTicket`, `copyTicketImages` in `electron/ticketImages.ts`)

**Drag to resize:** the left or right edge of the New ticket, Open ticket (board view), and Lane settings modals (cursor turns to ↔) drags the width anywhere from the default (760px ticket, 560px lane) up to the window width minus the backdrop padding. These three modals close only when the press starts on the backdrop, so a drag released over it doesn't close them. On release the width is saved per machine (localStorage `project999-modal-widths`) and reapplied on every later open, surviving restarts; both ticket modals share one width, the Lane settings modal has its own. Clicking Expand / Collapse drops the dragged width and clears the saved one. (`vEdgeResize` in `src/modalWidth.ts`, limits in `.modal.resizable` in `src/styles/ticket-modal.css`)

**Previous / Next ticket** arrows (board view only, not the graph side panel): 64px chevron buttons on the backdrop either side of the modal, vertically centred, tracking its width (default, expanded, edge-dragged); the modal gives up their room on narrow windows so they never go off-screen or over content. Step to the ticket above / below in the same lane, in board order, swapping the modal content in place; edits save exactly as on close. No wrap-around: the arrow is gone at the first / last ticket, so a lone ticket shows none. Hidden until the pointer enters the zone beside the modal, lingering 3s after it leaves, like the trailing + add-lane button (same look, transition, reduced-motion fallback); always shown on keyboard focus. Gone while the fields popover, the workflow move dialog or the delete confirm is open. Clicking the zone (not its button) still closes the modal. `aria-label` / tooltip "Previous ticket" / "Next ticket". (`src/components/board/ModalStepZone.vue`, `neighbourIds.ts`, `useLingeringReveal` in `lingeringReveal.ts`, `openTicketNeighbours` in `src/views/BoardView.vue`)

**Ticket fields** closed-eye button (right of Clone ticket, same closed-eye icon as the fields button in the Lane settings modal (3.9); this modal only): a checkbox per field (Status, Assignee, Description, Labels, Version, Branch, Worktree, Merge Request, External Links, Attachments, Action Item List, Agent, Model, Full auto, Machine, Next Lane, Last agent run, Time in lanes). Unchecking hides that field in every ticket on this board; saved per board in `BoardPreferences.hiddenModalFields`, so other boards are unaffected. Time in lanes starts hidden: new boards get it in the default list, and existing boards get it hidden once on upgrade (`knownModalFields` records which fields a board's list already accounts for, so a later re-enable sticks). Display-only: hidden fields keep their values and still reach the agent prompt, and empty fields are never sent either way. Opens down and to the right of its button, fixed to the window with CSS anchor positioning so the modal's scroll never clips it, scrolling itself when the window is short. Outside click or Escape closes the popover (Escape doesn't close the modal). `src/components/board/TicketModal.vue`, `TICKET_MODAL_FIELDS` in `src/shared/preferences.ts`.

**Sections**: below the header and title, fields sit in collapsable `<details>` sections, same look and behavior as the Lane settings modal (3.9, shared `.modal-section` styles): **Details** (Status, Assignee, Description, Labels, Version), **Git** (Branch, Worktree, Merge Request), **Links & Attachments** (View on GitHub, External Links, Attachments), **Action Item List** (header shows done/total even when collapsed; shown only once the ticket has an item), **Time in lanes**, **Agent completion**. Click a header or press Enter/Space on it to toggle; the chevron rotates when open. All open by default; open/closed is shared by every ticket until app restart (`ticketModalSectionsOpen` in `src/modalWidth.ts`). A section disappears when every field in it is hidden via Ticket fields; Links & Attachments stays while the ticket has a GitHub link or an attachment error. Header, title and Cancel always show. Cmd+V paste works with the section collapsed. Same sections in the graph side panel.

**Fields** (each saves when changed or when it loses focus; every edit updates `updatedAt`):

| Field | Notes |
|-------|-------|
| Title | Text input |
| Status | No status or any lane. Changing it moves the ticket |
| Workflow | The board's workflows. Shows the active workflow when it holds the ticket's lane, else the first that does, else None. Workflows already holding the lane are disabled ("Already in this workflow"), so are those with no lanes ("Has no lanes"). Picking another asks "Move #N to <workflow>?" with a **Lane** select of its lanes (first by default); Move sets the ticket's lane through the normal move path and closes the modal when the ticket leaves the active board; Cancel changes nothing. Disabled while an agent runs on the ticket |
| Assignee | Unassigned or any user (currently only "Local") |
| Description | Textarea |
| Labels | Comma-separated. Spaces and duplicates are cleaned up. "Searchable from the filter box." |
| Branch | e.g. `feat/board-ticket-fields`. Cleared when left empty |
| Worktree | Absolute path to a worktree. Cleared when left empty |
| Version | Semantic version, `MAJOR.MINOR.PATCH` with optional `-prerelease` / `+build`. A leading `v` is dropped. Anything else shows "Use MAJOR.MINOR.PATCH, like 1.4.0" and isn't saved. Cleared when left empty |
| GitHub PR | URL input. An **Open pull request ↗** link appears only for absolute http(s) URLs |

**Merge Request**

- A state pill (open, draft, merged, closed, or none), "Merged <date time>" for merged PRs, a link to the PR, and a **Refresh from GitHub** ↻ icon button (glyph centred: no bottom-padding nudge).
- State comes from GitHub: a PR with `merged_at` is merged, otherwise closed or open, and draft only while open. Opening a board refreshes tickets that have a branch or PR URL and whose PR isn't settled yet.

**External Links**

- Any number of extra links per ticket (design docs, Figma, Slack threads, related issues). Stored as `external_links_json` on the ticket row.
- Type a URL and press **Add** or Enter. The link joins the list above, and the input clears and keeps focus for the next one.
- Only http(s) URLs are added. Anything else keeps its text and shows "Use an http(s) URL". Duplicates are skipped.
- Each link opens in the default browser. **×** removes it. No titles, editing in place, or reordering.
- Passed to agents as a `Links:` block in the ticket prompt, only when the ticket has links. Not shown on board cards.

**Attachments**

- Accepted: images (png jpg jpeg gif webp), video (mp4), documents (pdf md txt json csv log). One allowlist, matched by extension: `src/shared/attachments.ts` drives the native picker filter, `accept=`, the paste/drop filter and the thumbnail kind. Anything else shows "Not a supported file: <name>".
- Attach via the full-width **Drag or paste files here +** dropzone (click opens the native picker, multi-select; thumbnails list below it), Cmd+V anywhere in the ticket panel (text pastes still go to the field), or drop files onto the section. Caps: 20 MB per image, 100 MB per video or document.
- Each file is copied to `<userData>/attachments/<ticketId>/<uuid>/<original name>` (name sanitized; nameless pasted images become `pasted.<ext>`), so moving or deleting the original doesn't break the ticket. Paths are stored as `images_json` on the ticket row (the column name predates video and document support). Older flat `<ticketId>/<uuid>.<ext>` paths keep working.
- Thumbs by kind (`AttachmentThumb.vue`): image → thumbnail; mp4 → muted first-frame `<video>`; document → tile with extension badge + filename. All load through the `ticket-image:` scheme (CSP `img-src` + `media-src`), which only serves files inside the attachments folder. Clicking one opens it in the OS default app; **×** removes it and deletes its folder.
- Passed to agents as an `Attachments (open each path to view it):` block of absolute paths, only when the ticket has attachments. Deleting the ticket deletes its attachments folder.

**Action Item List** (`tickets.checklist_json`)

- Hidden while the ticket has no items; agents add items by writing `checklist_json`.
- The heading shows done/total.
- Each item has a checkbox to mark it done (done items are struck through) and × to remove it.
- To add an item, type it in the full-width "Add an item, then press Enter" input.

**Time in lanes**

- Two-column table, Lane | Time: one row per lane the ticket has been in, in the order it first entered each. Returning to a lane adds to that lane's row (`laneTimeTotals` in `src/shared/laneTime.ts`).
- The current lane is bold, marked "(current)", and keeps counting on the shared once-a-minute clock.
- Lane names are current names; a deleted lane shows "Deleted lane", the No status column shows "No status".
- Tickets that existed before tracking shipped start at the upgrade time; that row says "since tracking started".
- Display-only: nothing reaches the agent prompt.

**Agent completion**

One section, two captioned groups laid out in wrapping rows that span the modal (`.field-row`): **Who runs it** (Agent | Model | Machine — "Lane default: <machine>", Local, then each machine; a remote pick shows the remote repo path input and ▶ Run / ⏯ Resume run there), **When it's done** (Next Lane rules, then the Full auto hint), then the last run. The run buttons are not in this section (see below). A caption hides when every control in its group is hidden. Row checkboxes are as tall as the dropdowns beside them, so both sit on one centre line (`.ticket-modal .field-row > .checkbox-label` in `src/styles/ticket-modal.css`).

- **Agent** select: Claude Code (the default), Codex, Hermes, opencode, and any custom agents saved in state. The pick is saved with the ticket.
- **Model** select (`src/components/ModelField.vue`): "CLI default", then every model the agent lists (`Agent.models`, built-ins first, then any detected ones — see 4.3), then **Custom…** to type any other id. A saved id that isn't in the list still shows as an option. Switching agent clears it. Agents that take no model (a custom agent without `modelArgs`) show a disabled "No models configured". Empty adds no flag. ▶ Run opens Auto Run with this agent and model preselected.
- **Full auto** toggle button in the header (last in the left group, after `#N`): in every lane, the ticket moves to its Next Lane when it completes, and the next lane's agent starts on it. The saved ticket value alone decides: the button, **auto** badge, hint, agent prompt, orchestrator prompt and handoffs all read it. A new ticket starts with its creation lane's value (3.9); after that only this button changes it, never a move or a lane's toggle. A completion moves the ticket only from the lane it completed in: a ticket that has already left that lane (for example, its agent moved it) is not moved again. Label states the state: `Full auto: Off` (muted text and border, normal weight) / `Full auto: On` (theme accent fill, bold, soft accent ring), no dot. `aria-pressed` carries the state. Native tooltip leads with "Full auto is ON — click to turn off." / "Full auto is OFF — click to turn on.", then the explanation; the explanation alone is its `aria-describedby` description. Shared `FullAutoToggle.vue`, same in 3.9. Hidden when Full auto is unchecked in Ticket fields.
- **ⓘ tips** (`InfoTip.vue`) show a tooltip on hover or keyboard focus. Esc always hides a showing tip; when the ⓘ itself has focus that Esc is claimed (second Esc closes the modal), otherwise it passes on to the Find bar, custom Model entry, fields menus, lane drag, or modal close. Label text sits in a `<span id>` and the control uses `aria-labelledby`, so "More info" stays out of its accessible name — same for every ⓘ below. The tip bubble is a manual popover in the top layer, anchored to its ⓘ with CSS anchor positioning, so a modal's overflow never clips it; near the right or bottom edge it flips to stay on screen.
- **Next Lane rules** (hidden with the Next Lane field): the only per-ticket routing control. A two-column table, **Rules** | **Next Lane**, routing the ticket to one of several lanes. Shared with lane settings (`NextLaneRulesTable.vue`); the ⓘ tip explains the order.
  - Each row: a vertically resizable rule textarea (saved on change), a lane select (None, No status, any lane but the ticket's own) and × to delete it. **+ Add rule** appends an empty row.
  - Always shows one empty placeholder row when there are no rules; a row with neither text nor lane is never saved.
  - Validation, inline under the row, invalid rows not saved: text without a lane → "Pick a Next Lane"; with 2+ rules every rule needs text ("Add a rule, or remove this row") and no two rules may share a Next Lane ("Another rule already goes to <lane>").
  - One rule with no text = the ticket's unconditional Next Lane ("always go there"). It overrides the lane's Next Lane (3.9) and is spent once the ticket moves, so the ticket then inherits its new lane's Next Lane.
  - Saved as `tickets.next_lane_rules_json`, `[{rule, laneId}]`. Unsaved or invalid rows survive board refreshes while the same ticket stays open. A row with no rule text, the ticket's own lane or a lane not on the board is left out of the prompt.
  - The app never matches conditional rules. The lane agent reads them (4.4), picks the first match and writes that lane to the ticket's `move_to_lane_id`; the normal completion move then takes it there and clears it. Editing the rules in the modal also clears it. Remote headless runs report their pick (`NEXT LANE: <id>`) and the app writes it; remote terminal runs print it only (3.11).
  - Precedence: an agent-written pick (`move_to_lane_id`), then the ticket's unconditional rule, then the lane's Next Lane. A pick naming the ticket's own lane is ignored.
  - Deleting a lane drops every row pointing at it.
  - Upgrade (schema v11): a ticket with an old `move_to_lane_id` and no rules gets `[{"rule":"","laneId":<id>}]` and `move_to_lane_id` is cleared. Tickets with rules keep theirs; no columns are dropped (`move_rules` stays, unused).
- **Full auto hint** under the rules (`.next-lane-hint`), shown when a Next Lane resolves (ticket pick or the lane's), names the resolved lane. Ticket's Full auto on: "Full auto is on: moves to <lane> when the checklist completes." Off: "Full auto is off: when the checklist completes, the ticket stays here and shows ready → <lane>." Completes = its Action Item List goes from not-all-done to all-done (an empty list never completes it), or a run succeeds. No checkbox: the old `move_on_complete` column stays in the schema, never read or written.
- **Run controls**: ▶ Run and ↗ Go to tab sit at the header's right (Delete ticket at its top left), so they are reachable without scrolling and with Agent completion collapsed. The footer holds Cancel · Done · ⏯ Resume, with ■ Kill agent and its status on the left while a run is live. The modal shows no command preview (the command is built from the lane's prompt and the ticket, see 4.4).
- **Cancel** reverts every field edited since the modal opened, then closes. **Done** (secondary, always enabled, also in the graph side panel) closes and keeps every edit, same as a backdrop click or Escape; a focused text field saves on blur before the close.
- **▶ Run** / **Running…** closes the ticket modal and opens the Auto Run dialog (3.11) for this ticket only, in its lane, with the ticket's own Agent and Model preselected (else the lane / board picks). Confirm starts the run; Cancel returns to the board.
  - Disabled while another agent (terminal tab, Auto Run, Full auto) is running on the ticket in its current lane, or a remote machine blocker applies, with a tooltip saying so.
  - A Headless Auto Run runs the agent in the background in the project folder; output lands in Last agent run.
    - Claude Code and Codex runs can write files but can't run shell commands.
    - Other agents follow their own CLI's permission config. opencode allows everything, shell included, unless `opencode.json` says otherwise.
    - A run can last up to 30 minutes and capture up to 10 MB of output.
    - It keeps showing as running if you leave the board and come back.
    - Each run starts a fresh Claude Code session under an id the app picks, saved on the ticket before the agent starts.
    - A network drop, timeout, overload, rate limit or 5xx retries up to 2× (after 30 s, then 2 min), resuming the same session. A notice says "retrying in…". A missing CLI or the 30-minute timeout never retries.
    - Every headless prompt asks the agent to end with `RUN STATUS: done` or `RUN STATUS: blocked — <reason>`. Exit 0 with the blocked line last → recorded `blocked`: no retry, no Next Lane move, amber ! badge on the card (clears once seen) and **Blocked** in the modal's last run (`RUN_STATUS_INSTRUCTION` in `electron/agentRun.ts`).
- **⏯ Resume** (footer, after Done, Claude Code only): shown when the last run in this lane was interrupted, failed, or blocked. Opens a terminal tab in the directory the session started in, running `claude --resume <id>` with a "you were interrupted, check git status and continue" prompt. ▶ Run still starts over clean.
- **■ Kill agent** (red secondary, footer left, before Cancel): shown while the ticket's run is marked running with a session id, next to a status line "Agent running · terminal|headless". Also on the card's right-click menu as **Kill agent** (single ticket only). Both open a confirm ("Kill the agent on #N?" — only this ticket's session stops; orchestrators and other tickets keep running). Kill finds every process whose argv has `--session-id <id>` or `--resume <id>` as whole tokens (`ps -axo pid=,args= -ww`, locally or over ssh for a run with a `host`), sends SIGTERM, waits 3 s, SIGKILLs survivors and checks again. An in-flight headless run's own child is also killed and marked so it is never retried, and a pending retry wait ends at once. While it works the button reads "Killing…" and the status "Stopping agent…". Killed or nothing found → run saved `interrupted` (only if it is still the same running run), notice "Agent on #N killed.", the terminal tab closes itself, ⏯ Resume shows. Kill failed (process survives, ssh unreachable, project outside scan dirs) → run stays running, error "Couldn't kill the agent on #N: <reason>. The run is still marked running." No lane move, checklist change or orchestrator notice. Channel `agent:kill-ticket-run`, session id must be a UUID (`electron/agentSessionKill.ts`, `killHeadlessRun` in `electron/agentRun.ts`, `killTicketAgentRun` in `src/stores/agentRuns.ts`).
- **↗ Go to tab** (secondary, desktop app only): shown when the ticket's last run was a local terminal-tab run (not headless, no remote machine) with a saved tab title and a known terminal, whether it is still running or ended (a finished agent's tab stays open until its orchestrator closes it). Click brings that exact tab to the front: the tab whose saved title matches the run's (case-sensitive, first match). Ghostty matches the tab's `name override` (the title the app pinned, which the agent can't change), then focuses that tab's own terminal (`focus`, through an id reference so a window reorder can't repoint it), which selects the tab and raises its window, then activates Ghostty — a background tab ends up the selected, key tab, not just its window raised; iTerm2 matches the session name, selects the tab and session, un-minimizes and raises the window; Terminal matches the custom title, selects the tab, un-minimizes and raises the window. Warp has no tab scripting, so it only brings Warp forward (the tooltip says so). The title goes to `osascript` as an argument, never into the script text, and an app that isn't running is never launched (Warp included). No matching tab → inline "That tab is no longer open." directly under the header (iTerm2: "Couldn't find that tab. It may be closed, or the agent renamed it.", since agents can retitle iTerm2 sessions); no dialog, no new tab. Channel `terminal:focus-tab`, terminal id allow-listed against `TERMINAL_TARGETS` (`canGoToAgentTab` in `src/shared/agents.ts`, `focusTabOsascriptArgs` in `electron/terminalLaunch.ts`).
- **Interrupted** badge (amber ⏸) on the card: a run still marked running whose app process died (headless, after an app restart) or whose terminal tab is gone (checked at launch and every 60 s; Terminal, iTerm2 and Ghostty by tab title, Warp by age only, after 45 min). An Auto Run tab on this Mac also leaves an exit marker file when its agent ends, which counts as gone in every terminal; a Hermes run whose tab is gone is interrupted 60 s after launch instead of waiting 45 min, since Hermes answers its one query and exits. Auto Run and full-auto tabs are tracked the same way. An interrupted full-auto ticket doesn't hand off; a notice says "Full auto paused on #N: agent interrupted". A run whose ticket has already left the run's lane (the agent handed it on) is never interrupted: once its tab is gone it is closed out as succeeded, so it stops counting as a running agent.

**Last agent run** (shown once the ticket has one, under the Run buttons)

- Shows the lane it ran in, a timestamp, and the full output, including stderr and the reason when the run failed. Blank output shows a muted "No output" line.
- Only the latest run is kept.

**View on GitHub (#N)**: shown only on tickets imported from GitHub, at the top of External Links (directly above Agent completion when External Links is hidden). Opens the issue in the browser.

**Actions**

- **Trash icon** (left) asks "Are you sure you want to delete ticket #N?". Delete removes it, and Cancel, Escape or a backdrop click keep it.
- **Cancel** undoes the edits made since the modal opened, then closes it.
- Closing with ✕, a backdrop click or Escape keeps edits; there is no Done button, since every field saves on change.

### 3.9 Lane settings modal (⚙ on a lane)

- **Header** holds every action and stays pinned to the modal's top edge while the settings scroll under it; there is no footer. Order: "Swim lane" · Full auto · closed-eye · Expand · Delete lane · Publish · Get update · Done. The last four are one group: at the default width it sits right-aligned on a second row, on a wide modal everything fits on one row, and on a narrow one the group wraps too. The header is opaque even when the modal is translucent, with an always-on bottom border. Tabbing back up never leaves a field hidden behind it.
  - A status line under the buttons, only when there is something to say: on No status "This column always exists — it holds tickets with no status."; after a store action its result or error.
- **Expand / Collapse** button (right of the closed-eye button): widens the modal to 85% of the window, same button as the ticket modal (3.8). Its own state, separate from the ticket modals, kept until the app restarts (`laneModalExpanded`).
- **Full auto** toggle button (left of the closed-eye button): the starting Full auto value for tickets created in this lane from then on. Tickets already on the board keep their own (3.8). Same On/Off label, styling and state-first tooltip as the ticket modal's toggle (3.8). The explanation covers new tickets, existing tickets keeping their own setting, and Next Lane rules with their Otherwise lane; it alone is the `aria-describedby` description. Hideable as **Full auto** in field visibility.
- **Closed-eye button** (left of Expand): checkboxes for this lane's settings fields, this lane only (`hiddenLaneModalFieldsByLane`). The Display modal list is the default; a field hidden there shows disabled with "Hidden for the whole board". Display-only. Lane name always shows. The menu opens over the settings, isn't cut off by the modal, and scrolls when the window is too short.
- **Previous / Next lane** arrows either side of the modal: same buttons and behaviour as the ticket modal's (3.8), stepping through the board's visible lanes in order (`openLaneNeighbours`). Gone while the fields popover or the lane delete confirm is open.
- **Lane name** input, for renaming.
- Fields below the name sit in 3 collapsable sections, **Agent**, **Orchestrator**, **Auto Run** (native `<details>`: click the header, or Enter/Space with it focused; chevron rotates when open). All open by default. Open/closed is shared by every lane and kept until the app restarts (`laneModalSectionsOpen` in `src/modalWidth.ts`). A section with every field hidden (closed-eye or Display) isn't shown. Collapsing keeps values: a focused prompt blurs and stores on the header click. A collapsed Orchestrator header still shows the missing-token warning.
- **Text / Rules toggle**: two buttons right of the Agent prompt and Orchestrator prompt labels. **Text** (default) is the textarea; **Rules** is the Graph sidebar's rules editor (3.12, shared `PromptRulesEditor.vue`): edit, + Add rule, × delete, ☰ drag or ArrowUp/ArrowDown reorder, "No rules yet". Both edit the same stored prompt; typed-but-unsaved textarea text is saved before switching. Rules saves go through the same path as the textarea, so an orchestrator prompt equal to the app default still clears the lane's own prompt. Missing-token hint and Save as app default / Restore app default buttons work in both views. With the prompt holding headings, blank lines or prose, a hint warns "Editing here rewrites the prompt as a bullet list" (`rulesEditRewritesPrompt` in `moveRules.ts`). Choice is per section, shared by every lane, kept until the app restarts (`lanePromptView` in `src/modalWidth.ts`). A field hidden by the closed-eye or Display settings shows no toggle.
- **Agent** section:
  - **Agent prompt** textarea: standing instructions for every ticket in this lane. An ⓘ icon beside it shows a tooltip on hover or keyboard focus.
    - Tokens: `{{next_lane}}` (Next Lane name) and `{{next_lane_id}}` (its id) are filled in the box text and the Agent markdown file at launch, case-insensitive (`{{Next_Lane}}` works). Value = the ticket's own Next Lane override if set (and not its current lane), else the lane's Next Lane (`effectiveNextLaneId`); unset → `none`, No status → `No status` / `unassigned`. Ticket title and description are left as typed, as is any other `{{…}}`. The ⓘ tip ends with a "Variables:" list of both (`agentPromptTokenHelp()`).
  - The prompt is stored on the lane in the DB (`swim_lanes.agent_prompt`) when the box loses focus, the lane switches, the board's workflow switches or the modal closes. Typed text always goes to the workflow it was typed in, even when another window or an agent has since switched the board; the other workflow's lane with the same id is never touched, and the box then shows that workflow's own text. Same for the Rules view, the orchestrator prompt and both markdown file paths. If the board was switched elsewhere, saving also brings this window up to date with the workflow now active. If that workflow or lane is gone, the error banner says so and nothing is saved elsewhere (`updateWorkflowLane` in `stateRepository.ts`). The box is bound to the typed draft, so an outside DB refresh never puts old text back mid-typing. Nothing is written to any file.
  - **Agent markdown file** (`swim_lanes.agent_file_path`): additional context only, never written by the app except for creating it empty. An ⓘ icon right of the label says: "Additional context, added after the prompt at launch. It does not replace the prompt. .md or .txt."
    - Empty file created automatically: when a lane is created, or its settings modal opens, an empty field gets `<project>/SwimlaneAgentPrompt/<LANE>/AgentPrompt.md`. The file is created empty if missing (an existing file is never overwritten) and its absolute path is stored and shown in the field (`lane:ensure-markdown-files`). The lane name is sanitized: spaces and `/ \` become `-`, `: * ? " < > |` and leading dots are dropped, and an empty result falls back to `lane`.
    - The stored path is used as typed, even after a lane rename, so text in the old folder is never left behind. Keep it or type another; a relative path resolves against the project. `.md` and `.txt` are accepted; any other extension shows a red hint and is skipped at launch.
    - At launch main reads it (inside a scan directory, symlinks resolved, `lane:read-markdown-context`). With text, it is added right after the box text as `Additional context (from <path>):` + the file text. Box empty + file text: the agent gets only the file block as its lane instructions. Missing, blank, unreadable or refused: skipped, the run still starts. Read at every ticket agent launch: Auto Run, Full auto handoff, ▶ Run in the ticket modal.
    - Old copies: a file whose text equals the box text (trimmed) was autosaved by an older build, so it is not added a second time.
    - Lane agent work = box text or file text, not a bare path: Full auto only hands off to a lane with one of them, and the orchestrator's lane list says `agent work: yes` from the same check.
  - **Output**: free text naming where the work goes. An existing directory is used as-is, without asking.
  - Placeholders are lane-neutral (`docs/agent-prompt.md`, "a new folder inside the project directory"): the modal is shared by every lane, so example text never names one lane's artifact.
- **Orchestrator** section:
  - **Orchestrator prompt** textarea (monospace): the full prompt this lane's Auto Run orchestrator gets, fully editable. At launch (terminal and headless) it is always prefixed with `Project: <project name>` and `Project id: <project path>` lines, so an orchestrator whose saved prompt has no `{{project_name}}`/`{{project_path}}` still knows its board. Has the same ⓘ tooltip icon. Its tip ends with a "Variables:" list, one token per line with its meaning, built from `ORCHESTRATOR_PROMPT_TOKENS` by `orchestratorPromptTokenHelp()`; `{{tickets}}` and `{{ticket_numbers}}` are marked required. Tip text keeps `\n` line breaks (`white-space: pre-line`). No token caption under the box; the tip is the one place tokens are listed. The "Missing {{…}}" error still shows below it.
    - The box text is the whole prompt the orchestrator gets (plus the Agent Orchestrator markdown file below, appended when it has text). The app default, with its "Never write to the database" rule, applies while the lane has no prompt of its own.
    - Lane prompt text in the DB (`swim_lanes.*_prompt`) belongs to the user. Agents change only the lines a ticket names, never restore text from a repo file, older copy, git history or PRD, and when the DB and a `SwimlaneAgentPrompt/` file differ the DB wins: the file is updated to match (keeping the `<db>` placeholder the prompt lint requires), never the other way.
    - Shows the prompt the launch runs: the lane's own prompt (`swim_lanes.current_agent_orchestrator_prompt`) if set, else the **app default**: one prompt for every lane in every project, stored once in `user_settings` key `default_agent_orchestrator_prompt` (`state.defaultAgentOrchestratorPrompt`). Blank counts as unset. Preview and launch both use `laneOrchestratorPrompt()`, so they can't drift. Launch-time tokens: `{{tickets}}` (each line carries the ticket id), `{{ticket_numbers}}`, `{{ticket_ids}}` (quoted, for SQL `IN (…)`), `{{project_name}}`, `{{lanes}}`, `{{terminal}}`, `{{lane_name}}`, `{{lane_id}}`, `{{poll_step}}`, `{{database_path}}`, `{{machine}}`, `{{project_path}}`, `{{ticket_state}}` (the read-only ticket query, or where the ticket DB is reachable from), `{{lane_instructions}}` (old per-lane extras, empty when none), `{{next_lane}}`, `{{next_lane_id}}` (the lane's own Next Lane, `none` if unset). At launch each token is filled in once, case-insensitive (also in the Agent Orchestrator markdown file; the missing-token check is case-insensitive too), unknown `{{…}}` is left as typed. Blank lines a token leaves when it fills to empty collapse to one.
    - A status line above the box says **Uses the app default** or **This lane's own prompt**.
    - Leaving the textarea with changed text saves it as the lane's own prompt. Text equal to the app default (trimmed), or a cleared box, clears the lane's own prompt, so the lane follows the app default.
    - Old per-lane extras (`orchestrator_prompt`) show through `{{lane_instructions}}` and are written into the lane's own prompt on its first edit.
    - **Save as app default** button (tooltip "Every lane without its own prompt uses this, in every project"), only while the box text (not blank) differs from the app default: writes the one `user_settings` row and clears this lane's own prompt.
    - **Restore app default** button, only while the lane has its own prompt: clears it, so the lane uses the app default. No confirm, the edited text is gone. The buttons are bordered like the title strip buttons (`.lane-prompt-actions` in `src/styles/ticket-modal.css`, buttons in `src/components/board/LaneSettingsModal.vue`).
    - The built-in template exists only as frozen text in `src/shared/orchestratorDefaultPrompts.ts` (`ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS`, oldest first). It seeds the app default on first start and is never read at launch. A template change appends a new version: on every start an app default that still equals an older version exactly is upgraded to the latest; an edited one is left alone. A test pins each version's hash.
    - Missing `{{tickets}}` or `{{ticket_numbers}}`: red hint, launch still runs.
    - The app default is in rule format: each rule starts with `- ` at column 0, Loop steps are `N.` rules, token values and sub-lines sit as indented continuation lines, no blank lines. So switching it to the Rules view shows no rewrite hint and saving from Rules leaves it byte-identical. Old per-lane extras fill in as a `- Lane instructions:` rule. At launch a multi-line token value placed after a rule marker or indent (`- {{ticket_state}}`, `  {{tickets}}`) gets its later lines indented to match (`fillTokens` in `src/shared/agents.ts`). The repo's `SwimlaneAgentPrompt/*/*.md` prompts use the same format; a test fails any non-empty one that the Rules view would rewrite.
    - The app default carries everything lane-, board- and machine-specific as tokens: `{{lane_name}}` and `{{project_path}}` in the title line, `{{lane_id}}` in "still in the … lane" / "left the … lane", `{{ticket_state}}`, `{{poll_step}}` as Loop step 1 (the every-N-minutes step, or the ∞ wait-for-messages step) and `{{lane_instructions}}` last. A lane's own prompt holding them follows lane renames and the poll stepper. They aren't required, so leaving them out shows no red hint. Remote placements append the machine facts after a prompt without `{{machine}}`, the app default included.
    - Migration: opening a database from before the current and default prompt columns existed copies each lane's non-blank `orchestrator_prompt_override` into `current_agent_orchestrator_prompt` once (schema version 7), inactive workflow snapshots included. The old column stays in the schema, unread and unwritten.
    - Migration (schema version 9): seeds the app default row, then drops `swim_lanes.default_agent_orchestrator_prompt`. A lane whose saved default was custom and whose own prompt was blank gets the saved default as its own prompt; a saved default equal to the old per-lane template is dropped (the lane follows the app default); a lane with both keeps its own prompt. Stored lane JSON (workflow snapshots, lane store entries and versions) is not rewritten: the same rule applies when it is read. Store sync fingerprints treat the dropped key as blank, so linked lanes stay synced.
  - **Agent Orchestrator markdown file** (`swim_lanes.orchestrator_file_path`): additional prompt context. Nothing is written to it except creating it empty: like the Agent file, an empty field gets `<project>/SwimlaneAgentPrompt/<LANE>/AgentOrchestratorPrompt.md`, created empty if missing (never overwritten), path shown and changeable. `.md` and `.txt` accepted, inside a scan directory. At launch main reads it and, when it has text, appends it after the prompt under `Additional context (from <path>):`. It never replaces the box text. Missing, blank, unreadable or refused files are skipped and the launch runs without them (`lane:read-markdown-context`). A file holding `{{ticket_numbers}}` is an old app-written copy and is skipped. Ticket agents never see it. An ⓘ icon right of the label has the same wording as the Agent file's; the Orchestrator prompt ⓘ tip says so too.
  - **Poll (minutes)**, **Agent** and **Model** share one row under the markdown file field, in that order. They wrap when the modal is narrow; a hidden one leaves the others on the row. Display Settings and the lane eye menu still name them "Orchestrator poll/agent/model".
  - **Poll (minutes)** stepper pill (`−` · minutes · `+`). Center is typeable (whole minutes ≥ 1). `−` from 1 shows `∞` = never polls; `+` from `∞` turns polling back on at 1 (not the old interval). Defaults: 2 minutes, on.
    - Hovering the stepper shows "The Orchestrator agent will poll running agents every N minute(s)." or, at ∞, "The Orchestrator agent never polls: it waits for messages from the ticket agents."
    - The orchestrator's Loop runs `every <N> minutes (sleep <N*60>)`; at `∞` it gathers state once, then waits for ticket-agent messages.
    - Whole minutes, 1 or more. Anything else isn't saved and the field shows the stored value again.
    - `∞`: Auto Run still opens the orchestrator tab; it never polls, sleeps or schedules wake-ups. `−` is disabled. A saved current or default prompt follows it through `{{poll_step}}`; one with a hardcoded sleep loop instead still loops.
    - Saved per lane (`swim_lanes.orchestrator_poll_minutes`, `orchestrator_poll_active`).
  - **Agent** select: "Same as ticket agent" (the default) or any agent. **Model** select lists the effective orchestrator agent's models: empty means the ticket model when the agent is "Same as", otherwise the CLI default.
- **Auto Run** section (also holds the two Auto Run hints):
  - **Agent** select, plus **Model** select (same picker as the ticket's). Full auto handoffs into the lane use both.
- **Machine** select (Ticket's last machine, Local, then each machine) under Model, with the remote repo path input when remote: where Auto Run and Full auto handoffs run this lane's tickets unless a ticket picks its own. Ticket's last machine (the default) runs Auto Run locally, and a Full auto handoff keeps each ticket on the machine its last run used, so work started on a remote machine continues in its remote worktree; a last machine that's gone or unreachable falls back to Local. Local always runs locally. A lane's machines belong to the board, not the workflow: swapping workflows keeps them and they never mark a workflow unsaved. Hideable as **Machine** in field visibility.
  - **Terminal** select: Warp, Terminal, Ghostty or iTerm2. With no saved choice, it uses the Open In app if that's a terminal, otherwise Warp.
  - Note: Terminal needs Accessibility permission to open tabs.
  - **Next Lane rules** table, the lane's only routing control (same table as the ticket modal's, 3.8; also on No status): rows of free-text rule → lane, checked after the ticket's own rules. Same placeholder row and validation, except every lane rule needs text (the Otherwise row is the unconditional route), so the ⓘ tip leaves out "one rule with no text" and ends "No match → the Otherwise lane."
    - Fixed last row **Otherwise → [lane]** (lane tables only): static "Otherwise" text, a lane select (None, No status, or any other lane, never the lane itself), no delete button, never validated. It is the lane's Next Lane: where its tickets go when no rule matches. Saved per lane (`swim_lanes.next_lane_id`), the same value graph view edges draw and edit, so changes show up in both. Deleting the target lane resets it to None. Saved per lane (`swim_lanes.next_lane_rules_json`), carried by workflow save / clone / switch, and by Swimlane Store Publish; adding a stored lane keeps only rows whose lane is on the target board.
  - No built-in PR-merge gate: the lane-level "Wait for PR merge" setting was removed. To hold tickets until a merge, write it into the lane's agent prompt or the ticket's Move Rules. The old `swim_lanes.waits_for_pull_request_merge` column stays in the schema, unread and unwritten.
  - **Agent sets semantic version** checkbox, off by default. When on, the lane's ticket prompts tell the agent it decides whether the ticket needs a version, with the `sqlite3` command to write it. The app sets no rule for when.
- **Delete lane** asks "Are you sure you want to delete the <lane> lane?", adding "Its N ticket(s) will move to No status." when the lane has tickets. Cancel has focus on open, so a stray Enter can't delete; Cancel, Escape or a backdrop click close only the confirm. **Delete** moves the lane's tickets to No status; no ticket is deleted. The confirm drops itself if the lane vanishes underneath (poll, other window). When the lane's default prompt folder `SwimlaneAgentPrompt/<lane>/` exists, the confirm also offers an unchecked **Also delete its prompt folder** box. When checked, the folder goes to the OS Trash after the lane is deleted (Finder delete when the web server hosts it). The box is disabled with "Still used by lane|workflow <name>" when another live lane, another lane's custom prompt path, or an inactive workflow still resolves to that folder, and the server re-checks this before trashing. Custom prompt files outside the default folder are never touched. If the trash fails, the lane stays deleted and the banner names the folder and the error. No status can't be deleted, so its modal says "This column always exists — it holds tickets with no status." instead.
- **Publish** (every lane but No status; **Republish** once linked, last publish time in its tooltip) copies the lane's settings without file paths or machine settings, plus its agent + orchestrator markdown exactly as on disk (same publish failure as workflows for an unreadable or out-of-scan file), into the Swimlane Store and links this lane to that entry. Republishing from any linked board updates the same entry and adds a version to its history. Disabled while a typed prompt isn't committed yet ("Save this lane's edits first") or while the store has a newer version. Shows "Published" / "Republished" or the error.
  - **Get update** (only when the store has a newer version and this lane has local edits) swaps to a ✓ that replaces the lane's settings and prompts with the store version; local edits are lost. The ✓ keeps the button's width, so nothing shifts under the pointer. It takes focus, so Escape or clicking elsewhere cancels it and the modal stays open. Holding Enter or double-clicking **Get update** only opens the ✓, never confirms it.
- **Done** closes the modal; always the last header button.

### 3.10 GitHub issue import (⇣ Pull issues)

- Opening a board with a GitHub repo pulls automatically, once per project per app launch (`autoPulledProjects` in `projects.ts`). The button runs the same pull on demand.
- Fetches open issues, up to 5 pages of 100. Pull requests are skipped.
- The first import creates a **GitHub Issues** lane at the far left.
- Each issue becomes a ticket:
  - title from the issue title, description from the issue body
  - `externalId` set to `github:<n>`, and a link back to the issue
- Running it again is safe: issues already on the board are skipped, and edits to imported tickets are never overwritten.
- Each pull (manual or the auto pull on board open) also syncs imported tickets with GitHub's closed state:
  - closed as completed → moved to the rightmost lane that closes tickets; stays put if no lane does or it's already there
  - closed for any other reason (not planned, duplicate, none) → removed from the board, unless the ticket has a worktree or PR, then kept and reported
  - still open, reopened, or missing from GitHub → untouched
  - closed issues are fetched with `since` = the oldest imported ticket's creation time; no imported tickets → no closed fetch
- Nothing added, moved or removed → no DB write; the auto pull stays silent.

### 3.11 Auto Run (▶ on a lane)

- Opens **one new terminal window with one tab per visible ticket** in the lane. Active filters decide which tickets count.
- Each tab `cd`s into the project and runs `<agent>; touch <marker>; exit 0`, so the tab closes when its agent ends, even a killed or failed one (Warp, Terminal, iTerm2 and Ghostty). The marker is an empty file named by the tab title's SHA-256 in `<userData>/tab-exits/`; every tab launch (Auto Run, Run in, Open in shell) clears its title's marker first, so a reused title never inherits an old exit. Remote (SSH) tabs get none. Terminal closes it only when Settings > Profiles > Shell > "When the shell exits" is a Close option; `exit 0` makes "Close if the shell exited cleanly" enough.
- Tab titles are `<N>-<Lane>-<title>` (`ticketTabTitle`), e.g. `99-Merge-Request-Fix the thing`, the same for ⌁ Run in, Open in shell and Resume. The lane is the display name, dashed (`laneTitleToken`); No status reads `Unassigned`. Only the title part is cut, to 40 code points + `…`.
- Launches with a session id (Auto Run, full auto handoffs, Resume) end the title with ` · <first 8 of the session id>`, e.g. `99-PRD-Fix the thing · 1234abcd`, so two runs of one ticket in one lane get different tabs. The suffix is never cut. ⌁ Run in, Open in shell and agents without session ids keep the plain title.
- Each run takes the lane it launches for, so a full auto handoff opens its tab under the new lane's title. Open tabs are never retitled. The orchestrator matches each ticket by the exact tab title it was given; its ticket lines carry the session id, and a handoff tab is any open tab titled with a predicted handoff title, alone or plus ` · <session id>`, or one seen in `agent_run_json.tabTitle` from its ticket query, or one a ticket agent reports (each agent's prompt states its session id and tab title). To close a tab by AppleScript (Ghostty, iTerm2, Terminal) the orchestrator escapes its title in order, `\` → `\\`, then `"` → `\"`, then `'` → `'\''`, so titles with quotes or backslashes still match and close.
- Agents with `sessionNameArgs` get a session name: Claude Code runs with `--name '<N>-<Lane>'` (`ticketSessionName`), e.g. `99-PRD`.
- How each terminal does it:
  - **Warp**: writes one Tab Config per tab to `~/.warp/tab_configs/project999_ticket_<id>.toml` and opens `warp://tab_config/<stem>`. Tabs land in the focused Warp window. When Warp has no window on screen (checked with `CGWindowListCopyWindowInfo` through `osascript -l JavaScript`, owner names only, no permission prompt), the whole batch instead goes as one Launch Configuration, `~/.warp/launch_configurations/project999_launch_<id>.yaml`, opened by name with `warp://launch/<stem>`: one new window with exactly these tabs, no empty default tab. A failed check uses the Tab Config path. Each file is deleted after ~60 s, so none linger in Warp's menus. Launches are queued, so two lanes started back to back both get their tabs.
  - **Terminal**: AppleScript `do script`. Extra tabs are opened with ⌘T through System Events, which needs Accessibility permission. The script stops with an error if no tab appears.
  - **iTerm2**: AppleScript `write text`.
  - **Ghostty**: Ghostty 1.3+ scripting (`initial input`), for one ticket or several. Tabs join one window per project, active Mission Control Space and role: ticket agents share one window, orchestrators another. Window ids stay in memory (keyed `<project>|<space id or none>|<ticket|orchestrator>`), so an app restart opens fresh windows; a closed window's id falls back to a new window. Ghostty never takes the focus: the script notes the frontmost app, waits up to 1 s for Ghostty to raise itself, then hands the focus back. For an Auto Run that starts while Project999 is focused, its window stays always-on-top for the whole launch (`keepCallerWindowInFront` in `electron/main.ts`), so the new Ghostty windows open behind it and the board doesn't flash.
- The button asks first. The dialog starts on the lane's settings, then the board's Auto-Run defaults (3.5a), and changes them for this run only. Title line: "Run N ticket agents, one per ticket" ("Run 1 ticket agent" for one). Below it two columns split by a vertical divider (`src/components/board/AutoRunConfirmModal.vue`, `.auto-run-columns` in `src/styles/ticket-modal.css`): **Ticket agents** (Agent, Model, Ticket agents run on, per-ticket machine overrides, --yolo) and **Orchestrator** (Agent, defaulting to "Same as ticket agent"; Model; Machine). Under them a full-width **Sessions** section (top border, `.auto-run-sessions`) holds the terminal line "Each opens in its own <terminal> tab." / "Each runs Headless in the background.", the worktree placement hint and a **Start a Lead orchestrator** checkbox (see Lead orchestrator below). Remote repo path fields, the clone note and blockers span the full width under the columns, just above Cancel / Run. Under a 640px window the columns stack, the Orchestrator column below a top border. Long agent names or model ids shrink to the column width instead of overflowing.
- **No ticket to run** (lane empty, every ticket filtered out, or every ticket's agent already running here): the dialog starts the orchestrator alone, so a lane can be watched before its first ticket arrives. Title "Start <lane> orchestrator", one column at the default modal width, no ticket agent, --yolo or worktree fields. The inherit options name what they resolve to ("Claude Code (default)", "opus (default)"). Headless with no orchestrator agent disables Run with "Pick an orchestrator agent to start." Run opens one orchestrator tab or background session, no worktree and no ticket write; an open one is reused; a ticked Lead box still starts the Lead. A never-polls (`∞`) lane starts its orchestrator too. The prompt names the lane's ticket machine as where tickets run, so a lane whose tickets run remotely polls from the start.
  - The dialog keeps the form it opened with: a ticket arriving while it is open isn't launched, and a ticket run whose tickets all left starts nothing.
  - Notices: "Auto Run opened the orchestrator in <terminal>[ on <machine>].", "The <lane> orchestrator is already open in <terminal>.", "Auto Run opened the orchestrator in <terminal> (couldn't check for an open one).", "Auto Run started the headless orchestrator.", "The <lane> headless orchestrator is already running.", then the Lead note and "Skipped #N…" as usual. A failed headless start shows only the error.
  - ▶ Run from a ticket never falls back to this: if that ticket's agent started meanwhile, only the skipped notice shows.
- **Run with --yolo** checkbox, under the placement hint, only when the ticket agent can auto-approve (`autoApprovePromptArgs`: Hermes only) and the run opens terminal tabs. Off by default and never saved: each Auto Run asks again. Ticked, the ticket tabs run `hermes chat --yolo --oneshot -q`, so no unattended approval prompt can stall them; manual runs, Resume, orchestrators and full auto handoffs keep the prompts.
- **Headless** is the last option in the terminal select, for this run only (never saved as the lane's terminal, never used by full auto handoffs). The line then reads "Each runs Headless in the background.", and the Orchestrator column offers a headless orchestrator (below).
  - Every runnable ticket starts at once as a background headless run, the same path as a ticket's ▶ Run (`runTicketAgent`, `mode: 'headless'`), with the lane prompt (plus its agent file text) and the dialog's agent and model. No terminal tabs.
  - With lane worktrees on, `lane:prepare-worktrees` makes each ticket's `.worktrees/tN` and branch first (one fetch for the batch, shared `prepareTicketWorktrees` with `lane:auto-run`), records branch + worktree path on the ticket, and each run executes there. `ticket:run-agent` takes an optional `cwd`, accepted only when it is the project or one of its git worktrees (`isWorktreeOf`).
  - Notice: "Auto Run started N headless runs[, one worktree each]." The lane frees as soon as the runs start (like terminal Auto Run), so full auto handoffs into it aren't held; a checked ticket whose agent is still running is skipped and named in the notice. Results land on the ticket like a manual Run (badge, last-run output, Next Lane move on success).
  - **Headless orchestrator**: the Orchestrator column stays in the dialog (and in the board's Auto-Run defaults) when Headless is picked. Its agent list is **None** (the default: no orchestrator, ticket prompts say no orchestrator is watching) plus only agents that can run in the background and be messaged (`canRunInBackground`: `sessionNameArgs`, `backgroundArgs`, `backgroundStopArgs`, `backgroundListArgs` — Claude Code only). Model and Machine show once an agent is picked; the machine pick is honoured (default local), and a machine other than the ticket agents' shows the hint that messages may need Remote Control.
  - Picked → the orchestrator starts as a background session (`claude --bg --permission-mode acceptEdits [--model m] --name '<orchestrator session name>' '<prompt>'`, `agent:start-background`), before the ticket runs. A background session outlives its turn and stays reachable by SendMessage; its id is read from the `backgrounded · <8-hex id>` line. A lane whose recorded orchestrator is still listed by `claude agents --json` gets no second one (notice: "(handed to the headless orchestrator already running)"); otherwise the notice adds " plus a headless orchestrator". A failed start is recorded and shown as an error after the ticket runs start; the ticket runs go ahead.
  - Headless ticket runs get `--name '<N>-<Lane>'` (`ticketSessionName`) so the orchestrator can message them. With an orchestrator their prompt names it, gives their own session name, tells them to wait for it with tool calls (a `-p` run ends with its turn) and drops the tab-keeping sentence from the full auto instruction.
  - Headless orchestrator prompt: ticket lines read `session "<N>-<Lane>"` instead of `tab`, and `{{terminal}}` becomes a headless section: no tabs to close; an agent is running while its `agent_run_json` lane id is this lane and status `running` (read-only query given); "tab gone" means run status not running; ignore keep-tab-open/never-exit rules; end the turn after the final summary.
  - **Lead orchestrator**: one board-wide agent session above the lane orchestrators. The Auto Run dialog's **Start a Lead orchestrator** box (unchecked by default, not remembered) opens it after the lane run launches, on the Orchestrator column's machine and, unless the board's Lead launch settings name their own, its agent and model; the hint under the box says which agent and model it runs; unchecked, the lane run is unchanged. Titled / session-named `AUTORUN-LEAD-ORCHESTRATOR · <folder>#<hash>` (same per-board suffix as lane orchestrators, so two boards never share one; Ghostty puts it in the orchestrator window). On open and on each shell change the dialog checks whether it is live (terminal: tab-title check; Headless: its run record's background id still listed): live → box checked + disabled with "Lead orchestrator already running: <title>", and the run launches no second one. Headless with no messageable orchestrator agent, or with a Lead agent of its own that can't be messaged → box disabled with that reason as text. Terminal runs send it as an extra tab of the same `lane:auto-run` call (`leadOrchestrator`), Headless runs start it as a background agent recorded under `headlessOrchestrators['#lead-orchestrator']`. The run notice ends "Opened a Lead orchestrator tab." / "Started a headless Lead orchestrator." / "The Lead orchestrator was already running." Full auto handoffs never start one. Its prompt: Settings → Board Settings → 🧭 **Lead Orchestrator**, one field with the Text / Rules toggle (Rules view without the globe; view kept for the app session like lane prompts), "Uses the app default" / "This board's own prompt", **Reset to default**. A rule is typed without losing focus and saved once, on Enter or blur; an unsaved edit is also saved on switching view, leaving the section or closing Settings. Reset to default or a prompt change from elsewhere discards it. Stored per board in `projects.lead_orchestrator_prompt` (`project:set-lead-orchestrator-prompt`), synced with the board; blank or equal to the app default stores ''. Launch prompt = project name + id, the saved (or default) prompt, the Lead's markdown file text when it has any, generated board context (its own session name, every lane with its lane orchestrator session name or "no agent work", a read-only ticket query on the app's DB, the terminal's tab-list recipe or the headless note) and the poll step and app rules that override the prompt (never exit or close its own tab, never close any tab, message only sessions named in its context, never write the ticket DB).
    - **Launch settings**, at the bottom of the same panel: **Agent Orchestrator markdown file** (ⓘ tip, red "Must end in .md or .txt" error), then **Poll (minutes)**, **Agent** and **Model** on one row that stacks when the panel is narrow. Same controls as the lane fields below, saved on each change and on Escape, per board (`projects.lead_orchestrator_file_path`, `lead_orchestrator_poll_minutes`, `lead_orchestrator_poll_active`, `lead_orchestrator_agent_id`, `lead_orchestrator_model`, written through `project:update-lead-orchestrator-settings`) and synced with the board. Defaults: no file, 2 minutes, "Same as ticket agent", no model. They apply to the next Lead launch, terminal or Headless; a running Lead keeps its settings. Reset to default touches only the prompt.
    - Lead markdown file: read at launch under the lane file's rules and added after the saved prompt under `Additional context (from <path>):`; `{{tokens}}` stay as typed. A blank path adds nothing: the Lead has no default file and never gets the launching lane's. A missing, empty or refused file is skipped.
    - Lead poll: "On start, then every N minutes (sleep N×60)", or at `∞` one check that asks each running lane orchestrator to report stalls, blocks and handoffs, and then waiting for a message from a lane orchestrator or the user. A Lead on another machine always polls, since local sessions may not reach it. The step says it replaces any other interval in the prompt; the default prompt names none.
    - Lead agent and model: unset, or an agent that no longer exists, uses the Orchestrator column's. A set agent with a blank model runs its CLI default. Changing the agent clears the model. With no agent set, the model list is that of the board's default orchestrator agent (else its ticket agent), and picking a model also sets that agent. The lane orchestrator started in the same run is unaffected.
  - The run record lives per lane in the board preferences (`headlessOrchestrators[laneId]`: agent, background id, session name, host, status running / failed to start / stopped / ended, output). The ticket modal shows it for the ticket's lane in a **Headless orchestrator** section of its own (session name, status, output), never on the swimlane: **Stop** while running (`agent:stop-background`, which only stops an id `claude agents --json` still lists), **Dismiss** otherwise. The agent-run reconcile timer marks a running record ended once its id is no longer listed.
- A **Ticket agents run on** machine row sits in the Ticket agents column, under Model (`src/components/machines/MachineSelect.vue`; labelled apart from the Orchestrator's Machine): **Local** (default), each saved machine, and each literal `Host` alias of the active ssh config file, as separate items. The dialog lists tickets whose own Machine overrides the lane ("#12 runs on Hetzner") and shows one **Remote repo path on <machine>** input per remote machine in the run (`RemotePathField.vue`, saved on change per project + machine in `user_settings.remote_repo_paths`). Run stays disabled until machines load and every remote machine in the run is known and has a path. Confirm saves the lane's machine to `swim_lanes.auto_run_host` (a machine ref). **Headless** works on remote machines too. Neither field travels through the lane store.
- Machine refs: `''` Local (lane) / follow the lane (ticket), `'local'` ticket forced Local, `saved:<id>` a saved machine, anything else an ssh config alias (`src/shared/machines.ts`, `effectiveMachine`: ticket, then lane, then Local). The renderer sends refs only; main resolves them (`electron/machines.ts` `resolveMachine`) to ssh args: saved → `[-p port] [-i key -o IdentitiesOnly=yes] [user@]host`, alias → `[-F <config>] alias`. An unknown ref (removed machine, alias gone from the config) is rejected with "Unknown machine: <ref>", never run elsewhere; selects keep it, labelled "(missing)", and Run buttons stay disabled. `lane:auto-run` tickets each carry `machine`, with `remotePaths: { ref: path }`; main resolves every machine, then preflights each (`ssh -o BatchMode=yes -o ConnectTimeout=10 … true`, `git rev-parse --show-toplevel`, worktrees through `sshRunner`) and the local worktrees before opening any tab, so one failure opens nothing, and returns `runDirectories` per ticket. Each remote tab runs `ssh -t <args> 'sh -c …'`, which execs the remote `$SHELL -lic` when it is POSIX, else `/bin/sh -lic`; the orchestrator tab stays local with polling forced on when any ticket is remote. The ticket records `agentRun.host` (the ref) and the remote directory in `agentRun.cwd`; `ticket.worktreePath` stays local-only. Resume passes `{ machine: agentRun.host }` to `project:open-in`. Headless remote runs (`ticket:run-agent` and `lane:prepare-worktrees` with `machine` + `remotePath`) run `ssh <args> -o BatchMode=yes … -o ServerAliveInterval=15 <dest> '<login shell> cd <dir> && <agent argv>'` with every word shell-quoted and no `-t`; `cwd` must be the remote repo root or under its `.worktrees/`. Exit 255 → "Lost connection to <machine>. The agent may still be running there.", never retried; exit 127 → "<agent> CLI was not found on <machine>.". The remote prompt drops the sqlite3 version/move-rule commands, the orchestrator session line, the local Worktree and attachment lines, and the Full auto move/message text, and tells the agent to commit, push and stop. It carries Next Lane rules as a report-back line instead of sqlite3: the agent prints `NEXT LANE: <lane id>` (or `none`) before `RUN STATUS:`. For a successful headless remote run (`runTicketAgent`) the app reads the last such line (`reportedNextLaneId`), keeps it only when the id is one of the routed rule lanes and the ticket is still in the run's lane, and writes it to `move_to_lane_id` in the same save that runs the completion move. Terminal remote runs have no captured output, so they print the pick only. Full auto handoffs resolve each ticket's machine; a missing machine or path shows "Full auto did not start #N: …" and starts nothing. `ticketWorktree.ts` takes a `MachineRunner` defaulting to `localRunner`. Concurrent Auto Runs' `git fetch --prune origin` calls (`freshMainRef`) queue per machine + repo root (`MachineRunner.machineKey`, ssh args for remote, `local` otherwise), so tickets entering a lane together never fetch at once; a fetch that loses a ref-lock race (`cannot lock ref`, `unable to update local ref`, `<file>.lock': File exists`, e.g. an agent pushing from a worktree) retries after 250 ms then 750 ms, and any other error or a third failure shows "Could not fetch origin — <git message>". A ticket branch that exists only on origin is checked out from `origin/<branch>`.
- Remote clone: a Remote repo path field for a machine with no saved path for the project saves `~/projects/<repo-name>` (`defaultRemoteRepoPath`) when it first shows, and the modal says a missing path is cloned. Launches without a saved path (Full auto, no field shown) stay blocked; a path still saving or rejected by main also blocks Run (`remotePathSaveBlocker`). Every remote machine in a run is checked for reachability before any machine is cloned or gets worktrees (terminal: `assertReachable` in `lane:auto-run`; headless: `machines:test` per machine before any start). `prepareRemoteRun` runs `ensureRemoteRepository` between the reachability and repo checks: `git clone --quiet -- <origin> <path>` on the machine only when the path doesn't exist (10 min timeout, no prompts); an existing path never reads origin, an existing non-repo path still fails. The clone URL is the local `origin` as-is; a missing origin, a URL starting with `-`, control characters, an http(s) URL carrying a user, or any URL carrying a password is rejected before anything reaches the machine. Auth is whatever the machine already has. Headless remote runs clone the same way.
- **Orchestrator Machine**: the Orchestrator section has its own `MachineSelect`, chosen independently of the ticket one and remembered as `lane.orchestratorHost` (a machine ref, `swim_lanes.orchestrator_host`). A remote orchestrator machine gets its own Remote repo path field when no ticket runs there. `lane:auto-run` takes `orchestratorMachine` (ref) and reads its path from `remotePaths`; main resolves it like a ticket machine, clones the repo there from origin if the path doesn't exist yet and resolves it to the repo root (`prepareRemoteRun`; a machine shared with tickets reuses their root), and wraps the orchestrator tab in `ssh -t` (`remoteTab`) before any tab opens. Polling is forced on whenever either side is remote. The `{{machine}}` token adds placement facts (`placementFacts`): orchestrator machine, ticket machines (`ticketMachinesHost`, comma-joined when tickets span machines), and whether the ticket DB, agent messages and tab control are reachable; Local + Local leaves the prompt unchanged. Local ticket agents under a remote orchestrator are told it cannot get their messages; remote agents on the orchestrator's machine keep their session id line. Full auto handoffs keep the orchestrator local but still add ticket placement facts.
- With no saved lane or board model, the model picker starts on the agent's `defaultModel` — Claude Code: `claude-opus-5-5` (agents without one start on "CLI default"). A saved lane model wins. Switching the agent in the dialog resets the model to the new agent's default.
- Plus one orchestrator per lane, in a tab titled `AUTORUN-ORCHESTRATOR-<LANE> · <project folder>` (folder name plus a short hash of the full path, so same-named lanes on two boards never share it). It watches the whole lane, not a fixed list: each pass its ticket query takes every ticket in the lane whose agent run is in this lane, plus the ones it already follows, so tickets handed in after launch join on their own, and it follows each until done. With poll **Active** off (`∞`) it just runs without a poll loop. Full auto handoffs and ▶ Auto Run open it with the lane's orchestrator agent and model, but only when that tab isn't already open: with it open, an all-local launch opens ticket tabs only and the running orchestrator picks them up — a polling one on its next pass, a non-polling one when the new ticket's agent messages it: every agent message names its ticket (`ticket #<N>`), and the orchestrator follows that ticket even if it already left the lane (prompt V3). Remote machines always get a new orchestrator. A terminal that can't list tabs (Warp, unscriptable ones) gets a new orchestrator every launch; the notice says it couldn't check for an open one only when the check itself fails.
  - Duplicate orchestrators: the tab title is also the agent session name, exposed to prompts as `{{orchestrator_name}}`. A prompt checks ListAgents (which never lists its own session) for a session named exactly that, never the terminal tab list, so an orchestrator never mistakes itself or another board's same-named lane for a duplicate. A duplicate sends its tickets to the existing one and stays open; the existing one closes its tab. No orchestrator ends or renames its own session.
  - It closes a ticket's tab in this lane only after the ticket query shows the ticket has left the lane, never on a "done" message alone. Handoff tabs (the next lane's agents) close only once the ticket is done. It never closes a title that more than one open tab matches. Lane instructions can't override this.
  - In Warp (no tab scripting) it finds each agent by its `--session-id`/`--resume` UUID with `pgrep -f` and closes the tab with `kill -TERM <pid>`; a session id matching more than one pid is skipped. Handoff session ids come from `agent_run_json.sessionId`.
  - It never closes a tab the user may be typing in. Before each close it reads system idle time (`ioreg` `HIDIdleTime`, keyboard and mouse): in Ghostty and iTerm it skips the tab while idle is under 30 s and that tab is the focused tab of the frontmost terminal; Terminal's ⌘W close (which brings Terminal to the front) runs only after 30 s idle, and its script re-checks the front tab's title before the keystroke so ⌘W never lands on another tab; in Warp the `kill -TERM` waits while Warp is the frontmost app (`lsappinfo`, so no Automation prompt) and idle is under 30 s. A check that errors counts as the user typing, and a Terminal close refused by the front-tab check is held, not rerun. A skipped close stays pending and is retried on the next pass (with poll `∞`, on the next agent message); tabs still held are listed in the summary as "#N tab left open: you were typing in it". Remote orchestrators and unscriptable terminals are unchanged.
  - It never exits, kills its own process or closes its own tab: when the lane is empty and every followed ticket is done it prints a summary once, then stays on watch, polling quietly until a ticket enters the lane again, with any open questions on screen. Full auto ticket agents never end themselves either, so a finished run leaves only the orchestrator.
  - Full auto ticket agents finish in a fixed order: move the ticket, print the final footer, then message the orchestrator (if one is watching) as the very last action.
  - Each Auto Run / Full auto ticket prompt names its orchestrator by exact session name (`Your orchestrator is "AUTORUN-ORCHESTRATOR-<LANE> · <folder>#<hash>"`) and forbids messaging, resuming or waking any other session, so unrelated Claude sessions on the Mac never get run messages. The name is the orchestrator's tab title, so tickets added to an already-open orchestrator still reach it. Any prompt with no orchestrator (manual Run, Copy prompt, headless with Orchestrator None, or an orchestrator agent with no session-name flag such as Codex) says "No orchestrator is watching this ticket: send no messages to other sessions."
- A second click on the lane does nothing until the first launch has finished.
- One agent per ticket per lane: tickets whose agent is already running in this lane are left out of the count and the launch, and the notice adds "Skipped #N, #M: agent already running in <lane>". Checking a card overrides this (for a stale `running` record). Full auto handoffs into a lane skip the same tickets — dropped, not queued (`splitRunnable`).

### 3.12 Graph view

- A workflow editor for the board. Each **Swim lane** is a node ("Swim lane · N", N = its ticket count). Tickets themselves are not shown.
- **Moving nodes**: drag a node anywhere on the canvas. Its spot is saved on drop (`swim_lanes.graph_position_json`, `SwimLane.graphPosition`) and kept across view switches and restarts. A lane never dragged sits in its row slot, left to right in board order (`laneGraphPosition` in `graph.ts`). The No status node moves the same way. Moving a node never reorders the swimlane columns. A click without movement selects the lane.
- **Connecting**: every node has a dot on its left and right edge. Drag from either dot and an arrow follows the pointer; release on any dot of another lane to set the origin lane's Next Lane to it. A lane has at most one outgoing arrow: connecting again replaces it. Releasing on empty canvas or on the origin lane changes nothing.
- **Transitions**: an arrow from a lane's right dot to its Next Lane's left dot. Arrows pointing back left loop below the nodes. Click an arrow to select it, then press Delete/Backspace or its **×** to clear that lane's Next Lane.
- **+ Add swim lane** (sidebar, nothing selected) opens the same name prompt as the swimlane view's +; the new lane's node lands one column right of the rightmost node, and it is added as the last swimlane column.
- **State markers**: the first lane has an entry arrow (start state). Lanes with no Next Lane, or that close tickets, have a double border (terminal). Any other lane that no lane points to is dimmed. Tickets can still be dragged there, so this is only a hint.
- It uses the same visible lanes as the swimlane view. Hidden or filtered-out lanes are not drawn and can't be connected to.
- **Resizable side panel**: drag the left edge of the details sidebar or the docked ticket panel (or focus it and press ←/→, 16px a step). Both share one width, clamped to 280px .. window width − 320px and re-clamped when the window shrinks. Kept until the app restarts. (`src/components/GraphPanelResizeHandle.vue`, `graphPanelWidth` in `src/modalWidth.ts`)
- **Details sidebar**:
  - Nothing selected: the number of swim lanes, **+ Add swim lane**, a list of lanes with ticket counts that you can click to select (name and count vertically centred in each row, `.graph-list-item` in `src/styles/ticket-modal.css`), and a **Transitions** list ("In Development → Merge Request").
  - With a lane selected: a back button to the project, then its ticket count, its Next Lane ("None — tickets stop here" when unset, "(hidden)" when the target is hidden), its incoming lanes, then **Agent prompt** and **Orchestrator prompt** sections.
  - Each prompt section lists the lane's prompt as editable rules (`PromptRulesEditor.vue`, shared with the Lane settings modal's Rules view, 3.9; `promptRules` in `moveRules.ts`): an unindented `- `/`* ` bullet or numbered line (`1.`) starts a rule; other lines, indented sub-bullets included, continue it. Leaving a rule (blur or Enter; Shift+Enter adds a line break) saves the prompt through `store.updateLane`, rewritten as `- rule` lines with numbered rules kept as-is (`rulesToPrompt`). **+ Add rule** and **×** add and delete rules. The **☰** handle left of each rule reorders it: drag it onto another rule in the same section (an accent line in the gap between rules, only as wide as the rule text, marks the drop spot; `.graph-rule.drop-before/after` in `ticket-modal.css`), or focus it and press ArrowUp / ArrowDown (focus follows the rule). The new order saves at once (`moveRule` in `moveRules.ts`); numbered rules keep their numbers, and a drop on the other section does nothing. A rule cleared to empty is deleted. An empty prompt shows "No rules yet". When the lane has an agent markdown file the Agent section shows "Additional context: <file name>". The markdown file itself is not written; that stays on the Swimlane settings button.
  - **Global rules**: a globe button sits under each rule's ×, in both the Lane settings Rules view and the Graph sidebar. Pressing it on a lane rule moves the rule out of that lane's prompt into the board's global list for that kind (agent or orchestrator); pressing it on a global rule moves the rule back into this lane only, as its first rule, and every other lane loses it. The global list is stored once per board (`projects.global_agent_rules_json` / `global_orchestrator_rules_json`, written only through `project:set-global-rules`), so every lane, including lanes added later, lists the globals first under "Global · all lanes" (globe pressed, accent fill), then its own rules under "This lane". Editing or deleting a global in any lane changes it for every lane. Drag and arrow-key reorder stay within a group. Agent globals launch ahead of the lane's agent prompt (`withGlobalRules`, in `ticketAgentPrompt`); orchestrator globals launch ahead of the lane's orchestrator prompt or the app default (`orchestratorPrompt`). Neither kind leaks into the other. The lane's stored prompt never holds globals, so a lane on the app default stays on it, and lane-store publishing sends lane-own rules only. In the Text view, a hint under the textarea counts the globals that also apply ("🌐 N global rules also apply · switch to Rules to edit"); globals are edited only in the Rules view.
  - The Orchestrator section edits the same prompt the Lane settings modal shows and Auto Run launches (`laneOrchestratorPrompt`): the lane's own prompt, else the app default, with any older Lane instructions (`swim_lanes.orchestrator_prompt`) filled into `{{lane_instructions}}` or appended when the prompt has no such token, so they always show and always launch. Both editors save through `orchestratorPromptPatch`: blank, or equal to the app default (as typed or rewritten as rules), follows the app default; other text becomes the lane's own prompt. Either way the older Lane instructions are cleared, since the saved text now holds them. Same hints in both sections: "Editing here rewrites the prompt as a bullet list"; the Orchestrator section also warns on a missing `{{tickets}}` / `{{ticket_numbers}}`.

---

### 3.13 Release dialog (Release… on the In Dev Env lane) — `src/components/board/ReleaseDialog.vue`, `electron/release.ts`

Ships every ready ticket in the lane as one minor version, without an agent. A person always confirms; nothing starts a release on its own.

- **Check** (on open, read-only): lists every ticket in the lane with its pull request, read live from GitHub by the ticket's PR link or else its branch. A ticket ships when its PR is merged into `main`, or into a branch that has since reached `main`; the rest are listed under "Stays in <lane>" with the reason. A ticket whose `## Open questions` section holds anything but "None" gets a warning and still ships.
- **Blockers** turn the Release button off and name the fix: uncommitted changes in the main checkout, no GitHub token, Apple credentials that fail `scripts/check-release-env.mjs`, no `in-production` lane on the board, no ready ticket, nothing new on `main`. **Check again** re-reads.
- **Steps**, shown before, during and after the run with elapsed time. The run stops at the first failure:
  1. Clean tree, switch to `main`, `git pull --ff-only`, token, credentials, `main` still as it was when checked, and every shipping ticket's merge commit on `main`.
  2. Every ticket has a commit on `main` that touches `feature-map.md` and names it in the subject. Merge commits don't count.
  3. `mise run release:minor`.
  4. The tag on origin matches the local one, then the draft holding `latest-mac.yml` is published as the latest release. A missing zip blockmap is uploaded from `dist/`, and an extra draft of the same tag that holds only a blockmap is deleted. Drafts of other versions are never touched.
  5. The batch gets the version and moves to `in-production` in one transaction. If any ticket left the lane meanwhile, none move.
  6. The release and the tickets are read back.
- **Resume**: nothing extra is stored; git and GitHub say where a run stopped. Tagged but unpublished continues at the build (no complete draft) or at publishing, and never bumps again. Published with tickets of that release still in the lane only moves those tickets, even when `main` has newer commits; the rest wait for the next release. An unpublished tag with newer commits on `main` needs a person. A resumed batch holds only tickets whose merge commit is in the tag.
- **Run again** checks first, and starts by itself only when the version and tickets are the same as in the stopped run. Otherwise it shows the confirm view. Closing the dialog during that check cancels it. After a stop at the last step, when the tickets have already moved, **Check again** replaces it.
- **Progress bar on the lane button** (`LaneReleaseButton.vue`, `releaseProgressFraction` in `src/shared/release.ts`, `src/styles/release.css`): while a run is going or stopped, a 25% accent fill grows left to right behind the button's label, so progress shows without reading it. Each finished step counts one, the current or failed step a half, out of six. It pulses softly while running; a stopped run keeps its width in the destructive color, without the pulse. No run, or a finished one, shows no bar. The label darkens (light themes) or lightens (dark themes) to stay readable, and reduced motion turns off the pulse and the width animation.
- Closing the dialog (Esc, backdrop, Close) never stops a run; the lane button leads back to it. Quitting the app stops it. One release at a time across all windows, and a start is refused when another window has checked again since.
- Focus starts on Cancel. Step changes are announced to screen readers; command output is not.

## 4. Behind the scenes

### 4.1 Project scanner — `electron/scanner/projectScanner.ts`

- Walks each scan directory up to 4 levels deep.
- A folder counts as a project if it contains `package.json`, `pnpm-workspace.yaml`, `bun.lock`, `bun.lockb`, `yarn.lock`, `Cargo.toml`, `go.mod`, `pyproject.toml` or `.git`. The scanner doesn't look inside a project for more projects.
- It skips dot-folders and `node_modules`, `dist`, `coverage`, `target`, `vendor`, `.next`, `.nuxt`, `.output`, `.turbo`, `.vercel`, `.cache` and `.DS_Store`.
- Hidden paths aren't scanned at all.
- For each project it detects:
  - package manager, from the lockfile
  - GitHub URL, from the `origin` remote in `.git/config`; SSH, `ssh://` and HTTPS forms are normalized
  - whether it has git, `package.json` and a README
  - last-modified time
- Errors are recorded for each path and the scan carries on.
- Walks asynchronously, one folder at a time, so the app stays responsive. Sends progress (folders seen + current folder) at most every 100 ms over `projects:scan-progress`; `projects:scan-cancel` aborts it. Only one scan runs at a time. Reloading or closing the window that started the scan aborts it too (`electron/pageGone.ts`), so a hung scan can't block the next window from scanning.
- **Merging with saved data**: your status, priority, notes and GitHub stats are kept across rescans, and new data from the scan fills in the rest.

### 4.2 Storage — `electron/storage/`

- Files: `stateRepository.ts` (reads, writes, migrations), `rowMappers.ts` (row ↔ record mapping, JSON helpers), `snapshots.ts` (snapshots, pre-WAL backup).

- SQLite through the built-in `node:sqlite`, at `~/Library/Application Support/Project999/project999.sqlite`.
- First packaged launch after the rename from Project Tracker (`electron/userDataMigration.ts`): with no database in the new folder and one in `~/Library/Application Support/Project Tracker/`, it copies the folder, renames database and snapshots, checks integrity and ticket count, then makes the old database read-only. A failure shows a dialog naming both folders and quits. It refuses while another process has the old database open. Unpackaged runs refuse to start instead of copying. Every open repoints attachment paths still naming the old folder, so a restored pre-rename snapshot keeps its attachments. An override folder still holding `project-tracker.sqlite` stops the launch with a message to rename it. Old `PROJECT_TRACKER_*` variables, `localStorage` keys and the old database path in saved orchestrator prompts are still recognized.
- `PROJECT999_USER_DATA=<dir>` moves it to `<dir>/project999.sqlite`. The renderer reads the real path (`app:database-path`), so orchestrator and ticket-agent `sqlite3` commands query the DB the app opened, not the default.
- WAL mode with a 5-second busy timeout, so other processes can read and write while the app is open.
- Snapshots in `snapshots/` next to the DB, via `VACUUM INTO`: one on launch when the newest is over 24h old (before migrations), plus File → Back Up Database Now. Newest 7 kept. A failed snapshot logs a warning and startup continues. Restore steps in `README.md`.
- Tables: `users`, `projects`, `project_members`, `swim_lanes`, `tickets`, `ticket_lane_visits`, `project_paths`, `user_paths`, `user_settings`, `schema_meta`.
- Lane time: `ticket_lane_visits` holds one row per stay in a lane (`entered_at`, `left_at` NULL while open). SQLite triggers write it on ticket insert and on any `lane_id` change, so moves from the CLI or agents, even with the app closed, are timed. The app only reads it; it loads with the board and on the outside-change poll. Upgrading opens one `backfilled` visit per existing ticket at upgrade time. In-app deletes cascade; visits orphaned by CLI deletes are removed on launch.
- Saves write only what changed: changed fields for tickets, changed rows for everything else.
- Text written as a BLOB, for example with a bare `readfile()`, is decoded as UTF-8 when read.
- When a board is read, any ticket whose lane no longer exists moves to No status, and tickets without a number get one.
- The web build (4.8) reaches the same file through the local web server, one repository connection per browser tab.
- Local only today. Cloud provider costs for 1 → 1M users (AWS, Azure, GCP, Cloudflare): `docs/research/t78-cloud-db-cost-analysis.pdf`, re-runnable via `python3 -I docs/research/t78-cost-model.py`.

### 4.3 Agents — `src/shared/agents.ts`, `electron/agentRun.ts`

| Agent | Command | Background args | Terminal args |
|-------|---------|-----------------|---------------|
| Claude Code (default) | `claude` | `-p --permission-mode acceptEdits` | — |
| Codex | `codex` | `exec --sandbox workspace-write` | — |
| Hermes | `hermes` | `-z` (after the model flags) | `chat -q`; ticket runs `chat --oneshot -q` (`chat --yolo --oneshot -q` with auto-approve), so they exit after their query while orchestrators stay interactive |
| opencode | `opencode` | `run` | `--prompt` |
| Custom | from `state.agents` | as configured | as configured |

- A saved agent with the same id as Codex, Hermes or opencode replaces it. Claude Code can't be replaced.
- Model flags: Claude Code `--model`, Codex / opencode `-m`. Hermes ids are `<provider>/<model>` (`anthropic/…`, `openai-codex/…`, `gemini/…`) and launch as `--provider <provider> -m <model>` (`providerArgs`); an id without `/` goes as plain `-m`.
- Detected models (`electron/modelDetection.ts`, desktop only): on app start and on **Refresh models**, main reads `~/.codex/models_cache.json` (skips `visibility: hide`), runs `opencode models` (10 s cap), and, when a key is set, lists Anthropic `/v1/models`, Gemini `/v1beta/models` (only `generateContent` models), OpenAI `api.openai.com/v1/models` (Bearer; drops embedding, tts, whisper, dall-e, moderation, image, sora, transcribe, realtime, audio and search ids), xAI `api.x.ai/v1/models` (Bearer; drops `grok-imagine-*`) and Jev `api.typesafe.ai/v1/models` (Bearer; `models[].name`, aliases like `jev-latest` kept). Codex slugs go to Codex, opencode (`openai/`) and Hermes (`openai-codex/`); Anthropic ids to Claude Code, opencode and Hermes (`anthropic/`); Gemini ids to opencode (`google/`) and Hermes (`gemini/`); OpenAI API ids to opencode (`openai/`) and xAI ids to opencode (`xai/`), opencode's list de-duplicated first-seen; Jev names to a `jev` bucket no agent reads yet (#89). `gpt-reserve`, `codex-auto-review` and `*-healthcare*` are dropped. Each source fails silently. Result lives in main memory (never the DB) and in the `models` Pinia store; `availableAgents(state, detected)` appends it to each built-in's list, de-duplicated. A saved agent keeps its own list. Channels `models:detected|refresh` (Electron-only, not in `IPC_CHANNELS`).
- Packaged apps don't get your shell PATH, so the app looks for agent CLIs in `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`.
- A missing CLI produces "X CLI (`cmd`) was not found. Install it or add it to your PATH."

### 4.4 How a ticket prompt is built

The parts below are joined in this order, and empty parts are left out:

1. The lane's agent prompt.
2. `Additional context (from <path>):` + the lane's Agent markdown file text, when it has text and isn't a copy of the box text.
3. Ticket metadata:
   - `Ticket #N: title`
   - `Project: <project name>`, `Project id: <project path>`, `Ticket id: <ticket uuid>`: ticket numbers repeat across projects, so agents key on these ids. Remote prompts keep them.
   - `Status: <lane>`
   - then, where set: Assignee, Labels, Branch, Worktree, Version, Pull request, Source URL, and the checklist as `- [x]` / `- [ ]` lines
4. The ticket description.
   - Local runs then add the **Next Lane rules** section (no Move rules section; ticket `move_rules` text is no longer used): the usable ticket rows, then lane rows, numbered as `If <rule> → move to <lane> (<id>)`, the default Next Lane as the no-match fallback, and a `sqlite3` command that writes the chosen lane to `move_to_lane_id`. Absent when no row is usable.
   - Lanes with **Agent sets semantic version** on add the version instruction after it.
5. `Output: <target>`, with the standing instruction to use that location as-is or create it.

If the prompt starts with `-`, it's prefixed with "Instructions:" so the CLI doesn't read it as an option. For the terminal command, the prompt is wrapped in single quotes, so text from GitHub issues is passed as one literal argument and never runs as code.

### 4.5 Security boundaries — `electron/main.ts`, `electron/preload.cts`, `electron/ipcHandlers.ts`, `electron/ipcValidators.ts`

- Files: `ipcHandlers.ts` registers the channels, `ipcValidators.ts` checks their payloads, `launchers.ts` holds the app and terminal launch helpers.
- Context isolation is on, Node integration is off, and the renderer is sandboxed. The renderer can only reach the API the preload script exposes.
- Every IPC handler checks which page sent the request: the `file://` page in packaged builds, the dev server URL (`VITE_DEV_SERVER_URL`, port picked per checkout) in development. The web server's equivalent is its request guard (4.8).
- Payloads are type-checked, and paths are normalized to POSIX absolute paths. A rejected ticket or lane patch names the first bad key: `Invalid lane update payload: rejected key "<key>".` (`patchRejection` in `electron/ipcValidators.ts`)
- Project-scoped actions refuse paths outside the configured scan directories: Open In, Auto Run, agent runs and README reads.
- Open In targets, Auto Run terminals and agents are looked up by id in fixed lists, so the renderer can't choose which program runs.
- Child processes get their arguments as an array, never through a shell. One exception: the release runs three fixed command strings (`RELEASE_COMMANDS` in `electron/release.ts`) through the user's login shell, because an app opened from Finder has no shell `PATH` or exported Apple credentials. Nothing is interpolated into them, the renderer sends only the project path and a check id, and the GitHub token goes in as `GH_TOKEN` (not to the credentials check) and is masked in the output (`electron/releaseHost.ts`). The release channels are not offered by the web server.
- External links (http and https only) open in the system browser. All other navigation and new windows are blocked.
- `NSAppleEventsUsageDescription` is set so macOS allows the AppleScript launches.

### 4.6 Build and release — `package.json`

- `bun run dev` (`scripts/dev.mjs`) runs the Vite dev server and Electron together with hot reload. Each checkout gets its own fixed port: main checkout 5173, a linked worktree 5200–5899 hashed from its path; `PROJECT999_DEV_PORT` overrides. A taken port fails loudly (`--strictPort`) instead of drifting. Cmd+Q, closing the last window (dev only) or Ctrl+C stops both and frees the port. `scripts/dev-electron.mjs` runs `tsc --watch` on the main process and preload. After each clean compile it relaunches Electron, so main stays in step with the hot-reloaded renderer. A compile with errors leaves the running app alone.
- `bun run dist` builds an arm64 `.dmg` and `.zip` with electron-builder into `dist/`.
- `bun run release` builds and uploads a draft to GitHub Releases, which is where auto-update gets new versions once the draft is published. The Release dialog (3.13) runs it through `mise run release:minor`, publishes the draft and moves the tickets.
- `bun run start:prod` launches a fresh copy of the packaged app.
- `bun run eval` runs the behavioral prompt evals (see 4.7). It's opt-in and never part of `bun run test` or CI.
- `bun run set-version <version> <ticket>...` (`scripts/set-ticket-version.mjs`) stamps one SemVer on many tickets in the tracker DB. Tickets as `12 14 15,16`; a `#` prefix must be quoted (`'#14'`) or the shell treats it as a comment. Project defaults to the main checkout of the cwd repo (works from worktrees); `--project` / `--db` override. All-or-nothing: any number missing for that project → error, nothing written. Prints `#N title: from → to` per ticket. The app picks the change up live.
- `bun run scale-test [--keep] [--port 9333]` (`scripts/scale-test.mjs`) grows one throwaway board on a `.backup` copy of the live DB (isolated `PROJECT999_USER_DATA`) and times ticket create + open through the real UI over CDP at 10…100 (step 10), then every 100, until median-of-3 creation > 5 s, 20,000 tickets or 60 min. Writes a CSV; `scripts/scale-report.mjs` turns it into a PDF via `printToPDF`. `--tag <name>` names the output files. Last runs: `docs/reports/t118-scaling-report.pdf` (before), `docs/reports/t134-scaling-report.pdf` (after).
- `bun run test-app [--ticket <id>] [--port <n>] [--dev]` (`scripts/test-app.mjs`) starts one isolated test instance and returns. It builds the app (`--dev`: compiles main only and loads this checkout's Vite server), `.backup`s the live DB into `<tmp>/pt-test-app-*/userdata`, points scan paths at `<scratch>/projects` with a throwaway `test-board` git repo, picks a free CDP port (OS-assigned, never 9333), strips `VITE_DEV_SERVER_URL` and spawns detached Electron with `PROJECT999_USER_DATA`, `PROJECT999_TEST_INSTANCE=1` and `PROJECT999_ORIGIN_SPACE`. Prints `TEST_APP port=<port> pid=<pid> userData=<path> scratch=<path> space=<id|none>`; `kill <pid>` stops it. Shares `scripts/lib/isolated-app.mjs` (backup, scan redirect, throwaway project, live-path guard) with scale-test.
- Run origin Space: every agent run (Auto Run tabs, headless runs, a ticket's Run) records the macOS Mission Control Space it started on as `agentRun.spaceId` (IPC `app:active-space`; absent off macOS or on failure). `--ticket <id>` reads it from the DB copy; otherwise `PROJECT999_ORIGIN_SPACE` is inherited.
- Space reads go live to WindowServer: `osascript -l JavaScript` binds the private, read-only `CGSGetActiveSpace` and `CGSCopyManagedDisplaySpaces`, and maps each display's UUID to its `CGDirectDisplayID`. The `com.apple.spaces` plist is not used: it lags behind Space switches. Fullscreen-app Spaces (`type` ≠ 0) count as no Space. Any read failure returns no Spaces.
- `PROJECT999_TEST_INSTANCE=1` in main: exits 1 if `userData` resolves to `~/Library/Application Support/Project999`. Creates the window with `show: false` and `backgroundThrottling: false`, then shows it with `showInactive()` (no focus steal): at once when there is no origin Space or Spaces cannot be read; otherwise once the origin Space is current on some display (1 s poll), first centring the window on that display. Without the flag, window behavior is unchanged. scale-test sets the flag too.
- Large source file audit (non-test files over ~800 lines, with the split ticket filed for each): `docs/prd/t153-identify-large-code-files.md`. Audit only, no code.
- Design record: `Design/DESIGN.md` (tokens per theme, type, spacing, components, screen inventory), `Design/screenshots/` (one PNG per view, named `<section>-<view>.png` after this map), `Design/README.md` (file → section → Stitch screen id). Mirrored in the Google Stitch project **ProjectTracker** (id `11619235795664756494`), which the "Design - Google Stitch" lane builds on. Docs only, no code.
- CI (`.github/workflows/ci.yml`): one `check` job on `ubuntu-latest` runs `bun install --frozen-lockfile`, `bun run typecheck`, `bun run test` and `bun run build` on every PR to `main` and every push to `main`. Bun is pinned to 1.3.11; Node 22 is set up because vitest runs under Node and `node:sqlite` needs ≥ 22.5. `check` is a required status check on `main`. No `.dmg` packaging in CI (needs signing creds).

### 4.7 Lane prompt evals — `evals/`

- Static tier, part of `bun run test`:
  - `evals/static/lint.test.ts` checks every `SwimlaneAgentPrompt/**/*.md`: not empty, names only lane ids on `evals/fixtures/board.json`, no hard-coded real DB path, assembled prompt never starts with `-`.
  - `evals/static/snapshots.test.ts` snapshots the assembled prompt for each prompted lane × 4 ticket variants (bare, full auto, branch + worktree, checklist). A prompt edit shows as a snapshot diff in the PR.
- Behavioral tier, `bun run eval`:
  - Each case in `evals/fixtures/cases/<lane>/` runs the lane's real agent against a throwaway world: temp git repo with a local bare `origin`, temp Project999 DB, stubbed `gh` / `osascript` / `mise`.
  - The prompt gets the temp DB path through `TicketPromptContext.databasePath` plus an appended system prompt, so the agent never writes to the real DB.
  - Graded on outcome (end lane, move count from a SQLite trigger, required fields, stub calls), then by an LLM judge (`evals/judge.ts`) on the case's rubric using the agent's tool-call trajectory.
  - A case passes at ≥ ⌈2N/3⌉ of `EVAL_RUNS` (default 3). Knobs: `EVAL_LANE`, `EVAL_RUNS`, `EVAL_AGENT`, `EVAL_EXTRA_ARGS`, `EVAL_KEEP`, `EVAL_JUDGE`, `EVAL_JUDGE_MODEL`.
  - Results: a lane × case table on stdout and `evals/results/<timestamp>.json` (gitignored).
  - The real DB is guarded: any row with the eval ticket number or a sandbox project path fails the case.
  - `evals/behavioral/sync.eval.test.ts` checks each lane's committed prompt file (saved path, else `SwimlaneAgentPrompt/<lane>/AgentPrompt.md`) against its lane's prompt in the live DB.

---

### 4.8 Web app — `electron/web/server.ts`, `src/services/webBridge.ts`

- `bun run web` builds `src/` with `vite build --mode web` into `out/web/` and starts a Node server on `http://127.0.0.1:5174` (`PROJECT999_WEB_PORT` to change it).
- `src/main.ts` installs `webBridge` as `window.project999` before mount. Each method posts the preload's payload to `POST /api/invoke/<channel>`. Both the preload and the web bridge `satisfies Project999Bridge` (`src/shared/bridgeApi.ts`), so neither can drift from the interface.
- Every renderer call goes through `bridge()` in `src/services/project999Api.ts`. A method missing from `window.project999` (renderer hot-reloaded past a preload compiled at `bun run dev` launch) throws `App bridge is out of date (missing "<method>") — restart Project999.` instead of `... is not a function`.
- The server runs the same `createIpcHandlers` as `electron/main.ts`. The channel list is `IPC_CHANNELS` in `src/shared/bridgeApi.ts`.
- One `StateRepository` per browser tab, keyed by a random client id, so each tab has its own diff baseline and sees other tabs' writes as outside changes. Closed 30 s after the tab's event stream drops.
- Outside changes, agent retries and scan progress arrive over Server-Sent Events, `GET /api/events?client=<id>`. Outside changes come from the same 10 s `data_version` poll. A scan running when the tab's last event stream drops is aborted, like a reload in Electron.
- Ticket attachments: Add opens the browser's file picker (same allowlist) and uploads the bytes (base64) through `ticket-images:save-bytes`, the same path paste and drop use. Thumbnails load from `GET /api/ticket-image/<path>`, confined to `<userData>/attachments` by `resolveAttachmentPath`, the web twin of the `ticket-image://` scheme. Every response has `Cross-Origin-Resource-Policy: same-origin`, so other sites can't embed them.
- Request guard: listens on `127.0.0.1` only. `Host` must be `127.0.0.1:<port>` or `localhost:<port>` (blocks DNS rebinding). Any `Origin` must be the server's own; a `POST` needs that `Origin` and `Content-Type: application/json`. Everything else gets 403, and no CORS headers are ever sent. Responses carry `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
- Add folder runs `osascript choose folder` on the server. The Dirs panel also shows an absolute-path text box in the web build.
- Connection cap: plain HTTP/1.1, so the browser allows 6 open connections to the server across all tabs. Each tab holds one for its event stream and each ▶ Run holds one until the agent finishes. Past 6, new requests wait silently. Fix when it bites: one SharedWorker owning the event stream, or HTTP/2 (needs TLS).
- Missing compared with the desktop app: PageFind (the browser's ⌘F works instead), `theme:set-native`, application menu, auto-update, native window chrome.

### 4.9 Renderer store — `src/stores/`

- `projects.ts`: the Pinia store (state, board writes, public actions). Agent and GitHub actions are one-line delegates to the helpers below, so the store's API is unchanged.
- `agentRuns.ts`: auto-run lanes (terminal + headless), ticket worktrees, deferred and full-auto handoffs, ▶ Run, retries, run reconciliation and Resume.
- `githubSync.ts`: GitHub issue pulls (manual + auto), PR status refresh per ticket and per board, repo stats fetch.
- `release.ts`: whether a project can release, and its latest run, fed by `release:progress` events.
- Tests mirror the split: `projects.test.ts`, `agentRuns.test.ts`, `githubSync.test.ts`, sharing `projectsApiMock.ts` + `projectsStoreHarness.ts`.

### 4.10 Shared types and styles — `src/shared/`, `src/styles/`

- `src/shared/projectTypes.ts` is a barrel only. The types and pure helpers live in domain modules beside it: `projects.ts`, `tickets.ts`, `board.ts`, `moveRules.ts`, `agents.ts`, `autoRun.ts`, `orchestrator.ts`, `github.ts`, `preferences.ts`, `boardWrites.ts`, `graph.ts`, `machines.ts`. `release.ts` (release types and wording) is imported directly. Runtime imports only point up that order, so there are no cycles.
- `src/styles/index.css` imports the per-area stylesheets in order: `base.css`, `dashboard.css`, `toasts.css`, `modal.css`, `board.css`, `ticket-modal.css`, `panels.css`, `release.css`. Lane settings modal rules live in `ticket-modal.css`.

## 5. Known quirks

Things in the code worth knowing, or fixing:

- **The Scan button's tooltip is wrong.** It says a `.git` must be present, but the scanner accepts any of 9 markers (see 4.1).
- **"N open" on the Dashboard links to `/pulls`,** but the count is GitHub's `open_issues_count`, which counts issues and PRs together.
- **Deleting a ticket doesn't ask for confirmation,** and there's no undo.
- **Skip in the first-launch modal lasts only until the app reloads.** The modal comes back on the next launch until a scan succeeds or a scan directory is added.
- **Hiding then un-hiding a project resets its status to `unknown`.** Its previous status isn't restored.
- **Background agent runs can't be cancelled.** They time out after 30 minutes.
- **There's only one user ("Local").** The assignee features and per-user preferences are built for more users, but there's no screen for adding them.
- **Custom agents can only be added by editing state directly.** There's no screen for it.
- **Nothing lists archived projects.** The only way to restore them is to re-add their folder by its path.
