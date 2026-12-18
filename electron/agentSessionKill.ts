import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import type { AgentSessionKill } from '../src/shared/projectTypes.js'
import { remoteShell, type SshMachine } from './sshHosts.js'

const execFileAsync = promisify(execFile)

const SESSION_FLAGS = new Set(['--session-id', '--resume'])
const TERM_GRACE_MS = 3000
const KILL_SETTLE_MS = 500
const PS_ARGS = ['-axo', 'pid=,args=', '-ww']

export type KillSignal = 'TERM' | 'KILL'

export interface ProcessHost {
  listProcesses: () => Promise<string>
  signal: (pids: number[], signal: KillSignal) => Promise<void>
}

export const sessionPids = (psOutput: string, sessionId: string): number[] =>
  psOutput.split('\n').flatMap((line) => {
    const [pidText, ...words] = line.trim().split(/\s+/)
    const pid = Number(pidText)
    const namesSession = words.some((word, index) => word === sessionId && SESSION_FLAGS.has(words[index - 1]))
    return namesSession && Number.isInteger(pid) && pid > 0 ? [pid] : []
  })

const signalLocally = (pid: number, signal: KillSignal) => {
  try {
    process.kill(pid, `SIG${signal}`)
  } catch (error) {
    const alreadyGone = (error as NodeJS.ErrnoException).code === 'ESRCH'
    if (!alreadyGone) throw error
  }
}

export const localProcessHost: ProcessHost = {
  listProcesses: async () => (await execFileAsync('/bin/ps', PS_ARGS, { maxBuffer: 16 * 1024 * 1024 })).stdout,
  signal: async (pids, signal) => pids.forEach((pid) => signalLocally(pid, signal))
}

export const remoteProcessHost = (machine: SshMachine): ProcessHost => ({
  listProcesses: () => remoteShell(machine, `ps ${PS_ARGS.join(' ')}`),
  signal: async (pids, signal) => {
    await remoteShell(machine, `kill -${signal} ${pids.join(' ')} 2>/dev/null; true`)
  }
})

const sleepFor = (delayMs: number) => new Promise<void>((resolve) => setTimeout(resolve, delayMs))

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

const stillRunningError = (pids: number[]) => {
  const noun = pids.length === 1 ? 'process' : 'processes'
  return `${noun} ${pids.join(', ')} still running`
}

export const killAgentSession = async (
  host: ProcessHost,
  sessionId: string,
  sleep: (delayMs: number) => Promise<void> = sleepFor
): Promise<AgentSessionKill> => {
  const runningPids = async () => sessionPids(await host.listProcesses(), sessionId)
  try {
    const matched = await runningPids()
    if (matched.length === 0) return { outcome: 'not-found' }
    await host.signal(matched, 'TERM')
    await sleep(TERM_GRACE_MS)
    const ignoredTerm = await runningPids()
    if (ignoredTerm.length === 0) return { outcome: 'killed' }
    await host.signal(ignoredTerm, 'KILL')
    await sleep(KILL_SETTLE_MS)
    const survivors = await runningPids()
    return survivors.length === 0 ? { outcome: 'killed' } : { outcome: 'failed', error: stillRunningError(survivors) }
  } catch (error) {
    return { outcome: 'failed', error: errorText(error) }
  }
}
