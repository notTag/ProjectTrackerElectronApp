# Project999 (Electron)

Project999 is a macOS desktop app for keeping track of projects on your machine. Point it at the folders where you keep your work, then use the dashboard to check priorities and status or open a project's ticket board. Your data stays in a local SQLite database.

## Features

- See each project's status, priority, notes, README and GitHub stats on the dashboard.
- Give each project its own ticket board. Add as many swim lanes as you need and drag tickets between them.
- Save an agent prompt for each lane, including the built-in No status column. You can also point it at a markdown file for extra instructions.
- Import open GitHub issues as tickets. Importing again skips issues you've already pulled in, using the issue number to avoid duplicates.
- Assign shared tickets to a user and use the *Assigned to me* filter to find your work.

Agent prompts can be saved and edited, but they don't run yet. Connecting an agent provider is still on the to-do list.

## Prerequisites

- macOS for packaged builds; development may work on other platforms
- Node.js 18+ (22+ recommended)
- Bun or npm to install dependencies

## Setup

Clone the repository, then open the app directory and install dependencies:

```bash
cd electron-app
bun install
```

If you use npm:

```bash
npm install
```

## Development

Start the Vite dev server and Electron together with hot reload:

```bash
bun run dev
```

The launcher prints the dev server URL, then Electron opens once the server is ready. You don't need to set any environment variables.

Each checkout gets its own port, the same one every run, so two worktrees can run `bun run dev` side by side:

- Main checkout: `5173`
- Linked worktree: a port from `5200` to `5899`, picked from a hash of the worktree path
- Override: `PROJECT999_DEV_PORT=5199 bun run dev`

If the port is taken, `bun run dev` stops with an error instead of moving to another port. Quitting the app (Cmd+Q or closing the last window) or pressing Ctrl+C stops both Vite and Electron and frees the port.

## Production build

Build the renderer and Electron main process:

```bash
bun run build
```

To debug the build locally, run it with Electron:

```bash
bun run build
bun run start:dev
```

Create a signed, notarized macOS `.dmg` and `.zip`:

```bash
APPLE_KEYCHAIN_PROFILE=notary bun run dist
```

