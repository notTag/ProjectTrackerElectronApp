import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const LIVE_USER_DATA = path.join(os.homedir(), 'Library/Application Support/Project Tracker')
export const DATABASE_FILE_NAME = 'project-tracker.sqlite'
export const LIVE_DB = path.join(LIVE_USER_DATA, DATABASE_FILE_NAME)
const SQLITE = '/usr/bin/sqlite3'

export const sqlite = (dbPath, sql) => execFileSync(SQLITE, [dbPath, sql], { encoding: 'utf8' }).trim()
export const ticketCountOf = (dbPath) => Number(sqlite(dbPath, 'SELECT count(*) FROM tickets'))
export const quoteSql = (value) => `'${String(value).replaceAll("'", "''")}'`

export const isLiveUserData = (userDataPath, liveUserDataPath = LIVE_USER_DATA) =>
  path.resolve(userDataPath) === path.resolve(liveUserDataPath)

export const assertNotLiveUserData = (userDataPath) => {
  if (isLiveUserData(userDataPath)) throw new Error(`Refusing to run on the live userData: ${userDataPath}`)
}

export const makeScratch = (prefix) => {
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
  const userData = path.join(scratch, 'userdata')
  const projectsDir = path.join(scratch, 'projects')
  assertNotLiveUserData(userData)
  fs.mkdirSync(userData, { recursive: true })
  const dbPath = path.join(userData, DATABASE_FILE_NAME)
  return { scratch, userData, projectsDir, dbPath }
}

export const backupLiveDb = (copyPath, log) => {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    fs.rmSync(copyPath, { force: true })
    sqlite(LIVE_DB, `.backup ${quoteSql(copyPath)}`)
    const integrity = sqlite(copyPath, 'PRAGMA integrity_check')
    const copyCount = ticketCountOf(copyPath)
    const liveCount = ticketCountOf(LIVE_DB)
    log(`backup attempt ${attempt}: integrity=${integrity} copy=${copyCount} live=${liveCount}`)
    if (integrity === 'ok' && copyCount === liveCount) return { integrity, ticketCount: copyCount }
  }
  throw new Error('Backup verification failed twice; refusing to run.')
}

export const pointScanAtScratch = (dbPath, projectsDir) => {
  sqlite(dbPath, `BEGIN;
    DELETE FROM user_paths WHERE kind = 'scan';
    INSERT INTO user_paths (user_id, kind, path) SELECT id, 'scan', ${quoteSql(projectsDir)} FROM users;
    COMMIT;`)
}

export const makeThrowawayProject = (projectDir) => {
  const name = path.basename(projectDir)
  fs.mkdirSync(projectDir, { recursive: true })
  execFileSync('git', ['init', '-q'], { cwd: projectDir })
  fs.writeFileSync(path.join(projectDir, 'package.json'), `{ "name": "${name}", "version": "0.0.0" }\n`)
  fs.writeFileSync(path.join(projectDir, 'README.md'), `# ${name}\n\nThrowaway board for an isolated app run.\n`)
}

export const withoutDevServer = (env) => {
  const { VITE_DEV_SERVER_URL: _devServerUrl, ...rest } = env
  return rest
}
