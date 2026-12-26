import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

import type { ReleaseCommand } from './release.js'

const GIT_TIMEOUT_MS = 120_000
const GIT_MAX_OUTPUT_BYTES = 50 * 1024 * 1024
const STOP_GRACE_MS = 2_000
const DEFAULT_SHELL = '/bin/zsh'
const SHELL_EXIT_NOTICE = 'logout'
const APP_ONLY_VARIABLES = ['VITE_DEV_SERVER_URL', 'ELECTRON_RUN_AS_NODE', 'NODE_ENV']

export const runGit = (projectPath: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    const options = {
      cwd: projectPath,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_OUTPUT_BYTES,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    }
    execFile('git', args, options, (error, stdout, stderr) => {
      if (!error) return resolve(stdout.trimEnd())
      const reason = stderr.trim() || error.message
      reject(new Error(`git ${args[0]}: ${reason}`))
    })
  })

export const createLineSplitter = (onLine: (line: string) => void) => {
  let unfinishedLine = ''
  const emit = (line: string) => {
    const text = stripVTControlCharacters(line).trimEnd()
    if (text) onLine(text)
  }
  return {
    push: (chunk: string) => {
      const lines = (unfinishedLine + chunk).split(/\r?\n|\r/)
      unfinishedLine = lines.pop() ?? ''
      lines.forEach(emit)
    },
    flush: () => {
      emit(unfinishedLine)
      unfinishedLine = ''
    }
  }
}

const releaseEnvironment = (githubToken: string | undefined) => {
  const environment: NodeJS.ProcessEnv = { ...process.env, ...(githubToken && { GH_TOKEN: githubToken }) }
  for (const name of APP_ONLY_VARIABLES) delete environment[name]
  return environment
}

const runningCommands = new Set<ChildProcess>()

export const runInLoginShell = (
  projectPath: string,
  command: ReleaseCommand,
  githubToken: string | undefined,
  onLine: (line: string) => void
) =>
  new Promise<void>((resolve, reject) => {
    const loginShell = os.userInfo().shell || process.env.SHELL || DEFAULT_SHELL
    const child = spawn(loginShell, ['-lic', command], {
      cwd: projectPath,
      env: releaseEnvironment(githubToken),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    runningCommands.add(child)
    let lastLine = ''
    const rememberLine = (line: string) => {
      if (line === SHELL_EXIT_NOTICE) return
      lastLine = line
      onLine(line)
    }
    for (const stream of [child.stdout, child.stderr]) {
      const splitter = createLineSplitter(rememberLine)
      stream.setEncoding('utf8')
      stream.on('data', splitter.push)
      stream.on('end', splitter.flush)
    }
    child.on('error', (error) => {
      runningCommands.delete(child)
      reject(error)
    })
    child.on('close', (exitCode, signal) => {
      runningCommands.delete(child)
      if (exitCode === 0) return resolve()
      const outcome = signal ? `Stopped by ${signal}` : `Exit code ${exitCode}`
      reject(new Error(lastLine ? `${outcome}: ${lastLine}` : outcome))
    })
  })

const signalProcessGroup = (child: ChildProcess, signal: NodeJS.Signals) => {
  if (!child.pid) return
  try {
    process.kill(-child.pid, signal)
  } catch (error) {
    const errorCode = (error as NodeJS.ErrnoException).code ?? ''
    const alreadyExited = ['ESRCH', 'EPERM'].includes(errorCode)
    if (!alreadyExited) console.warn(`Could not send ${signal} to the release command:`, error)
  }
}

export const isReleaseCommandRunning = () => runningCommands.size > 0

export const stopReleaseCommands = async () => {
  const commands = [...runningCommands]
  const allClosed = Promise.all(commands.map((child) => once(child, 'close')))
  for (const child of commands) signalProcessGroup(child, 'SIGTERM')
  await Promise.race([allClosed, delay(STOP_GRACE_MS)])
  for (const child of commands) signalProcessGroup(child, 'SIGKILL')
  await Promise.race([allClosed, delay(STOP_GRACE_MS)])
}

export const readPackageJson = (projectPath: string) => {
  try {
    return readFileSync(path.join(projectPath, 'package.json'), 'utf8')
  } catch {
    return undefined
  }
}

export const readBuildFile = (projectPath: string, fileName: string) => {
  try {
    return new Uint8Array(readFileSync(path.join(projectPath, 'dist', path.basename(fileName))))
  } catch {
    return undefined
  }
}