`dist` needs notarization credentials (see [Notarization credentials](#notarization-credentials))
and stops before building without them. A build that is signed but not
notarized opens on your Mac but shows "Project999 is damaged" on any other.
After the `.app` is notarized, the `.dmg` is also submitted to `notarytool` and
stapled, so it opens offline on a machine that has never seen it.

For a quick local package with no signing or notarization:

```bash
bun run build
CSC_IDENTITY_AUTO_DISCOVERY=false bunx electron-builder --mac --dir
```

You'll find the files in `dist/`. To open the packaged `.app`:

```bash
bun run start:prod
```

Before a release, run through the [packaged app smoke test](docs/packaged-smoke-test.md).

## Web app

The same Vue app also runs in a browser, served by a small local Node server:

```bash
bun run web
```

This builds the renderer in web mode into `out/web/`, compiles `electron/`, and
starts `electron/web/server.ts`. Open the URL it prints, `http://127.0.0.1:5174`
by default. Set `PROJECT999_WEB_PORT` to use another port; if the port is
taken the server exits with a message instead of picking one.

- Local only. The server listens on `127.0.0.1` and refuses requests whose `Host`
  or `Origin` isn't its own, because it can launch terminals and agents.
- Same database as the desktop app (`PROJECT999_USER_DATA` overrides it, same
  as the desktop app). Both can run at the same time; each browser tab and the
  desktop app see each other's writes within about 10 seconds.
- Runs on Node 22, not Bun: `node:sqlite` doesn't load under Bun.
- Add folder opens the macOS folder chooser from the server. It can open behind
  the browser; the Dirs panel also takes a typed absolute path.
- ⌘F is the browser's own find. Auto-update, the application menu and the native
  title bar are desktop only.

## Releasing

The packaged app updates itself from
[GitHub Releases](https://github.com/notTag/ProjectTrackerElectronApp/releases)
using `electron-updater`. On launch it checks for a newer release, downloads it
in the background, and installs it when you quit. The check is skipped in
development, and a failed check (offline, no release yet, bad signature) is
logged and ignored, so it never blocks the app from starting.

To publish an update for people who already have the app installed:

1. Bump `version` in `package.json`. The updater only installs a higher version.
2. Build, sign, notarize and upload:

   ```bash
   GH_TOKEN=<token with repo scope> \
   APPLE_KEYCHAIN_PROFILE=notary \
   bun run release
   ```

3. Open the draft release on GitHub and publish it. The updater ignores drafts.

`bun run release` uploads the `.dmg`, `.zip`, the zip's `.blockmap` and the
`latest-mac.yml` update manifest to one draft release. It creates that draft
before electron-builder runs; otherwise electron-builder's parallel uploads can
each create their own. Artifact names have no spaces so the `.blockmap` name
matches the `.zip`, which differential updates depend on. The `.zip` is what the
updater downloads, so keep both targets. The
`.dmg` is left out of `latest-mac.yml` because stapling rewrites it after its
hash would have been taken.
`bun run dist` builds the same files without publishing them, so those builds
won't reach the updater.

macOS refuses an update it can't verify, so every release must be:

- **Signed** with the same Developer ID Application certificate as the installed
  app. electron-builder picks it up from your keychain automatically.
- **Notarized.** electron-builder notarizes when the `APPLE_*` variables are
  set. On its own it would only log `skipped macOS notarization` and carry on,
  so `bun run release` checks first and stops before building if there is no
  GitHub token (`GH_TOKEN`, `GITHUB_TOKEN` or `GITHUB_RELEASE_TOKEN`) or the
  notarization variables are missing or incomplete. It doesn't check the signing
  certificate, so make sure it's in your keychain first.

### Notarization credentials

Credentials come from the environment or the keychain and are never committed.
The default is a `notarytool` keychain profile. Set it up once per Mac:

```bash
xcrun notarytool store-credentials notary --apple-id <apple id email> --team-id RNHBB5G7H7
```

It prompts for an [app-specific password](https://account.apple.com) and stores
it in your login keychain. Then add `export APPLE_KEYCHAIN_PROFILE=notary` to
your shell profile. Check it with `xcrun notarytool history --keychain-profile notary`.

Either of these sets works instead (both `dist` and `release` accept them):

- Apple ID: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
- App Store Connect API key: `APPLE_API_KEY` (path to the `.p8`), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`

## Other scripts

| Command | Description |
|---------|-------------|
| `bun run typecheck` | Run TypeScript checks for Vue and Electron code |
| `bun run test` | Run Vitest unit tests |
| `bun run start:dev` | Run the built app with Electron's development host |
| `bun run test-app [--ticket <id or #number>] [--port <n>] [--dev]` | Launch an isolated test instance (see [Test instances](#test-instances)) |
| `bun run web` | Build the web mode and serve it at `http://127.0.0.1:5174` |
| `bun run start:prod` | Open the packaged `Project999.app` from `dist/` |
| `bun run dist` | Build a signed, notarized `.dmg` and `.zip` in `dist/` |
| `bun run release` | Build and upload a GitHub release for automatic updates |
| `bun run set-version <version> <ticket>...` | Stamp one SemVer on tickets (`12 14 15,16`; quote a `#` prefix: `'#14'`) in this repo's board; `--project <path>` / `--db <path>` override the defaults (relative = package root) |

### Test instances

`bun run test-app` builds the app and starts a test copy that never touches your real data:

- Copies the live database with `sqlite3 .backup` into a scratch folder under the system temp dir, and points scans at a throwaway `projects/test-board` repo there.
- Picks a free Chrome DevTools Protocol port (or `--port <n>`), and drops any inherited `VITE_DEV_SERVER_URL`. `--dev` loads this checkout's own Vite dev server instead of `out/`; start `bun run dev` first.
- Prints one line and returns: `TEST_APP port=<port> pid=<pid> userData=<path> scratch=<path> space=<id|none>`. Stop it with `kill <pid>`, then delete `scratch`.
- Refuses to start, in the launcher and in the app, when its `userData` would be the live folder.

Window placement (macOS): the instance never takes focus. `--ticket <id>` reads the Mission Control Space that ticket's run started on (`agent_run_json.spaceId`) and shows the window only on that Space. It stays hidden while you are on another Space, and shows up as soon as you switch back. A hidden window still renders, so CDP driving works. With no Space (manual launch, a run that predates this, other platforms), the window shows at once on the current Space. `PROJECT999_ORIGIN_SPACE=<id>` sets the Space directly.

## Project structure

```
electron-app/
├── electron/
│   ├── main.ts        # Window lifecycle, menu, IPC registration
│   ├── ipcHandlers.ts # Request handling for every channel, shared by IPC and the web server
│   ├── preload.cts    # contextBridge (compiled to CommonJS)
│   ├── web/           # Local web server for the browser build
│   ├── scanner/       # Filesystem project discovery
│   └── storage/       # SQLite schema and repository
├── src/
│   ├── views/         # DashboardView, BoardView
│   ├── stores/        # Pinia stores
│   ├── shared/        # Types and pure reducers — compiled into both processes
│   └── services/      # IPC client wrapper
├── assets/            # App icon and static assets
├── build/             # electron-builder resources (entitlements)
├── out/               # Compiled app, generated by `bun run build`
│   ├── renderer/      # Vite bundle of src/
│   ├── web/           # Vite bundle of src/ for the browser, from `bun run web`
│   └── main/          # tsc output of electron/ and src/shared/
└── dist/              # Packaged .app, .dmg, .zip, generated by `bun run dist`
```

## Architecture

The app is written in TypeScript. Electron's main process handles database access, files and GitHub requests, so there's no separate backend server to run.

| Process | Runtime | Responsibilities |
|---------|---------|------------------|
| **Main** (`electron/`) | Node.js, ES2022/NodeNext ESM | SQLite, filesystem scanning, GitHub API, window lifecycle. Channel handlers live in `ipcHandlers.ts`, shared with the web server |
| **Preload** (`electron/preload.cts`) | sandboxed bridge | Exposes the renderer's API through `contextBridge`. Compiled to CommonJS (`.cts`) because sandboxed preloads cannot load ESM |
| **Renderer** (`src/`) | Chromium, sandboxed | Vue 3 UI. No filesystem or database access; everything goes through `window.project999` IPC |

```mermaid
flowchart LR
    subgraph MAIN["Main process (electron/)"]
        M["main.ts<br/>ipcMain.handle"] --> OS["storage/ · scanner/<br/>worktrees · terminal · updates"]
    end
    subgraph WIN["BrowserWindow (sandboxed)"]
        P["Preload<br/>window.project999"] --> R["Renderer (src/)<br/>Vue + Pinia"]
    end
    OS <--> FS[("SQLite · filesystem<br/>git · terminal app")]
    R -- "calls exposed fn" --> P
    P -- "invoke('projects:scan')" --> M
    M -- "reply" --> P
    M -- "send('project-state:external-change')" --> P
    VITE["Vite dev server"] -. loadURL .-> R
    HTML["out/renderer/index.html (prod)"] -. loadFile .-> R
```

Both processes compile `src/shared/`, so the Vue components and SQLite layer use the same type definitions, including `Ticket`. This directory also holds the pure reducers for lane deletion, ticket numbering and GitHub import. The unit tests cover these reducers.

The main process opens the database file directly with `node:sqlite`, which is built into Electron's Node, so there's no native module to rebuild. The database runs in WAL mode with a 5 second busy timeout. A second app instance or the `sqlite3` CLI can read and write while the app is open. Each write is its own transaction, committed by SQLite.

## Data storage

The app saves its data outside the repository, in Electron's `userData` directory:

```
~/Library/Application Support/Project999/project999.sqlite
```

### Coming from Project Tracker

The app was called Project Tracker before. The first launch of the packaged Project999 copies `~/Library/Application Support/Project Tracker/` into the new folder, once. If the copy fails, a dialog says why and no empty board opens.

- Quit the old app and let running agents finish first. The copy refuses to run while anything has the old database open.
- The old folder stays as a rollback copy. Its `project-tracker.sqlite` becomes read-only, so an agent still using the old path fails instead of writing to a database nobody reads.
- Saved API keys can't be decrypted under the new name. Enter them again in Settings.
- `bun run dev`, `start:dev` and `web` refuse to start until the packaged app has done the copy, unless `PROJECT999_USER_DATA` is set.
- `PROJECT_TRACKER_*` environment variables still work for one release; `PROJECT999_*` wins when both are set.
- A folder set through `PROJECT999_USER_DATA` is never migrated. If it still holds `project-tracker.sqlite`, the app says so and quits; rename the file to `project999.sqlite`.
- To roll back: quit, run `chmod u+w` on the old `project-tracker.sqlite`, reinstall the old build. Changes made in Project999 don't carry back.

### Backups

Snapshots go to `~/Library/Application Support/Project999/snapshots/`. The app takes one on launch, at most once every 24 hours, and keeps the newest 7. `File → Back Up Database Now` takes one on demand, and `File → Show Backups in Finder` opens the folder. Each snapshot is made with `VACUUM INTO`, so it includes commits still in the WAL file and is a single self-contained file.

To restore one:

1. Quit the app, and stop any agents writing to the database.
2. Copy the chosen snapshot over `project999.sqlite`.
3. Delete `project999.sqlite-wal` and `project999.sqlite-shm` if they exist.
4. Relaunch the app.

When you write file contents into a text column from the `sqlite3` CLI, wrap them as `CAST(readfile('<path>') AS TEXT)`. A bare `readfile()` returns a BLOB, which SQLite stores as-is. The app decodes BLOBs as UTF-8 when it reads them, but other tools may not.

Projects, swim lanes and tickets are stored as shared rows, so every member sees the same edits. Project membership determines who can see a project; ticket assignment records who's working on it.

| Table | Notes |
|-------|-------|
| `users` | currently one local user, with room for more in the schema |
| `projects` | keyed by absolute path |
| `project_members` | who can see a project; scanning a project adds membership |
| `swim_lanes` | ordered by `position`; `is_unassigned` flags the undeletable No status column |
| `workflows` | named lane sets per board, full lane rows in `lanes_json` (the stored copy); the active one (`projects.active_workflow_id`) is also live in `swim_lanes` (the working copy), saved back only by Save or Save and switch |
| `workflow_store` | published workflows shared by every board (#204): lanes without file paths or machine settings, plus each lane's prompt markdown; boards link to an entry through `workflows.store_entry_id` |
| `lane_store` | published single lanes shared by every board (#146, #206): the lane without file paths or machine settings, plus its prompt markdown; board lanes link to an entry through `swim_lanes.store_entry_id` |
| `lane_store_versions` | append-only history of every Publish / Republish / Restore of a `lane_store` entry; the newest row is the current version |
| `tickets` | `assignee_id` is nullable and `ON DELETE SET NULL`, so removing a user releases their tickets rather than deleting the work |
| `project_paths` | hidden / third-party classification, shared like the project |
| `user_paths` | scan directories specific to each machine, never shared |
| `user_settings` | individual settings for each user |
| `schema_meta` | schema version, for future migrations |

There are two exceptions to the normalized schema, documented in `electron/storage/schema.ts`:

- `tickets.lane_id` isn't a foreign key. Tickets can sit in the virtual unassigned column, which only gets a `swim_lanes` row when you configure its prompt.
- Labels, checklists and agent runs are stored in JSON columns rather than separate tables.

### Known limits

- Ordinary edits (tickets, lanes, project notes / priority) send only the entity that changed, one IPC call each. Scans, GitHub data refreshes, scan-directory / hidden / third-party edits (including setting a project's status) and board preferences still send the whole state, which the main process diffs against the state it last handed out so it writes only what changed.
- An edit that touches several entities (a GitHub import, worktree placement after Auto Run, Move to on completion) is a sequence of per-entity writes with no transaction across them. If one fails partway the app re-reads the database, so what landed stays and the rest is dropped. Re-pulling issues skips the ones already imported.
- Changes another process makes reach the app within about 10 seconds, when the window regains focus, or when you focus a field in a ticket. The background check skips while a field has focus, so it never replaces text you're typing.
- When two writers edit the same ticket field, or the same lane, project or setting, the last write wins.
- `node:sqlite` is still experimental in Node 22 and logs an `ExperimentalWarning` at startup.
- If the database file is corrupt or can't be read, the app shows an error dialog naming the file and then quits. It never moves or deletes the file.
- Set `PROJECT999_USER_DATA=<dir>` to run the app against a different `userData` folder, for example a throwaway one for testing.

[docs/storage-seam.md](docs/storage-seam.md) describes what `StateRepository` exposes and what its callers assume, for anyone replacing it with a server-backed store.

## Tech stack

- [Electron](https://www.electronjs.org/) — desktop shell
- [Vue 3](https://vuejs.org/) + [Pinia](https://pinia.vuejs.org/) + [vue-router](https://router.vuejs.org/) — UI, state and routing
- [Vite](https://vitejs.dev/) — dev server and bundler
- [node:sqlite](https://nodejs.org/api/sqlite.html) — SQLite built into Node, used from the main process
- [electron-builder](https://www.electron.build/) — macOS packaging

## Troubleshooting

**Dev server won't start**

`Port <port> is taken` means another process holds this checkout's dev port. Find it with `lsof -nP -iTCP:<port> -sTCP:LISTEN`, or pick another port with `PROJECT999_DEV_PORT=<port> bun run dev`.

**`bun run start:dev` shows a blank window**

Run `bun run build` first. The `start:dev` script expects built output in `out/`.

**Dock or menu bar still says Electron**

Use `bun run dist` followed by `bun run start:prod`. `start:dev` runs Electron's stock development host, which macOS labels as Electron.

**Database from an older version**

Databases written by older versions (sql.js) open in place. The first launch on the new engine copies the file to `project999.pre-wal-backup.sqlite` in the same folder before switching it to WAL mode.
