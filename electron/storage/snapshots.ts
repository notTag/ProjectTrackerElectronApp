import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

// Copied once, the first time a database written by the old sql.js engine is
// switched to WAL mode. Cheap insurance for the one-way upgrade.
export const LEGACY_BACKUP_FILE_NAME = 'project-tracker.pre-wal-backup.sqlite'
export const SNAPSHOTS_DIRECTORY_NAME = 'snapshots'
export const SNAPSHOT_RETENTION_COUNT = 7
const SNAPSHOT_PREFIX = 'project-tracker-'
const SNAPSHOT_SUFFIX = '.sqlite'
const SNAPSHOT_INTERVAL_MS = 24 * 60 * 60 * 1000
export const isSnapshotFileName = (fileName: string) =>
  fileName.startsWith(SNAPSHOT_PREFIX) && fileName.endsWith(SNAPSHOT_SUFFIX)

// VACUUM INTO reads one consistent snapshot through the WAL, so commits still
// in the -wal file are included; a plain file copy would miss them.
export const backUpNow = (db: DatabaseSync, snapshotsPath: string): string => {
  mkdirSync(snapshotsPath, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const snapshotFileName = `${SNAPSHOT_PREFIX}${timestamp}${SNAPSHOT_SUFFIX}`
  const snapshotPath = path.join(snapshotsPath, snapshotFileName)
  // VACUUM INTO refuses an existing target; bail before the cleanup below could delete it.
  if (existsSync(snapshotPath)) throw new Error(`Snapshot already exists: ${snapshotPath}`)
  try {
    db.prepare('VACUUM INTO ?').run(snapshotPath)
  } catch (error) {
    // A half-written file would count as the newest snapshot and skip tomorrow's.
    rmSync(snapshotPath, { force: true })
    throw error
  }
  pruneSnapshots(snapshotsPath)
  return snapshotPath
}

// Timestamped names sort lexically = chronologically, oldest first.
const listSnapshots = (snapshotsPath: string): string[] => {
  if (!existsSync(snapshotsPath)) return []
  const fileNames = readdirSync(snapshotsPath)
  return fileNames.filter(isSnapshotFileName).sort()
}

export const snapshotIfStale = (db: DatabaseSync, snapshotsPath: string) => {
  try {
    const newestName = listSnapshots(snapshotsPath).at(-1)
    if (newestName) {
      const newestModifiedAt = statSync(path.join(snapshotsPath, newestName)).mtimeMs
      const ageMs = Date.now() - newestModifiedAt
      // A negative age means the clock moved back; treat it as stale, not fresh for days.
      const isFresh = ageMs >= 0 && ageMs < SNAPSHOT_INTERVAL_MS
      if (isFresh) return
    }
    backUpNow(db, snapshotsPath)
  } catch (error) {
    console.warn('[snapshot] launch snapshot failed', error)
  }
}

const pruneSnapshots = (snapshotsPath: string) => {
  const snapshotNames = listSnapshots(snapshotsPath)
  const expiredNames = snapshotNames.slice(0, -SNAPSHOT_RETENTION_COUNT)
  for (const name of expiredNames) {
    // The new snapshot is already written; a stuck old one must not report the backup as failed.
    try {
      rmSync(path.join(snapshotsPath, name), { force: true })
    } catch (error) {
      console.warn('[snapshot] could not prune', name, error)
    }
  }
}

// sql.js never used WAL, so a non-WAL file is one it wrote. It is already a
// valid SQLite file and opens in place; the copy only guards the upgrade.
export const backUpLegacyDatabase = (db: DatabaseSync, databasePath: string, backupPath: string) => {
  const journalMode = db.prepare('PRAGMA journal_mode').get()?.journal_mode
  if (journalMode !== 'wal' && !existsSync(backupPath)) copyFileSync(databasePath, backupPath)
}
