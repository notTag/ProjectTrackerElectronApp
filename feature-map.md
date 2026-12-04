# Project Tracker — Feature Map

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
- The window title is "Project Tracker". Before the page paints, the window background is `#f7f7f2`.
- The native title bar is hidden. Each view draws its own themed title strip, and the macOS window buttons (close, minimize, zoom) sit inside it at (12, 17).
- The title strip is 48px high, stays pinned to the top while the page scrolls, and is the window's drag handle: the title and any empty gap drag the window, the button cluster does not. Its content starts 80px from the left edge to clear the window buttons. Title-strip buttons are 28px high. (`.titlebar` in `src/styles/base.css`)
- Narrow windows: title-strip and filter-bar labels never wrap. The title strip's name gives up space first: it shrinks with an ellipsis. Below 1180px the title-strip buttons use tighter padding. The board's filter bar drops controls to a second row instead of squeezing them. (`.titlebar-title`, `.titlebar-actions`, `.board-filters` in `src/styles/`)
- Hardware acceleration is off. Some Apple Silicon GPUs scrambled the text in packaged builds.
- Clicking the Dock icon reopens the window if every window was closed. On macOS, closing all windows doesn't quit a packaged app. On other platforms, and in a dev run (served from the Vite dev server), closing the last window quits.
- The Dock icon and the About panel icon come from `assets/app-icon.png`.
- If the database can't be opened at launch, no window opens. A native error box titled "Project Tracker could not open its database" shows the database path, the reason, and "The file was left untouched. The app will quit; move the file aside to start fresh, or restore a backup, then reopen it." The app then quits. The file is never moved or changed.

### 1.2 Application menu

| Menu | Items |
|------|-------|
| Project Tracker | About, Services, Hide, Hide Others, Show All, Quit |
| File | Back Up Database Now (reveals the new snapshot in Finder), Show Backups in Finder, Close |
| Edit | Undo, Redo, Cut, Copy, Paste, Select All |
| View | Reload, Force Reload, Toggle DevTools, Reset Zoom, Zoom In, Zoom Out, Toggle Full Screen |
| Window | Minimize, Zoom, Bring All to Front |

- The first menu's items read **About Project Tracker**, **Hide Project Tracker** and **Quit Project Tracker**; every other item uses the standard macOS role label and shortcut.
- Separators: in the first menu after About, after Services and after Show All; in File before Close; in Edit after Redo; in View after Toggle DevTools and after Zoom Out; in Window before Bring All to Front.
- **Show Backups in Finder** opens the snapshots folder, creating it first if it doesn't exist yet. A failed backup shows a native error box titled "Backup failed"; a failure to open the folder shows one titled "Could not show backups". Both carry the underlying error message.

### 1.3 Routing

- Hash-based routing, so reloading the packaged app never shows a blank screen.
- `/` is the Dashboard and `/board/<url-encoded project path>` is a project's Board.

### 1.4 Find on page (⌘F / Ctrl+F) — `src/components/PageFind.vue`

- ⌘F or Ctrl+F (without Shift) opens a find bar, focuses it and selects any existing text. The bar floats at the top right (60px from the top, 20px from the right) above everything else, modals and toasts included. The last query is kept while the app runs: reopening the bar shows it selected and searches for it again at once. Pressing ⌘F while the bar is open re-focuses and re-selects the input. Desktop app only; the web build leaves the browser's own find in place.
- The search runs 100 ms after you stop typing and uses Chromium's built-in find-in-page through IPC. Typing starts a new find session; Enter and the arrows step the current one, and the bar's own input is never counted as a match.
- The input's placeholder is "Find on page…". Next to it the bar shows a live "N of M" count: empty while the input is empty, "0 of 0" when nothing matches. The count leaves out the bar's own input, and a step that would land on the bar's own input skips on to the next page match. Buttons, left to right: **↑** (tooltip "Previous match (Shift+Enter)"), **↓** (tooltip "Next match (Enter)"), **×** (tooltip "Close (Escape)").
- Enter goes to the next match and Shift+Enter to the previous one. The ↑ and ↓ buttons do the same and are disabled when nothing matches. Stepping with Enter or the arrows inside the 100 ms typing delay starts the search for the new text straight away instead of stepping the old one. Clearing the input stops the find and removes the highlights.
- Chromium moves focus off the input when it jumps to a match. Until the input gets focus back, Enter and Shift+Enter pressed on the page body still step, and other typing goes back into the input.
- Chromium's find also collapses the input's caret, which leaves macOS typing dead until the caret is set again. Every find result, and clearing the query, re-focuses the input and puts the caret back where the user left it, and characters typed while a find is running are inserted by the bar itself. Stopping the find uses `keepSelection`, because `clearSelection` wipes the caret of whatever input has focus.
- Escape or × closes the bar, clears the highlights and puts focus back where it was.
- The bar closes itself when you switch views.
- While the bar has a query, virtualized lanes mount every card so off-screen tickets match; closing the bar re-virtualizes (`src/pageFind.ts`).

### 1.5 Theme picker — `src/components/ThemePicker.vue`

Shown in the Dashboard title strip.

- A dropdown labeled "Theme" that shows the name of the current theme.
- 17 themes from `@nick_tag_tech/themes`, grouped under a **light** heading and then a **dark** heading. Each row has an accent-color swatch and the theme name. The default is **Solarized Light**.
  - light: Solarized Light (`solarized-light`, accent `#AC9D57`), Light High Contrast (`hc-light`, `#0F4A85`)
  - dark, in this order: SynthWave '84 (`synthwave-84`, `#ff7edb`), Dark Modern (`dark-modern`, `#0078D4`), Dark+ (`dark-plus`, `#0078D4`), Monokai Dimmed (`monokai-dimmed`, `#3655b5`), Red (`red`, `#ff6666`), Solarized Dark (`solarized-dark`, `#2AA198`), Dark High Contrast (`hc-dark`, `#FFA500`), Noctis (`noctis`, `#009999`), Gruvbox Theme (`gruvbox`, `#d79921`), Bear Theme (`bear`, `#e6844f`), Lunar Pink Theme (`lunar-pink`, `#a7097a`), Theme + (`theme-plus`, `#61afef`), Claude Code (`claude-code`, `#d97745`), Codex (`codex`, `#4cc9f0`), Hermes (`hermes`, `#10a37f`)
- Hovering a theme previews it across the whole app and highlights that row. Moving the pointer off the menu, clicking outside it, or clicking the trigger again reverts the preview. The trigger keeps showing the saved theme's name during a preview, and is highlighted while the menu is open.
- Clicking a theme applies it and closes the menu. A ✓ marks the saved theme, not the previewed one.
- Only a clicked choice is saved, never a hover preview. It goes to SQLite `user_settings` key `theme` (per user), so it survives restarts, dev-server port changes and dev ↔ packaged builds. `localStorage` key `project-tracker-theme` is kept only as a first-paint cache; on boot the DB theme wins, and an existing localStorage theme is adopted into an empty DB once. Unknown ids fall back to the default. Nothing is saved until project state has loaded. With no theme in the DB and no valid cached theme, the DB stays unset until the user picks one. A DB theme id this build doesn't know shows the default but is left in the DB untouched. A theme changed by another process is picked up on the next state refresh (1.8), unless a save of the user's own pick is still in flight. (`useThemePersistence` in `src/stores/theme.ts`)
- macOS draws the window buttons light or dark to match the theme type, so they stay readable on dark themes.

### 1.6 Open In picker — `src/components/OpenInPicker.vue`, `src/shared/openInTargets.ts`

Shown in both title strips.

- A dropdown labeled "Open In" that shows the selected app. The menu lists the apps in the order below, with a ✓ on the selected one. Clicking an app selects it and closes the menu; clicking outside closes it. The trigger is highlighted while the menu is open.
- Choices: **Warp** (the default), **Terminal**, **Ghostty**, **iTerm2**, **Cursor**, **Zed** and **VSCode**.
- The 4 terminals can run a ticket's command. The 3 editors only open the folder, and any command goes on the clipboard.
- The choice is stored in `localStorage` under `project-tracker-open-in`, so it is per machine, not per user or board. A saved id that's no longer valid falls back to Warp.
- Every "Open" and "Run in…" button in the app uses this choice.
- A folder is opened with macOS `open -a <app> <folder>`. App names passed to it: Warp, Terminal, Ghostty, iTerm (for iTerm2), Cursor, Zed, Visual Studio Code. (`electron/openIn.ts`, `electron/launchers.ts`)
- Only folders inside a scan directory can be opened; anything else is refused with an error banner. An unknown app id is refused too ("Unknown open-in target: <id>").
- Notices:
  - "Opening in <App>." for a plain folder open
  - "Opening in <App>. The agent command is on your clipboard — paste it to run." when an editor was given a command
  - "Running the agent command in <App>." when a terminal ran it
