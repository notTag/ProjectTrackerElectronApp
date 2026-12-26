# #302 — Rename Project Tracker to Project999

## What
The app becomes **Project999** everywhere: UI, bundle, package, code identifiers, env vars, data folder, database file, docs. The first packaged launch carries existing data over. No feature or layout changes.

## Who
- The app's user: sees one name everywhere and keeps every ticket, attachment and preference.
- Agents launched from the board: read and write the database at its new path.
- Developers: identifiers match the product name.

## Problem
The old name is in ~300 tracked files. Some of those strings are load-bearing (data folder, database file, env vars, saved prompts, updater identity), so a plain find/replace would start the app on an empty board or leave agents writing to a stale database.

## Names
| Where | New |
|---|---|
| Display, `productName`, `executableName`, `APP_NAME` | `Project999` |
| Package | `project999` |
| Artifacts | `Project999-${version}-${arch}-mac.${ext}`, `Project999-${version}-${arch}.${ext}` |
| Types, bridge, service | `Project999State`, `Project999Bridge`, `isProject999State`, `window.project999`, `project999Api` |
| Env vars | `PROJECT999_USER_DATA`, `_WEB_PORT`, `_DEV_PORT`, `_TEST_INSTANCE`, `_ORIGIN_SPACE` |
| Data folder | `~/Library/Application Support/Project999/` |
| Database, snapshots, pre-WAL backup | `project999.sqlite`, `project999-<timestamp>.sqlite`, `project999.pre-wal-backup.sqlite` |
| Warp configs | `project999_ticket_*`, `project999_launch_*`, tab name `Project999 ticket` |
| localStorage | `project999-theme`, `-open-in`, `-modal-widths`, `-ui-demo` |

### Keep as is
- `appId` `com.projecttracker.desktop`. Squirrel.Mac checks an update against the installed app's designated requirement, and the installed 0.12.0 requirement names this identifier. A new id would be rejected as an update and would lose the macOS Automation/Accessibility grants.
- Publish repo `ProjectTrackerElectronApp`, and the local folder `~/Code/Projects/ProjectTracker/` with every path or project name derived from it (`evals/fixtures/board.json`, scanner test fixtures).
- Quoted historical ticket titles and prompts. Migration code, env fallbacks and their tests keep the old names on purpose.

## How it works

### 1. Data migration
One synchronous function in `electron/`, called from `main.ts` right after `app.setName` and the userData override, before anything opens userData.

| State | Behavior |
|---|---|
| User-data override set | No migration |
| `Project999/project999.sqlite` exists | No migration; normal launch |
| No old database | Fresh start |
| Old database exists, **packaged** build | Migrate |
| Old database exists, **unpackaged** (`dev`, `start:dev`, `web`) | Refuse to start. Say to launch the packaged app first or set `PROJECT999_USER_DATA` |

The unpackaged rule matters: a dev run between merge and release would otherwise copy the data early, the installed old app would keep writing to the old folder, and the release would skip migration and lose those writes. `electron/web/server.ts` shares the check.

Steps:
1. Copy the old folder into `Project999/`, except the database, its `-wal`/`-shm`, and `DevToolsActivePort`. Rename copied snapshots and the pre-WAL backup to the new prefix, so pruning still sees them.
2. `VACUUM INTO` `project999.sqlite.partial` (same approach as `backUpNow`; includes WAL commits). Delete a leftover `.partial` first.
3. In the partial file, rewrite the attachments root in `tickets.images_json`. These paths are **absolute** (72 tickets today), and `resolveAttachmentPath` rejects anything outside the new root, so without this every attachment breaks.
4. Check `PRAGMA integrity_check` = `ok` and equal ticket counts.
5. Rename `.partial` to `project999.sqlite`. This is the last write to the new folder, so its presence means "done" and an interrupted run simply repeats.
6. Set the old `project-tracker.sqlite` to mode `0444`.

Any failure in 1–5: error dialog naming both folders and the reason, then quit. Never open an empty board while old data exists.

**Why step 6:** the old folder stays as a rollback copy, but agents, `~/.claude/CLAUDE.md` and notes still name the old path. Writes there would succeed and vanish. Read-only makes them fail loudly; reads still work (checked with `/usr/bin/sqlite3` on a WAL database). It changes permissions, not contents. If it fails, log and carry on.

