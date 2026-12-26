import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { assertNotLiveUserData, isLiveUserData, withoutDevServer } from './lib/isolated-app.mjs'
import { LEGACY_USER_DATA, LIVE_USER_DATA, existingDatabase } from './lib/live-data.mjs'
import { appEnvironment, asSpaceId, parseArgs, resolveOriginSpace, testAppLine } from './test-app.mjs'

describe('parseArgs', () => {
  it('reads ticket, port and dev', () => {
    expect(parseArgs(['--ticket', 'abc', '--port', '9444', '--dev'])).toEqual({ ticketId: 'abc', port: 9444, dev: true })
  })

  it('leaves the port to the OS by default', () => {
    expect(parseArgs([])).toEqual({ ticketId: undefined, port: undefined, dev: false })
  })

  it('rejects a bad port', () => {
    expect(() => parseArgs(['--port', 'abc'])).toThrow('--port')
  })
})

describe('asSpaceId', () => {
  it.each([
    ['36', '36'],
    [' 4\n', '4'],
    ['', null],
    [undefined, null],
    ['0', null],
    ['none', null]
  ])('%j → %j', (value, expected) => {
    expect(asSpaceId(value)).toBe(expected)
  })
})

describe('resolveOriginSpace', () => {
  let scratch

  afterEach(() => {
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true })
  })

  const dbWithRun = (agentRun) => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-test-app-spec-'))
    const dbPath = path.join(scratch, 'copy.sqlite')
    const runJson = JSON.stringify(agentRun).replaceAll("'", "''")
    execFileSync('/usr/bin/sqlite3', [
      dbPath,
      `CREATE TABLE tickets (id TEXT, number INTEGER, project_path TEXT, agent_run_json TEXT); INSERT INTO tickets VALUES ('t-1', 262, '/repo', '${runJson}');`
    ])
    return dbPath
  }

  it('reads the ticket run’s Space from the DB copy', () => {
    const dbPath = dbWithRun({ spaceId: 36 })
    expect(resolveOriginSpace({ ticketId: 't-1', dbPath, inheritedSpace: '4' })).toBe('36')
  })

  it('finds the ticket by number within the project', () => {
    const dbPath = dbWithRun({ spaceId: 36 })
    expect(resolveOriginSpace({ ticketId: '#262', dbPath, projectPath: '/repo' })).toBe('36')
    expect(resolveOriginSpace({ ticketId: '262', dbPath, projectPath: '/repo' })).toBe('36')
  })

  it('fails when no ticket matches', () => {
    const dbPath = dbWithRun({ spaceId: 36 })
    expect(() => resolveOriginSpace({ ticketId: '262', dbPath, projectPath: '/other' })).toThrow('matches no ticket')
    expect(() => resolveOriginSpace({ ticketId: 't-9', dbPath, projectPath: '/repo' })).toThrow('matches no ticket')
  })

  it('is none when the ticket run recorded no Space', () => {
    const dbPath = dbWithRun({ status: 'running' })
    expect(resolveOriginSpace({ ticketId: 't-1', dbPath, inheritedSpace: '4' })).toBeNull()
  })

  it('falls back to the inherited Space without a ticket', () => {
    expect(resolveOriginSpace({ ticketId: undefined, dbPath: '/nonexistent', inheritedSpace: '4' })).toBe('4')
    expect(resolveOriginSpace({ ticketId: undefined, dbPath: '/nonexistent', inheritedSpace: undefined })).toBeNull()
  })
})

describe('live-path guard', () => {
  it('refuses the live userData folder', () => {
    expect(isLiveUserData(`${LIVE_USER_DATA}/`)).toBe(true)
    expect(() => assertNotLiveUserData(LIVE_USER_DATA)).toThrow('live userData')
    expect(() => assertNotLiveUserData(LEGACY_USER_DATA)).toThrow('live userData')
  })

  it('allows a scratch folder', () => {
    expect(() => assertNotLiveUserData(path.join(os.tmpdir(), 'pt-test-app-x', 'userdata'))).not.toThrow()
  })
})

describe('existingDatabase', () => {
  it('uses the old database only while the new one does not exist', () => {
    const present = process.execPath
    expect(existingDatabase('/missing/new', present)).toBe(present)
    expect(existingDatabase(present, process.argv[1])).toBe(present)
    expect(existingDatabase('/missing/new', '/missing/old')).toBe('/missing/new')
  })
})

describe('appEnvironment', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('passes on neither inherited origin Space name', () => {
    vi.stubEnv('PROJECT999_ORIGIN_SPACE', '4')
    vi.stubEnv('PROJECT_TRACKER_ORIGIN_SPACE', '5')
    const env = appEnvironment({ dev: false, userData: '/s/userdata', space: null })
    expect(env).not.toHaveProperty('PROJECT999_ORIGIN_SPACE')
    expect(env).not.toHaveProperty('PROJECT_TRACKER_ORIGIN_SPACE')
    expect(env.PROJECT999_USER_DATA).toBe('/s/userdata')
  })
})

describe('launcher output', () => {
  it('prints one machine-readable line', () => {
    const line = testAppLine({ port: 51234, pid: 42, userData: '/s/userdata', scratch: '/s', space: null })
    expect(line).toBe('TEST_APP port=51234 pid=42 userData=/s/userdata scratch=/s space=none')
  })

  it('drops the inherited dev server URL', () => {
    expect(withoutDevServer({ VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173', HOME: '/h' })).toEqual({ HOME: '/h' })
  })
})
