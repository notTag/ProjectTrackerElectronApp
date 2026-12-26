import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const APPLICATION_SUPPORT = join(homedir(), 'Library/Application Support')

export const DATABASE_FILE_NAME = 'project999.sqlite'
export const LIVE_USER_DATA = join(APPLICATION_SUPPORT, 'Project999')
export const LEGACY_USER_DATA = join(APPLICATION_SUPPORT, 'Project Tracker')

export const existingDatabase = (databasePath, legacyDatabasePath) =>
  !existsSync(databasePath) && existsSync(legacyDatabasePath) ? legacyDatabasePath : databasePath

export const LIVE_DB = existingDatabase(
  join(LIVE_USER_DATA, DATABASE_FILE_NAME),
  join(LEGACY_USER_DATA, 'project-tracker.sqlite')
)

export const appVariable = (env, name) => env[`PROJECT999_${name}`] || env[`PROJECT_TRACKER_${name}`]