- If the launch fails (for example the app isn't installed), `cd '<path>'` goes on the clipboard (single-quoted; a `'` inside the path becomes `'\''`) and the notice reads "<App> could not be opened. Copied cd '<path>' to the clipboard."
- Each launch clears the previous notice first, so the same notice twice in a row still gets a fresh 30 seconds.

### 1.7 Notices and errors

Overlay toasts in the top-right corner, just below the title strip, in both views (`src/components/MessageBanners.vue`). They float over the content, so showing one never pushes the board down.

- A red **error** banner and a neutral **notice** banner. There is one error slot and one notice slot: a new error replaces the old error and a new notice replaces the old notice; nothing queues. When both show, the error is on top with the notice 8px below it.
- The stack is fixed 56px from the top and 16px from the right, `min(360px, window width − 32px)` wide, above modal backdrops and below the find bar. The gap between banners lets clicks through to the page. (`src/styles/toasts.css`)
- The error banner uses the theme's destructive color (text, plus a 14% tint over the surface color). The notice uses normal text on an 18% cyan-accent tint. Both are opaque.
- Each banner has a **×** button (tooltip "Dismiss") at its top right. Banners fade in and out over 300 ms, or switch instantly when the system asks for reduced motion.
- Long text wraps anywhere, and line breaks in the message are kept.
- Notices close on their own 30 seconds after they appear (timer in `src/App.vue`, so switching views doesn't restart it). A new notice restarts the 30 seconds. Errors stay until you close them.
- Every store action reports here: scans, saves, GitHub calls, Open In, Auto Run and agent runs.
- Starting a scan or a **Refresh GitHub** clears both the current error and the current notice. Loading state when a view opens clears the error. Open In clears the notice. A failed state load shows the failure as an error banner.

### 1.8 Picking up outside changes

`src/App.vue` and `electron/storage/stateRepository.ts`.

- The main process checks SQLite every 10 seconds (`PRAGMA data_version`) for writes from other processes, such as a second app instance or the `sqlite3` CLI, and tells the window when it finds one.
- The window also refreshes when it regains focus.
- Both refreshes are skipped while an input, textarea, select or editable element has focus, so text you're typing is never replaced. "Has focus" means the focused element itself is an `input`, `textarea`, `select` or `[contenteditable]`. A skipped refresh is dropped, not retried, so the change arrives with the next poll hit or focus. The 10-second check runs only while the window is open.
- Focusing any field in the ticket modal triggers a refresh before you start typing.
- Refreshes wait behind any pending saves so they don't conflict with them.

### 1.9 Auto-update — `electron/autoUpdate.ts`

- Packaged builds only. On launch, electron-updater checks GitHub releases for `notTag/ProjectTrackerElectronApp`.
- An update downloads in the background and is installed when you quit. macOS shows a notification when it's ready.
- A failed check (offline, no release published) is logged and otherwise ignored, so the app still launches.
- Publishing a release (`bun run release`): `scripts/ensure-release-draft.mjs` creates or reuses the draft for `v<version>` before electron-builder uploads, so the dmg, zip, zip `.blockmap` and `latest-mac.yml` land on one release. Artifact names have no spaces, so the `.blockmap` name matches the zip.

---

## 2. Dashboard view (`/`)

Source: `src/views/DashboardView.vue`, with `src/components/ProjectToolbar.vue`. State is loaded from SQLite when the view mounts.

### 2.1 Title strip

From left to right. The title sits at the left; everything else is one cluster at the right edge.

| Control | Behavior |
|---------|----------|
| **Project Tracker** title | Static |
| **Offline Mode** badge | Shown only while the machine has no network interface up (`navigator.onLine` is false; it follows the browser's `online` / `offline` events, so a captive portal doesn't trigger it). Outlined in the danger color. Tooltip: "No network. Local boards and tickets still work; GitHub features wait for a connection." Not clickable (`src/components/OfflineBadge.vue`) |
| **📊 Metrics** | Toggles a popover table for exactly the projects the filtered list shows (`src/components/MetricsPanel.vue`): tickets closed and PRs merged per time window, PRs open, agents running, plus a totals row. Details below the table |
| **Open In** picker | See 1.6 |
| **Theme** picker | See 1.5 |
| **Add** | Opens the native folder dialog (title "Choose a project folder", folders only, single selection, can create a folder). Cancelling does nothing. Choosing a folder adds it to the scan directories, saves, then rescans every scan directory. A dialog failure shows as an error banner. Disabled while a scan is running |
| **Dirs** | Shows or hides the Scan directories panel (2.2) |
| Scan progress + **Cancel** | Only while a scan runs. Muted text to the left of **Cancel** shows "Scanned N folders" ("Scanned 1 folder" in the singular) followed by the folder being read. The text is at most 320px wide on one line; the folder path ellipsizes and the full path is the tooltip. Before the first progress update it reads "Scanning..." with no path. **Cancel** stops the scan, saves nothing (the previous list, scan directories and issues stay as they were, including a folder passed in from the first-launch modal), clears any error, and shows the notice "Scan cancelled." |
| **Scan** / **Scanning...** | Rescans every scan directory. Disabled while scanning or when there are no scan directories. Tooltip: "A '.git' must be present in order for the project to appear." (see 5). On finish the notice is "Scan found N projects." ("1 project" in the singular), or "Scan finished with N issues." ("1 issue") when any folder failed; the failures then list in the Scan issues panel (2.7). A scan that throws shows its message as an error banner and saves nothing. Only one scan runs at a time |

**📊 Metrics** popover:

- Headed **Metrics** with a **↻** button (tooltip "Pull fresh numbers", disabled while loading). The **📊 Metrics** button is highlighted while the popover is open. Clicking outside closes it.
- Table columns: **Project**, **Closed** (Today, 7d, Month, Year), **PRs open**, **PRs merged** (Today, 7d, Month, Year), **Agents**. One row per project in the filtered list, ordered by project folder name whatever the list's sort; the project cell shows the folder name with the full path as tooltip.
- Windows, all in local time: **Today** = since local midnight; **7d** = the last 7×24 hours, rolling; **Month** = since the 1st of the current calendar month; **Year** = since 1 January. PR numbers are GitHub search counts for the repo: open PRs, and PRs merged on or after each window start (`electron/metrics.ts`).
- A project with no GitHub repo, or whose PR fetch failed, shows one "—" across the five PR cells; its tooltip is "No GitHub repo", the fetch error, or "PR fetch failed". **Agents** shows "—" with tooltip "Could not list processes" when processes can't be listed.
- A **Total** row sums every column (Dashboard only, and only when there are rows). Its PR cells collapse to "—" (tooltip "A repository failed to load") when any repo's fetch failed; projects without a repo don't block the total. Its Agents cell is "—" when any row's is.
- Under the table, one line per project with no closing lane: "No closing lanes set on <name> (lane ⚙ → "Counts as closed")."
- States: "Loading…" while loading, the error message when the load fails, "No projects match the current filters." for an empty list. Rows are cleared the moment a load starts or the filtered list changes, so stale numbers never show.
- Follows every list filter (metric tiles, status, priority, search, hidden) through the shared `projectMatchesFilters` (`src/shared/projectFilters.ts`). While open it reloads 300 ms after the filtered list last changed, and each time it is opened.
- Open state is stored per view and per machine in `localStorage` (`metrics-panel-open:dashboard`, value `1` or `0`). A popover left open reopens and reloads the next time the Dashboard mounts; closing it by clicking outside stores it as closed.

### 2.2 Scan directories panel (toggled by Dirs)

- The panel sits at the top of the page content, above the metric tiles, under the heading **Scan directories**. It is closed each time the Dashboard opens; **Dirs** has no highlighted state.
- Each scan directory is a row with a **×** button on the left (tooltip "Remove <path>") and the path in code formatting, in the order the directories were added.
- **×** opens a dialog with the small heading "Remove scan directory", the title "Would you like to delete this item?", the path in code formatting, and **Cancel** and **Delete** (danger-styled). Escape or clicking the backdrop cancels. **Delete** closes the dialog and saves at once; no scan runs.
- Despite the label, **Delete** only archives. Nothing is destroyed:
  - the directory leaves the scan list
  - its projects stay in SQLite with `projects.archived = 1`, along with their notes, status, priority, Hidden and Third-party marks and ticket boards
  - archived projects are hidden from every view and count, and rescans keep them
- **Add** on the same folder, or a folder that contains it, restores those projects as they were.
- Projects still covered by another scan directory are left alone. For example, a project under both `/a` and `/a/b` stays visible when only one of them is deleted.
- When the list is empty the panel shows "No scan directories selected."

### 2.3 Notices and errors

See 1.7.

- Dashboard notices: "Scan found N projects." / "Scan found 1 project."; "Scan finished with N issues." / "Scan finished with 1 issue."; "Scan cancelled."; "Updated GitHub data for <folder name>."; the Open In notices (1.6).
- Dashboard errors: "Scan failed for <path>: <message>" (first-launch scan only, 2.8); "This project has no linked GitHub repository."; the GitHub messages in 2.6; any other failure's own message.

### 2.4 Metric tiles

Eight clickable counters in one row of 8 equal columns, in the table's order. Each shows its label above a large number. Counts always cover every non-archived project and ignore the current filters. Only one tile is selected at a time; the selected tile is filled with the accent color.

Clicking a tile replaces both the status and the priority filter with the tile's own (table below); clicking the selected tile again deselects it and clears both. Tiles never touch the search box or the sort.

| Tile | Counts | Clicking it |
|------|--------|-------------|
| Total | every project | clears the status and priority filters |
| Visible | projects that aren't hidden | clears the status and priority filters |
| Active | status = active | sets the status filter to Active and clears the priority filter |
| Ongoing | status = ongoing | sets the status filter to Ongoing and clears the priority filter |
| Completed | status = completed | sets the status filter to Completed and clears the priority filter |
| High Priority | priority = high and not hidden | sets the priority filter to High and clears the status filter |
| Third Party | third-party and not hidden | clears the status and priority filters and shows only projects on the third-party list (hidden ones left out) |
| Hidden | status hidden or path in the hidden list | sets the status filter to Hidden and clears the priority filter. This lists projects whose status is hidden; a project that is only on the hidden list with another status is counted by the tile but not listed |

**Total** and **Visible** list the same projects: with no status ticked, hidden projects are left out, so **Total**'s number can be higher than the cards it shows.

Ticking or unticking a box in the **All Statuses** or **All Priorities** dropdown deselects the tile and keeps the filters as they now stand; deselecting **Third Party** this way also drops its third-party-only rule. Typing in the search box, changing the sort or flipping Asc/Desc leaves the tile selected.

**Active** is selected when the Dashboard opens, and again each time you come back from a board, since the view remounts.

### 2.5 Toolbar (search, filter, sort)

From left to right:

- **Search box** (a search-type input, placeholder "Search projects, paths, notes"). The list filters on every keystroke. A project matches when the typed text, taken as one literal string (spaces included, not trimmed, case ignored), appears in its display name, folder name, path or notes. Search combines with the status, priority and third-party filters: a project must pass all of them.
- **All Statuses** dropdown: a checkbox for each status (Active, Ongoing, Paused, Completed, Archived, Hidden, Unknown). The button reads "Any" when nothing is ticked, otherwise "N selected" ("1 selected" for one), and is highlighted when a status is selected.
- **All Priorities** dropdown: checkboxes for High, Medium, Low and None, labeled the same way.
- Clicking a dropdown's button opens or closes its menu; the menu stays open while boxes are ticked, and both menus can be open together. Ticked values within one dropdown are OR-ed; the two dropdowns are AND-ed.
- **Sort** select: Priority (the default), Alphabetical, or Status. Highlighted when it isn't Priority.
  - Under **Desc** (the default): Priority runs high, medium, low, none; Status runs active, ongoing, paused, completed, archived, hidden, unknown; Alphabetical runs Z to A by display name. **Asc** reverses each.
  - Ties are broken by display name, and the direction applies to the tie-break too: A to Z under Asc, Z to A under Desc. So the default view (Priority, Desc) lists each priority group Z to A.
  - Names compare with the locale's collation (`localeCompare`).
- **Asc / Desc** button: shows the current direction ("Asc" or "Desc"), Desc by default, flips on click. Highlighted when it reads Asc.
- **Clear**: empties the search box, both dropdown filters and the metric tile. It leaves the sort field and direction alone. Highlighted when any of those four is set, disabled otherwise.
- Clicking outside the toolbar closes both dropdowns.
- Hidden projects are left out unless Hidden is ticked in the status filter.
- Nothing in the toolbar is saved. Search, filters, sort, direction, the open Dirs panel and the expanded card all reset each time the Dashboard opens (launch, reload, or coming back from a board), with the **Active** tile selected again.

### 2.6 Project list

- The list is a grid of cards with a 14px gap. The column count follows the window width: as many equal columns as fit with each card at least 460px wide (1 column at the minimum window width, about 2 at the default 1280px, 3 or more on wide windows). (`src/styles/dashboard.css`)
- Only one card is expanded at a time; expanding another collapses the first. The expanded card spans the full row at any column count.
- Before drawing, an expanded card at an even position in the sorted list (2nd, 4th, 6th…) moves one place earlier, ahead of the card before it. This is the right-hand card of a row when there are two columns; the rule is the same at every column count.
- Cards show a pointer cursor and an accent border on hover.

#### Collapsed card

- **Display name**: the project's path relative to its scan directory when that relative path has more than one segment (for example `apps/web`), otherwise the folder name. When several scan directories contain the project, the longest one is used. A project under no scan directory shows its folder name.
- **Full path** in code formatting.
- **Action buttons**, top right; neither expands the card:
  - **▤** (tooltip "Open ticket board") opens the project's Board (section 3).
  - **⌁** (tooltip "Open in <App>", naming the Open In choice) opens the project folder in that app. Notices and the failure fallback are in 1.6.
- **Tags**, as lowercase pills in this order: the source value (`first-party` or `third-party`), the status value (`active`, `ongoing`, …), "<priority> priority" (for example "high priority", "none priority"), then where present the package manager (`bun`, `pnpm`, `yarn` or `npm`), `git`, `package.json` and `readme`.
- **GitHub row**:
  - Clicks inside the GitHub row never expand or collapse the card.
  - **GitHub** link to the repo in the system browser, or "No GitHub repo".
  - **Refresh GitHub** button, shown only when the project has a GitHub URL. It fetches the repo's metadata, using a token so private repos work. While it runs the button reads "Updating..." and is disabled; several projects can refresh at once. On success the data is saved with the project (so it's there after a restart) and the notice is "Updated GitHub data for <folder name>."
  - Nothing is fetched until the button is clicked; until then the row shows only the link and the button.
  - Once fetched, the row shows:
    - ⎇ default branch (tooltip "Default branch")
    - **N open** (tooltip "View open pull requests"), linking to `<repo URL>/pulls`; the count is GitHub's `open_issues_count`
    - ★ stars (tooltip "Stars") and ⑂ forks (tooltip "Forks")
    - "pushed <date>" (tooltip "Last push") with the date in the system locale's short form, for example "Dec 4, 2026"; left out when GitHub reports no push date
  - GitHub errors show as an error banner, matched in this order (`electron/githubRequest.ts`):
    - no response within 10 seconds, or no connection at all: "Offline Mode"
    - 401 with no token: "GitHub needs a sign-in for this. Run gh auth login or set GITHUB_TOKEN."
    - 404 with no token: "Repository not found. If it is private, sign in with the GitHub CLI (gh auth login) or set GITHUB_TOKEN."
    - 404 with a token: "Repository not found on GitHub."
    - 401 with a token: "GitHub rejected the token. Re-run gh auth login or update GITHUB_TOKEN."
    - 403: "GitHub rate limit reached. Try again in a while."
    - any other non-2xx: "GitHub request failed (HTTP <status>)."
  - Token lookup order: `GITHUB_TOKEN`, then `GH_TOKEN`, then `gh auth token`, trying `gh` on the PATH, `/opt/homebrew/bin/gh`, then `/usr/local/bin/gh` (5-second limit each). A token, once found, is kept until the app quits; a missing token is looked up again on every call. (`electron/github.ts`)
  - **Offline**: every local feature keeps working. An "Offline Mode" badge shows in the header bar while the network is down. Manual GitHub actions say "Offline Mode"; background pulls on board open (issues, PR states) stay silent and retry on the next board open.
- Clicking the card outside its buttons, GitHub row, tab bar and tab content expands or collapses it. Escape collapses the expanded card; when the remove-directory dialog is open, Escape closes that dialog first and leaves the card alone.
- An expanded card shows three tabs: **Details** (selected the first time a card is expanded), **README** and **Metrics**. Each card remembers its last tab until the Dashboard is left.

#### Expanded card, Details tab

- **Status** select with the 7 statuses. Choosing Hidden adds the path to the hidden list, and choosing anything else removes it.
- **Priority** select: High, Medium, Low, None.
- **Notes** textarea (placeholder "Notes"). It saves when the field loses focus with changed text.
- **Third-party** checkbox: adds the path to or removes it from the third-party list.
- **Hidden** checkbox: ticked when the status is hidden or the path is on the hidden list. Toggling it adds the path to or removes it from the hidden list, and sets the status to unknown if it was hidden, otherwise to hidden.
- Status, priority and both checkboxes save at once on change. A project hidden while Hidden isn't ticked in the status filter leaves the list straight away.

#### Expanded card, README tab

- Reads the first `README*` file in the project folder, ignoring case. It's read when the **README** tab is clicked. A README that was found is kept until the app reloads; a missing README or a failed read is tried again on the next click of the tab.
- States: "Loading README...", an error message (in the destructive color), "No README found.", or the rendered file with its filename above it.
- The panel is at most 520px high and scrolls.
- A small built-in renderer handles headings (#, ## and ###), bullet lists, fenced code blocks, inline code, bold, italics and http(s) links. Output is sanitized with DOMPurify.
  - Line by line: a line starting with three backticks opens or closes a code block (the language tag is ignored, content is shown verbatim); `#`, `##` or `###` plus a space makes an h1–h3; a line starting `- ` or `* ` is a bullet (no nesting, no numbered lists); a blank line ends a list; every other non-blank line is its own paragraph.
  - Inline: `` `code` ``, `**bold**`, `*italic*`, `[text](http(s)://url)`. All other markdown and any raw HTML show as plain text. Links open in the system browser.

#### Expanded card, Metrics tab

- `src/components/CardMetrics.vue`, loaded each time the card is expanded, whichever tab is showing; switching tabs doesn't reload it. States: "Loading metrics…", the error message, or "No metrics returned for this project".
- Two bar charts (plain CSS bars), **Tickets closed** and **PRs merged**, each with four bars labeled Today, 7d, Month, Year (windows as in 2.1) and the count above each bar. Bar height is the count as a share of that chart's largest count; a non-zero count is at least 2px high and a zero count has no bar.
- Without a closing lane the first chart is replaced by "No lane counts as closed — set one in lane settings". Without PR numbers the second is replaced by "No GitHub repo" (muted), or the fetch error or "PR fetch failed" (in the error color).
- Tiles: **PRs open** (only when PR numbers loaded) and **Agents running** ("—" with tooltip "Could not list processes" when processes can't be listed). Below: "Updated <local time of the load>".
- **Agents running** (here and in the 📊 panel) = distinct tickets with a live app-launched agent, i.e. a `claude`/`codex`/`hermes` process whose args carry the ticket session name `--name <N>-<Lane>`, attributed to the project (worktrees included) by cwd (`electron/metrics.ts`). Orchestrators, `codex app-server` daemons, manual and headless sessions don't count; agents without `--name` support (Codex, Hermes) aren't counted either.

#### Empty state

When no project passes the filters, a centered panel spanning the full grid shows the heading "No projects match the current view." and the line "Adjust filters or add another scan directory."

### 2.7 Scan issues panel

- Shown below the project list, under the heading **Scan issues**, when the last saved scan recorded failures. Each row shows the path in code formatting and the error text beneath it, such as permission denied, path missing, or "Path is not a directory." The list is saved with the scan, so it stays until the next successful scan replaces it; it has no dismiss button.

### 2.8 First-launch modal

- Shown when there are no scan directories, nothing has been scanned, and the snapshot holds at most the single seed project.
- Small heading "First launch", title "Choose your projects folder", body "Select the folder where your local projects live. You can skip this and use the seed snapshot until you scan."
- **Path input** (placeholder `/Users/you/Code`): a path can be typed or pasted. **Browse** opens the native folder dialog and fills the input.
- Neither Escape nor a click on the backdrop closes the modal.
- **Skip** closes the modal until the Dashboard is next opened; it comes back on the next launch (or on returning from a board) while the first-launch conditions still hold. The seed project `sample-app` stays visible.
- **Scan Folder** / **Scanning...** is disabled while the input is empty or a scan runs. It scans the entered path; the folder joins the scan directories only when the scan is saved.
  - While it runs, the same progress text and **Cancel** button as the title strip replace **Skip**. Cancelling keeps the modal open and adds nothing.
  - On success the modal closes and the usual scan notice shows.
  - If the scan finds no projects and has failures, nothing is saved, the error banner reads "Scan failed for <path>: <message>" for the first failure, and the modal stays open so you can try again.
  - A scan that finds no projects and has no failures counts as success: the folder is saved as a scan directory and the modal closes.

---

## 3. Board view (`/board/:projectPath`)

Source: `src/views/BoardView.vue` (orchestration), `src/components/board/` (titlebar, filters, lanes, modals) and `src/components/TicketGraph.vue`. The board files are split by job: `board/LaneSettingsModal.vue` (3.9), `board/TicketModal.vue` and `board/NewTicketModal.vue` with shared attachment logic in `board/ticketImages.ts` (3.8, 3.6), `board/ConfirmDeleteModal.vue`, and the composables `board/useLaneDrag.ts`, `board/useLaneResize.ts`, `board/useTicketDrag.ts` and `board/useBoardFilters.ts`; shared state reaches them through `board/boardContext.ts`. There is one board per project. A new board starts with lanes **Idea, PRD, In Development, In PR, In Dev, In QA, In Production**, plus a virtual **No status** column that always exists.

### 3.1 Title strip

From left to right:

| Control | Behavior |
|---------|----------|
| **Project name** title | The project's folder name, or the last part of its path. Ellipsizes when long |
| **Open In** picker | Right of the title; its menu opens rightward. See 1.6 |
| **⌁ Open** | Right of Open In. Opens the project folder in the Open In app |
| **← Projects** | Back to the Dashboard. Escape does the same when no modal is open |
| **Workflow** picker | Shows the active workflow (a named set of swim lanes with all their settings and prompts; every board starts with **Development Workflow**; boards whose built-in workflow was stored as "Default" are renamed on startup unless the name is taken). Lists the board's workflows, the active one checked; picking one swaps the board's lanes (asking first when there are unsaved lane edits, see 3.3). A dot after a name marks unsaved lane edits. Tickets keep their lane id: one whose lane only another workflow has is hidden until you swap back or move it; one whose lane is in no workflow shows under No status. The trigger reads "Workflow **<name>**" (tooltip "Switch swim lane workflow"); the menu closes on outside click, Escape, a pick, or when an agent starts running. **Clone workflow** sits under a divider below the list and asks for a name (required, unique on the board; rules below the table), copies the current lanes (unsaved edits included) under the same ids, and makes the copy active; the source's stored copy is unchanged. Disabled, with a tooltip, while a lane is launching or a ticket agent is running on the board. Stored in `workflows` and `projects.active_workflow_id`, shared by all members |
| **+ Ticket** | Opens the New ticket modal (3.6) in the first lane, or No status if there are no lanes |
| **⇣ Pull issues** / **Pulling…** | Imports the repo's open GitHub issues (3.10). Disabled when the project has no GitHub URL (tooltip "This project has no linked GitHub repository") and while a pull is running (the label reads **Pulling…**). Otherwise the tooltip is "Import open GitHub issues as tickets" |
| **+ Swim lane** | Opens the New swim lane modal (3.7) |
| **⚙ Settings** | Toggles the floating Settings panel (see Settings panel below). A sidebar lists, under a **Board Settings** heading, **Display** (3.5) and **Metrics** (the Dashboard's panel (2.1) for this project only, inline), then under a **UI Settings** heading, **UI Settings**; the selected one shows on the right. Headings aren't clickable or focusable. The selection lasts for the app session, never saved |

- Tooltips: ⌁ Open "Open in <Open In app>", ← Projects "Back to projects", + Ticket "What you want to build", + Swim lane "Create swim lane", ⚙ Settings "Settings". The title falls back to "Board" when the path has no last segment. The Offline Mode badge (2.6) sits left of ← Projects.
- **Escape** on the board does one thing per press, first match wins: cancel a lane drag; close an open menu inside the Ticket modal or Lane settings modal; back out of a delete confirm (ticket, then lane) leaving the modal under it open; close every open modal; close the Swim lane filter popover; close the Settings panel; blur the filter text box (text kept); otherwise go back to the Dashboard.
- **Workflow names** are trimmed and compared ignoring case. The name field (placeholder "Workflow name") sits inline with its submit button and Enter submits. The button is disabled with tooltip "Name the workflow." while the field is empty and "A workflow with that name already exists." when the name is taken; otherwise it reads "Copy the current lanes into a new workflow" (Clone) or "Make a new workflow with no lanes" (Create).
- **Agents-running tooltip**, on every workflow control that is blocked while something runs: "<Action> is unavailable while agents are running on this board: <items>. Changing workflows now would move lanes out from under them. Try again once they finish." Action is one of Create, Save, Clone, Switching workflows, Get update, Adding a workflow. Items list launching lanes first (`<lane> lane (starting)`), then tickets in board order (`#<number> <title>`, trailing periods dropped), comma-separated; after 5 items ", and N more". With nothing to list, the ": <items>" part is dropped. (`src/shared/board.ts`)

### 3.2 Notices and errors

See 1.7. Board notices include:

- "Imported N issues into X (M already on the board)." Pull results and pull errors ("X: <message>") name the project, so a pull that finishes after you switch boards isn't mistaken for the open board's.
- "Imported N issues into X, moved N to <lane>, removed N closed, kept N closed with local work." (only non-zero parts); a sync with no imports reads "X: Moved N to <lane>, …"
- "Auto Run opened N tabs in X."
- "Moved #N to <lane>." once per ticket a completion move carried (3.8 Next Lane), joined with spaces when several move in one save.
- "Agent running on #N…" and "Agent finished #N."
- "Running the agent command in X."
- ⌁ Open and every Open In launch: "Opening in X."; "Opening in X. The agent command is on your clipboard — paste it to run." when a command was copied instead of run; "X could not be opened. Copied <command> to the clipboard." when the app failed to open. A failure to launch shows as an error banner.

### 3.3 Filter bar

From left to right:

- The active workflow's name (3.1 Workflow picker), as a bold label (tooltip "Browse, switch and create workflows"; it carries the unsaved dot, tooltip "Unsaved lane edits"). Clicking it opens the **Workflows** modal: a scrollable list of the board's workflows (active one ✓; click another to switch, disabled while an agent or orchestrator runs) and a row of three equal solid-bordered buttons, all disabled with the agents-running tooltip while an agent or orchestrator runs. That tooltip names the action, lists what is running and says why it is blocked (exact text in 3.1):
  - Each workflow row shows a dot when it has unsaved lane edits and, when ≥1 of the project's tickets sit in its lanes, that count (a ticket in a lane several workflows share counts in each; No status is not counted).
  - The modal is titled **Workflows**. On open, focus lands on the first workflow row. Row tooltips: "Active workflow", "Switch to this workflow", or the agents-running text. Picking another workflow closes the modal first, then switches.
  - Clicking **Create** or **Clone** replaces the three-button row with an inline form: the name field, a **Create** / **Clone** submit and **Cancel** (back to the three buttons). Submitting closes the modal, then applies. Save's tooltip is "Save the current lanes into <name>", or "No unsaved changes to save" when that is why it is disabled.
  - **Create** asks for a unique name and makes a new active workflow with no lanes (the board then shows "No swim lanes yet."). Swapping back restores the previous lanes.
  - **Save** writes the live lanes into the active workflow's stored copy (`workflows.lanes_json`), notice "Saved workflow <name>." Enabled only while there are unsaved lane edits.
  - **Clone** asks for a unique name and copies the live lanes (unsaved edits included) into a new active workflow.
  - Working copy vs store: the live `swim_lanes` rows are the active workflow's working copy. Lane edits (create, rename, prompts, Next Lane, flags, reorder, delete) save live and survive restart, but reach the stored copy only via Save. Unsaved = live rows differ from the stored copy (compared over the stored columns). Switching away (picker, this modal, Settings → Display, or Create) with unsaved edits opens a modal (`UnsavedWorkflowPrompt.vue`) titled "Unsaved workflow changes" with "<workflow> has lane edits that are not saved to the store." Buttons in order: **Cancel**, **Discard and switch** (danger), **Save and switch** (focused). Escape or a backdrop click is Cancel; Escape here never reaches the board.
  - Lane prompt files in `SwimlaneAgentPrompt/<lane>/` are shared by lane name across workflows and written on edit, not on Save: a stored workflow pointing at a prompt file sees later edits to that file.
  - ⓘ after the title explains workflows and publishing (InfoTip: hover or keyboard focus).
  - Each workflow row ends with **Publish** (**Republish** once linked, last publish time in its tooltip). Disabled while the workflow has unsaved lane edits, has no lanes, or the store holds a newer version. Publishing copies the stored lanes and their prompt files into the shared **Published Workflows** store; republishing from any linked board updates that same entry.
  - Publish tooltip: "Copy this workflow to the Workflow Store" (never published), "Published <date time>. Publish again to update the store copy." (linked), or the blocking reason: "Save this workflow's lane edits first", "Add lanes before publishing", "The store has a newer version (<date time>). Get the update first."
  - Linked boards pick up a republish when the app loads or when they switch to that workflow: store lanes and prompts overwrite theirs. A board with unpublished lane or prompt edits to it, or with an agent running, is never overwritten: the row shows **Get update** (confirm ✓; replaces local edits).
  - **Get update** sits before Publish, styled as danger. Click swaps it to ✓ (focused); clicking ✓ applies, blur or Escape cancels. Tooltip "Replace this board's lanes and prompts with the store version. Local edits to this workflow are lost." Disabled with the agents-running tooltip while anything runs.
  - Escape, backdrop click or Close dismiss the modal.
  - Below the tile, a **Published Workflows** section: every published workflow, with origin project, lane count and last update. **−** deletes the entry (boards keep their copy, unlinked); **+** adds it to this board as a new workflow without switching to it. **+** is disabled when the name is taken here, when a workflow here is already linked to it, or while an agent or orchestrator runs. Add fails if a lane's prompt folder already holds a different non-empty prompt.
    - Each row: name, then "<origin folder> · N lanes · updated <local date>" ("1 lane" singular). Hover shows four lines: "Workflow id: <id>", "From: <origin path or 'unknown board'>", "Created: <date time>", "Updated: <date time>". Empty list: "No published workflows yet. Use Publish next to a workflow." A failed load shows the error under the list.
    - **−** and **+** each swap to one ✓ (focused) that confirms; outside click, Escape or blur cancels. Tooltips: − "Delete from the store. Boards using it keep their copy."; + "Add to this board", or the reason it is disabled: "Already on this board as <workflow>", "A workflow with that name already exists.", or the agents-running text ("Adding a workflow").
  - Below that, a **Swimlane Store** section: lane presets saved from any board (global, sorted by name), each row showing its origin project and last update (hover for unique id, origin path, created and updated). Each row has **−** and **+**; either swaps to one ✓ that confirms (− deletes the entry, + adds the lane with all its settings and prompts to the end of the active workflow). Clicking elsewhere, Escape or blur cancels. **+** is disabled when the active workflow already has that lane id, or while an agent or orchestrator runs. An added lane keeps its id, drops a next lane the board lacks, and gets its prompts in `SwimlaneAgentPrompt/<lane>/` only where no file exists yet.
    - **+** is also disabled when another lane on the board already uses the same prompt folder name. Disabled tooltips: "Already in this workflow", "Another lane here already uses the "<folder>" prompt folder", "An agent or orchestrator is running on this board. Lanes can be added once it finishes." Otherwise + reads "Add to this workflow" and − "Delete from the store".
    - Row summary: "<origin folder> · updated <local date>"; hover lines "Swimlane id: <id>", "From: <origin path or 'unknown board'>", "Created: …", "Updated: …". Empty list: "No saved swimlanes yet. Use "Save to Store" in a swimlane's settings."
- **Filter tickets…** text box. It matches the ticket number (`#12`), title, description, labels and branch, ignoring case: the query is trimmed and matched as a plain substring of one lower-cased string, "#<number> <title> <description> <labels joined with ', '> <branch>". No tokenizing, so "#1" also matches #12 (`src/shared/tickets.ts`).
  - **⌘⇧F** (Ctrl+Shift+F) focuses the box and selects its text, from anywhere on the board. Ignored while a modal is open.
  - A theme-coloured **✕** shows inside the box while it has text. Clicking it empties only the text; the lane and assignee filters stay, and focus stays in the box. Escape leaves the box without clearing it. (`board/BoardFilters.vue`, `.filter-query::-webkit-search-cancel-button` in `styles/board.css`)
  - Non-blank text hides every lane with no matching tickets; the rest keep board order, and Graph view follows the same lanes. A lane shows only if it's picked in the Swim lane filter (when that narrows) and has ≥1 ticket passing every filter. Text that matches nothing shows the shown/picked lanes empty, never a blank board. Blank or spaces-only text shows all lanes. While lanes are hidden this way, lane drag-reorder and the add-lane zone are off. (`visibleLanes` / `lanesNarrowed` in `board/useBoardFilters.ts`)
- **Swim lane** multi-select popover ("All swim lanes", one lane's name, or "N lanes"): check any set of lanes to show only those columns, in board order. None checked, or all checked, shows every lane. Lanes hidden by the Display toggles aren't listed, and a pick is ignored while its lane is hidden. The popover lists No status first, then the shown lanes; the trigger is highlighted while it narrows. Closes on outside click, focus leaving it, or Escape. Ids of deleted lanes are ignored. Resets when switching to another project's board.
- **Assigned to me** toggle: shows only tickets assigned to the current user. Highlighted while on; tooltip "Show only tickets assigned to me".
- **Column toggles** for **No status (N)** and, once issues have been imported, **GitHub Issues (N)**. Each one shows or hides that column; N is the total number of tickets in it. A toggle is highlighted while its column is shown; tooltip "Hide the <name> column" / "Show the <name> column". The GitHub Issues toggle exists while the board has the lane with id `github-issues`.
- **"X of Y"** count. X = tickets passing the text and assignee filters in the columns currently shown (Display-hidden and filter-hidden lanes excluded). Y = every ticket in No status or a lane of the active workflow, hidden columns included; tickets parked in another workflow's lanes are not counted (`activeWorkflowTickets` in `src/shared/board.ts`).
- **Clear**: appears when any filter is set (any text in the box, spaces included) and resets the text, lane and assignee filters. Column toggles aren't touched.
- The text box, Swim lane filter, Assigned to me and each column toggle can be hidden from Display → **Ticket Dashboard** (3.5). Hiding one with a filter set clears that filter. Hiding a column toggle hides only the button, not the column. With the text box hidden, ⌘⇧F does nothing.
- **View switch**: a two-button slider for **Graph view** and **Swimlane view** (the default). Icon-only buttons, Graph view on the left and Swimlane view on the right (tooltips are the names); the slider sits under the active one. Switching closes any open ticket.
- The text, Swim lane and Assigned to me filters and the view switch live in memory only: nothing is saved, and leaving the board resets them (Swimlane view, no filters). When the open board changes in place, only the Swim lane picks are cleared.

### 3.4 Swimlane view

- When the board has no lanes: "No swim lanes yet." with a **Create swim lane** button.
- Otherwise the columns are No status followed by the board's lanes in order. Hidden columns and the lane filter apply.
- **"+" add zone** after the last lane, one lane wide (260 px). Invisible until hovered: a bordered **+** slides in from the right, and stays 3 s after the pointer leaves (re-entering cancels the hide). Clicking it opens the New swim lane modal (3.7). Reachable by Tab (shown on focus). Opacity-only under Reduce Motion. Hidden while any lane filter is set, and inert (but keeps its space, so lanes don't jump) during a lane drag. (`.lane-add-zone` in `board/BoardLanes.vue` / `styles/board.css`)

#### Lane column

- **Header**: lane name, count of matching tickets, and two buttons:
  - **▶ Auto Run** (3.11). Always clickable: it opens the Auto Run confirm for that lane, which handles an empty run. Tooltip "Auto Run N — one <terminal> tab per ticket, running <agent>", N = tickets that would launch.
  - **⚙** opens the Lane settings modal (3.9). Tooltip "Lane settings".
  - **Unseen results badge**: an accent pill after the count with the number of matching tickets in the lane whose agent result badge is showing and unopened (succeeded, failed, blocked or interrupted; a ticket running again is left out). Hidden at 0. Tooltip "Agent results you haven't opened yet".
  - Narrow lanes: the buttons and badges keep their size and stay inside the lane. The name gives up space first: it stays on one line and truncates with an ellipsis, with the full name on hover (`.lane-heading` in `styles/board.css`).
- Double-clicking the header or an empty part of the lane opens the New ticket modal for that lane.
- **Reordering**: drag a lane by its header to a new position, or focus the header and press Alt+← / Alt+→ to move it one column. Escape cancels a drag. No status always stays first and never stacks, and lanes can't move while any lane filter is set.
  - A drag starts after 4 px of pointer travel with the primary button; presses on the header's buttons never drag. The lane follows the pointer. No drop line shows where the drop would change nothing. Releasing outside the board area, Escape, or the lane disappearing mid-drag cancels. The move is applied at once and rolled back if the save fails. The header is focusable only when the lane can move.
  - A header double-click within 500 ms of a drag ending is ignored, and double-clicking a header button never opens New ticket.
- **Stacking**: drop a dragged header on the top or bottom third of another lane to stack it above / below that lane in the same column (horizontal drop line). Drop it on a column gap or a lane's middle third for its own column (vertical drop line), which also un-stacks a stacked lane. Alt+↑ / Alt+↓ move a lane up / down inside its stack; Alt+← / Alt+→ pull it out into its own column. Stacked lanes split the column height equally and each scrolls on its own. Stacking is layout only: Next Lane, lane pickers, + Ticket and the graph still follow flat lane order. Stored as `swim_lanes.stacks_below_previous` (`laneColumns` / `placeLaneInBoard` in `board.ts`); not kept by the Swimlane Store.
- **Resize handle** on the right edge. Width runs from 200 to 900 px (default 260). Tooltip "Drag to resize <lane>". Widths are whole pixels (rounded, then clamped). The width is saved once when you let go, per user and board (`BoardPreferences.laneWidths`, keyed by the column's top lane id); nothing is saved when it ends where it started. A stacked column's width follows its top lane: resizing any lane in the stack sets it.
- You can drop a ticket on any lane to move it there, at the drop spot. A line between cards shows where it will land.
- **Lane order**: dragged tickets keep their slot (`lane_position`, valid only in `lane_position_lane_id`), across reload and restart. Every other move (modal lane picker, Next Lane, move rules, GitHub import, agents writing `lane_id`, new tickets) lands at the bottom; unplaced tickets sort by number, so upgraded boards look unchanged (`compareLaneOrder`, `placeTicketsInLane`, `clearStaleLanePositions` in `tickets.ts`; trigger `tickets_lane_position_on_move` in `schema.ts`). A reorder within a lane doesn't stamp `updatedAt`.
  - Filtered lane: the drop lands next to the visible neighbour; hidden tickets keep their order.
  - Keyboard: focus a card (Tab), Alt+ArrowUp/Down moves it one visible slot; Enter/Space opens it.
- **Long lanes are virtualized**: a lane over 50 cards mounts only the cards within one screen of its viewport, with spacers for the rest (estimated height, replaced by measured heights). Unmeasured cards count as 96 px with an 8 px gap; the mounted window is one viewport height above and below the visible part (800 px before the lane is measured). A lane of exactly 50 cards is not virtualized. The header count still shows every matching ticket. A card mid-drag stays mounted. Find on page with a query mounts every card so native find sees them (`LaneCardList.vue`, `src/shared/cardWindow.ts`).
- Tickets are grouped by lane once per change (`groupTicketsByLane` in `tickets.ts`); cards, counts, badges and the graph all read that map. Ticket-only writes patch the one row in place, so unchanged cards don't re-render (`TicketCard.vue`).

#### Ticket card

- Draggable between lanes. Clicking a card opens the Ticket modal (3.8).
- **Select checkbox** (title "Select (run / move)"): checked cards feed Auto Run's ticket set and bulk drag. Selection is in memory only and clears when you switch project.
- **Bulk drag**: dragging a checked card moves every checked, visible ticket to the drop lane in one save, all with the same `updatedAt` (`carriedTicketIds` in `autoRun.ts`, `placeTicketsInLane` in `tickets.ts`, `dropTickets` in `stores/projects.ts`).
  - Dragging an unchecked card moves only that card.
  - Checked tickets hidden by search, the assignee filter, a hidden lane or the lane filter don't move. Carried tickets land together as a block at the drop spot, in their board order; only those that changed lane get a new `updatedAt`.
  - Moved tickets stay checked.
  - **Stack ghost** (2+ tickets carried): the drag image is the dragged card with up to 2 offset card edges behind it (3 layers max) and an accent count badge with the carried count. The other carried cards fade and shrink in place (`.ticket-carried`) until `dragend`. The count is every checked visible ticket, including ones already in the drop lane (`carriedTicketIds` in `autoRun.ts`, `startTicketDrag` in `board/useTicketDrag.ts`). Reduce Motion drops the fade/shrink transition; the ghost and dimming stay. An unchecked card, or the only checked one, uses the browser's default drag image.
- The title always shows (a locked, checked **Title** row in Display). These fields show only when switched on in Display:
- Layout: checkbox, then a title line (agent badge, #number, title, auto badge, ready badge), then description, assignee, label chips, and one meta line (checklist, branch, worktree, version, PR) that is omitted when empty. A field with no value takes no space.
  - **#number**
  - **Description** preview: the raw text clamped to 2 lines
  - **Assignee** name, only on assigned tickets
  - **Labels** as chips
  - **☑ done/total** checklist progress, only when the ticket has items
  - **⑂ branch**
  - **⌂ worktree** folder name (full path on hover; "<path> · last run on <machine>" when the last agent run was on a remote machine)
  - **v1.4.0** semantic version, shown as "v<version>"
  - **PR #N ↗** link, only for http(s) URLs (just "PR ↗" when the URL has no `/pull/<n>`), with a dot for the PR's state whose tooltip is Open, Draft, Merged or Closed. Clicking it opens the PR without opening the ticket
- **Agent run badge**, before the number: running (a pulsing dot with no glyph, static under Reduce Motion), ✓ succeeded, ✕ failed, ! blocked, or ⏸ interrupted (tooltips "Agent running", "Agent succeeded", "Agent failed", "Blocked", "Interrupted"), for the last run in the ticket's current lane. A finished result clears once you open the ticket; a running one stays (`agentRunBadge` in `tickets.ts`).
- **auto** badge after the title when full auto is on, then a green **ready → <Next lane>** badge when the ticket is ready to move but nothing moved it (`isReadyToMove` in `moveRules.ts`). Always shown, no Display toggle. Tooltips: auto "Full auto: the next lane's agent starts when this one moves the ticket on"; ready "Move rules and checklist pass; ready to move to <lane>".
  - With move rules: shows while the rules are confirmed in this lane and every checklist item is done. An agent's `sqlite3` confirm shows after the poll refresh.
  - Without rules: shows when the ticket completed (3.8 Next Lane) in this lane while unarmed. Unticking an item clears it.
  - Never shown when the Next Lane doesn't resolve to another lane on the board, or after the ticket moves.

### 3.5 Display settings (⚙ Settings → Display)

- Sections top to bottom, separated by rules: **Workflow**, **Ticket Dashboard**, **Swimlane**, **Ticket Card**, **Swim lane Settings**. Every heading but Workflow has an ⓘ: "Show/Hide filter bar controls", "Show/Hide Swimlane's", "Show/Hide Ticket Card fields", "Show/Hide Swim lane Settings fields".
- **Workflow**: a dropdown of the board's workflows, the active one selected (an unsaved workflow's option reads "<name> •"; tooltip "Switch swim lane workflow"). Changing it switches the active workflow through the same path as the Workflows modal, unsaved-edits prompt included. Disabled with the agents-running tooltip (lists what is running) while an agent or orchestrator runs. Board data, shared by all members.
- **Ticket Dashboard**: a checkbox per filter bar control (Ticket filter box, Swim lane filter, Assigned to me, No status toggle, GitHub Issues toggle). All on by default; unchecking hides it from the filter bar (3.3). Saved per user in `BoardPreferences.hiddenFilterControls` (`BOARD_FILTER_CONTROLS` in `preferences.ts`). The GitHub Issues row shows even before issues are imported.
- **Swimlane**: a checkbox per column, labelled "<name> (N)" with N its total ticket count, No status first, then every lane in board order. Unchecking hides the column; saved per user in `BoardPreferences.hiddenLaneIds`. New lanes start shown.
- **Ticket Card**: first row is **Title**, checked and disabled because the title always shows (a static row, not a `TICKET_CARD_FIELDS` entry, so nothing is saved for it). Below it, a checkbox per optional card field (Ticket number, Description, Assignee, Labels, Checklist progress, Branch, Worktree, GitHub PR, Semantic version). All are on by default.
- **Swim lane Settings**: a checkbox per Lane settings modal field, all shown by default, with the hint "Every lane's settings. The eye button in a lane's settings hides more for that lane." Labels in order: Agent prompt, Agent markdown file, Output, Orchestrator prompt, Agent Orchestrator markdown file, Orchestrator poll, Orchestrator agent, Orchestrator model, Agent, Shell, Model, Machine, Worktree and branch per ticket, Full auto, Next Lane, Agent sets semantic version, Counts as closed (`src/shared/preferences.ts`). Hides it in every lane's settings; saved per user in `BoardPreferences.hiddenLaneModalFields`. Display-only: the agent still gets the value.
- Toggles apply live; the section has no Done button.
- These settings are per user and per board. They're kept separate from the board, which is shared.

#### Settings panel (⚙ Settings) — `src/components/UiSettingsPanel.vue`, `src/uiDemo.ts`

- **⚙ Settings** opens a floating panel, centered every time. Left sidebar (icon + label, flat list rows like macOS System Settings: hover tints, selected one is an accent bar) picks 👁 Display (default, top) / 📊 Metrics under a Board Settings heading, then 🎨 UI Settings under a UI Settings heading; Metrics shows its table directly, no toggle button, and fits the pane with no sideways scroll (long project names ellipsize, full path on hover); the content pane on the right fills with the darker overlay color and scrolls. Resizable from the bottom-right corner (min 688×280, never past the window's right/bottom edge); size and position reset on reopen. No backdrop, so the board stays clickable while you tune. The panel stays on top of open modals (z-index 250, above modal backdrops at 200, below toasts at 300), so modal knobs can be tuned live while a modal is open. Open the panel first, then the modal you want to tune: the ⚙ Settings button sits under a full-screen modal's backdrop (graph view's side-panel ticket modal leaves it clickable).
- Drag it by its title bar; it stays inside the window. ✕ or Escape closes it (Escape closes open modals/menus first). Position isn't remembered. The title reads "⚙ Settings"; ✕ tooltip "Close (Esc)". Dragging starts only with the primary button and not from ✕ or the ⓘ. On window resize the panel is pushed back inside the window. Whether the panel is open lasts for the app session: leave the board with it open and it is open again on the next board.
- 🖥 **Machine** under an App Settings heading (`src/components/machines/MachineSettings.vue`, global, not per board, untouched by Reset): add, edit and remove saved machines (name, host, user, port, key file path — only the path is stored, the app never opens the key), and set an ssh config file path (empty = `~/.ssh/config`; its `Host` aliases replace the default list and every call on them adds `ssh -F <path>`). **Test connection** per saved machine and per alias runs `ssh -o BatchMode=yes -o ConnectTimeout=10 … true` with a 20 s cap and shows success or ssh's error; an unknown host key is not accepted, connect once in a terminal. Host, user, port and paths are validated in main (leading `-` rejected). Stored in `user_settings` (`machines`, `ssh_config_path`, `remote_repo_paths`, the last seeded once from the older per-lane `auto_run_remote_paths_json`). Channels `machines:list|save|remove|set-config|set-remote-path|test`.
  - Intro hint: "Boxes agents can run on over SSH. Only the key file path is stored; the app never reads the key." The pane reads its data from main each time it opens (`machines:list`).
  - **Saved machines** list: one row per machine with its name and `[user@]host[:port]`, then **Edit**, **Remove** and **Test connection**. An empty list reads "No machines yet." **Remove** deletes at once, no confirm. Rows keep the order they were added in.
  - **Add machine** swaps to a form (one form at a time; **Edit** opens the same form prefilled): **Name** (required, max 64), **Host** (required, placeholder "203.0.113.7 or box.example.com"), **User** (placeholder "ssh default"), **Port** (number 1–65535, placeholder "22"), **Key file path** (placeholder "~/.ssh/id_ed25519"). Buttons **Cancel** and **Save machine**. The form closes only when the save succeeds.
  - Main validates every save (`assertSavedMachine` in `electron/machines.ts`): values are trimmed and empty optional fields dropped. Name: 1–64 characters, no control characters, unique ignoring case ("A machine needs a name of 1-64 characters.", "A machine named <name> already exists."). Host: required ("A machine needs a host."), matches `[A-Za-z0-9._:-]+`. User: matches `[A-Za-z0-9._-]+`. Neither may start with `-` ("Invalid machine host: <value>", "Invalid machine user: <value>"). Port: an integer 1–65535 ("Invalid machine port: <value>"). Key file path: starts with `/` or `~/`, no control characters ("Invalid key file path: use an absolute or ~/ path."). A new machine gets a random UUID id; saving with an existing id replaces that machine.
  - **SSH config file**: a **Path** input (placeholder "~/.ssh/config (default)") with **Save path**; empty clears it. A non-empty path must start with `/` or `~/` ("Invalid ssh config path: use an absolute or ~/ path."). Hint: "Its hosts are listed in every Machine select, and runs on them use `ssh -F` with this file." Below it, one row per host alias with **Test connection**; with none it reads "No hosts in this file."
  - Alias list (`listSshConfigHosts` in `electron/sshHosts.ts`): every word on a `Host` line (keyword in any case; `Host a b` and `Host=a` both read; double-quoted words allowed) that has no `*`, `?` or `!`, matches `[A-Za-z0-9._@-]+` and doesn't start with `-`. Duplicates collapse, file order is kept. `Include` lines are followed up to 8 levels deep: `~/` and absolute paths as given, relative ones against `~/.ssh`; a wildcard in the file-name part is expanded, matches sorted by name. A missing or unreadable file gives an empty list, never an error. The file is re-read on every `machines:*` call.
  - **Test connection**: the button is disabled while its test runs. Success shows "Connected to <name>."; failure shows "Cannot reach <name> over SSH: <ssh's error output>" in red, beside the row. <name> is the saved machine's name or the alias. Results are kept in memory only and are gone when the pane closes.
  - A failed add, edit, remove or path save shows its error in one red line at the bottom of the pane, cleared when the next action starts.
- UI Settings section: each row is a slider plus a number box bound to the same value; typed values clamp to the range, non-numbers revert.
  - Radius 0–24px: swimlanes, ticket cards, modals, buttons.
  - Rows in order with defaults: **Swimlane radius** 8, **Ticket card radius** 6, **Modal radius** 8, **Button radius** 8 (0–24 px); **Modal opacity %**, **Swimlane opacity %**, **Ticket card opacity %** 100 (0–100); **Card text justify** dropdown Left (default) / Center / Right; **Card content align** dropdown Top (default) / Middle / Bottom. Values are whole numbers: typed decimals round. A typed value commits on change or Escape; a non-number reverts to the current value, not the default.
  - Opacity 0–100%: modals, swimlanes, ticket cards. Fades the background only, text stays solid.
  - Card text justify (left / center / right) and card content align (top / middle / bottom).
- Each knob writes one `--ui-*` CSS variable on `:root`; `src/styles/` falls back to the original values, so defaults look unchanged in every theme. Button and modal radius also reach the Dashboard, since those styles are shared.
- **Reset** (bottom of the UI Settings pane) restores every default. Only the values are saved, as `{ "values": { … } }` under `localStorage` key `project-tracker-ui-demo` (this machine only, not the DB), on every change, and applied before the app first paints. Panel position and size are never saved. Stored values are re-validated on load: out-of-range numbers clamp, anything unreadable falls back to the default. An ⓘ next to the title says this: changes save automatically, this machine only.

### 3.6 New ticket modal

- Headed "New ticket", with the same expand toggle as the Ticket modal (3.8), sharing its state, and the same draggable left/right edges, sharing its saved width (`localStorage` `project-tracker-modal-widths`, key `ticket`).
- **Title** input (placeholder "Title"). Enter saves; it does nothing while the title is blank. Title and description are trimmed on save.
- **Status** select: No status or any lane. It defaults to the lane you started from.
- **Next Lane** select: None, then No status and every lane except the one picked in Status. Hint under it: "Defaults to the Status lane's Next Lane." If Status is later changed to the lane already picked here, the pick is dropped and the field shows that lane's default again. Prefilled from the Status lane's Next Lane (3.9) and follows Status changes until you pick a value. A pick that matches the lane default is saved as no override, so the ticket keeps inheriting. A ticket saved with a resolved Next Lane starts armed (the ticket modal's footer checkbox is ticked).
- **Description** textarea (placeholder "Details, acceptance criteria, links..."), prefilled with a template (a blank line after `## Context` and after the `-` line, ending with a newline):
  ```
  ## Context

  ## Acceptance criteria
  -

  ## Out of scope
  ```
  A template you didn't change (compared after trimming) is thrown away on save, so the ticket is saved with an empty description.
- **Attachments**: the same dropzone as the Ticket modal (3.8): click to pick, drop files, or Cmd+V. Files wait as previews (blob URLs; same image/video/document thumbs) and are saved to the new ticket's attachments folder after Save; × (tooltip "Remove attachment") removes one before saving; a file's name shows on hover. A paste into a text field that carries text stays a text paste. Unsupported files are skipped with "Not a supported file: <name>", shown under the list and cleared on the next add. If a save fails, the new ticket opens so its error shows.
- **Cancel** or **Save**. Save is disabled while the title is blank. Cancel, Escape, or a click that both starts and ends on the backdrop discards the draft with no confirmation.
- The ticket gets the next number on the board (highest + 1). Numbers stay fixed after that.

### 3.7 New swim lane modal

- Headed "New swim lane". **Name** input (placeholder "Name"). Enter saves. The name is trimmed; a duplicate of an existing lane name is allowed.
- **Cancel** or **Add lane**. Add lane is disabled while the name is blank. Cancel, Escape or a backdrop click closes without adding.
- The new lane gets a random id, empty prompts and no Next Lane, and is added as its own column (not stacked) at the end of the active workflow's lanes, which marks that workflow unsaved.

### 3.8 Ticket modal (click a ticket)

In graph view this opens as a side panel instead of a centered modal.

**Header:** `#N · Created <date>`, then ` · Updated <date time>` only once the ticket has been edited (no `updatedAt` → no Updated part). Dates use the system locale: Created is date only (`toLocaleDateString`), Updated is date and time (`toLocaleString`). An unparseable stored value shows as stored.

**Fullscreen / Collapse** icon button (top right, right of Clone, here and in the New ticket modal): tooltip **Fullscreen** (outward arrows) at normal width, **Collapse** (inward arrows) when widened. Widened = 85% of the window width (`min(85vw, 100%)`), not a true full screen; click again for normal width. Shared by both ticket modals (not the Lane settings modal) and kept until the app restarts. Not shown in the graph side panel. (`src/components/ExpandToggle.vue`, state in `src/modalWidth.ts`)

**Clone ticket** button (copy icon, just left of Fullscreen / Collapse in board view, rightmost in the graph side panel): adds a new ticket in the same lane with the next number, titled `CLONE OF T#<N> <title>`, then closes this modal and opens the clone's. Copies description, labels, assignee, checklist (ticks kept), agent, model, Full auto, external links, GitHub issue link, Next Lane, move rules, version and images (as the clone's own file copies under its attachments folder, via `ticket-images:copy`, so deleting the original keeps them). Starts fresh on branch, worktree, Merge Request, last agent run, passed rules, Ready badge and the GitHub import key; never armed. The original is unchanged. A failed save keeps the original open with the board error; a failed image copy still opens the clone, showing the error there. Also copies the ticket's Machine pick and its dragged slot in the lane. The source title is trimmed before `CLONE OF T#<N> ` is put in front. A second click while a clone is still saving is ignored. The clone's modal opens only if the original is still the open ticket when the save lands. (`cloneTicketOnBoard` in `src/shared/board.ts`, `store.cloneTicket`, `copyTicketImages` in `electron/ticketImages.ts`)

**Drag to resize:** the left or right edge of the New ticket, Open ticket (board view), and Lane settings modals (cursor turns to ↔) drags the width anywhere from the default (760px ticket, 560px lane) up to the window width minus the backdrop padding. These three modals close only when the press starts on the backdrop, so a drag released over it doesn't close them. On release the width is saved per machine (localStorage `project-tracker-modal-widths`) and reapplied on every later open, surviving restarts; both ticket modals share one width, the Lane settings modal has its own. Clicking Fullscreen / Collapse drops the dragged width and clears the saved one. The grab zone is 6px either side of each edge, over the modal's height only, and never over the modal's scrollbar. Left mouse button only. The modal stays centred, so it grows on both sides at twice the pointer travel and the dragged edge stays under the pointer. Minimum = `min(default, window width − 48px)`, maximum = window width − 48px. A press and release that leaves the width unchanged saves nothing. (`vEdgeResize` in `src/modalWidth.ts`, limits in `.modal.resizable` in `src/styles/ticket-modal.css`)

**Ticket fields** closed-eye button (tooltip **Ticket fields**; left of Clone, same closed-eye icon as the fields button in the Lane settings modal (3.9); this modal only): a checkbox per field, in this order: Status, Assignee, Description, Labels, Version, Branch, Worktree, Merge Request, External Links, Attachments, Checklist, Agent, Model, Full auto, Machine, Next Lane, Last agent run. All shown by default (the saved list holds the hidden ones, so a field added later starts shown). Not in the list, so never hidden on their own: Title, Workflow, Move rules, the Run caption, the command preview and the Run buttons. Unchecking hides that field in every ticket on this board; saved per board in `BoardPreferences.hiddenModalFields`, so other boards are unaffected. Display-only: hidden fields keep their values and still reach the agent prompt, and empty fields are never sent either way. Outside click or Escape closes the popover (Escape doesn't close the modal). `src/components/board/TicketModal.vue`, `TICKET_MODAL_FIELDS` in `src/shared/preferences.ts`.

**Sections**: below the header and title, fields sit in collapsable `<details>` sections, same look and behavior as the Lane settings modal (3.9, shared `.modal-section` styles): **Details** (Status, Assignee, Description, Labels, Version), **Git** (Branch, Worktree, Merge Request), **Links & Attachments** (View on GitHub, External Links, Attachments), **Checklist** (header shows done/total, also when collapsed, once the ticket has an item), **Agent completion**. Click a header or press Enter/Space on it to toggle; the chevron rotates when open. All open by default; open/closed is shared by every ticket until app restart (`ticketModalSectionsOpen` in `src/modalWidth.ts`). Details, Git and Checklist disappear when every listed field in them is hidden via Ticket fields. Hiding all five Details fields also hides the Workflow select, which has no checkbox of its own. **Agent completion** never disappears: with every agent field hidden it still shows the Run caption, command preview and buttons. Links & Attachments stays while the ticket has a GitHub link or an attachment error; an attachment error also forces the section open and keeps the Attachments block visible even when Attachments is hidden. Header, title and Cancel/Done always show. Cmd+V paste works with the section collapsed. Same sections in the graph side panel.

**Fields** (each saves when changed or when it loses focus; every edit updates `updatedAt`; nothing is validated except Version):

| Field | Notes |
|-------|-------|
| Title | Text input. Saved as typed; a blank title is accepted |
| Status | No status or any lane. Changing it moves the ticket |
| Workflow | The board's workflows. Shows the active workflow when it holds the ticket's lane, else the first that does, else None. Workflows already holding the lane are disabled ("Already in this workflow"), so are those with no lanes ("Has no lanes"). Picking another asks "Move #N to <workflow>?" with a **Lane** select of its lanes (first by default); Move sets the ticket's lane through the normal move path and closes the modal when the ticket leaves the active board; Cancel changes nothing. Disabled while an agent runs on the ticket. Tooltip "Move this ticket to another workflow", or "An agent is running on this ticket." while disabled. Blocked options read `<name> (Already in this workflow)` / `<name> (Has no lanes)`. The select snaps back to the current workflow as soon as another is picked; the choice only takes effect on **Move**. The confirm has **Cancel** and **Move**; Escape or a click on its backdrop also cancel it without closing the ticket modal. Opening another ticket drops a pending confirm |
| Assignee | Unassigned or any user (currently only "Local") |
| Description | Textarea. Placeholder "Details, acceptance criteria, links..." |
| Labels | Comma-separated. Spaces and duplicates are cleaned up; labels keep first-seen order. Placeholder "bug, ui, needs-design". Hint under it: "Comma separated. Searchable from the filter box." |
| Branch | Placeholder `feat/board-ticket-fields`. Trimmed on save. Cleared when left empty |
| Worktree | Absolute path to a worktree. Placeholder `/Users/me/Code/my-app-board-ticket-fields`. Trimmed on save. Cleared when left empty |
| Version | Semantic version, `MAJOR.MINOR.PATCH` with optional `-prerelease` / `+build`. A leading `v` is dropped. Anything else shows "Use MAJOR.MINOR.PATCH, like 1.4.0" and isn't saved. Cleared when left empty. Placeholder `1.4.0`. The error line clears when a valid value is saved or the version changes from outside |
| PR URL override | URL input inside **Merge Request**. Placeholder "Found from the branch; paste https://github.com/owner/repo/pull/123 to override". The value is trimmed; empty clears it. Changing it drops the cached state and merge date, then refreshes from GitHub. The link beside the pill reads **PR #N ↗** (or **PR ↗** when the URL has no `/pull/<n>`) and shows only for absolute http(s) URLs |

**Merge Request**

- A state pill (open, draft, merged, closed, or none), "Merged <date time>" for merged PRs, a link to the PR, and a **Refresh from GitHub** ↻ icon button (glyph centred: no bottom-padding nudge).
- State comes from GitHub: a PR with `merged_at` is merged, otherwise closed or open, and draft only while open. Opening a board refreshes tickets that have a branch or PR URL and whose PR isn't settled yet.
- Pill text: **Open**, **Draft**, **Merged**, **Closed**, or **No merge request** when nothing is known.
- Opening a ticket refreshes its PR once. **↻** is disabled while a refresh runs and when the project has no GitHub repo (a refresh there is a silent no-op).
- Lookup: a saved github.com PR URL is read directly from its own repo. With no URL, or when that PR is closed and came from the ticket's branch, the newest PR whose head is `<owner>:<branch>` in the project's repo is used (`state=all`, newest created first). The branch is the ticket's Branch, else the derived `t<N>-<first three title words, lowercased, dashed>`. PRs from forks are not found. A non-github.com URL stays a plain link with no state.
- A found PR writes its URL, state and merge date to the ticket without touching `updatedAt`. An answer for a URL the ticket no longer holds is dropped.
- Only **Merged** is settled; open, draft and closed PRs are refreshed again on board open.
- A failed refresh from the modal shows the error in red under the pill ("Offline Mode" when GitHub is unreachable). The board-open refresh shows no errors and stops at the first rate-limit or offline failure.

**External Links**

- Any number of extra links per ticket (design docs, Figma, Slack threads, related issues). Stored as `external_links_json` on the ticket row.
- Type a URL and press **Add** or Enter. The link joins the list above, and the input clears and keeps focus for the next one.
- The URL is trimmed; a blank box does nothing. Only http(s) URLs are added. Anything else keeps its text and shows "Use an http(s) URL" in red until the next keystroke. A duplicate is not added and the box clears. Placeholder `https://…`.
- Links list in the order added; each shows its full URL as the link text and tooltip, and opens in the default browser. **×** (tooltip "Remove link") removes it. No titles, editing in place, or reordering.
- Passed to agents as a `Links:` block in the ticket prompt, only when the ticket has links. Not shown on board cards.

**Attachments**

- Accepted: images (png jpg jpeg gif webp), video (mp4), documents (pdf md txt json csv log). One allowlist, matched by extension: `src/shared/attachments.ts` drives the native picker filter, `accept=`, the paste/drop filter and the thumbnail kind. Anything else shows "Not a supported file: <name>".
- Attach via the full-width **Drag or paste files here +** dropzone (click opens the native picker, multi-select; thumbnails list below it), Cmd+V anywhere in the ticket panel (text pastes still go to the field), or drop files onto the section. Caps: 20 MB per image, 100 MB per video or document.
- Errors show in red under the thumbnails and stay until the next attachment action. Unsupported files in one paste or drop are named together: "Not a supported file: a.zip, b.exe". Too large: "<name> is larger than 20 MB." (images) or "<name> is larger than 100 MB." (video, documents). In a mixed paste or drop the good files still attach and the error names the rest. The native picker (dialog title "Attach files", one "Attachments" filter holding the allowlist) is all-or-nothing: one oversized file attaches none. Cancelling the picker changes nothing.
- A pasted image whose name has no supported extension is saved as `pasted.png`, `pasted.jpg`, `pasted.gif` or `pasted.webp` by its MIME type. Stored names keep the original base name with control characters, `/`, `\` and `:` replaced by `_`.
- New files are appended after the existing ones. Each thumb's tooltip is the stored absolute path; **×** has the tooltip "Remove attachment". Removing drops the path from the ticket first, then deletes the file's folder; a failure shows the error. A file that won't open shows the OS error.
- Each file is copied to `<userData>/attachments/<ticketId>/<uuid>/<original name>` (name sanitized; nameless pasted images become `pasted.<ext>`), so moving or deleting the original doesn't break the ticket. Paths are stored as `images_json` on the ticket row (the column name predates video and document support). Older flat `<ticketId>/<uuid>.<ext>` paths keep working.
- Thumbs by kind (`AttachmentThumb.vue`): image → thumbnail; mp4 → muted first-frame `<video>`; document → tile with extension badge + filename. All load through the `ticket-image:` scheme (CSP `img-src` + `media-src`), which only serves files inside the attachments folder. Clicking one opens it in the OS default app; **×** removes it and deletes its folder.
- Passed to agents as an `Attachments (open each path to view it):` block of absolute paths, only when the ticket has attachments. Deleting the ticket deletes its attachments folder.

**Checklist**

- The heading shows done/total once the ticket has at least one item.
- Each item has a checkbox to mark it done (done items are struck through) and × (tooltip "Remove item") to remove it. Items can't be edited or reordered.
- To add an item, type it in the full-width "Add an item, then press Enter" input and press Enter: the text is trimmed, blank is ignored, the item is appended unticked at the end and the input clears. Duplicate texts are allowed.

**Agent completion**

One section, three captioned groups laid out in wrapping rows that span the modal (`.field-row`): **Who runs it** (Agent | Model | Full auto | Machine — "Lane default: <machine>", Local, then each machine; a remote pick shows the remote repo path input, ▶ Run and ⏯/⌁ Run in run there, and ⌁ Run in is disabled for editors), **When it's done** (Next Lane | Move to Next Lane, then Move rules and Move rules pass), **Run** (command, buttons, last run). A caption hides when every control in its group is hidden. Row checkboxes are as tall as the dropdowns beside them, so both sit on one centre line (`.ticket-modal .field-row > .checkbox-label` in `src/styles/ticket-modal.css`).

- **Agent** select: Claude Code (the default), Codex, Hermes, opencode, and any custom agents saved in state. The pick is saved with the ticket. The select shows Claude Code when the saved agent id no longer exists.
- **Model** select (`src/components/ModelField.vue`): "CLI default", then every model the agent lists (`Agent.models`), then **Custom…** to type any other id. A saved id that isn't in the list still shows as an option. Switching agent clears it. Agents that take no model (Hermes) show a disabled "No models configured". Empty adds no flag. Used by ▶ Run and Run in, not by Auto Run. **Custom…** swaps the select for a text input with focus. Enter or leaving the field after a change saves the trimmed text (blank = CLI default); leaving without a change or pressing Escape goes back to the select and keeps the old value (that Escape does not close the modal). An agent that takes a model flag but lists no models shows "CLI default", a disabled "No models configured" and **Custom…**. A model id starting with `-` is treated as empty and adds no flag.
- **Full auto** checkbox: in every lane, when an agent moves this ticket on, the next lane's agent starts on it. Its ⓘ tip: "Same as a lane's Full auto, but for this ticket in every lane it enters: when an agent moves this ticket on, the next lane's agent starts on it." An ⓘ icon (`InfoTip.vue`) beside it shows a tooltip on hover or keyboard focus. Esc always hides a showing tip; when the ⓘ itself has focus that Esc is claimed (second Esc closes the modal), otherwise it passes on to the Find bar, custom Model entry, fields menus, lane drag, or modal close. Label text sits in a `<span id>` and the control uses `aria-labelledby`, so "More info" stays out of its accessible name — same for every ⓘ below. The tip bubble is a manual popover in the top layer, anchored to its ⓘ with CSS anchor positioning, so a modal's overflow never clips it; near the right or bottom edge it flips to stay on screen.
- **Next Lane** select (ⓘ tip beside its caption): **Lane default: <lane>** (or **None** when the lane has no Next Lane), then No status and every lane except the one the ticket is in. Its ⓘ tip: "Where this ticket goes when its checklist is done or ▶ Run succeeds. Defaults to the lane's Next Lane." Where the ticket goes when it completes: its checklist goes from not-all-done to all-done, or a ▶ Run succeeds.
  - The ticket's own pick overrides its lane's Next Lane (3.9). The first option drops the override and inherits.
  - Picking a lane other than the lane default stores it as the ticket's override and arms the move. Picking the lane default, or the same lane the default already names, stores no override and arms only when the lane has a Next Lane. An override naming the ticket's current lane counts as no override and shows as the first option. Inheritance alone never arms a ticket, so existing tickets don't start moving on their own.
  - The checkbox **Move to Next Lane: <lane>**, beside the select, shows the resolved lane and toggles the arming. Untick it to keep the ticket where it is. It shows only while a Next Lane resolves, and hides with the Next Lane field.
  - After the move the box unticks and the override is cleared, so the ticket then inherits its new lane's Next Lane.
  - Completion is a transition: a ticket whose checklist and rules already passed before the edit does not move again.
  - An armed ticket that completes is disarmed even when it does not move (its Next Lane is its own lane, or names a lane no longer on the board).
  - Each move shows the notice "Moved #N to <lane>." (several moves are joined with a space).
  - Deleting a lane clears every override and lane Next Lane that pointed at it. A ticket whose resolved Next Lane changes because of the delete is disarmed, so it never starts moving to a lane nobody picked.
  - A ticket in a lane the active workflow doesn't hold never completes.
  - **Move rules** textarea under that row: one rule per line or bullet, saved on change. Placeholder "One rule per line, e.g. PR merged; no open questions". It and **Move rules pass** are not tied to the Next Lane field: the textarea shows whenever a Next Lane resolves or rules are saved, even with Next Lane hidden. With rules, the ticket completes only when the rules pass AND every checklist item is done; an empty checklist then passes.
  - How the text splits into rules: a rule starts at an unindented `- ` or `* ` bullet, at a line starting `1.` / `1)`, or at the first non-blank line. Any other line (indented sub-bullets included) continues the rule above it. Blank lines are skipped. So plain unbulleted lines after the first all join one rule. Numbered rules keep their number in the text.
  - **Move rules pass** checkbox, shown when there are rules: confirms them for the current lane only (`move_rules_passed_lane_id`). Ticking it can be the edit that completes and moves the ticket. Any lane change or rules edit resets it.
  - Lane agents get the rules in their prompt plus a `sqlite3` command that confirms them.
- A read-only preview of the command **⌁ Run in** sends: `<cli> [model flag] [--name '<N>-<Lane>'] [terminal args] '<prompt>'` (see 4.4). It updates live with the ticket, lane, agent, model and machine. It does not include the lane's Agent markdown file. **▶ Run** does not run this text: it starts the CLI directly with the agent's background args, the model flag and a new session id, adds the Agent markdown file block to the prompt, and ends the prompt with the RUN STATUS line. The **Run** caption's ⓘ tip: "The agent gets this ticket, its lane's prompt, markdown file and output location. Run works in the background and saves its output below — it can write files but not run shell commands. Run in a terminal to watch and approve each step; editors get the command on the clipboard to paste."
- **▶ Run** / **Running…** runs the agent in the background in the project folder.
  - Tooltip "Run <agent name> in the background"; while another agent holds the ticket in this lane "An agent is already running on this ticket in this lane"; with a machine problem, that problem's text. The label is **Running…** only for a run this app window started.
  - Start: notice "Agent running on #N…", and the ticket gets a `running` record (lane, start time, session id, working folder, agent, attempt 1) before the CLI starts.
  - Finish: "Agent finished #N." (replaced by "Moved #N to <lane>." when the run completes the ticket and it moves). Failure: error "Agent run on #N failed — see the ticket's last run." Blocked: error "Agent on #N is blocked — see the ticket's last run."
  - A run that can't start at all is recorded as failed with the error as its output and no session, so it offers no Resume.
  - Starting a run on a ticket that already has a running record in its lane does nothing but show "Skipped #N: agent already running in <lane>".
  - The record keeps the lane the run started in, even if the ticket is moved mid-run. A successful run counts as completing the ticket (see Next Lane).
  - Output on success is the CLI's stdout. On failure it is stdout, then stderr, then the reason.
  - Disabled while another agent (terminal tab, Auto Run, Full auto) is running on the ticket in its current lane, with a tooltip saying so. The live agent's record stays untouched, so the one-agent-per-ticket-per-lane check (3.11) still sees the same session.
  - Claude Code and Codex runs can write files but can't run shell commands.
  - Other agents follow their own CLI's permission config. opencode allows everything, shell included, unless `opencode.json` says otherwise.
  - A run can last up to 30 minutes and capture up to 10 MB of output.
  - It keeps showing as running if you leave the board and come back.
  - Each run by an agent that can resume a session (built in: Claude Code) starts a fresh session under an id the app picks, saved on the ticket before the agent starts.
  - Retries happen only for agents that can resume a session (built in: Claude Code); every other agent gets one attempt. A failed attempt retries when its stderr or last stdout line matches a transient failure: `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `EAI_AGAIN`, "socket hang up", "fetch failed", "connection error", "network", "overloaded", "rate limit", "timed out", or 429 / 5xx right after "error", "status" or "http". Up to 2 retries, after 30 s then 2 min. Each retry resumes the same session with the prompt "Continue the task. Your previous attempt was interrupted." plus the RUN STATUS line. The notice reads "Agent on #N interrupted — retrying in 30 s (1/2)" then "… retrying in 2 min (2/2)". The saved output is every attempt's output joined by a `--- retry ---` line, and the record stores the attempt count. A missing CLI or the 30-minute timeout never retries.
  - Every headless prompt ends with: `When you stop, end your reply with one final line: "RUN STATUS: done" if this task is complete, or "RUN STATUS: blocked — <reason>" if you could not finish it.` Blocked = exit 0 and the last stdout line, ignoring lines that are only a code fence, starts with `RUN STATUS:` then `blocked` (case-insensitive; leading punctuation such as `**` or `>` is allowed, as is punctuation between the two). Anything else with exit 0 is a success. Blocked means no retry, no Next Lane move, amber ! badge on the card (clears once seen) and **Blocked** in the modal's last run (`RUN_STATUS_INSTRUCTION` in `electron/agentRun.ts`).
- **⏯ Resume** (next to ▶ Run): shown when the ticket's last run was in its current lane, ended interrupted, failed or blocked, has a session id, and was started by an agent that has both session and resume args (built in: Claude Code only; a custom agent with both qualifies). The run's own agent decides, not the ticket's current Agent pick. Tooltip "Resume the interrupted session in a terminal tab, in the directory it started in". Disabled while a run is in flight on the ticket. ▶ Run still starts over clean.
  - It opens a tab in the terminal the run used, else the Open In app when that is a terminal, else Warp, running `cd '<run folder>' && <cli> --resume <session id> '<prompt>'` with the prompt "You were interrupted mid-task. Check `git status` and the ticket, then continue where you left off." A remote run resumes on its machine.
  - Once the tab runs, the record becomes `running` in terminal mode again with a new start time and its seen mark cleared; if the terminal can't run the command nothing changes.
- **Interrupted** badge (amber ⏸) on the card: a run still marked running whose app process died (headless: the run started before this app launch) or whose terminal tab is gone (checked at launch and every 60 s). Only Terminal can be asked for its open tab titles: a run whose tab is missing there is interrupted when it started before this app launch or is older than 45 min. iTerm2, Ghostty and Warp can't be asked (their tab names follow whatever the agent sets), so their runs go by age alone, after 45 min (`tabTitlesOsascriptArgs` in `electron/terminalLaunch.ts`, `STALE_RUN_MS` in `src/shared/autoRun.ts`). Auto Run and full-auto tabs are tracked the same way. An interrupted full-auto ticket doesn't hand off; a notice says "Full auto paused on #N: agent interrupted" (several tickets share one notice: "#N, #M"). A run whose ticket has already left the run's lane (the agent handed it on) is never interrupted: once its tab is gone by the same test it is closed out as succeeded, so it stops counting as a running agent.
  - An interrupted run with no output of its own gets the output "The agent session ended before the run finished. Resume picks it back up; Run starts over." It is marked unseen again so the badge shows. A closed-out run keeps its output and is not re-marked unseen.
- **⌁ Run in <Open In app>**:
  - Terminals open a new window in the project folder and run the command there, so you can watch each step (and approve it, if the agent asks).
  - Editors open the folder and put the command on the clipboard.
  - The command is copied to the clipboard in both cases.
  - Tooltip "Run in <app> — terminals run it, editors get it on the clipboard".
  - With a remote Machine and an editor selected the button is disabled and a red line under the buttons says "A remote machine runs in a terminal, not an editor." Any other machine problem disables both ▶ Run and ⌁ Run in and shows its text the same way.
  - Notices: "Running the agent command in <app>." (terminal), "Opening in <app>. The agent command is on your clipboard — paste it to run." (editor), "<app> could not be opened. Copied <command> to the clipboard." (fallback). A failure shows as the board error.
  - ⌁ Run in writes no run record on the ticket.

**Last agent run** (shown once the ticket has one, under the Run buttons)

- Heading: `Last agent run · <lane it ran in> · <date time>`, plus ` · Blocked` (amber) for a blocked run. Hidden by the **Last agent run** field toggle.
- Below it the full output as preformatted text, including stderr and the reason when the run failed. A muted "No output" line shows only for a finished background run with blank output; a running run or a terminal-tab run with no output shows the heading alone.
- Opening the ticket (or a run finishing while it is open) marks that run as seen, which clears its card badge. This does not change `updatedAt`.
- Only the latest run is kept.

**View on GitHub (#N)**: shown only on tickets imported from GitHub, as the first row of **Links & Attachments**, above External Links. It keeps that place when External Links or Attachments are hidden, and keeps the section visible when both are. Opens the issue in the browser.

**Actions**

- **Trash icon** (left, tooltip "Delete ticket") opens a confirm titled **Delete ticket**: "Are you sure you want to delete ticket #N?" with **Cancel** (focused on open, so a stray Enter can't delete) and **Delete**. Delete closes the modal and removes the ticket; Cancel, Escape or a click on the confirm's backdrop keep it and leave the ticket modal open. The confirm drops itself if the ticket disappears underneath. The attachments folder is removed after the row; a failed folder cleanup does not fail the delete. No undo.
- **Cancel** closes the modal and puts back each field edited in this modal session to the value it held just before its first edit: title, status (including a Workflow move), assignee, description, labels, version, branch, worktree, checklist, agent, model, Full auto, Machine, Next Lane, the move checkbox, Move rules and Move rules pass. Fields not touched keep whatever an agent or another window wrote meanwhile. Not undone: External Links added or removed, attachments added or removed, a PR URL override, a clone, and any agent run started.
- **Done** closes the modal and keeps edits. So do clicking the backdrop and Escape.

### 3.9 Lane settings modal (⚙ on a lane)

- **Fullscreen / Collapse** button (top right): widens the modal to 85% of the window, same button as the ticket modal (3.8). Its own state, separate from the ticket modals, kept until the app restarts (`laneModalExpanded`).
- The header reads **Swim lane**. **Closed-eye button** (left of Fullscreen, tooltip "Settings shown for this lane"): one checkbox per settings field, this lane only (`hiddenLaneModalFieldsByLane`), in this order and with these labels: Agent prompt, Agent markdown file, Output, Orchestrator prompt, Agent Orchestrator markdown file, Orchestrator poll, Orchestrator agent, Orchestrator model, Agent, Shell, Model, Machine, Worktree and branch per ticket, Full auto, Next Lane, Agent sets semantic version, Counts as closed. The Display modal list is the default; a field hidden there shows unticked and disabled with the small note and tooltip "Hidden for the whole board". Escape closes the menu and returns focus to the button; the menu also closes when the modal switches to another lane. Display-only. Lane name always shows.
- **Lane name** input, for renaming.
- Fields below the name sit in 3 collapsable sections, **Agent**, **Orchestrator**, **Auto Run** (native `<details>`: click the header, or Enter/Space with it focused; chevron rotates when open). All open by default. Open/closed is shared by every lane and kept until the app restarts (`laneModalSectionsOpen` in `src/modalWidth.ts`). A section with every field hidden (closed-eye or Display) isn't shown. Collapsing keeps values: a focused prompt blurs and stores on the header click. A collapsed Orchestrator header still shows the missing-token warning.
- **Text / Rules toggle**: two buttons right of the Agent prompt and Orchestrator prompt labels. **Text** (default) is the textarea; **Rules** is the Graph sidebar's rules editor (3.12, shared `PromptRulesEditor.vue`): edit, + Add rule, × delete, ☰ drag or ArrowUp/ArrowDown reorder, "No rules yet". Both edit the same stored prompt; typed-but-unsaved textarea text is saved before switching. Rules saves go through the same path as the textarea, so an orchestrator prompt equal to the default still clears the current prompt. Missing-token hint and Save as default / Reset / Restore buttons work in both views. With the prompt holding headings, blank lines or prose, a hint warns "Editing here rewrites the prompt as a bullet list" (`rulesEditRewritesPrompt` in `moveRules.ts`). Choice is per section, shared by every lane, kept until the app restarts (`lanePromptView` in `src/modalWidth.ts`). A field hidden by the closed-eye or Display settings shows no toggle.
- **Agent** section:
  - **Agent prompt** textarea: standing instructions for every ticket in this lane. Placeholder: "Instructions for the agent that handles tickets in this lane — format, required sections, clarifying questions to ask...". An ⓘ icon beside it shows a tooltip on hover or keyboard focus: "Instructions given to the agent each time it starts on a ticket in this lane. Saved with the lane. The Agent markdown file below is additional context added after this text at launch; it can hold the instructions on its own." then a blank line and the Variables list.
    - Tokens: `{{next_lane}}` (Next Lane name) and `{{next_lane_id}}` (its id) are filled in the box text and the Agent markdown file at launch, case-insensitive (`{{Next_Lane}}` works). Value = the ticket's own Next Lane override if set (and not its current lane), else the lane's Next Lane (`effectiveNextLaneId`); unset → `none`, No status → `No status` / `unassigned`. Ticket title and description are left as typed, as is any other `{{…}}`. The ⓘ tip ends with these lines (`agentPromptTokenHelp()`): `Variables:` / `{{next_lane}}: the ticket's Next Lane name (none if unset)` / `{{next_lane_id}}: the ticket's Next Lane id (none if unset)` / `Ticket details are added automatically.`
  - The prompt is stored on the lane in the DB (`swim_lanes.agent_prompt`) when the box loses focus, the lane switches or the modal closes. The box is bound to the typed draft, so an outside DB refresh never puts old text back mid-typing. Nothing is written to any file.
  - **Agent markdown file** (`swim_lanes.agent_file_path`): additional context only, never written by the app except for creating it empty. An ⓘ icon right of the label says: "Additional context, added after the prompt at launch. It does not replace the prompt. .md or .txt." Field placeholder: `/Users/you/Projects/thing/docs/agent-prompt.md`.
    - Empty file created automatically: when a lane is created, or its settings modal opens, an empty field gets `<project>/SwimlaneAgentPrompt/<LANE>/AgentPrompt.md`. The file is created empty if missing (an existing file is never overwritten) and its absolute path is stored and shown in the field (`lane:ensure-markdown-files`). The lane name is sanitized: spaces and `/ \` become `-`, `: * ? " < > |` and leading dots are dropped, and an empty result falls back to `lane`.
    - The stored path is used as typed, even after a lane rename, so text in the old folder is never left behind. Keep it or type another; a relative path resolves against the project. `.md` and `.txt` are accepted (case-insensitive). Any other extension, or none, shows the red hint "Must end in .md or .txt, or it is skipped at launch." under the field and is skipped at launch; an empty field shows no hint. Same for the Agent Orchestrator markdown file.
    - At launch main reads it (inside a scan directory, symlinks resolved, `lane:read-markdown-context`). With text, it is added right after the box text as `Additional context (from <path>):` + the file text. Box empty + file text: the agent gets only the file block as its lane instructions. Missing, blank, unreadable or refused: skipped, the run still starts. Read at every ticket agent launch: Auto Run, Full auto handoff, ▶ Run in the ticket modal.
    - Old copies: a file whose text equals the box text (trimmed) was autosaved by an older build, so it is not added a second time.
    - Lane agent work = box text or file text, not a bare path: Full auto only hands off to a lane with one of them, and the orchestrator's lane list says `agent work: yes` from the same check.
  - **Output**: free text naming where the work goes. Placeholder: "A file, a directory, or where it goes — e.g. a new folder inside the project directory". Hint under it: "Where the agent puts its work. An existing directory is used as-is, no prompt."
  - Placeholders are lane-neutral (`docs/agent-prompt.md`, "a new folder inside the project directory"): the modal is shared by every lane, so example text never names one lane's artifact.
- **Orchestrator** section:
  - **Orchestrator prompt** textarea (monospace): the full prompt this lane's Auto Run orchestrator gets, fully editable. Spellcheck off, no placeholder. Has the same ⓘ tooltip icon; its tip starts: "Instructions for this lane's orchestrator session, which dispatches and monitors ticket agents. Edits apply to this lane; Save as default keeps the text as the lane's default, Reset to default goes back to it, and Restore app default drops it for the app-generated prompt. With no default saved, the app generates the prompt." then "The Agent Orchestrator markdown file below (default SwimlaneAgentPrompt/<lane>/AgentOrchestratorPrompt.md) is additional prompt context added after this text at launch. It does not replace it." Its tip ends with a "Variables:" list, one token per line with its meaning, built from `ORCHESTRATOR_PROMPT_TOKENS` by `orchestratorPromptTokenHelp()`; `{{tickets}}` and `{{ticket_numbers}}` are marked required. Tip text keeps `\n` line breaks (`white-space: pre-line`). No token caption under the box; the tip is the one place tokens are listed. The "Missing {{…}}" error still shows below it.
    - The box text is the whole prompt the orchestrator gets (plus the Agent Orchestrator markdown file below, appended when it has text). The generated prompt, with its "Never write to the database" rule, only applies while both the box and the saved default are blank.
    - Lane prompt text in the DB (`swim_lanes.*_prompt`) belongs to the user. Agents change only the lines a ticket names, never restore text from a repo file, older copy, git history or PRD, and when the DB and a `SwimlaneAgentPrompt/` file differ the DB wins: the file is updated to match (keeping the `<db>` placeholder the prompt lint requires), never the other way.
    - Shows the prompt the launch runs: the lane's current prompt (`swim_lanes.current_agent_orchestrator_prompt`) if set, else its default (`swim_lanes.default_agent_orchestrator_prompt`), else the app-generated prompt with its launch-time tokens (same renderer as the launch, so the preview can't drift). Blank counts as unset. At launch each token is filled in once, case-insensitive (also in the Agent Orchestrator markdown file; the missing-token check is case-insensitive too), unknown `{{…}}` is left as typed.
    - Tokens, in the order the ⓘ tip lists them, each as `<token>: <meaning>`: `{{tickets}}`: one line per launched ticket: number, title, tab, branch, handoff tabs (required) · `{{ticket_numbers}}`: comma-separated ticket numbers, e.g. for SQL IN (…) (required) · `{{lanes}}`: board lanes: id — name — agent work yes/no · `{{terminal}}`: the lane's Auto Run terminal tab section (list/close recipes) · `{{lane_name}}`: this lane's name · `{{lane_id}}`: this lane's id · `{{poll_step}}`: Loop step 1, from the lane's Orchestrator poll setting · `{{database_path}}`: the shell-quoted path of the database the app opened · `{{machine}}`: where the orchestrator and ticket agents run, and what each can reach (facts only) · `{{next_lane}}`: this lane's Next Lane name (none if unset) · `{{next_lane_id}}`: this lane's Next Lane id (none if unset). A saved prompt without `{{machine}}` gets the machine facts appended at launch when anything runs off this Mac (`ORCHESTRATOR_PROMPT_TOKENS` in `src/shared/orchestrator.ts`).
    - Leaving the textarea with changed text saves it as the lane's current prompt. Text equal to the shown default (trimmed), or a cleared box, stores current as empty, so the lane follows its default.
    - Old per-lane extras (`orchestrator_prompt`) show inside the generated prompt under **Lane instructions** and fold into the current prompt on first edit (and into the default on Save as default).
    - **Save as default** button, only while the box text (not blank) differs from the lane's default: stores the text as the lane's default and clears current, since it would only repeat the default. The default is set only this way. "Differs" compares the text being typed, trimmed, with what the box would show without a current prompt (the saved default, else the app-generated prompt). The three buttons sit in one row under the box in the order Save as default, Reset to default, Restore app default, and none show while the Orchestrator prompt field is hidden. Save as default and Restore app default discard any unsaved typing in the box.
    - **Reset to default** button, only while a current prompt is set: clears current, so the box shows the default again. No confirm, the edited text is gone. The buttons are bordered like the title strip buttons (`.lane-prompt-actions` in `src/styles/ticket-modal.css`, buttons in `src/components/board/LaneSettingsModal.vue`).
    - Missing `{{tickets}}` or `{{ticket_numbers}}` (checked case-insensitively against the saved prompt the box shows, not unsaved typing): a red hint under the box, "Missing {{tickets}}, {{ticket_numbers}}: the orchestrator won't know which tickets to watch." (only the missing ones are named). It shows even when the Orchestrator prompt field is hidden. While the Orchestrator section is collapsed its header reads "Orchestrator · prompt missing {{tickets}}, {{ticket_numbers}}" in red. The launch still runs.
    - The generated prompt carries the lane as tokens: `{{lane_name}}` in the title line, `{{lane_id}}` in "still in the … lane" / "left the … lane", and `{{poll_step}}` as Loop step 1 (the every-N-minutes step, or the ∞ wait-for-messages step). A saved current or default prompt holding them follows lane renames and the poll stepper. They aren't required, so leaving them out shows no red hint. The project path is still typed in.
    - **Restore app default** button, only while the lane has a saved default: clears default and current, so the lane goes back to the app-generated prompt. No confirm.
    - Migration: opening a database from before the current and default prompt columns existed copies each lane's non-blank `orchestrator_prompt_override` into `current_agent_orchestrator_prompt` once (schema version 7), inactive workflow snapshots included. The old column stays in the schema, unread and unwritten.
  - **Agent Orchestrator markdown file** (`swim_lanes.orchestrator_file_path`): additional prompt context. Nothing is written to it except creating it empty: like the Agent file, an empty field gets `<project>/SwimlaneAgentPrompt/<LANE>/AgentOrchestratorPrompt.md`, created empty if missing (never overwritten), path shown and changeable. Field placeholder: `/Users/you/Projects/thing/docs/orchestrator.md`. `.md` and `.txt` accepted, inside a scan directory. At launch main reads it and, when it has text, appends it after the prompt under `Additional context (from <path>):`. It never replaces the box text. Missing, blank, unreadable or refused files are skipped and the launch runs without them (`lane:read-markdown-context`). A file holding `{{ticket_numbers}}` is an old app-written copy and is skipped. Ticket agents never see it. An ⓘ icon right of the label has the same wording as the Agent file's; the Orchestrator prompt ⓘ tip says so too.
  - **Poll (minutes)**, **Agent** and **Model** share one row under the markdown file field, in that order. They wrap when the modal is narrow; a hidden one leaves the others on the row. Display Settings and the lane eye menu still name them "Orchestrator poll/agent/model".
  - **Poll (minutes)** stepper pill (`−` · minutes · `+`). Center is typeable (whole minutes ≥ 1). `−` from 1 shows `∞` = never polls; `+` from `∞` turns polling back on at 1 (not the old interval). Defaults: 2 minutes, on.
    - Hovering the stepper shows "The Orchestrator agent will poll running agents every N minute(s)." or, at ∞, "The Orchestrator agent never polls: it waits for messages from the ticket agents."
    - The orchestrator's Loop runs `every <N> minutes (sleep <N*60>)`; at `∞` it gathers state once, then waits for ticket-agent messages.
    - Whole minutes, 1 or more. Anything else isn't saved and the field shows the stored value again. `+` and `−` step by 1 with no upper limit. A stored value that isn't a whole number ≥ 1 reads as 2. The stored minutes are kept while polling is off, but turning it back on always lands on 1.
    - `∞`: Auto Run still opens the orchestrator tab; it never polls, sleeps or schedules wake-ups. The typeable number is replaced by the `∞` glyph, and `−` stays clickable but does nothing (it is only marked disabled for assistive tech). A saved current or default prompt follows it through `{{poll_step}}`; one with a hardcoded sleep loop instead still loops.
    - Saved per lane (`swim_lanes.orchestrator_poll_minutes`, `orchestrator_poll_active`).
  - **Agent** select: "Same as ticket agent" (the default) or any agent. **Model** select lists the effective orchestrator agent's models: empty means the ticket model when the agent is "Same as", otherwise the CLI default. The Model's first option reads "Same as ticket model" while the agent is "Same as ticket agent", otherwise "CLI default". Changing the Orchestrator Agent clears the Orchestrator Model.
- **Auto Run** section, top to bottom: **Agent** and **Shell** side by side; **Model**; **Machine** (with the remote repo path input when remote); **Worktree and branch per ticket**; **Full auto**; **Next Lane**; **Agent sets semantic version**; **Counts as closed**; then two hints.
  - **Agent** select, plus **Model** select (same picker as the ticket's). Full auto handoffs into the lane use both. Changing the Agent clears the Model, and also the Orchestrator Model while the Orchestrator Agent is "Same as ticket agent". The Agent select shows Claude Code when the saved agent id no longer exists.
  - **Machine** select (Local, then each machine) under Model, with the remote repo path input when remote: where Auto Run and Full auto handoffs run this lane's tickets unless a ticket picks its own. Hideable as **Machine** in field visibility.
  - **Shell** select: Warp, Terminal, Ghostty or iTerm2. With no saved choice, it shows the Open In app if that's a terminal, otherwise Warp. Saved per lane (`autoRunTerminalId`).
  - **Worktree and branch per ticket** checkbox, on by default (a lane that never saved it counts as on). On: Auto Run and Full auto handoffs give each ticket its own worktree and branch (3.11). Off: tickets run in the project folder, except a ticket that already has a worktree, which keeps using it. Saved per lane (`autoRunWorktrees`).
  - Two muted hints close the section, shown whenever the section shows:
    - "The next agent starts on the board's next refresh (about 10 seconds). While you're typing in a field it waits until focus leaves it."
    - "Auto Run on this lane opens one new window with a tab per visible ticket, each running its agent command. With worktrees on, each ticket gets .worktrees/tN on its own branch off freshly fetched main, so parallel agents never share a checkout. Terminal needs Accessibility permission to open tabs."
  - **Full auto** checkbox, label "Full auto: start the next lane's agent when this lane's agent moves a ticket on". An ⓘ icon after the label shows a tooltip on hover or keyboard focus: "Covers every ticket in this lane. A ticket's own Full auto turns it on for that ticket in every lane. Next Lane below sets where a ticket moves when its checklist is done."
  - **Next Lane** select, under Full auto: None, No status, or any other lane (never the lane itself). Where this lane's tickets go on completion when they set no Next Lane of their own. Saved per lane (`swim_lanes.next_lane_id`). Deleting the target lane resets it to None. Hint under it: "Where this lane's tickets go on completion unless a ticket sets its own." The No status lane's list leaves out No status.
  - No built-in PR-merge gate. To hold tickets until a merge, write it into the lane's agent prompt or the ticket's Move Rules. The `swim_lanes.waits_for_pull_request_merge` column stays in the schema, unread and unwritten.
  - **Agent sets semantic version** checkbox, off by default. When on, the lane's ticket prompts tell the agent it decides whether the ticket needs a version, with the `sqlite3` command to write it. The app sets no rule for when. Hint under it: "This lane's agent decides whether the ticket needs a version and writes it."
  - **Counts as closed** checkbox, label "Counts as closed: tickets entering this lane count as closed in Metrics". New boards start with it on for In Dev, In QA and In Production and off elsewhere. The rightmost lane with it on is also where GitHub issues closed as completed are moved (3.10). Saved per lane (`closesTicket`).
- **Delete lane** (tooltip "Delete <lane> — its tickets move to No status") opens a confirm titled **Delete lane** with **Cancel** and **Delete**: "Are you sure you want to delete the <lane> lane?", adding "Its 1 ticket will move to No status." / "Its N tickets will move to No status." when the lane has tickets. Cancel has focus on open, so a stray Enter can't delete; Cancel, Escape or a backdrop click close only the confirm. **Delete** moves the lane's tickets to No status; no ticket is deleted. On a board with more than one workflow the tickets are parked instead: they show in No status but return to the lane if a workflow that holds it becomes active. The confirm drops itself if the lane vanishes underneath (poll, other window). No status can't be deleted, so its modal says "This column always exists — it holds tickets with no status." in place of Delete lane and Save to Store.
- **Save to Store** (every lane but No status; tooltip "Save this lane's settings and prompts to the Swimlane Store, to add to any board's workflow") first saves any prompt text still being typed, then saves the lane's settings and its agent + orchestrator markdown files to the global Swimlane Store; each entry gets its own unique swimlane id and records its origin project, created and updated dates; re-saving the same lane from the same board updates its entry, while the same lane saved from another board becomes a separate entry. Shows "Saved to store" (muted) or the error (red) beside the buttons until the modal switches lane or closes.
- **Done**, Escape, or a press that starts on the backdrop closes the modal. There is no Cancel: every field saves as it changes. Escape closes an open fields menu first, then a delete confirm, then the modal. Footer order, left to right: Delete lane, Save to Store, the status text, Done.

### 3.10 GitHub issue import (⇣ Pull issues)

- Opening a board with a GitHub repo pulls automatically, once per project per app launch (`autoPulledProjects` in `projects.ts`). The button runs the same pull on demand.
- Open issues: up to 5 pages of 100 (500), stopping at the first short page. Closed issues: the same cap, newest-updated first. Open and closed are fetched in parallel. Pull requests are dropped from both.
- The repo URL must look like `https://github.com/<owner>/<repo>` (a trailing `.git` is dropped); otherwise the pull fails with "Not a recognized GitHub repository URL."
- An import that brings in at least one new issue creates a **GitHub Issues** lane (fixed id `github-issues`, no prompt or files) when the board has none, as the first of the board's lanes: directly right of No status, in its own column. A pull with nothing new to import never creates the lane. If the lane was deleted, the next pull with new issues creates it again.
- Each issue becomes a ticket:
  - title from the issue title, description from the issue body (no body → empty description); nothing else is copied (no labels, assignee or state)
  - `externalId` set to `github:<n>`, and a link back to the issue
  - new tickets take consecutive numbers from the board's next number, in the order GitHub returns the issues, and all share one creation time
- Running it again is safe: issues already on the board are skipped, and edits to imported tickets are never overwritten.
- Each pull (manual or the auto pull on board open) also syncs imported tickets with GitHub's closed state:
  - closed as completed → moved to the rightmost lane that closes tickets; stays put if no lane does or it's already there
  - closed for any other reason (not planned, duplicate, none) → removed from the board, unless the ticket has a worktree or PR, then kept and reported
  - still open, reopened, or missing from GitHub → untouched
  - closed issues are fetched with `since` = the oldest imported ticket's creation time; no imported tickets → no closed fetch
- Nothing added, moved or removed → no DB write; the auto pull stays silent.
- A manual pull clears the current error and notice first, and always ends with a notice, even when nothing changed ("Imported 0 issues into <project> (N already on the board).").
- A manual pull on a project with no GitHub repo shows the error "<project> has no linked GitHub repository."; the auto pull skips such a project silently and tries again on a later board open.
- Any failure shows the error "<project>: <message>"; when GitHub is unreachable the message is "Offline Mode". The auto pull shows nothing while offline and is allowed to run again on the next board open; any other auto-pull failure is not retried until the app restarts (the button is the retry).
- A ticket kept because it has a worktree or PR is counted in the notice ("kept N closed with local work") but is not a change: a pull whose only result is kept tickets writes nothing, and the auto pull stays silent.
- The sync is recomputed against the board as it is when the save runs, so edits made during the fetch are kept.

### 3.11 Auto Run (▶ on a lane)

- Opens **one new terminal window with one tab per visible ticket** in the lane. Active filters decide which tickets count. Checked cards narrow the run: when any visible ticket in the lane is checked, only the checked ones run; with none checked in this lane the whole visible lane runs, whatever is checked in other lanes. Tickets that launch are unchecked afterwards. The ▶ count is what is left after both rules and the one-agent-per-ticket rule. With nothing runnable, Run only shows the skipped notice. Warp and Ghostty add the tabs to an existing window where they can (see below).
- Each tab `cd`s into the project and runs `<agent>; exit 0`, so the tab closes when its agent ends, even a killed or failed one (Warp, Terminal, iTerm2 and Ghostty). Terminal closes it only when Settings > Profiles > Shell > "When the shell exits" is a Close option; `exit 0` makes "Close if the shell exited cleanly" enough.
- Tab titles are `<N>-<Lane>-<title>` (`ticketTabTitle`), e.g. `99-Merge-Request-Fix the thing`, the same for ⌁ Run in, Open in shell and Resume. The lane is the display name, dashed (`laneTitleToken`); No status reads `Unassigned`. The 40 code point budget covers the whole `<N>-<Lane>-<title>`: the title gets what is left after `<N>-<Lane>-`, loses trailing spaces and ends with `…` when cut. When the prefix alone uses the budget, or the title is empty, the tab is just `<N>-<Lane>`. In the lane name and the title, control characters become spaces and runs of whitespace collapse to one space; the lane name's spaces then become dashes. A lane name that sanitizes to nothing falls back to the lane id. Main drops any ticket tab title that is empty, over 200 UTF-16 units or holds a control character: the tab opens untitled and the run still goes ahead (`usableTabTitle` in `electron/terminalLaunch.ts`).
- Launches with a session id (Auto Run, full auto handoffs, Resume) end the title with ` · <first 8 of the session id>`, e.g. `99-PRD-Fix the thing · 1234abcd`, so two runs of one ticket in one lane get different tabs. The suffix is never cut. ⌁ Run in, Open in shell and agents without session ids keep the plain title.
- Each run takes the lane it launches for, so a full auto handoff opens its tab under the new lane's title. Open tabs are never retitled. The orchestrator matches each ticket by the exact tab title it was given; its ticket lines carry the session id, and a handoff tab is any open tab titled with a predicted handoff title, alone or plus ` · <session id>`, or one seen in `agent_run_json.tabTitle` from its ticket query, or one a ticket agent reports (each agent's prompt states its session id and tab title).
- Agents with `sessionNameArgs` get a session name: Claude Code runs with `--name '<N>-<Lane>'` (`ticketSessionName`), e.g. `99-PRD`.
- **Worktrees** (`electron/ticketWorktree.ts`; lane setting **Worktree and branch per ticket**, on by default; a ticket that already has a worktree path keeps using worktrees in a lane with it off, `autoRunUsesWorktrees`):
  - Branch: the ticket's own branch when set, else `t<N>-<first three title words, lowercased, anything but a–z and 0–9 as a separator, dash-joined>`, or `t<N>` alone when the title has no words (`ticketBranchName`). The branch goes into the ticket prompt; a stored worktree path is left out of it.
  - Directory: `<repo root>/.worktrees/t<N>`. The repo root is `git rev-parse --show-toplevel` of the project; failing that, "Auto Run needs the project to be a git repository." `/.worktrees/` is appended once to the repo's `info/exclude`, so the main checkout's status stays clean.
  - Base for new branches: one `git fetch --quiet --prune origin` per run, then the branch `origin/HEAD` points at, else `origin/main`; with neither, "Could not tell which branch is origin's default. Run `git remote set-head origin --auto`." With no `origin` remote: local `main`, else "Auto Run needs an origin remote or a local "main" branch." A failed fetch stops the run with "Could not fetch origin — <git error>".
  - Per ticket, one at a time: an invalid branch name fails with `#N: "<branch>" is not a valid branch name.`; an existing `.worktrees/t<N>` is reused as it is; stale worktree registrations are pruned; a branch already checked out in another linked worktree runs there (never in the main checkout); otherwise `git worktree add`: an existing local branch as-is, a branch only on origin with `--track -b <branch> <dir> origin/<branch>`, a new branch with `--no-track -b <branch> <dir> <base>`. Failure: "#N: could not create worktree — <git error>".
  - Git never prompts (`GIT_TERMINAL_PROMPT=0`) and each git call has a 60 s timeout.
  - With worktrees on, a local tab runs `cd '<worktree>' && <agent command>`; with them off it runs in the project folder. After a successful launch each ticket stores its branch and, for local runs, its worktree path.
- How each terminal does it:
  - All four: the launch runs through `osascript` or `open` with a 60 s timeout. Commands and titles travel as script arguments, never spliced into the script text. A title the terminal refuses never stops the tab's command.
  - **Warp**: writes one Tab Config per tab to `~/.warp/tab_configs/project_tracker_ticket_<id>.toml` and opens `warp://tab_config/<stem>`. Tabs land in the focused Warp window. When Warp has no window on screen (checked with `CGWindowListCopyWindowInfo` through `osascript -l JavaScript`, owner names only, no permission prompt), the whole batch instead goes as one Launch Configuration, `~/.warp/launch_configurations/project_tracker_launch_<id>.yaml`, opened by name with `warp://launch/<stem>`: one new window with exactly these tabs, no empty default tab. A failed check uses the Tab Config path. Each file is deleted after ~60 s, so none linger in Warp's menus; before each launch, leftover `project_tracker_*` files older than 60 s are swept from the folder too. Launches are queued, so two lanes started back to back both get their tabs.
  - **Terminal**: AppleScript `launch` (so a closed Terminal doesn't add its own blank window), then `do script` for the first tab, which opens one new window. Extra tabs are opened with ⌘T through System Events, which needs Accessibility permission: the window is brought forward, ⌘T is pressed, and the script waits up to 3 s (30 × 0.1 s) for the tab count to rise, else it stops with "Terminal did not open a new tab." A one-tab launch never touches System Events. Titles are set 1 s after the tabs open (`custom title`, with `title displays custom title` on).
  - **iTerm2**: AppleScript `launch`, one new window with the default profile, one tab per command with the default profile, `write text` into each. Session names are set 1 s later.
  - **Ghostty**: Ghostty 1.3+ scripting (`initial input`), for one ticket or several. Tabs go into the window the app last opened in Ghostty while it is still open (the window id is kept in memory, so the first launch after an app start opens a new window), else into a new window. The tab title is set through the tab's name override (Ghostty 1.4+); on 1.3 the tab keeps its default title. Launches run one at a time.
- The button asks first. The dialog starts on the lane's settings and changes them for this run only: agent, model, terminal, and the orchestrator agent and model. The model picker sits inline in the question ("Run N separate <agent> agents with <model> for N tickets?"); the orchestrator agent, model and machine sit in their own **Orchestrator** section below it, hidden only when the terminal select is on **Headless** (the poll setting doesn't change the dialog). The orchestrator Agent and Model fields sit side by side and wrap on a narrow window.
  - Layout, top to bottom: eyebrow "Auto Run · <lane name>"; the question with its **Agent** select and model field (placeholder "CLI default"); the **Orchestrator** section (**Agent** select with "Same as ticket agent" first, **Model** field with placeholder "Same as ticket model" or, once an orchestrator agent is picked, "CLI default", **Machine** select); "Each opens in its own [terminal select] tab."; "Ticket agents run on [machine select]"; the per-ticket machine override list; one remote path field per remote machine; the placement hint; **Cancel** and **Run**. A click on the backdrop cancels.
  - Terminal select: every terminal of the Open In list, in its order, then **Headless**. It starts on the lane's terminal (3.9).
  - Placement hint: with worktrees on, "Each runs in .worktrees/tN[ on <machine>] on its own branch, cut from freshly fetched main."; off, "All run in the project directory[ on <machine>], on whatever branch it has checked out." With a remote machine in the run a second hint reads "A remote repo path that doesn't exist yet is cloned from origin first."
  - Changing the orchestrator agent clears the orchestrator model. Changing the ticket agent also clears it while the orchestrator agent is "Same as ticket agent".
  - Run blockers show in red: under its path field when the blocker is that path's save state ("Saving the remote repo path…" or main's rejection), otherwise above the buttons ("Unknown machine: <ref>", "Set the remote repo path for <machine>.").
- A terminal run, step by step (`autoRunLane` in `src/stores/agentRuns.ts`):
  - Before any tab opens, every launched ticket gets a run record: status `running`, mode `terminal`, the lane id, its session id, agent id, terminal id, tab title, start time, the machine ref when remote, and `cwd` (remote: the saved remote path without its `~/`; local: the ticket's worktree or the project). After the launch `cwd` becomes the directory main reports for that ticket.
  - Success notice: "Auto Run opened N tab(s) plus an orchestrator tab[ on <orchestrator machine>] in <terminal>[ on <machine>, <machine>][, one worktree each]." ("tab" for one ticket; the machine parts only for remote machines.)
  - A failed launch (unknown machine, git error, terminal error) clears the notice, shows main's message as the error and rewrites those run records to `failed`, with the message as output and no session id, so there is nothing to Resume. Only records that still belong to this launch are touched.
- **Headless** is the last option in the terminal select, for this run only (never saved as the lane's terminal, never used by full auto handoffs). The line then reads "Each runs Headless in the background." and the Orchestrator section is hidden.
  - Every runnable ticket starts at once as a background headless run, the same path as a ticket's ▶ Run (`runTicketAgent`, `mode: 'headless'`), with the lane prompt (plus its agent file text) and the dialog's agent and model. No terminal tabs, no orchestrator tab.
  - With lane worktrees on, `lane:prepare-worktrees` makes each ticket's `.worktrees/tN` and branch first (one fetch for the batch, shared `prepareTicketWorktrees` with `lane:auto-run`), records branch + worktree path on the ticket, and each run executes there. `ticket:run-agent` takes an optional `cwd`, accepted only when it is the project or one of its git worktrees (`isWorktreeOf`).
  - Notice: "Auto Run started N headless run(s)[ on <machine>, <machine>][, one worktree each]." Tickets whose headless run this window is still tracking are skipped and named ("Skipped #N: agent already running in <lane>"); when every ticket is skipped only that notice shows. A failed reachability test or worktree step starts nothing and shows the error. The lane frees as soon as the runs start (like terminal Auto Run), so full auto handoffs into it aren't held; a checked ticket whose agent is still running is skipped and named in the notice. Results land on the ticket like a manual Run (badge, last-run output, Next Lane move on success).
- A **Ticket agents run on** machine row sits under the terminal line (`src/components/machines/MachineSelect.vue`; labelled apart from the Orchestrator's Machine): **Local** (default), each saved machine, and each literal `Host` alias of the active ssh config file, as separate items. The dialog lists tickets whose own Machine overrides the lane ("#12 runs on Hetzner") and shows one **Remote repo path on <machine>** input per remote machine in the run (`RemotePathField.vue`, saved on change per project + machine in `user_settings.remote_repo_paths`). Run stays disabled until machines load and every remote machine in the run is known and has a path. Confirm saves the lane's machine to `swim_lanes.auto_run_host` (a machine ref) when it changed, and the orchestrator machine when it changed and the run isn't Headless; the agent, model, terminal and orchestrator agent/model picks are never saved. **Headless** works on remote machines too. Neither field travels through the lane store.
- Machine refs: `''` Local (lane) / follow the lane (ticket), `'local'` ticket forced Local, `saved:<id>` a saved machine, anything else an ssh config alias (`src/shared/machines.ts`, `effectiveMachine`: ticket, then lane, then Local). The renderer sends refs only; main resolves them (`electron/machines.ts` `resolveMachine`) to ssh args: saved → `[-p port] [-i key -o IdentitiesOnly=yes] [user@]host`, alias → `[-F <config>] alias`. An unknown ref (removed machine, alias gone from the config) is rejected with "Unknown machine: <ref>", never run elsewhere; selects keep it as an extra last option once the machine list has loaded, labelled "Removed machine (missing)" for a deleted saved machine or "<alias> (missing)" for an alias gone from the config (`machineLabel`), and Run buttons stay disabled. `lane:auto-run` tickets each carry `machine`, with `remotePaths: { ref: path }`; main resolves every machine, then preflights each (`ssh -o BatchMode=yes -o ConnectTimeout=10 … true`, `git rev-parse --show-toplevel`, worktrees through `sshRunner`) and the local worktrees before opening any tab, so one failure opens nothing, and returns `runDirectories` per ticket. Each remote tab runs `ssh -t <args> 'sh -c …'`, which execs the remote `$SHELL -lic` when it is POSIX, else `/bin/sh -lic`; the orchestrator tab stays local with polling forced on when any ticket is remote. The ticket records `agentRun.host` (the ref) and the remote directory in `agentRun.cwd`; `ticket.worktreePath` stays local-only. Resume passes `{ machine: agentRun.host }` to `project:open-in`. Headless remote runs (`ticket:run-agent` and `lane:prepare-worktrees` with `machine` + `remotePath`) run `ssh <args> -o BatchMode=yes … -o ServerAliveInterval=15 <dest> '<login shell> cd <dir> && <agent argv>'` with every word shell-quoted and no `-t`; `cwd` must be the remote repo root or under its `.worktrees/`. Exit 255 → "Lost connection to <machine>. The agent may still be running there.", never retried; exit 127 → "<agent> CLI was not found on <machine>.". The remote prompt drops the sqlite3 version/move-rule commands, the orchestrator session line, the local Worktree and attachment lines, and the Full auto move/message text, and tells the agent to commit, push and stop. Full auto handoffs resolve each ticket's machine; a missing machine or path shows "Full auto did not start #N: …" and starts nothing. `ticketWorktree.ts` takes a `MachineRunner` defaulting to `localRunner`. A ticket branch that exists only on origin is checked out from `origin/<branch>`.
  - Remote messages: unreachable machine "Cannot reach <machine> over SSH: <ssh's error output>"; no path "Set the remote repo path for <machine>."; a path that doesn't start with `/` or `~/`, or holds control characters, "Invalid remote repo path."; a path that exists but isn't a repo "<machine>:<path> is not a git repository: <git error>"; a headless remote run hitting the 30-minute cap "<agent> timed out on <machine>. The agent may still be running there."; a headless `cwd` outside the remote repo root and its `.worktrees/` "Agent directory is not a worktree of this project."; a remote Open In without a command or a terminal "A remote run needs a command and a terminal."
  - Remote limits: reachability test 20 s; each remote git or file command 60 s; headless keepalive `ServerAliveInterval=15` with `ServerAliveCountMax=3`. Remote git runs with `GIT_TERMINAL_PROMPT=0` in a login shell (`-lc`); tab and headless agent commands use an interactive login shell (`-lic`). A `~/` remote path reaches the remote shell without its `~/`, so it resolves against the remote home.
  - Ticket prompt placement line, added before the Output block (`placementNotice` in `src/shared/agents.ts`). Remote ticket, orchestrator elsewhere: "Running on <machine>: the tracker database and the orchestrator are not reachable. Ignore any instruction to update or move the ticket or to send messages. Commit and push your branch, then stop." Remote ticket on the orchestrator's machine: "Running on <machine>: the tracker database is not reachable. The orchestrator runs on this machine. Ignore any instruction to update or move the ticket. Commit and push your branch, then stop." Local ticket under a remote orchestrator: "The orchestrator runs on <machine> and cannot get messages from this machine: send it none." A remote Full auto ticket gets "Work without stopping to ask for confirmation. Exit only when nothing waits on you; otherwise leave open questions as the last thing on screen." in place of the local Full auto text.
- Remote clone: a Remote repo path field for a machine with no saved path for the project saves `~/projects/<repo-name>` (`defaultRemoteRepoPath`) when it first shows, and the modal says a missing path is cloned. Launches without a saved path (Full auto, no field shown) stay blocked; a path still saving or rejected by main also blocks Run (`remotePathSaveBlocker`). Every remote machine in a run is checked for reachability before any machine is cloned or gets worktrees (terminal: `assertReachable` in `lane:auto-run`; headless: `machines:test` per machine before any start). `prepareRemoteRun` runs `ensureRemoteRepository` between the reachability and repo checks: `git clone --quiet -- <origin> <path>` on the machine only when the path doesn't exist (10 min timeout, no prompts); an existing path never reads origin, an existing non-repo path still fails. The clone URL is the local `origin` as-is; a missing origin, a URL starting with `-`, control characters, an http(s) URL carrying a user, or any URL carrying a password is rejected before anything reaches the machine. Auth is whatever the machine already has. Headless remote runs clone the same way.
  - Clone messages: "Refusing to clone: origin URL starts with "-".", "Refusing to clone: origin URL contains control characters.", "Refusing to clone: origin URL contains credentials. Use a credential helper instead."; no origin "Auto Run needs an origin remote to clone the repository."; a failed clone "Could not clone origin into <machine>:<path> — <git error>", where a clone that gave no error text reads "git clone timed out or lost the connection. Remove <machine>:<path> if it was left behind".
- **Orchestrator Machine**: the Orchestrator section has its own `MachineSelect`, chosen independently of the ticket one and remembered as `lane.orchestratorHost` (a machine ref, `swim_lanes.orchestrator_host`). A remote orchestrator machine gets its own Remote repo path field when no ticket runs there. `lane:auto-run` takes `orchestratorMachine` (ref) and reads its path from `remotePaths`; main resolves it like a ticket machine, resolves the path to the repo root on that machine (`remoteRepositoryRoot`; a machine shared with tickets reuses their root), and wraps the orchestrator tab in `ssh -t` (`remoteTab`) before any tab opens. Polling is forced on whenever either side is remote. The `{{machine}}` token adds placement facts (`placementFacts`): orchestrator machine, ticket machines (`ticketMachinesHost`, comma-joined when tickets span machines), and whether the ticket DB, agent messages and tab control are reachable; Local + Local leaves the prompt unchanged. Local ticket agents under a remote orchestrator are told it cannot get their messages; remote agents on the orchestrator's machine keep their session id line. Full auto handoffs keep the orchestrator local but still add ticket placement facts.
  - The facts are six lines: "Orchestrator machine: <name>", "Ticket agents machine: <name>", "Ticket DB (sqlite at the app's path): reachable" or "…: not reachable from <orchestrator machine>", "Ticket agents can message you: yes" (only when both sides are the same machine) or "no", "Tab list/close in <terminal>: reachable" or "…: not reachable from <orchestrator machine>", "Ticket agents can write the ticket DB: yes" (only when tickets run locally) or "no". The local machine is named "this Mac". A saved orchestrator prompt without `{{machine}}` gets the facts appended at its end whenever either side is remote.
  - With a remote orchestrator the built-in prompt replaces the ticket query with "Ticket state: not reachable from <machine>" and the tab recipes with "Tabs open in <terminal> on the user's Mac: not reachable from <machine>", and `{{database_path}}` fills as `<ticket DB not reachable from <machine>>`.
- With no saved lane model, the model picker starts on the agent's `defaultModel` — Claude Code: `claude-opus-5-5` (agents without one start on "CLI default"). A saved lane model wins. Switching the agent in the dialog resets the model to the new agent's default.
- Plus one orchestrator tab, `AUTORUN-ORCHESTRATOR-<LANE>`, that watches the run's tickets. It always opens; with poll **Active** off (`∞`) it just runs without a poll loop. Full auto handoffs open the destination lane's orchestrator the same way, with the lane's orchestrator agent and model, for the handed-off tickets.
  - <LANE> is the lane name upper-cased, control characters removed and runs of whitespace turned into `-` ("LANE" when nothing is left); the whole title is cut to 100 code points (`orchestratorTabTitle`). The same string is the orchestrator's session name. It runs the dialog's orchestrator agent, or the ticket agent when that is "Same as ticket agent"; its model is the orchestrator model when set, else (same-agent case only) the ticket model, else the CLI default (`orchestratorAgentChoice`). An orchestrator tab with a missing or unusable title or command fails the whole run with "Invalid Auto Run orchestrator.", as does a remote orchestrator machine with no orchestrator tab.
  - It closes a ticket's tab in this lane only after the ticket query shows the ticket has left the lane, never on a "done" message alone. Handoff tabs (the next lane's agents) close only once the ticket is done. It never closes a title that more than one open tab matches. Lane instructions can't override this.
  - In Warp (no tab scripting) it finds each agent by its `--session-id`/`--resume` UUID with `pgrep -f` and closes the tab with `kill -TERM <pid>`; a session id matching more than one pid is skipped. Handoff session ids come from `agent_run_json.sessionId`.
  - It never exits, kills its own process or closes its own tab: when every ticket is done it prints a summary, stops polling and stays open, with any open questions on screen. Full auto ticket agents never end themselves either, so a finished run leaves only the orchestrator.
  - Full auto ticket agents finish in a fixed order: move the ticket, print the final footer, then message the orchestrator (if one is watching) as the very last action.
- A second click on the lane does nothing until the first launch has finished: a launch holds its project + lane until main has answered.
- Full auto handoffs launch without the dialog (`startFullAutoHandoffs`), one launch per destination lane and worktree choice. Each uses the destination lane's saved agent, model and terminal (3.9), a new session id per ticket, each ticket's own machine and a local orchestrator tab.
  - A destination lane with no agent work (no prompt text and no agent file text) starts nothing.
  - When the destination lane is mid-launch, the handoff waits, with the notice "Full auto queued #N, #M: <lane> Auto Run already running". When that launch ends, queued tickets still in the lane launch as they are then; ones that moved on are dropped. The queue is in memory only.
  - Success notice: "Full auto: #N, #M → <lane>", plus the skipped notice when some tickets were left out.
- One agent per ticket per lane: tickets whose agent is already running in this lane are left out of the count and the launch, and the notice adds "Skipped #N, #M: agent already running in <lane>". Checking a card overrides this (for a stale `running` record). Full auto handoffs into a lane skip the same tickets — dropped, not queued (`splitRunnable`).

### 3.12 Graph view

- A workflow editor for the board. Each **Swim lane** is a node ("Swim lane · N", N = its ticket count). N counts the lane's tickets that pass the current filters, the same number as the swimlane header. The node's tooltip is the lane name. Tickets themselves are not shown.
- **Moving nodes**: drag a node anywhere on the canvas. Its spot is saved on drop (`swim_lanes.graph_position_json`, `SwimLane.graphPosition`) and kept across view switches and restarts. A lane never dragged sits in its row slot, left to right in board order (`laneGraphPosition` in `graph.ts`). The No status node moves the same way. Moving a node never reorders the swimlane columns. A click without movement selects the lane.
  - Coordinates are canvas pixels: x is the node's left edge, y its vertical centre. Nodes are 180 px wide. Default slot for the i-th drawn node (0-based, No status included): x = 50 + 220·i, y = 70. A stored position that isn't two finite numbers counts as unset. A drag needs 4 px of travel; positions are whole pixels with x ≥ 0 and y ≥ 29. The canvas grows to fit (80 px past the rightmost node and the lowest node or loop, at least 400 px tall) and scrolls; there is no zoom or pan.
- **Connecting**: every node has a dot on its left and right edge. Drag from either dot and an arrow follows the pointer; release on any dot of another lane to set the origin lane's Next Lane to it. A lane has at most one outgoing arrow: connecting again replaces it. Releasing on empty canvas or on the origin lane changes nothing. Dot tooltip: "Drag to set <lane>'s Next Lane". A pointer cancel or the window losing focus drops any drag or connection in progress, unsaved.
- **Transitions**: an arrow from a lane's right dot to its Next Lane's left dot. Arrows pointing back left loop below the nodes. Click an arrow to select it, then press Delete/Backspace or its **×** to clear that lane's Next Lane. The × appears at the arrow's midpoint while it is selected (tooltip "Clear Next Lane (Delete)"). Delete/Backspace is ignored while focus is in an input, textarea, select or editable text. Clicking empty canvas or selecting a lane deselects the arrow.
- **+ Add swim lane** (sidebar, nothing selected) opens the same name prompt as the swimlane view's +; the new lane's node lands one column right of the rightmost node (x = rightmost node x + 220, y = 70), and it is added as the last swimlane column.
- **State markers**: the first drawn node has an entry arrow (start state) and is never dimmed. That is No status while its column is shown, otherwise the first visible lane. Terminal lanes have a double border: the lane closes tickets, or its Next Lane is unset, points at itself, or names a lane no longer on the board. A node is dimmed when it is not the first node and no lane on the whole board (hidden ones included) has it as a valid Next Lane. Tickets can still be dragged there, so this is only a hint.
- It uses the same visible lanes as the swimlane view. Hidden or filtered-out lanes are not drawn and can't be connected to.
- A board with no lanes still opens Graph view (the No status node alone, when shown); the "No swim lanes yet." empty state belongs to Swimlane view only.
- **Resizable side panel**: drag the left edge of the details sidebar or the docked ticket panel (or focus it and press ←/→, 16px a step). Both share one width, clamped to 280px .. window width − 320px and re-clamped when the window shrinks. Kept until the app restarts. (`src/components/GraphPanelResizeHandle.vue`, `graphPanelWidth` in `src/modalWidth.ts`)
- **Details sidebar**:
  - Nothing selected: the number of swim lanes, **+ Add swim lane**, a list of lanes with ticket counts that you can click to select (name and count vertically centred in each row, `.graph-list-item` in `src/styles/ticket-modal.css`), and a **Transitions** list ("In Development → Merge Request"). In order: eyebrow "Project", the project name as heading, "N swim lanes" (drawn nodes, No status included), **+ Add swim lane**, one button per drawn lane, the **Transitions** heading with one "<from> → <to>" line per arrow or "No Next Lanes set.", then the hint "Drag a lane's edge dot onto another lane's dot to set its Next Lane. Click an arrow, then Delete, to clear it."
  - With a lane selected: a back button to the project, then its ticket count, its Next Lane ("None — tickets stop here" when unset, "(hidden)" when the target is hidden), its incoming lanes, then **Agent prompt** and **Orchestrator prompt** sections. In order: a "← <project name>" button, eyebrow "Swim lane", the lane name as heading, "N tickets" (always plural), "Next Lane: <name>", and "Incoming: a, b" only when some drawn lane points here.
  - Each prompt section lists the lane's prompt as editable rules (`PromptRulesEditor.vue`, shared with the Lane settings modal's Rules view, 3.9; `promptRules` in `moveRules.ts`): an unindented `- `/`* ` bullet or numbered line (`1.`) starts a rule; other lines, indented sub-bullets included, continue it. Leaving a rule (blur or Enter; Shift+Enter adds a line break) saves the prompt through `store.updateLane`, rewritten as `- rule` lines with numbered rules kept as-is (`rulesToPrompt`). **+ Add rule** and **×** add and delete rules. The **☰** handle left of each rule reorders it: drag it onto another rule in the same section (an accent line in the gap between rules, only as wide as the rule text, marks the drop spot; `.graph-rule.drop-before/after` in `ticket-modal.css`), or focus it and press ArrowUp / ArrowDown (focus follows the rule). The new order saves at once (`moveRule` in `moveRules.ts`); numbered rules keep their numbers, and a drop on the other section does nothing. A rule cleared to empty is deleted. An empty prompt shows "No rules yet". When the lane has an agent markdown file the Agent section shows "Additional context: <file name>". The markdown file itself is not written; that stays on the Swimlane settings button.

---

## 4. Behind the scenes

### 4.1 Project scanner — `electron/scanner/projectScanner.ts`

- Walks each scan directory up to 4 levels deep: the scan directory itself is level 0 and may be a project; folders are checked down to 4 levels below it, and a level-4 folder that isn't a project is not opened further.
- A folder counts as a project if it contains `package.json`, `pnpm-workspace.yaml`, `bun.lock`, `bun.lockb`, `yarn.lock`, `Cargo.toml`, `go.mod`, `pyproject.toml` or `.git`, in any letter case. The scanner doesn't look inside a project for more projects.
- It skips dot-folders and `node_modules`, `dist`, `coverage`, `target`, `vendor`, `.next`, `.nuxt`, `.output`, `.turbo`, `.vercel`, `.cache` and `.DS_Store`. Symlinks that point to folders are followed.
- Hidden paths aren't scanned at all: a folder equal to or under a hidden path is skipped without being read.
- For each project it detects:
  - name: the folder name when it sits directly in the scan directory (or is the scan directory), otherwise its path relative to the scan directory, with `/` separators
  - package manager, first match wins: `bun.lock` or `bun.lockb` → bun; `pnpm-lock.yaml` → pnpm; `yarn.lock` → yarn; `package-lock.json` or `package.json` → npm; otherwise none
  - GitHub URL: the first `url =` in the `[remote "origin"]` block of `.git/config`, or the first `url =` anywhere in the file when there is no origin block. Only `git@github.com:owner/repo`, `ssh://git@github.com/owner/repo` and `https://github.com/owner/repo` are accepted (a trailing `.git` is dropped), all stored as `https://github.com/owner/repo`; other hosts give no URL
  - whether it has git, `package.json` and a README (any entry named `readme` or `readme.<anything>`, any case)
  - last-modified time: the project folder's own modification time
- A new record starts with status `unknown`, priority `none`, empty notes, and source `third-party` when its path is at or under a third-party path, else `first-party`.
- Results are sorted by name.
- Errors are recorded for each path and the scan carries on. A scan directory that is a file is recorded as "Path is not a directory."; a missing one with the system's error.
- Walks asynchronously, one folder at a time, so the app stays responsive. Sends progress (folders seen + current folder) at most every 100 ms over `projects:scan-progress`; `projects:scan-cancel` aborts it at once, even while a folder read hangs. A last progress event is always sent when a scan finishes. Only one scan runs at a time: starting another fails with "A scan is already running." Reloading or closing the window that started the scan aborts it too (`electron/pageGone.ts`), so a hung scan can't block the next window from scanning.
- **Merging with saved data**: your status, priority, notes and GitHub stats are kept across rescans, and new data from the scan fills in the rest.

### 4.2 Storage — `electron/storage/`

- Files: `stateRepository.ts` (reads, writes, migrations), `rowMappers.ts` (row ↔ record mapping, JSON helpers), `snapshots.ts` (snapshots, pre-WAL backup).

- SQLite through the built-in `node:sqlite`, at `~/Library/Application Support/Project Tracker/project-tracker.sqlite`.
- `PROJECT_TRACKER_USER_DATA=<dir>` moves it to `<dir>/project-tracker.sqlite`. The renderer reads the real path (`app:database-path`), so orchestrator and ticket-agent `sqlite3` commands query the DB the app opened, not the default.
- WAL mode with a 5-second busy timeout, so other processes can read and write while the app is open.
- Snapshots in `snapshots/` next to the DB, via `VACUUM INTO`: one on launch when the newest is over 24h old (before migrations), plus File → Back Up Database Now. Newest 7 kept. A failed snapshot logs a warning and startup continues. Restore steps in `README.md`.
- On open (`StateRepository` constructor), in order: busy timeout 5000 ms; for a file that already exists, the daily snapshot check, then a one-time copy to `project-tracker.pre-wal-backup.sqlite` beside the DB when the file isn't in WAL mode yet; `journal_mode = WAL`; `foreign_keys = ON`; then one transaction that:
  - creates missing tables and adds missing columns (additive only: nothing is ever dropped or renamed), then creates the triggers;
  - when the stored schema version is below 5, flags the lanes with the built-in closing lane ids as `closes_ticket` (the trigger then dates the tickets already in them);
  - when it is below 7, copies a non-blank `orchestrator_prompt_override` into an empty `current_agent_orchestrator_prompt`, in live lanes and in stored workflows;
  - renames a built-in workflow (id `default`) still named "Default" to "Development Workflow", unless the board already has a workflow of that name;
  - deletes rows that reference a project whose row is gone;
  - writes the schema version (7) and makes sure the user row exists.
- Every write transaction is `BEGIN IMMEDIATE`, so a competing writer waits out the busy timeout instead of failing.
- Snapshot files are named `project-tracker-<ISO time with ":" and "." written as "-">.sqlite`. A newest snapshot dated in the future counts as stale. A database created on this launch gets no launch snapshot.
- A database that won't open: the desktop app shows an error box titled "Project Tracker could not open its database" with the file path, the reason and "The file was left untouched. The app will quit; move the file aside to start fresh, or restore a backup, then reopen it.", then quits. The web server prints the path and reason with "The file was left untouched. Move it aside to start fresh, or restore a backup." and exits before listening.
- An empty database (no projects and no `version` setting) is seeded on its first read.
- Tables: `schema_meta`, `users`, `projects`, `project_members`, `swim_lanes`, `tickets`, `project_paths`, `user_paths`, `user_settings`, `workflows`, `lane_store`, `workflow_store`. Columns, settings keys and triggers are listed under **Schema** at the end of this section.
- Saves write only what changed: changed fields for tickets, changed rows for everything else. Whole-state saves (`project-state:save`: scan merges, GitHub stats, path lists, board preferences, theme) are diffed against what this connection last read; tickets, lanes and project fields go through their own per-row channels (4.5).
- Text written as a BLOB, for example with a bare `readfile()`, is decoded as UTF-8 when read.
- When a board is read, any ticket whose lane no longer exists moves to No status, and tickets without a number get one.
- The web build (4.8) reaches the same file through the local web server, one repository connection per browser tab.
- Local only today. Cloud provider costs for 1 → 1M users (AWS, Azure, GCP, Cloudflare): `docs/research/t78-cloud-db-cost-analysis.pdf`, re-runnable via `python3 -I docs/research/t78-cost-model.py`.

**Schema** (`electron/storage/schema.ts`, version 7). Ids, paths and timestamps are TEXT; timestamps are ISO-8601 UTC with milliseconds; booleans are INTEGER 0/1; `*_json` columns hold JSON text and are NULL when empty.

`schema_meta` — one row.

| Column | Type | Meaning |
|---|---|---|
| `version` | INTEGER NOT NULL | schema version, rewritten on every open |

`users`

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT PRIMARY KEY | user id; the only user is `local` |
| `name` | TEXT NOT NULL | display name, `Local` |
| `created_at` | TEXT NOT NULL | when the row was added |

`projects` — shared, one row per project folder.

| Column | Type | Meaning |
|---|---|---|
| `path` | TEXT PRIMARY KEY | absolute POSIX path |
| `name` | TEXT NOT NULL | display name from the scanner |
| `status` | TEXT NOT NULL | `active`, `ongoing`, `paused`, `completed`, `archived`, `hidden` or `unknown` |
| `priority` | TEXT NOT NULL | `high`, `medium`, `low` or `none` |
| `notes` | TEXT NOT NULL | free text |
| `source` | TEXT NOT NULL | `first-party` or `third-party` |
| `package_manager` | TEXT | `bun`, `pnpm`, `yarn`, `npm` or NULL |
| `github_url` | TEXT | normalized https URL |
| `github_json` | TEXT | last fetched repo stats |
| `has_git`, `has_package_json`, `has_readme` | INTEGER NOT NULL | scanner flags |
| `last_modified_at` | TEXT | folder modification time |
| `last_scanned_at` | TEXT NOT NULL | the scan that last saw it |
| `archived` | INTEGER NOT NULL DEFAULT 0 | 1 when its scan directory is no longer configured: kept, never shown |
| `active_workflow_id` | TEXT | the board's active workflow; NULL until its first workflow switch or create |

`project_members` — who can see a project. Primary key (`project_path`, `user_id`).

| Column | Type | Meaning |
|---|---|---|
| `project_path` | TEXT NOT NULL, references `projects(path)` ON DELETE CASCADE | the project |
| `user_id` | TEXT NOT NULL, references `users(id)` ON DELETE CASCADE | the member |
| `joined_at` | TEXT NOT NULL | when added |

`swim_lanes` — primary key (`project_path`, `id`).

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT NOT NULL | lane id, unique per board (`unassigned` for No status) |
| `project_path` | TEXT NOT NULL, references `projects(path)` ON DELETE CASCADE | the board |
| `name` | TEXT NOT NULL | display name |
| `agent_prompt` | TEXT NOT NULL | lane agent prompt |
| `agent_file_path` | TEXT NOT NULL | agent markdown file path, '' when unset |
| `output_target` | TEXT NOT NULL DEFAULT '' | Output location |
| `orchestrator_prompt` | TEXT NOT NULL DEFAULT '' | lane instructions for the orchestrator |
| `orchestrator_file_path` | TEXT NOT NULL DEFAULT '' | orchestrator markdown file path |
| `orchestrator_prompt_override` | TEXT NOT NULL DEFAULT '' | dormant: only read by the open-time copy above |
| `current_agent_orchestrator_prompt` | TEXT NOT NULL DEFAULT '' | saved current orchestrator prompt |
| `default_agent_orchestrator_prompt` | TEXT NOT NULL DEFAULT '' | saved default orchestrator prompt |
| `auto_run_agent_id` | TEXT | Auto Run agent, NULL = Claude Code |
| `auto_run_terminal_id` | TEXT | Auto Run terminal, NULL = follow Open In |
| `auto_run_worktrees` | INTEGER NOT NULL DEFAULT 1 | worktree and branch per ticket |
| `full_auto` | INTEGER NOT NULL DEFAULT 0 | lane Full auto |
| `closes_ticket` | INTEGER NOT NULL DEFAULT 0 | tickets entering count as closed |
| `position` | INTEGER NOT NULL | column order; -1 for No status |
| `is_unassigned` | INTEGER NOT NULL DEFAULT 0 | 1 on the No status row |
| `agent_sets_version` | INTEGER NOT NULL DEFAULT 0 | agent decides the semantic version |
| `waits_for_pull_request_merge` | INTEGER NOT NULL DEFAULT 0 | dormant, never read or written |
| `orchestrator_poll_minutes` | INTEGER NOT NULL DEFAULT 2 | poll interval |
| `orchestrator_poll_active` | INTEGER NOT NULL DEFAULT 1 | 0 = never polls |
| `auto_run_model` | TEXT NOT NULL DEFAULT '' | Auto Run model, '' = unset |
| `orchestrator_agent_id` | TEXT | NULL = same as ticket agent |
| `orchestrator_model` | TEXT NOT NULL DEFAULT '' | orchestrator model, '' = unset |
| `next_lane_id` | TEXT | Next Lane; not a foreign key (may be `unassigned`) |
| `graph_position_json` | TEXT | `{x, y}` in graph view, NULL = default slot |
| `stacks_below_previous` | INTEGER NOT NULL DEFAULT 0 | stacked under the previous lane's column |
| `auto_run_host` | TEXT NOT NULL DEFAULT '' | ticket machine ref |
| `auto_run_remote_paths_json` | TEXT | per-lane remote paths, read only to seed `remote_repo_paths` |
| `orchestrator_host` | TEXT NOT NULL DEFAULT '' | orchestrator machine ref |

`tickets` — UNIQUE (`project_path`, `number`).

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT PRIMARY KEY | ticket id |
| `project_path` | TEXT NOT NULL, references `projects(path)` ON DELETE CASCADE | the board |
| `lane_id` | TEXT NOT NULL | its lane; not a foreign key (`unassigned` has no row until configured) |
| `assignee_id` | TEXT, references `users(id)` ON DELETE SET NULL | NULL = unassigned |
| `number` | INTEGER NOT NULL | per-board ticket number |
| `title`, `description` | TEXT NOT NULL | ticket text |
| `created_at` | TEXT NOT NULL | creation time |
| `updated_at` | TEXT | last edit |
| `branch_name`, `worktree_path` | TEXT | where the work lives |
| `pull_request_url`, `pull_request_state`, `pull_request_merged_at` | TEXT | PR link and last known state |
| `labels_json` | TEXT | string array |
| `checklist_json` | TEXT | array of `{text, done}` |
| `agent_run_json` | TEXT | last agent run (fields below) |
| `external_id`, `external_url` | TEXT | GitHub issue the ticket came from |
| `full_auto` | INTEGER NOT NULL DEFAULT 0 | ticket Full auto |
| `external_links_json` | TEXT | string array |
| `images_json` | TEXT | absolute attachment paths |
| `move_to_lane_id` | TEXT | ticket Next Lane override |
| `move_on_complete` | INTEGER NOT NULL DEFAULT 0 | armed to move when done |
| `move_rules` | TEXT | Move Rules text |
| `move_rules_passed_lane_id` | TEXT | lane in which an agent confirmed the rules |
| `ready_lane_id` | TEXT | lane the ticket was marked ready in |
| `closed_at` | TEXT | set by triggers only |
| `version` | TEXT | SemVer |
| `agent_id` | TEXT | ticket agent, NULL = Claude Code |
| `model` | TEXT NOT NULL DEFAULT '' | ticket model |
| `lane_position` | INTEGER | manual slot within a lane |
| `lane_position_lane_id` | TEXT | the lane that slot is valid in |
| `machine` | TEXT NOT NULL DEFAULT '' | ticket machine ref |

`agent_run_json` fields (`TicketAgentRun` in `src/shared/tickets.ts`): `at` (last change), `startedAt`, `laneId` (the lane the run launched for), `output`, `status` (`running`, `succeeded`, `failed`, `blocked`, `interrupted`), `succeeded`, `seenAt`, `mode` (`headless` or `terminal`), `sessionId`, `cwd`, `attempts`, `agentId`, `terminalId`, `tabTitle`, `host` (machine ref of a remote run).

`project_paths` — shared path lists.

| Column | Type | Meaning |
|---|---|---|
| `kind` | TEXT NOT NULL | `hidden` or `third_party` |
| `path` | TEXT NOT NULL | the path; primary key (`kind`, `path`) |

`user_paths` — per-user path lists.

| Column | Type | Meaning |
|---|---|---|
| `user_id` | TEXT NOT NULL, references `users(id)` ON DELETE CASCADE | owner |
| `kind` | TEXT NOT NULL | `scan` |
| `path` | TEXT NOT NULL | the path; primary key (`user_id`, `kind`, `path`) |

`user_settings` — per-user key/value.

| Column | Type | Meaning |
|---|---|---|
| `user_id` | TEXT NOT NULL, references `users(id)` ON DELETE CASCADE | owner |
| `key` | TEXT NOT NULL | setting name; primary key (`user_id`, `key`) |
| `value` | TEXT NOT NULL | setting value |

`user_settings` keys:

| Key | Value |
|---|---|
| `version` | state format number |
| `updated_at` | time of the last whole-state save |
| `snapshot_scanned_at` | time of the last scan |
| `snapshot_failures` | JSON array of `{path, message}` from the last scan |
| `board_preferences` | JSON object, project path → that board's view preferences |
| `theme` | theme id |
| `machines` | JSON array of `{id, name, host, user?, port?, keyPath?}` |
| `ssh_config_path` | ssh config file path, '' = default |
| `remote_repo_paths` | JSON object `{<project path>: {<machine ref>: <remote path>}}`; when the key is absent it is built once from every lane's `auto_run_remote_paths_json` and saved |

`workflows` — a board's named lane sets. Primary key (`project_path`, `id`).

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT NOT NULL | workflow id (`default` for the built-in one) |
| `project_path` | TEXT NOT NULL, references `projects(path)` ON DELETE CASCADE | the board |
| `name` | TEXT NOT NULL | workflow name |
| `position` | INTEGER NOT NULL | order in the picker |
| `lanes_json` | TEXT NOT NULL | stored copy: full `swim_lanes` rows |
| `store_entry_id` | TEXT | the published entry it is linked to |
| `synced_at` | TEXT | that entry's `updated_at` as of the last pull or publish |
| `synced_fingerprint` | TEXT | SHA-256 of the shared lanes and prompts at that sync |

`lane_store` — global lane presets (Swimlane Store).

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT PRIMARY KEY | entry id |
| `lane_id` | TEXT NOT NULL | id of the lane it was saved from |
| `origin_project_path` | TEXT NOT NULL | board it was saved from |
| `name` | TEXT NOT NULL | lane name |
| `lane_json` | TEXT NOT NULL | the lane row without project path, position, graph position, stacking and the three machine columns |
| `agent_markdown`, `orchestrator_markdown` | TEXT NOT NULL DEFAULT '' | the two files' contents |
| `created_at`, `updated_at` | TEXT NOT NULL | entry dates |

`workflow_store` — published workflows, shared by every board.

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT PRIMARY KEY | entry id |
| `workflow_id` | TEXT NOT NULL | workflow it was published from |
| `origin_project_path` | TEXT NOT NULL | board it was published from |
| `name` | TEXT NOT NULL | workflow name |
| `lanes_json` | TEXT NOT NULL | lane rows without project path and machine columns, file paths blanked, No status left out |
| `prompts_json` | TEXT NOT NULL DEFAULT '{}' | lane id → `{agent, orchestrator}` file text |
| `created_at`, `updated_at` | TEXT NOT NULL | entry dates |

Indexes: `tickets (project_path, lane_id)`, `tickets (assignee_id)`, `tickets (external_id)`, `swim_lanes (project_path, position)`, `project_members (user_id)`.

Triggers keep derived columns right even when an agent writes with the `sqlite3` CLI while the app is closed:

- A ticket's `lane_id` changes: `closed_at` becomes NULL when the new lane doesn't close tickets, stays as it was when both the old and the new lane close (now, if it was empty), and otherwise becomes now.
- A ticket is inserted into a closing lane: `closed_at` = now.
- A ticket's `lane_id` changes and `lane_position_lane_id` isn't the new lane: `lane_position` and `lane_position_lane_id` are cleared.
- A lane's `closes_ticket` flips: every ticket in it gets `closed_at` = its `updated_at` (else `created_at`) when turned on, NULL when turned off.
- A lane row is inserted already closing: tickets in it with no `closed_at` get their `updated_at` (else `created_at`).

### 4.3 Agents — `src/shared/agents.ts`, `electron/agentRun.ts`

| Agent (id) | Command | Background args | Terminal args | Model flag | Session name flag | Start session | Resume |
|-------|---------|-----------------|---------------|------------|-------------------|---------------|--------|
| Claude Code (`claude-code`, default) | `claude` | `-p --permission-mode acceptEdits` | — | `--model` | `--name` | `--session-id <id>` | `--resume <id>` |
| Codex (`codex`) | `codex` | `exec --sandbox workspace-write` | — | `-m` | — | — | — |
| Hermes (`hermes`) | `hermes` | `-z` | `chat -q` | — | — | — | — |
| opencode (`opencode`) | `opencode` | `run` | `--prompt` | `-m` | — | — | — |

- Suggested models (the field still takes any text; an agent without a model flag hides the model field):
  - Claude Code: `fable`, `opus`, `sonnet`, `haiku`, `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`. Default model `claude-opus-5-5`; the other agents have none.
  - Codex: `gpt-6.1-sol`, `gpt-6.1-terra`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`.
  - opencode: `anthropic/claude-opus-5-5`, `anthropic/claude-sonnet-5-5`, `anthropic/claude-haiku-5-5`, `openai/gpt-6.1-sol`, `openai/gpt-6.1-terra`, `openai/gpt-5.6-sol`, `opencode/big-pickle`.
- Session ids are random UUID v4, made only for agents that have both start-session and resume words; anything that isn't a v4 UUID is never put on a command line. Agents without them get no session id, no retry and no Resume.
- An unknown or missing agent id falls back to Claude Code everywhere (`findAgent`).
- Custom agents: only the four built-ins are ever offered. The merge rule exists (`availableAgents`: an entry in `state.agents` is listed after the built-ins, one with the id of Codex, Hermes or opencode replaces that built-in, Claude Code can't be replaced), but nothing stores or loads `state.agents`: no table, column, `user_settings` key or channel carries it, so the list is always empty.
- Background runs get `PATH` = `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin`, `/usr/local/bin`, then the app's own `PATH`, because packaged apps don't get your shell PATH. The agent's stdin is closed at once, so a CLI never waits for piped input.
- Stored output: a successful run keeps its trimmed stdout; a failed one keeps stdout, stderr and the failure reason, separated by blank lines. Outputs of retried attempts are joined by a `--- retry ---` line. A retry sends the prompt "Continue the task. Your previous attempt was interrupted." plus the RUN STATUS instruction. The blocked check reads the last stdout line, ignoring lines that are only a code fence, and matches `RUN STATUS: blocked` in any case after leading punctuation.
- A missing CLI produces "X CLI (`cmd`) was not found. Install it or add it to your PATH."

### 4.4 How a ticket prompt is built

The parts below are joined in this order with one blank line between them; empty parts are left out (`ticketAgentPrompt` in `src/shared/agents.ts`):

1. The lane's agent prompt, trimmed, with `{{next_lane}}` / `{{next_lane_id}}` filled.
2. `Additional context (from <path>):` + the lane's Agent markdown file text (tokens filled), when it has text and isn't a copy of the box text.
3. Ticket metadata, one line each, in this order:
   - `Ticket #N: <title>`
   - `Status: <lane name>`
   - then, where set: `Assignee: <name>`, `Labels: a, b`, `Branch: …`, `Worktree: …`, `Version: …`, `Pull request: <url>`, `Source: <GitHub issue url>`
   - `Links:` followed by one `- <url>` line per external link
   - `Attachments (open each path to view it):` followed by one `- <absolute path>` line per attachment
   - `Checklist:` followed by `- [x] <text>` / `- [ ] <text>` lines
4. The session line, only for launches that carry a session id and tab title (Auto Run, Full auto): `Your session id is <id>; your tab is "<title>". Include both in every message to the orchestrator.`
5. The ticket description, trimmed.
6. The Move rules block, when the ticket has rules.
7. The version instruction, on lanes with **Agent sets semantic version** on.
8. The Full auto instruction, when the lane or the ticket has Full auto on.
9. The machine notice, when the ticket or the orchestrator runs on a remote machine.
10. `Output: <target>` and its standing instruction, when the lane has an Output.

Hidden ticket-modal fields change nothing here.

Fixed blocks:

- **Output**: `Output: <target>` then "Put your work there. Paths are relative to the project directory unless absolute. If that location already exists, use it as-is without asking; otherwise create it."
- **Move rules**: "Move rules: move this ticket only when every rule below and every checklist item pass.", the rules as `- ` bullets (numbered rules keep their number and get no bullet), "Once every rule passes, confirm it:", then a `sqlite3 "<db path>" '<sql>'` command whose SQL is `UPDATE tickets SET move_rules_passed_lane_id = '<lane id>', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '<ticket id>' AND lane_id = '<lane id>';`. The lane id is the lane the prompt was built for, so a ticket moved mid-run can't be confirmed for another lane.
- **Version**: "Semantic version: you decide whether this ticket's work needs a version and what it is (MAJOR.MINOR.PATCH). Leave it unset if it doesn't apply yet. To set or change it:" then a `sqlite3` command whose SQL is `UPDATE tickets SET version = '<X.Y.Z>', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE project_path = '<project path>' AND number = <N>;`.
- **Full auto**: "Full auto is on. Work without stopping to ask for confirmation. Leave the ticket in this lane while you work, even if other instructions say to move it when work starts: any move starts the next lane's agent. Move it once, when this lane's work is done, to the next lane as instructed above. Not stopping to ask does not mean dropping questions: anything only the user can answer goes in your open questions. Never exit, kill your own process or close your tab, even with zero open questions: only the orchestrator closes tabs. With open questions, stop with them as the last thing on screen. Finish in this order: move the ticket (when allowed), print your final footer, then message the orchestrator, if one is watching this lane, as your very last action. Nothing comes after that message."
- The database path in those commands is `"$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite"`.
- **Machine notice**, by where things run:
  - ticket remote, orchestrator elsewhere or none: "Running on <machine>: the tracker database and the orchestrator are not reachable. Ignore any instruction to update or move the ticket or to send messages. Commit and push your branch, then stop."
  - ticket and orchestrator on the same remote machine: "Running on <machine>: the tracker database is not reachable. The orchestrator runs on this machine. Ignore any instruction to update or move the ticket. Commit and push your branch, then stop."
  - ticket local, orchestrator remote: "The orchestrator runs on <machine> and cannot get messages from this machine: send it none."
- On a remote machine the prompt also leaves out the Worktree line, the Attachments block, the Move rules block and the version instruction, and shortens Full auto to "Work without stopping to ask for confirmation. Exit only when nothing waits on you; otherwise leave open questions as the last thing on screen." The session line is added only when the ticket and the orchestrator run on the same machine.

If the finished prompt starts with `-`, a line `Instructions:` is put in front so the CLI doesn't read it as an option.

Terminal command: `<cli> [model flag '<model>'] [--name '<N>-<Lane>'] [session id args] [terminal args] '<prompt>'`, joined by single spaces. The session name is the ticket number, a dash, and the lane name with whitespace runs turned into dashes and control characters removed (`Unassigned` for No status, the lane id when the name is empty); only agents with a name flag get it (built in: Claude Code). The prompt, model and name are wrapped in single quotes with each embedded `'` written as `'\''`, so text from GitHub issues is passed as one literal argument and never runs as code.

Background run: the CLI is started directly with `[background args] [model flag, model] [session id args] <prompt + blank line + RUN STATUS line>`, no shell and no session name.

A model that is blank or starts with `-` adds no model flag in either form.

### 4.5 Security boundaries — `electron/main.ts`, `electron/preload.cts`, `electron/ipcHandlers.ts`, `electron/ipcValidators.ts`

- Files: `ipcHandlers.ts` registers the channels, `ipcValidators.ts` checks their payloads, `launchers.ts` holds the app and terminal launch helpers.
- Context isolation is on, Node integration is off, and the renderer is sandboxed. The renderer can only reach the API the preload script exposes.
- Every IPC handler checks the sending frame's URL (`electron/trustedSender.ts`). Packaged builds: it must be a `file:` URL with exactly the bundled page's path. Development: its origin must equal the dev server's (`VITE_DEV_SERVER_URL`, port picked per checkout). Hash and query are ignored. Failures: "Rejected IPC call from an unknown renderer frame." and "Rejected IPC call from an unexpected renderer origin." The same test decides which navigations stay in the window. The web server's equivalent is its request guard (4.8).
- Payloads are type-checked, and paths are normalized to POSIX absolute paths. A rejected ticket or lane patch names the first bad key: `Invalid lane update payload: rejected key "<key>".` (`patchRejection` in `electron/ipcValidators.ts`)
- Actions that touch the disk or start programs refuse a project path that isn't a scan directory or under one, with "Project path is outside configured scan directories.": Open In, Auto Run, worktree preparation, agent runs, README reads, lane markdown reads and file creation, Swimlane Store save and add, and workflow publish, add and get-update. A headless run's `cwd` must be inside a scan directory too. Plain data writes (tickets, lanes, projects, workflows) are not path-checked.
- Open In targets, Auto Run terminals and agents are looked up by id in fixed lists, so the renderer can't choose which program runs.
- Child processes get their arguments as an array, never through a shell.
- External links (http and https only) open in the system browser. All other navigation and new windows are blocked.
- `NSAppleEventsUsageDescription` is set so macOS allows the AppleScript launches.

**Channels.** Request channels carried by both transports, desktop IPC and the web server (`IPC_CHANNELS` in `src/shared/bridgeApi.ts`); each takes one payload and gives one reply:

| Channel | Purpose |
|---|---|
| `project-state:get` | full state read (pulls pending published-workflow updates first) |
| `project-state:refresh` | full state when another process wrote since this caller's last read, else null |
| `project-state:save` | whole-state save, diffed; returns a fresh read |
| `ticket:create`, `ticket:update`, `ticket:delete` | one ticket; delete also removes its attachment folder |
| `ticket-images:save-bytes` | store pasted, dropped or uploaded file bytes for a ticket; returns the stored path |
| `ticket-images:remove` | delete one attachment file |
| `ticket-images:copy` | copy attachments to another ticket |
| `ticket-images:open` | open an attachment in its default app |
| `lane:create`, `lane:update`, `lane:reorder`, `lane:delete` | swim lane writes; create also makes the lane's default markdown files |
| `lane:ensure-markdown-files` | create the lane's default agent and orchestrator files where their paths are empty |
| `lane:read-markdown-context` | a lane's agent or orchestrator file text; null when missing, blank or outside the scan directories |
| `workflow:activate`, `workflow:createEmpty`, `workflow:save`, `workflow:clone`, `workflow:summaries` | a board's workflows |
| `lane-store:list`, `lane-store:save`, `lane-store:delete`, `lane-store:add` | Swimlane Store |
| `workflow-store:list`, `workflow-store:publish`, `workflow-store:delete`, `workflow-store:add`, `workflow-store:get-update` | published workflows |
| `project:update` | status, priority and notes of one project |
| `projects:scan`, `projects:scan-cancel` | run or abort the scan |
| `dialog:pick-scan-directory` | folder chooser; null on cancel |
| `project:open-in` | open the project in an app, or run a command in a terminal tab |
| `lane:auto-run` | terminal Auto Run; returns `runDirectories` |
| `lane:prepare-worktrees` | make ticket worktrees without launching; returns `worktreePaths` |
| `ticket:run-agent` | headless agent run; returns `{succeeded, blocked, output, attempts}` |
| `machines:list`, `machines:save`, `machines:remove`, `machines:set-config`, `machines:set-remote-path`, `machines:test` | Machine settings (3.5) |
| `app:started-at` | when this main process started (ISO time) |
| `app:database-path` | the database file the app opened |
| `terminal:tabs-alive` | per tab title: `alive`, `gone` or `unknown` |
| `metrics:get` | per-project numbers for the Metrics pane |
| `project:fetch-github` | repo stats |
| `project:fetch-github-issues` | open issues, plus closed ones updated after a given time |
| `ticket:fetch-pull-request` | PR state for a ticket |
| `project:read-readme` | README text and file name |

Desktop-only request channels (`electron/main.ts`):

| Channel | Purpose |
|---|---|
| `page-find:search`, `page-find:stop` | find on page (1.4) |
| `theme:set-native` | `light` or `dark`, for the window buttons' contrast |
| `ticket-images:pick` | native file chooser titled "Attach files", multi-select, attachment extensions only |

Push channels, main → window:

| Channel | Payload |
|---|---|
| `project-state:external-change` | none |
| `projects:scan-progress` | `{directoriesSeen, currentPath}` |
| `ticket:agent-retry` | `{sessionId?, attempt, of, delayMs}` |
| `page-find:result` | `{activeMatchOrdinal, matches, finalUpdate}` |

Pushes to a closed window are dropped. Payloads and replies are plain JSON; the one exception is the file bytes of `ticket-images:save-bytes`.

### 4.6 Build and release — `package.json`

- `bun run dev` (`scripts/dev.mjs`) runs the Vite dev server and Electron together with hot reload. Each checkout gets its own fixed port: main checkout 5173, a linked worktree 5200–5899 hashed from its path; `PROJECT_TRACKER_DEV_PORT` overrides. A taken port fails loudly (`--strictPort`) instead of drifting. Cmd+Q, closing the last window (dev only) or Ctrl+C stops both and frees the port. `scripts/dev-electron.mjs` runs `tsc --watch` on the main process and preload. After each clean compile it relaunches Electron, so main stays in step with the hot-reloaded renderer. A compile with errors leaves the running app alone. Worktree port = 5200 + (first 4 bytes of SHA-256 of the checkout's top-level path, as a big-endian unsigned integer, mod 700). A folder that isn't a git checkout uses 5173. An override that isn't an integer 1–65535 stops with "PROJECT_TRACKER_DEV_PORT must be a port number, got "<value>"."; a taken port stops with "Port <N> is taken. Set PROJECT_TRACKER_DEV_PORT to use another." The server binds to 127.0.0.1 and prints "Dev server: http://127.0.0.1:<port>".
- `bun run build`: clears `out/`, type-checks the renderer, builds it with Vite, compiles main and preload. `bun run typecheck` checks renderer, main and the evals. `bun run test` runs vitest once. `bun run start:dev` runs Electron on the built output.
- `bun run dist`: stops first with "Dist aborted before building:" when no notarization credentials are set (`APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`, or `APPLE_API_KEY` + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER`, or `APPLE_KEYCHAIN_PROFILE`); then builds and packages a `.dmg` and a `.zip` with electron-builder for the build machine's architecture into `dist/`. App id `com.projecttracker.desktop`, category developer tools. Names: `Project-Tracker-<version>-<arch>.dmg`, `Project-Tracker-<version>-<arch>-mac.zip`. The DMG is signed, then notarized and stapled by a post-build hook.
- `bun run release`: the same, and also needs a GitHub token (`GITHUB_RELEASE_TOKEN`, `GH_TOKEN` or `GITHUB_TOKEN`, first set wins; "Release aborted before building:" otherwise). After the build it makes sure a draft release tagged `v<version>` exists (creates it, reuses a draft, or warns that the release is already published), then uploads there. Auto-update reads these releases.
- `bun run start:prod`: quits a running Project Tracker, then opens a new instance of the `.app` found under `dist/`; with no `.app` it opens the `.dmg` (else `.zip`); with neither it fails with "No packaged Project Tracker app or installer found. Run `bun run dist` first."
- `bun run eval` runs the behavioral prompt evals (see 4.7). It's opt-in and never part of `bun run test` or CI.
- `bun run set-version <version> <ticket>...` (`scripts/set-ticket-version.mjs`) stamps one SemVer on many tickets in the tracker DB. Tickets as `12 14 15,16`; a `#` prefix must be quoted (`'#14'`) or the shell treats it as a comment. Project defaults to the main checkout of the cwd repo (works from worktrees); `--project` / `--db` override. All-or-nothing: any number missing for that project → error, nothing written. Prints `#N title: from → to` per ticket. The app picks the change up live.
- `bun run scale-test [--keep] [--port 9333]` (`scripts/scale-test.mjs`) grows one throwaway board on a `.backup` copy of the live DB (isolated `PROJECT_TRACKER_USER_DATA`) and times ticket create + open through the real UI over CDP at 10…100 (step 10), then every 100, until median-of-3 creation > 5 s, 20,000 tickets or 60 min. Writes a CSV; `scripts/scale-report.mjs` turns it into a PDF via `printToPDF`. `--tag <name>` names the output files. Last runs: `docs/reports/t118-scaling-report.pdf` (before), `docs/reports/t134-scaling-report.pdf` (after).
- Large source file audit (non-test files over ~800 lines, with the split ticket filed for each): `docs/prd/t153-identify-large-code-files.md`. Audit only, no code.
- Design record: `Design/DESIGN.md` (tokens per theme, type, spacing, components, screen inventory), `Design/screenshots/` (one PNG per view, named `<section>-<view>.png` after this map), `Design/README.md` (file → section → Stitch screen id). Mirrored in the Google Stitch project **ProjectTracker** (id `11619235795664756494`), which the "Design - Google Stitch" lane builds on. Docs only, no code.
- CI (`.github/workflows/ci.yml`): one `check` job on `ubuntu-latest` runs `bun install --frozen-lockfile`, `bun run typecheck`, `bun run test` and `bun run build` on every PR to `main` and every push to `main`. Bun is pinned to 1.3.11; Node 22 is set up because vitest runs under Node and `node:sqlite` needs ≥ 22.5. `check` is a required status check on `main`. No `.dmg` packaging in CI (needs signing creds). CI cancels an in-flight run when a newer commit lands on the same PR (never on `main`) and runs with read-only repository permission.

### 4.7 Lane prompt evals — `evals/`

- Static tier, part of `bun run test`:
  - `evals/static/lint.test.ts` checks every `SwimlaneAgentPrompt/**/*.md` (empty files are allowed): it names only lane ids on `evals/fixtures/board.json` (a lane id is a hyphenated lowercase token in backticks, or after "move/moved/push … to"), and it has no hard-coded real DB path (`project-tracker.sqlite` or `Library/Application Support/Project Tracker`). For every prompted fixture lane, the assembled prompt never starts with `-`.
  - `evals/static/judge.test.ts` unit-tests the judge's parsing.
  - `evals/static/snapshots.test.ts` snapshots the assembled prompt for each prompted lane × 4 ticket variants (bare, full auto, branch + worktree, checklist). A prompt edit shows as a snapshot diff in the PR.
- Behavioral tier, `bun run eval`:
  - Each case in `evals/fixtures/cases/<lane>/` runs the lane's real agent against a throwaway world: temp git repo with a local bare `origin`, temp Project Tracker DB, stubbed `gh` / `osascript` / `mise`.
  - The prompt gets the temp DB path through `TicketPromptContext.databasePath` plus an appended system prompt, so the agent never writes to the real DB.
  - Graded on outcome (end lane, move count from a SQLite trigger, required fields, stub calls), then by an LLM judge (`evals/judge.ts`) on the case's rubric using the agent's tool-call trajectory.
  - A case passes at ≥ ⌈2N/3⌉ of `EVAL_RUNS` (default 3). Knobs: `EVAL_LANE`, `EVAL_RUNS`, `EVAL_AGENT`, `EVAL_EXTRA_ARGS`, `EVAL_KEEP`, `EVAL_JUDGE`, `EVAL_JUDGE_MODEL`. `EVAL_RUNS` must be a positive integer. `EVAL_LANE` limits the run to one lane id, `EVAL_AGENT` picks the agent id under test (default Claude Code), `EVAL_EXTRA_ARGS` adds space-separated CLI words, `EVAL_KEEP=1` keeps the sandboxes, `EVAL_JUDGE=0` skips the judge, `EVAL_JUDGE_MODEL` sets its model. The judge always runs on Claude and only when the case has a rubric and the outcome checks passed. The eval ticket is number 9046.
  - Results: a lane × case table on stdout and `evals/results/<timestamp>.json` (gitignored).
  - The real DB is guarded: any row with the eval ticket number or a sandbox project path fails the case.
  - `evals/behavioral/sync.eval.test.ts` checks each lane's committed prompt file (saved path, else `SwimlaneAgentPrompt/<lane>/AgentPrompt.md`) against its lane's prompt in the live DB.

---

### 4.8 Web app — `electron/web/server.ts`, `src/services/webBridge.ts`

- `bun run web` builds `src/` with `vite build --mode web` into `out/web/` and starts a Node server on `http://127.0.0.1:5174` (`PROJECT_TRACKER_WEB_PORT` to change it).
- `src/main.ts` installs `webBridge` as `window.projectTracker` before mount. Each method posts the preload's payload to `POST /api/invoke/<channel>`. Both the preload and the web bridge `satisfies ProjectTrackerBridge` (`src/shared/bridgeApi.ts`), so neither can drift from the interface.
- Every renderer call goes through `bridge()` in `src/services/projectTrackerApi.ts`. A method missing from `window.projectTracker` (renderer hot-reloaded past a preload compiled at `bun run dev` launch) throws `App bridge is out of date (missing "<method>") — restart Project Tracker.` instead of `... is not a function`.
- The server runs the same `createIpcHandlers` as `electron/main.ts`. The channel list is `IPC_CHANNELS` in `src/shared/bridgeApi.ts`; every channel is tabled in 4.5, where the desktop-only ones are the channels this server doesn't serve.
- `POST /api/invoke/<channel>`: header `X-Client-Id` must be a UUID v4 (the page makes one per load, not kept across reloads); body is the JSON payload or empty. Replies: 200 `{"result": …}` (`{}` for no value); 404 `{"error":"Unknown channel: <name>"}`; 400 for a bad client id ("Missing or invalid X-Client-Id header."), unparsable JSON or a body over 140 MB ("Request body too large."); 500 `{"error": <handler message>}`; 409 "The web server restarted since this page loaded. Reload the page." for a whole-state save from a tab the server has no baseline for. The page turns any non-200 into an error with that message.
- `GET /api/events?client=<uuid>`: event stream that starts with a `: connected` comment and carries `external-change` (`{}`), `agent-retry` and `scan-progress`, each with a JSON body. Only tabs with an open stream are told about outside changes. One stream is opened per page, on first subscribe, and reconnects by itself.
- Other `GET`s outside `/api/` serve files from `out/web` (`/` → `index.html`); a path that escapes the folder or isn't a file is 404, a malformed escape 400. Unknown `/api/` paths are 404.
- Every response also carries `X-Content-Type-Options: nosniff`. Requests never time out, since an agent run holds its request open.
- Clipboard writes use `pbcopy`; opening a file or folder uses `open`.
- Startup: prints "Project Tracker web app: http://127.0.0.1:<port>". A bad `PROJECT_TRACKER_WEB_PORT` exits with "PROJECT_TRACKER_WEB_PORT must be a port number, got "<value>"."; a taken port with "Port <N> is already in use. Stop whatever is on it, or set PROJECT_TRACKER_WEB_PORT." The database is opened once before listening so an unopenable file fails the start.
- One `StateRepository` per browser tab, keyed by a random client id, so each tab has its own diff baseline and sees other tabs' writes as outside changes. Closed 30 s after the tab's event stream drops, or 30 s after its first request when it never opens a stream.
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
- `machines.ts`: machine settings as last read from main, loaded once per window on first use; labels, known-machine and remote-path lookups; the launch blocker for a project + machine ("Unknown machine: <ref>", the path's save state, or "Set the remote repo path for <machine>."); remote path saves (trimmed, empty ignored, unchanged skipped).
- `openIn.ts`: the Open In pick.
- `theme.ts`: the theme pick.
- Tests mirror the split: `projects.test.ts`, `agentRuns.test.ts`, `githubSync.test.ts`, sharing `projectsApiMock.ts` + `projectsStoreHarness.ts`.

### 4.10 Shared types and styles — `src/shared/`, `src/styles/`

- `src/shared/projectTypes.ts` is a barrel only. The types and pure helpers live in domain modules beside it: `projects.ts`, `tickets.ts`, `board.ts`, `moveRules.ts`, `agents.ts`, `autoRun.ts`, `orchestrator.ts`, `github.ts`, `preferences.ts`, `boardWrites.ts`, `graph.ts`, `machines.ts`. Runtime imports only point up that order, so there are no cycles.
- Also in `src/shared/`, outside the barrel: `bridgeApi.ts` (channel list and the bridge interface), `attachments.ts` (attachment allowlist and size rule), `openInTargets.ts` (Open In and terminal lists), `metrics.ts`, `cardWindow.ts`, `projectFilters.ts`, `plainJson.ts`.
- `src/styles/index.css` imports the per-area stylesheets in order: `base.css`, `dashboard.css`, `toasts.css`, `modal.css`, `board.css`, `ticket-modal.css`, `panels.css`. Lane settings modal rules live in `ticket-modal.css`.

## 5. Known quirks

Things in the code worth knowing, or fixing:

- **The Scan button's tooltip is wrong.** It says a `.git` must be present, but the scanner accepts any of 9 markers (see 4.1).
- **"N open" on the Dashboard links to `/pulls`,** but the count is GitHub's `open_issues_count`, which counts issues and PRs together.
- **Skip in the first-launch modal lasts only until the app reloads.** The modal comes back on the next launch until a scan succeeds or a scan directory is added.
- **Hiding then un-hiding a project resets its status to `unknown`.** Its previous status isn't restored.
- **Background agent runs can't be cancelled.** They time out after 30 minutes.
- **There's only one user ("Local").** The assignee features and per-user preferences are built for more users, but there's no screen for adding them.
- **Custom agents can't be added at all.** The code merges `state.agents` into the agent list, but nothing saves or loads that list, and there's no screen for it.
- **Nothing lists archived projects.** The only way to restore them is to re-add their folder by its path.