Rollback: quit, `chmod u+w` the old database, reinstall the old build. Changes made in Project999 do not carry back.

### 2. Saved prompts keep working
Saved orchestrator prompts and stored workflows contain the literal old database path. `withDatabasePathToken` (`src/shared/orchestrator.ts`) swaps it for the live path at launch, but `LEGACY_QUOTED_DATABASE_PATH` is computed from `TRACKER_DATABASE_PATH`. Renaming that constant alone would stop the swap and point orchestrators at the old database.

Pin the old quoted path as a literal and swap **both** old and new. Do not rewrite stored prompts: lane and workflow version fingerprints depend on their text.

### 3. API keys
Electron's `safeStorage` key lives in a Keychain item named after the app (`Project Tracker Safe Storage`), so keys saved under the old name cannot be decrypted after the rename. `apiKeys.ts` already reports an unreadable key as not set. Accepted: the user re-enters saved keys. There is no `api-keys.json` on the current machine, so nothing is lost there. State it in the release notes.

### 4. Fallbacks for one release
- Each `PROJECT999_*` variable falls back to its `PROJECT_TRACKER_*` name; the new one wins. Covers app, web server and scripts. `scripts/test-app.mjs` strips both inherited origin-space names.
- The live-folder guards (`electron/testInstance.ts`, `scripts/lib/isolated-app.mjs`, `evals/harness.ts`, `evals/static/lint.test.ts`) cover the old and the new folder.
- Copy old localStorage keys to the new ones once at renderer start, before theme and widths are read.
- Scripts that open the live database (`set-ticket-version.mjs`, `isolated-app.mjs`) use the new path, and the old one only while the new one does not exist.

### 5. Update from the installed app
Squirrel.Mac renames the installed bundle to match the new executable, so `/Applications/Project Tracker.app` becomes `/Applications/Project999.app`. The app installs updates on quit without relaunching, so the user reopens it by its new name. A pinned Dock icon may need re-pinning [~60% confidence — needs a real update to confirm].

## Suggested order
1. Migration, guards, env fallbacks and the legacy prompt path, with tests.
2. Mechanical rename of code, scripts, config and evals; refresh snapshots; regenerate `bun.lock`.
3. Docs, `SwimlaneAgentPrompt/`, `Design/`, `README.md`, `feature-map.md`, `PRD.md`.

Use `PROJECT999_USER_DATA` or `bun run test-app` for every run during development. Never migrate the real folder from this branch.

## Acceptance
- [ ] Title bar, window, menu, About, dialogs, notices, Apple Events prompt, `index.html`, artifacts, README and Design docs read "Project999".
- [ ] Every name in the table is in place; `appId` and publish repo are unchanged.
- [ ] Migration test with uncommitted-to-main WAL rows: all tickets arrive, attachments resolve under the new root, snapshots are renamed, old database contents are unchanged and read-only.
- [ ] Second launch does nothing; an interrupted run (leftover `.partial`) recovers; a failed run shows the dialog and opens no board.
- [ ] Unpackaged run with old data only and no override refuses to start.
- [ ] A saved orchestrator prompt holding the old path launches with the new path.
- [ ] Old env var names still work; the new name wins when both are set.
- [ ] Guards refuse both the old and the new live folder.
- [ ] `git grep -i -E 'project[ _-]?tracker'` returns only the exceptions under "Keep as is" and section 4; the PR lists them.
- [ ] `bun run typecheck`, `bun run test` and `bun run eval` pass.
- [ ] Packaged build, run against a copy of the data in a throwaway home: existing tickets and attachments show, and a ticket hands off to a terminal.

## Release and follow-up
1. Let running agents finish, and quit the old app, before the first Project999 launch.
2. After it, the user updates (or approves updating) the database path in `~/.claude/CLAUDE.md` and agent memory. Until then, agents that follow those files get a read-only error.
3. Release notes: new app name and location, re-enter API keys, rollback steps.
4. Next release: remove the env, localStorage and script fallbacks. Keep the migration and the legacy prompt path.

## Out of scope
- Renaming the local repo folder or the GitHub repo.
- Changing the bundle id.
- App icon (a stopwatch, no lettering).

## Design
Not needed: text replacement in existing elements, plus one native error dialog that follows the current database-error dialog.

## Open questions
None
