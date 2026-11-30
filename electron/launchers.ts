import { execFile } from 'node:child_process'

import { ghosttyOsascriptArgs, itermOsascriptArgs, terminalOsascriptArgs } from './terminalLaunch.js'
import type { TerminalTab } from '../src/shared/projectTypes.js'

// Hand a folder to a macOS app via Launch Services. Resolves on a successful
// hand-off; rejects (non-zero exit) when the app isn't installed, which the
// caller turns into the clipboard fallback. Arg-array exec — no shell, so the
// path can't be interpreted as a command.
export const openWithApp = (appName: string, target: string) =>
  new Promise<void>((resolve, reject) => {
    execFile('open', ['-a', appName, target], (error) => (error ? reject(error) : resolve()))
  })

// The timeout matters for Ghostty and Warp: each one's launches share a queue,
// so an osascript stuck on an unanswered Automation prompt, or an `open` Warp
// never answers, would otherwise block every later launch.
const LAUNCH_TIMEOUT_MS = 60_000

// Hand a URI to Launch Services. Same arg-array exec as openWithApp — no shell.
export const openUri = (uri: string) =>
  new Promise<void>((resolve, reject) => {
    execFile('open', [uri], { timeout: LAUNCH_TIMEOUT_MS }, (error) => (error ? reject(error) : resolve()))
  })

export const run = (bin: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(bin, args, { timeout: LAUNCH_TIMEOUT_MS }, (error, stdout) =>
      error ? reject(error) : resolve(stdout.trim())
    )
  })

export const openTerminalWithCommands = (projectPath: string, tabs: TerminalTab[]) =>
  run('osascript', terminalOsascriptArgs(projectPath, tabs))

export const openItermWithCommands = (projectPath: string, tabs: TerminalTab[]) =>
  run('osascript', itermOsascriptArgs(projectPath, tabs))

// #53: in memory only, so an app restart starts a fresh window.
let ghosttyWindowId = ''
let ghosttyLaunchQueue: Promise<unknown> = Promise.resolve()

// Launches run one at a time so two back-to-back handoffs can't both miss the
// stored id and open two windows. A failed launch still rejects to its caller
// but doesn't stall the queue.
// ponytail: one global queue. Launches are rare and each takes about 1s, so serializing them costs nothing.
export const openGhosttyWithCommands = (projectPath: string, tabs: TerminalTab[]) => {
  const launch = ghosttyLaunchQueue.then(async () => {
    const args = ghosttyOsascriptArgs(projectPath, tabs, ghosttyWindowId)
    ghosttyWindowId = await run('osascript', args)
  })
  ghosttyLaunchQueue = launch.catch(() => undefined)
  return launch
}
