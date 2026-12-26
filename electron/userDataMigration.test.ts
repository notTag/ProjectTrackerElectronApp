import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { StateRepository } from './storage/stateRepository'
import { attachmentsRootOf, resolveAttachmentPath } from './ticketImages'
import { migrateLegacyUserData } from './userDataMigration'

const PROJECT_PATH = '/code/app'
const TICKET_TOTAL = 3
const SNAPSHOT_TIME = new Date('2026-01-02T03:04:05.000Z')

let applicationSupport: string
let legacyPath: string
let newPath: string
let legacyDatabasePath: string
let newDatabasePath: string
let legacyWriter: DatabaseSync

const write = (filePath: string, content: string) => {
  mkdirSync(path.dirname(filePath), { recursive: true })
  writeFileSync(filePath, content)
}

const ticketRows = (databasePath: string) => {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  const rows = database.prepare('SELECT id, images_json FROM tickets ORDER BY id').all()
  database.close()
  return rows as { id: string; images_json: string | null }[]
}

const seedLegacyDatabase = () => {
  new StateRepository(legacyPath).close()
  rmSync(path.join(legacyPath, 'snapshots'), { recursive: true, force: true })
  const unprefixedPath = path.join(legacyPath, 'project999.sqlite')
  const seeded = new DatabaseSync(unprefixedPath)
  seeded.exec(`VACUUM INTO '${legacyDatabasePath}'`)
  seeded.close()
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${unprefixedPath}${suffix}`, { force: true })

  legacyWriter = new DatabaseSync(legacyDatabasePath)
  legacyWriter.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; PRAGMA foreign_keys = OFF')
  const insert = legacyWriter.prepare(
    "INSERT INTO tickets (id, project_path, lane_id, number, title, description, images_json, created_at, updated_at) VALUES (?, ?, 'idea', ?, 'T', '', ?, '2026', '2026')"
  )
  for (let number = 1; number <= TICKET_TOTAL; number += 1) {
    const attachmentPath = path.join(attachmentsRootOf(legacyPath), `t${number}`, 'a "b".png')
    write(attachmentPath, `image ${number}`)
    insert.run(`t${number}`, PROJECT_PATH, number, JSON.stringify([attachmentPath]))
  }
}

beforeEach(() => {
  applicationSupport = mkdtempSync(path.join(os.tmpdir(), 'project999-migration-'))
  legacyPath = path.join(applicationSupport, 'Project Tracker')
  newPath = path.join(applicationSupport, 'Project999')
  legacyDatabasePath = path.join(legacyPath, 'project-tracker.sqlite')
  newDatabasePath = path.join(newPath, 'project999.sqlite')
  seedLegacyDatabase()
  const snapshotPath = path.join(legacyPath, 'snapshots', 'project-tracker-2026-01-02T03-04-05-000Z.sqlite')
  write(snapshotPath, 'snapshot')
  utimesSync(snapshotPath, SNAPSHOT_TIME, SNAPSHOT_TIME)
  write(path.join(legacyPath, 'project-tracker.pre-wal-backup.sqlite'), 'backup')
  write(path.join(legacyPath, 'api-keys.json'), '{}')
  write(path.join(legacyPath, 'DevToolsActivePort'), '1')
})

afterEach(() => {
  legacyWriter.close()
  chmodSync(applicationSupport, 0o755)
  rmSync(applicationSupport, { recursive: true, force: true })
})

describe('migrateLegacyUserData', () => {
  it('carries over tickets still in the WAL and points attachments at the new folder', () => {
    expect(statSync(`${legacyDatabasePath}-wal`).size).toBeGreaterThan(0)
    migrateLegacyUserData(newPath, true)

    const rows = ticketRows(newDatabasePath)
    expect(rows.map((row) => row.id)).toEqual(['t1', 't2', 't3'])
    for (const row of rows) {
      const [attachmentPath] = JSON.parse(row.images_json ?? '[]') as string[]
      expect(resolveAttachmentPath(attachmentsRootOf(newPath), attachmentPath)).toBe(attachmentPath)
      expect(existsSync(attachmentPath)).toBe(true)
    }
  })

  it('renames snapshots and the pre-WAL backup, keeping their age', () => {
    migrateLegacyUserData(newPath, true)
    const snapshotPath = path.join(newPath, 'snapshots', 'project999-2026-01-02T03-04-05-000Z.sqlite')
    expect(statSync(snapshotPath).mtime).toEqual(SNAPSHOT_TIME)
    expect(existsSync(path.join(newPath, 'project999.pre-wal-backup.sqlite'))).toBe(true)
    expect(existsSync(path.join(newPath, 'api-keys.json'))).toBe(true)
    expect(existsSync(path.join(newPath, 'DevToolsActivePort'))).toBe(false)
    expect(existsSync(path.join(newPath, 'project-tracker.sqlite'))).toBe(false)
  })

  it('leaves the old contents unchanged and read-only', () => {
    const contentsBefore = readFileSync(legacyDatabasePath)
    const rowsBefore = ticketRows(legacyDatabasePath)
    migrateLegacyUserData(newPath, true)
    expect(readFileSync(legacyDatabasePath).equals(contentsBefore)).toBe(true)
    expect(ticketRows(legacyDatabasePath)).toEqual(rowsBefore)
    expect(statSync(legacyDatabasePath).mode & 0o777).toBe(0o444)
  })

  it('does nothing on the second launch', () => {
    migrateLegacyUserData(newPath, true)
    const newDatabase = new DatabaseSync(newDatabasePath)
    newDatabase.exec("DELETE FROM tickets WHERE id = 't1'")
    newDatabase.close()
    migrateLegacyUserData(newPath, true)
    expect(ticketRows(newDatabasePath)).toHaveLength(TICKET_TOTAL - 1)
  })

  it('recovers from an interrupted run', () => {
    write(`${newDatabasePath}.partial`, 'half a database')
    migrateLegacyUserData(newPath, true)
    expect(ticketRows(newDatabasePath)).toHaveLength(TICKET_TOTAL)
    expect(existsSync(`${newDatabasePath}.partial`)).toBe(false)
  })

  it('names both folders and leaves no new database when the copy fails', () => {
    legacyWriter.exec('DROP TABLE tickets')
    const failingRun = () => migrateLegacyUserData(newPath, true)
    expect(failingRun).toThrow(legacyPath)
    expect(failingRun).toThrow(newPath)
    expect(existsSync(newDatabasePath)).toBe(false)
    expect(statSync(legacyDatabasePath).mode & 0o200).toBe(0o200)
  })

  it('refuses an unpackaged run without copying anything', () => {
    expect(() => migrateLegacyUserData(newPath, false)).toThrow('PROJECT999_USER_DATA')
    expect(existsSync(newPath)).toBe(false)
  })

  it('starts fresh when there is no old database', () => {
    const emptySupport = path.join(applicationSupport, 'empty')
    const freshPath = path.join(emptySupport, 'Project999')
    migrateLegacyUserData(freshPath, false)
    migrateLegacyUserData(freshPath, true)
    expect(existsSync(freshPath)).toBe(false)
  })
})
