/**
 * Runs a ticket's agent headless, in the project directory, and hands back
 * what it printed.
 *
 * Kept out of main.ts — which cannot be imported under test because it touches
 * the Electron app object at module load — so the argv handling below has a
 * home that tests can reach.
 */

import { execFile, type ChildProcess, type ExecFileException } from 'node:child_process'
import path from 'node:path'

import { agentModelWords, agentResumeWords, agentSessionNameWords, agentSessionWords, type Agent } from '../src/shared/projectTypes.js'
import { sshAgentArgs, type SshMachine } from './sshHosts.js'

// ponytail: an agent run is one-shot prelim work, not a session. Half an hour
// covers it; Kill on the ticket stops one sooner.
const AGENT_RUN_TIMEOUT_MS = 30 * 60 * 1000
const AGENT_RUN_MAX_OUTPUT_BYTES = 10 * 1024 * 1024
const SSH_CONNECTION_LOST_EXIT_CODE = 255
const COMMAND_NOT_FOUND_EXIT_CODE = 127

// Packaged apps launched from Finder don't inherit the user's shell PATH, so a
// CLI installed by Homebrew or a user-local installer won't resolve by name.
export const agentSearchPath = (homeDirectory: string) =>
  [
    path.join(homeDirectory, '.local', 'bin'),
    path.join(homeDirectory, '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    process.env.PATH ?? ''
  ].join(':')

export interface AgentRunResult {
  succeeded: boolean
  blocked: boolean
  output: string
  killed?: boolean
}

interface HeadlessRun {
  child?: ChildProcess
  sessionKilled?: Promise<boolean>
  endRetryWait?: () => void
}

const headlessRunBySessionId = new Map<string, HeadlessRun>()

export const killHeadlessRun = (sessionId: string, sessionKilled: Promise<boolean>): void => {
  const run = headlessRunBySessionId.get(sessionId)
  if (!run) return
  run.sessionKilled = sessionKilled
  run.child?.kill('SIGTERM')
  run.endRetryWait?.()
}

interface AgentAttempt extends AgentRunResult {
  // Where a CLI reports why it stopped: stderr plus the last stdout line. Not
  // error.message (it repeats the argv, prompt included) and not the whole of
  // stdout, whose real work may well mention "network" or "timed out".
  failureReport: string
  error?: ExecFileException
  retryable: boolean
}

const lastLine = (text: string): string => text.trim().split('\n').pop() ?? ''

export const RUN_STATUS_INSTRUCTION =
  'When you stop, end your reply with one final line: "RUN STATUS: done" if this task is complete, ' +
  'or "RUN STATUS: blocked — <reason>" if you could not finish it.'
const BLOCKED_MARKER_PATTERN = /^[\W_]*RUN STATUS:[\W_]*blocked/i
const CODE_FENCE_LINE = /^\s*`{3,}\s*$/

const lastLineOutsideFence = (stdout: string): string => {
  const lines = stdout.trim().split('\n')
  const contentLines = lines.filter((line) => !CODE_FENCE_LINE.test(line))
  return contentLines.pop() ?? ''
}

const reportsBlocked = (stdout: string): boolean => BLOCKED_MARKER_PATTERN.test(lastLineOutsideFence(stdout))

const withRunStatusInstruction = (prompt: string): string => `${prompt}\n\n${RUN_STATUS_INSTRUCTION}`

type ProcessLaunch = { file: string; args: string[]; cwd: string }

export const processLaunch = (agent: Agent, args: string[], directory: string, homeDirectory: string, remote?: SshMachine): ProcessLaunch =>
  remote
    ? { file: 'ssh', args: sshAgentArgs(remote, directory, [agent.command, ...args]), cwd: homeDirectory }
    : { file: agent.command, args, cwd: directory }

const failureReasonOf = (agent: Agent, error: ExecFileException, remote?: SshMachine) => {
  if (remote && error.killed) return `${agent.name} timed out on ${remote.label}. The agent may still be running there.`
  if (remote && error.code === SSH_CONNECTION_LOST_EXIT_CODE) {
    return `Lost connection to ${remote.label}. The agent may still be running there.`
  }
  if (remote && error.code === COMMAND_NOT_FOUND_EXIT_CODE) return `${agent.name} CLI was not found on ${remote.label}.`
  if (error.code === 'ENOENT') return `${agent.name} CLI (\`${agent.command}\`) was not found. Install it or add it to your PATH.`
  return error.message
}

const isRetryableExit = (error: ExecFileException, remote?: SshMachine) =>
  !remote || (error.code !== SSH_CONNECTION_LOST_EXIT_CODE && error.code !== COMMAND_NOT_FOUND_EXIT_CODE)

// execFile with an argv array, no shell: the prompt — which can carry text from
// a GitHub issue — reaches the agent as one literal argument, never as code.
// Resolves even on failure so whatever the agent printed still reaches the
// ticket; a failed run's output is usually the most useful part.
const runAgentProcess = (
  agent: Agent,
  args: string[],
  directory: string,
  homeDirectory: string,
  remote?: SshMachine,
  run?: HeadlessRun
): Promise<AgentAttempt> =>
  new Promise((resolve) => {
    const launch = processLaunch(agent, args, directory, homeDirectory, remote)
    const options = {
      cwd: launch.cwd,
      env: { ...process.env, PATH: agentSearchPath(homeDirectory) },
      timeout: AGENT_RUN_TIMEOUT_MS,
      maxBuffer: AGENT_RUN_MAX_OUTPUT_BYTES
    }
    const child = execFile(launch.file, launch.args, options, (error, stdout, stderr) => {
      if (run) run.child = undefined
      const printed = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n\n')
      const failureReport = [stderr.trim(), lastLine(stdout)].filter(Boolean).join('\n')
      if (!error) {
        const blocked = reportsBlocked(stdout)
        return resolve({ succeeded: !blocked, blocked, output: stdout.trim(), failureReport, retryable: true })
      }

      const failureReason = failureReasonOf(agent, error, remote)
      const output = [printed, failureReason].filter(Boolean).join('\n\n')
      const retryable = isRetryableExit(error, remote)
      resolve({ succeeded: false, blocked: false, output, failureReport, error, retryable })
    })
    // An open stdin pipe reads as "input is coming" to CLIs that accept a piped
    // prompt, and they wait on it forever. There is no input; say so.
    child.stdin?.end()
    if (run) run.child = child
  })

// Network drops and API overloads clear up on their own; a missing CLI or a
// run killed by the 30 min timeout won't, and retrying a stuck run is a stuck
// run twice. Status codes only count right after "error"/"status"/"HTTP", so
// "line 512" in a stack trace isn't an outage.
const TRANSIENT_FAILURE_PATTERN =
  /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|fetch failed|connection error|network|overloaded|rate limit|(?:error|status|http)\W{0,3}(?:429|5\d\d)\b|timed out/i

type FailureCause = Pick<ExecFileException, 'code' | 'killed'>

export const isTransientFailure = (failureReport: string, error?: FailureCause): boolean => {
  if (error?.code === 'ENOENT' || error?.killed) return false
  return TRANSIENT_FAILURE_PATTERN.test(failureReport)
}

export const RETRY_DELAYS_MS = [30_000, 120_000]
export const CONTINUE_PROMPT = 'Continue the task. Your previous attempt was interrupted.'

export interface AgentRetryNotice {
  attempt: number
  of: number
  delayMs: number
}

export interface HeadlessRunOptions {
  model?: string
  sessionId?: string
  sessionName?: string
  sleep?: (delayMs: number) => Promise<void>
  onRetry?: (notice: AgentRetryNotice) => void
  remote?: SshMachine
}

const sleepFor = (delayMs: number) => new Promise<void>((resolve) => setTimeout(resolve, delayMs))

// Attempt 1 starts the session under the app's id; retries resume that same
// session, so the agent keeps what it already did. An agent that can't resume
// gets one attempt: a retry would start over and redo the work.
export const runAgentHeadlessWithRetry = async (
  agent: Agent,
  prompt: string,
  directory: string,
  homeDirectory: string,
  { model, sessionId, sessionName, sleep = sleepFor, onRetry, remote }: HeadlessRunOptions = {}
): Promise<AgentRunResult & { attempts: number }> => {
  const modelWords = agentModelWords(agent, model)
  const nameWords = agentSessionNameWords(agent, sessionName)
  const sessionWords = agentSessionWords(agent, sessionId)
  const resumeWords = agentResumeWords(agent, sessionId)
  const canRetry = resumeWords.length > 0
  const firstPrompt = withRunStatusInstruction(prompt)
  const resumePrompt = withRunStatusInstruction(CONTINUE_PROMPT)
  const promptFlagWords = agent.headlessPromptArgs ?? []
  const firstArgs = [...agent.headlessArgs, ...modelWords, ...nameWords, ...sessionWords, ...promptFlagWords, firstPrompt]
  const resumeArgs = [...agent.headlessArgs, ...modelWords, ...nameWords, ...resumeWords, ...promptFlagWords, resumePrompt]

  const run: HeadlessRun = {}
  if (sessionId) headlessRunBySessionId.set(sessionId, run)
  try {
    let attempt = await runAgentProcess(agent, firstArgs, directory, homeDirectory, remote, run)
    // Every attempt's output is kept: the one that dropped often did the real work.
    const outputs = [attempt.output]
    let attempts = 1
    const retriesLeft = () => attempts <= RETRY_DELAYS_MS.length
    const droppedMidRun = () =>
      !attempt.succeeded && !attempt.blocked && attempt.retryable && isTransientFailure(attempt.failureReport, attempt.error)
    while (canRetry && retriesLeft() && droppedMidRun() && !run.sessionKilled) {
      const delayMs = RETRY_DELAYS_MS[attempts - 1]
      const killedWhileWaiting = new Promise<void>((resolve) => {
        run.endRetryWait = resolve
      })
      onRetry?.({ attempt: attempts, of: RETRY_DELAYS_MS.length, delayMs })
      await Promise.race([sleep(delayMs), killedWhileWaiting])
      run.endRetryWait = undefined
      if (run.sessionKilled) break
      attempt = await runAgentProcess(agent, resumeArgs, directory, homeDirectory, remote, run)
      outputs.push(attempt.output)
      attempts += 1
    }
    const output = outputs.filter(Boolean).join(`\n\n--- retry ---\n\n`)
    const killed = (await run.sessionKilled) ?? false
    if (killed) return { succeeded: false, blocked: false, output, attempts, killed }
    return { succeeded: attempt.succeeded, blocked: attempt.blocked, output, attempts }
  } finally {
    if (sessionId) headlessRunBySessionId.delete(sessionId)
  }
}
