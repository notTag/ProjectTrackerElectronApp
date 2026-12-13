import { execFile } from 'node:child_process'

import { agentModelWords, agentSessionNameWords, guardAgainstOptionParsing, type Agent } from '../src/shared/projectTypes.js'
import { agentSearchPath, processLaunch } from './agentRun.js'
import type { SshMachine } from './sshHosts.js'

const BACKGROUND_COMMAND_TIMEOUT_MS = 2 * 60 * 1000
const BACKGROUND_ID_PATTERN = /^[0-9a-f]{8}$/
const BACKGROUNDED_LINE_PATTERN = /backgrounded\W+([0-9a-f]{8})\b/i

export const isBackgroundId = (value: unknown): value is string => typeof value === 'string' && BACKGROUND_ID_PATTERN.test(value)

interface CommandOutcome {
  failed: boolean
  stdout: string
  printed: string
}

const runAgentCommand = (agent: Agent, args: string[], directory: string, homeDirectory: string, remote?: SshMachine) =>
  new Promise<CommandOutcome>((resolve) => {
    const launch = processLaunch(agent, args, directory, homeDirectory, remote)
    const options = { cwd: launch.cwd, env: { ...process.env, PATH: agentSearchPath(homeDirectory) }, timeout: BACKGROUND_COMMAND_TIMEOUT_MS }
    const child = execFile(launch.file, launch.args, options, (error, stdout, stderr) => {
      const printed = [stdout.trim(), stderr.trim(), error?.message ?? ''].filter(Boolean).join('\n\n')
      resolve({ failed: Boolean(error), stdout, printed })
    })
    child.stdin?.end()
  })

export interface BackgroundStart {
  started: boolean
  backgroundId?: string
  output: string
}

export interface BackgroundLaunchOptions {
  model?: string
  sessionName: string
  remote?: SshMachine
}

export const startBackgroundAgent = async (
  agent: Agent,
  prompt: string,
  directory: string,
  homeDirectory: string,
  { model, sessionName, remote }: BackgroundLaunchOptions
): Promise<BackgroundStart> => {
  const args = [
    ...(agent.backgroundArgs ?? []),
    ...agentModelWords(agent, model),
    ...agentSessionNameWords(agent, sessionName),
    guardAgainstOptionParsing(prompt)
  ]
  const outcome = await runAgentCommand(agent, args, directory, homeDirectory, remote)
  const backgroundId = outcome.stdout.match(BACKGROUNDED_LINE_PATTERN)?.[1]
  const started = !outcome.failed && backgroundId !== undefined
  return { started, backgroundId, output: outcome.printed }
}

const listedIds = (stdout: string): string[] => {
  const listing: unknown = JSON.parse(stdout)
  if (!Array.isArray(listing)) return []
  return listing.flatMap((session) => {
    const isLive = isBackgroundId(session?.id) && session.state !== 'done'
    return isLive ? [session.id] : []
  })
}

export const runningBackgroundIds = async (
  agent: Agent,
  directory: string,
  homeDirectory: string,
  remote?: SshMachine
): Promise<string[]> => {
  const outcome = await runAgentCommand(agent, agent.backgroundListArgs ?? [], directory, homeDirectory, remote)
  if (outcome.failed) throw new Error(outcome.printed)
  return listedIds(outcome.stdout)
}

export const stopBackgroundAgent = async (
  agent: Agent,
  backgroundId: string,
  directory: string,
  homeDirectory: string,
  remote?: SshMachine
): Promise<{ stopped: boolean; output: string }> => {
  const runningIds = await runningBackgroundIds(agent, directory, homeDirectory, remote)
  if (!runningIds.includes(backgroundId)) return { stopped: true, output: `${backgroundId} was not running.` }
  const stopArgs = [...(agent.backgroundStopArgs ?? []), backgroundId]
  const outcome = await runAgentCommand(agent, stopArgs, directory, homeDirectory, remote)
  return { stopped: !outcome.failed, output: outcome.printed }
}
