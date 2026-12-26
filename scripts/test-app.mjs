import { execFileSync, spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import electronBinary from 'electron'

import { readCheckoutPaths, resolveDevPort } from './dev.mjs'
import {
  backupLiveDb,
  makeScratch,
  makeThrowawayProject,
  pointScanAtScratch,
  quoteSql,
  sqlite,
  withoutDevServer
} from './lib/isolated-app.mjs'
import { appVariable } from './lib/live-data.mjs'

const LOOPBACK = '127.0.0.1'
const logToStderr = (message) => console.error(`[test-app] ${message}`)

const valueAfter = (argv, flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined)

export const parseArgs = (argv) => {
  const portArg = valueAfter(argv, '--port')
  const port = Number(portArg)
  if (portArg !== undefined && !(Number.isInteger(port) && port > 0 && port <= 65535)) {
    throw new Error(`--port must be a port number, got "${portArg}".`)
  }
  return { ticketId: valueAfter(argv, '--ticket'), port: portArg === undefined ? undefined : port, dev: argv.includes('--dev') }
}

export const asSpaceId = (value) => (/^[1-9]\d*$/.test(String(value ?? '').trim()) ? String(value).trim() : null)

const ticketNumberOf = (ticketRef) => /^#?\d+$/.test(ticketRef) ? Number(ticketRef.replace('#', '')) : null

export const ticketMatch = (ticketRef, projectPath) => {
  const ticketNumber = ticketNumberOf(ticketRef)
  if (ticketNumber === null) return `id = ${quoteSql(ticketRef)}`
  return `number = ${ticketNumber} AND project_path = ${quoteSql(projectPath)}`
}

export const originSpaceOf = (dbPath, ticketRef, projectPath) => {
  const rows = sqlite(dbPath, `SELECT 'run=' || coalesce(json_extract(agent_run_json, '$.spaceId'), '') FROM tickets WHERE ${ticketMatch(ticketRef, projectPath)}`)
  if (!rows) throw new Error(`--ticket ${ticketRef} matches no ticket in ${projectPath}.`)
  return asSpaceId(rows.replace('run=', ''))
}

export const resolveOriginSpace = ({ ticketId, dbPath, inheritedSpace, projectPath }) =>
  ticketId ? originSpaceOf(dbPath, ticketId, projectPath) : asSpaceId(inheritedSpace)

const mainCheckoutPath = () => {
  const gitArgs = ['rev-parse', '--path-format=absolute', '--git-common-dir']
  const commonGitDir = execFileSync('git', gitArgs, { encoding: 'utf8' }).trim()
  return path.dirname(commonGitDir)
}

export const testAppLine = ({ port, pid, userData, scratch, space }) =>
  `TEST_APP port=${port} pid=${pid} userData=${userData} scratch=${scratch} space=${space ?? 'none'}`

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, LOOPBACK, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

const build = (dev) => {
  const buildArgs = dev ? ['x', 'tsc', '-p', 'tsconfig.electron.json'] : ['run', 'build']
  execFileSync('bun', buildArgs, { stdio: ['ignore', process.stderr, process.stderr] })
}

export const appEnvironment = ({ dev, userData, space }) => {
  const baseEnv = dev ? { ...process.env, VITE_DEV_SERVER_URL: ownDevServerUrl() } : withoutDevServer(process.env)
  const { PROJECT999_ORIGIN_SPACE: _inheritedSpace, PROJECT_TRACKER_ORIGIN_SPACE: _legacySpace, ...env } = baseEnv
  const spaceEnv = space ? { PROJECT999_ORIGIN_SPACE: space } : {}
  return { ...env, ...spaceEnv, PROJECT999_USER_DATA: userData, PROJECT999_TEST_INSTANCE: '1' }
}

const ownDevServerUrl = () => {
  const resolved = resolveDevPort(process.env, readCheckoutPaths())
  if (resolved.error) throw new Error(resolved.error)
  return `http://${LOOPBACK}:${resolved.port}`
}

const launch = async () => {
  const options = parseArgs(process.argv.slice(2))
  build(options.dev)
  const { scratch, userData, projectsDir, dbPath } = makeScratch('pt-test-app-')
  backupLiveDb(dbPath, logToStderr)
  pointScanAtScratch(dbPath, projectsDir)
  makeThrowawayProject(path.join(projectsDir, 'test-board'))

  const inheritedSpace = appVariable(process.env, 'ORIGIN_SPACE')
  const projectPath = mainCheckoutPath()
  const space = resolveOriginSpace({ ticketId: options.ticketId, dbPath, inheritedSpace, projectPath })
  const port = options.port ?? (await freePort())
  const app = spawn(electronBinary, ['.', `--remote-debugging-port=${port}`], {
    env: appEnvironment({ dev: options.dev, userData, space }),
    detached: true,
    stdio: 'ignore'
  })
  app.unref()
  console.log(testAppLine({ port, pid: app.pid, userData, scratch, space }))
}

const entryScriptUrl = () => {
  const entryScriptPath = process.argv[1]
  return entryScriptPath ? pathToFileURL(realpathSync(entryScriptPath)).href : null
}

if (import.meta.url === entryScriptUrl()) {
  launch().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
