import { execFile } from 'node:child_process'

import { ghosttyOsascriptArgs, itermOsascriptArgs, terminalOsascriptArgs } from './terminalLaunch.js'
import { readActiveSpaceId } from './spaces.js'
import { isOrchestratorTabTitle } from '../src/shared/orchestrator.js'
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

type GhosttyWindowRole = 'ticket' | 'orchestrator'

export const ghosttyWindowKey = (projectPath: string, spaceId: number | null, role: GhosttyWindowRole) =>
  `${projectPath}|${spaceId ?? 'none'}|${role}`

const tabsByRole = (tabs: TerminalTab[]): [GhosttyWindowRole, TerminalTab[]][] => [
  ['ticket', tabs.filter((tab) => !isOrchestratorTabTitle(tab.title))],
  ['orchestrator', tabs.filter((tab) => isOrchestratorTabTitle(tab.title))]
]

type GhosttyLauncherDependencies = {
  runOsascript: (args: string[]) => Promise<string>
  readActiveSpaceId: () => Promise<number | null>
}

// #53: window ids live in memory only, so an app restart starts fresh windows.
// Launches run one at a time so two back-to-back handoffs can't both miss the
// stored id and open two windows. A failed launch still rejects to its caller
// but doesn't stall the queue.
// ponytail: one global queue. Launches are rare and each takes about 1s, so serializing them costs nothing.
export const createGhosttyLauncher = ({ runOsascript, readActiveSpaceId }: GhosttyLauncherDependencies) => {
  const windowIdByKey = new Map<string, string>()
  let launchQueue: Promise<unknown> = Promise.resolve()

  return (projectPath: string, tabs: TerminalTab[]) => {
    const launch = launchQueue.then(async () => {
      const spaceId = await readActiveSpaceId()
      for (const [role, roleTabs] of tabsByRole(tabs)) {
        if (roleTabs.length === 0) continue
        const key = ghosttyWindowKey(projectPath, spaceId, role)
        const args = ghosttyOsascriptArgs(projectPath, roleTabs, windowIdByKey.get(key))
        windowIdByKey.set(key, await runOsascript(args))
      }
    })
    launchQueue = launch.catch(() => undefined)
    return launch
  }
}

export const openGhosttyWithCommands = createGhosttyLauncher({
  runOsascript: (args) => run('osascript', args),
  readActiveSpaceId
})
