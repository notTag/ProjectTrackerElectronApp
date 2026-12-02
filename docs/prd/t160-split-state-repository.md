# PRD — #160 Split `electron/storage/stateRepository.ts`: row mappers + snapshots

- Ticket: #160 (label: refactor), found by #153 large-file audit
- Branch: `t160-split-electron-storage`
- Worktree: `.worktrees/t160`
- Type: pure move refactor, zero behavior change

## Problem

`electron/storage/stateRepository.ts` is now 1326 lines (ticket said 1138; it grew since #153).
Two self-contained chunks sit inside it and make the class file hard to navigate:

1. Pure row mapping / JSON helpers — lines ~89-281 (no `this`, no DB handle)
2. Snapshot / backup logic — constants at lines ~54-64, class methods at lines ~340-411

Ticket line ranges are stale; use the symbol names below, not line numbers.

## Goals

- Move row mappers to `electron/storage/rowMappers.ts`
- Move snapshot logic to `electron/storage/snapshots.ts`
- `StateRepository` public surface unchanged (methods, getter, constructor signature)
- All storage tests pass unchanged in substance; app opens an existing DB and saves ticket edits

## Non-goals

- Schema, migration, or SQL changes
- Splitting `stateRepository.test.ts` (1642 lines) — separate ticket if wanted
- Renaming helpers, changing helper behavior, or adding new abstractions
- Moving the diff/write helpers (`keyBy`, `positionedLanes`, `settingsOf`, `listChanges`) — they serve `saveState` diffing, not row mapping; they stay in `stateRepository.ts`

## Design

### `electron/storage/rowMappers.ts` (new)

Move verbatim (keep the existing `ponytail:` / WHY comments with them):

| Symbol | Exported | Used by class |
|---|---|---|
| `type Row` | yes | yes |
| `decodeBlobs` (+ module-private `utf8Decoder`) | yes | `select()` |
| `asText`, `asBool`, `parseJson`, `jsonOrNull` | yes | yes (direct uses in class) |
| `asNonEmptyText` | no (only used by mappers) | no |
| `needsOrchestratorOverrideCopy` | no (only used by next one) | no |
| `withOrchestratorOverridesCopied` | yes | `copyOrchestratorOverridesOnce` |
| `ticketFromRow`, `laneFromRow`, `projectFromRow` | yes | yes |
| `ticketValues` | yes | insert/update ticket row |

- Imports needed: `type SQLInputValue` from `node:sqlite`; `Ticket`, `SwimLane`, `ProjectRecord` types from `../../src/shared/projectTypes.js`
- Export only what `stateRepository.ts` imports — keep the rest module-private
- Rule: no `this`, no DB handle, no fs in this file

### `electron/storage/snapshots.ts` (new)

Move constants:

- `LEGACY_BACKUP_FILE_NAME` (exported) + its comment
- `SNAPSHOTS_DIRECTORY_NAME`, `SNAPSHOT_RETENTION_COUNT` (exported)
- `SNAPSHOT_PREFIX`, `SNAPSHOT_SUFFIX`, `SNAPSHOT_INTERVAL_MS` (module-private)
- `isSnapshotFileName` (exported)

Convert class methods to plain functions taking what they read from `this`:

| Was (class) | Becomes (module) | Exported |
|---|---|---|
| `backUpNow()` body | `backUpNow(db: DatabaseSync, snapshotsPath: string): string` | yes |
| `private listSnapshots()` | `listSnapshots(snapshotsPath)` | no |
| `private snapshotIfStale()` | `snapshotIfStale(db, snapshotsPath)` | yes |
| `private pruneSnapshots()` | `pruneSnapshots(snapshotsPath)` | no |
| `private backUpLegacyDatabase(databasePath, backupPath)` | `backUpLegacyDatabase(db, databasePath, backupPath)` | yes |

- `backUpLegacyDatabase` used `this.select('PRAGMA journal_mode')` → use `db.prepare('PRAGMA journal_mode').get()?.journal_mode` directly (no `decodeBlobs` needed; value is TEXT)
- Keep every existing comment (VACUUM INTO / WAL reasoning, half-written file cleanup, negative-age clock note, prune-must-not-fail note)
- Keep the `console.warn('[snapshot] ...')` messages byte-identical

### `electron/storage/stateRepository.ts` (after)

- Import mappers from `./rowMappers.js`, snapshot fns from `./snapshots.js`
- Keep `DATABASE_FILE_NAME` here (imported by `main.ts`, `web/server.ts`, `evals/harness.ts`)
- Constructor calls `snapshotIfStale(this.db, this.snapshotsPath)` and `backUpLegacyDatabase(this.db, databasePath, legacyBackupPath)` in the same order, same spot (before WAL switch + migrations)
- Public `backUpNow(): string` stays a method → `return backUpNow(this.db, this.snapshotsPath)`
- `get snapshotsDirectory()` unchanged
- Drop now-unused fs imports (`copyFileSync`, `readdirSync`, `rmSync`, `statSync` — verify with typecheck/lint)
- Expected size: ~1326 → ~1060 lines

### Importers

| File | Change |
|---|---|
| `electron/main.ts` | none (`DATABASE_FILE_NAME`, `StateRepository`, `backUpNow()`, `snapshotsDirectory` all stay) |
| `electron/web/server.ts`, `evals/harness.ts`, `electron/ipcHandlers*.ts` | none |
| `electron/storage/stateRepository.test.ts` | move `LEGACY_BACKUP_FILE_NAME`, `isSnapshotFileName`, `SNAPSHOT_RETENTION_COUNT`, `SNAPSHOTS_DIRECTORY_NAME` import to `./snapshots.js` |

- No re-export shim from `stateRepository.ts` — the test is the only consumer of those constants; one import line beats a barrel

## Acceptance criteria

1. `electron/storage/rowMappers.ts` exists with the symbols above; none remain defined in `stateRepository.ts`
2. `electron/storage/snapshots.ts` exists with the constants + functions above; no snapshot methods remain private on the class
3. `StateRepository` public API identical: constructor, `close`, `snapshotsDirectory`, `backUpNow`, `hasExternalChanges`, `getState`, `saveState`, ticket/lane/workflow/lane-store/project/settings/metrics methods — same names, params, return types
4. `bun run typecheck` clean
5. `bun run test` passes — storage tests unchanged except the import line
6. App manual check on an isolated copy of the real DB (see memory: run app before merge, drive via CDP):
   - Opens existing DB, board renders
   - Edit a ticket title/description → persists after reload
   - Launch snapshot logic still runs (a snapshot appears in `<userData>/snapshots` when the newest is >24h old or none exists)

## Verification plan

```
bun run typecheck
bun run test electron/storage
bun run test
```

- Then app run on isolated DB copy per project memory before merge

## Risks

- Constructor ordering: snapshot + legacy backup must still run BEFORE `PRAGMA journal_mode = WAL` and migrations — a reorder silently breaks rollback safety. Diff review must confirm order
- `backUpLegacyDatabase` journal-mode read must happen before the WAL pragma (same as today)
- Pure move: reviewers should be able to diff moved blocks with `git diff --color-moved`; avoid edits inside moved bodies beyond `this.x` → parameter

## Open questions

- None
