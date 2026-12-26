import { spawnSync } from 'node:child_process'
import { chmodSync, constants, cpSync, existsSync, lstatSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { LEGACY_DATABASE_FILE_NAME, legacyUserDataPathBeside, renamedFromLegacy } from './legacyNames.js'
import { SNAPSHOTS_DIRECTORY_NAME } from './storage/snapshots.js'
import { DATABASE_FILE_NAME } from './storage/stateRepository.js'

const READ_ONLY_MODE = 0o444
const BUSY_TIMEOUT_MS = 5000
const LSOF_TIMEOUT_MS = 10_000
const ENTRIES_NOT_COPIED = [
  LEGACY_DATABASE_FILE_NAME,
  `${LEGACY_DATABASE_FILE_NAME}-wal`,
  `${LEGACY_DATABASE_FILE_NAME}-shm`,
  'DevToolsActivePort',
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache'
]

interface UserDataFolders {
  legacyUserDataPath: string
  userDataPath: string
}

const isCopyable = (sourcePath: string) => {
  const entry = lstatSync(sourcePath)
  return entry.isDirectory() || entry.isFile() || entry.isSymbolicLink()
}

const copyFilesBesideDatabase = ({ legacyUserDataPath, userDataPath }: UserDataFolders) => {
  const pathsNotCopied = new Set(ENTRIES_NOT_COPIED.map((entryName) => path.join(legacyUserDataPath, entryName)))
  cpSync(legacyUserDataPath, userDataPath, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
    filter: (sourcePath) => !pathsNotCopied.has(sourcePath) && isCopyable(sourcePath)
  })
}

const renameLegacyFilesIn = (directory: string) => {
  if (!existsSync(directory)) return
  for (const fileName of readdirSync(directory)) {
    const newFileName = renamedFromLegacy(fileName)
    if (newFileName !== fileName) renameSync(path.join(directory, fileName), path.join(directory, newFileName))
  }
}

const ticketCountOf = (database: DatabaseSync) =>
  Number(database.prepare('SELECT count(*) AS total FROM tickets').get()?.total)

const assertCompleteCopy = (copy: DatabaseSync, original: DatabaseSync) => {
  const integrity = copy.prepare('PRAGMA integrity_check').get()?.integrity_check
  if (integrity !== 'ok') throw new Error(`The copied database failed its integrity check: ${String(integrity)}`)
  const originalCount = ticketCountOf(original)
  const copiedCount = ticketCountOf(copy)
  if (copiedCount !== originalCount) throw new Error(`Copied ${copiedCount} of ${originalCount} tickets.`)
}

const copyDatabase = (folders: UserDataFolders) => {
  const legacyDatabasePath = path.join(folders.legacyUserDataPath, LEGACY_DATABASE_FILE_NAME)
  const databasePath = path.join(folders.userDataPath, DATABASE_FILE_NAME)
  const partialPath = `${databasePath}.partial`
  for (const suffix of ['', '-journal']) rmSync(`${partialPath}${suffix}`, { force: true })

  const legacyDatabase = new DatabaseSync(legacyDatabasePath, { readOnly: true })
  try {
    legacyDatabase.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
    legacyDatabase.prepare('VACUUM INTO ?').run(partialPath)
    const partialDatabase = new DatabaseSync(partialPath)
    try {
      assertCompleteCopy(partialDatabase, legacyDatabase)
    } finally {
      partialDatabase.close()
    }
  } finally {
    legacyDatabase.close()
  }
  renameSync(partialPath, databasePath)
}

const isOpenElsewhere = (filePath: string) => {
  const { stdout } = spawnSync('/usr/sbin/lsof', ['-t', '--', filePath], { encoding: 'utf8', timeout: LSOF_TIMEOUT_MS })
  const processIds = (stdout ?? '').split('\n').filter(Boolean).map(Number)
  return processIds.some((processId) => processId !== process.pid)
}

const assertNotInUse = (databasePath: string) => {
  if (isOpenElsewhere(databasePath)) {
    throw new Error('Another app has the old database open. Quit Project Tracker and stop its agents first.')
  }
}

const hasContent = (filePath: string) => (statSync(filePath, { throwIfNoEntry: false })?.size ?? 0) > 0

const makeReadOnly = (databasePath: string) => {
  try {
    chmodSync(databasePath, READ_ONLY_MODE)
  } catch (error) {
    console.warn(`Could not make ${databasePath} read-only`, error)
  }
}

const copyUserData = (folders: UserDataFolders) => {
  assertNotInUse(path.join(folders.legacyUserDataPath, LEGACY_DATABASE_FILE_NAME))
  copyFilesBesideDatabase(folders)
  renameLegacyFilesIn(folders.userDataPath)
  renameLegacyFilesIn(path.join(folders.userDataPath, SNAPSHOTS_DIRECTORY_NAME))
  copyDatabase(folders)
}

export const assertDatabaseRenamed = (userDataPath: string) => {
  const legacyDatabasePath = path.join(userDataPath, LEGACY_DATABASE_FILE_NAME)
  if (hasContent(path.join(userDataPath, DATABASE_FILE_NAME)) || !existsSync(legacyDatabasePath)) return
  throw new Error(`${legacyDatabasePath} still has its old name.\n\nClose every app using it, then rename it to ${DATABASE_FILE_NAME}.`)
}

export const migrateLegacyUserData = (userDataPath: string, isPackaged: boolean) => {
  const legacyUserDataPath = legacyUserDataPathBeside(userDataPath)
  const legacyDatabasePath = path.join(legacyUserDataPath, LEGACY_DATABASE_FILE_NAME)
  const hasDatabase = hasContent(path.join(userDataPath, DATABASE_FILE_NAME))
  if (hasDatabase || !existsSync(legacyDatabasePath)) return

  if (!isPackaged) {
    throw new Error(
      `Your data is still in ${legacyUserDataPath}.\n\nLaunch the packaged Project999 app once to copy it to ${userDataPath}, or set PROJECT999_USER_DATA to use another folder.`
    )
  }
  try {
    copyUserData({ legacyUserDataPath, userDataPath })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(
      `Your data could not be copied from\n${legacyUserDataPath}\nto\n${userDataPath}\n\n${reason}\n\nThe original data was left untouched. Reopen the app to try again.`,
      { cause: error }
    )
  }
  makeReadOnly(legacyDatabasePath)
}
