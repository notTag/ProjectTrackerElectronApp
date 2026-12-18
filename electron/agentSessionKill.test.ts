import { describe, expect, it } from 'vitest'

import { killAgentSession, sessionPids, type KillSignal, type ProcessHost } from './agentSessionKill.js'

const SESSION = '3b241101-e2bb-4255-8caf-4136c566a962'
const OTHER_SESSION = '9f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
const CLAUDE_RUNS = [
  ['--session-id', SESSION],
  ['--resume', SESSION]
]

describe('sessionPids', () => {
  it('finds the processes started or resumed under the session id', () => {
    const psOutput = [
      `  101 claude --name 281-Dev --session-id ${SESSION} do it`,
      `  102 claude --resume ${SESSION} Continue the task.`,
      `  103 claude --session-id ${OTHER_SESSION} other ticket`,
      '  104 claude --bg --name AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT'
    ].join('\n')
    expect(sessionPids(psOutput, CLAUDE_RUNS)).toEqual([101, 102])
  })

  it('ignores a session id that only prefixes or is prefixed by another token', () => {
    const psOutput = [
      `  201 claude --session-id ${SESSION}0`,
      `  202 claude --session-id x${SESSION}`,
      `  203 claude --session-id ${SESSION.slice(0, -1)}`
    ].join('\n')
    expect(sessionPids(psOutput, CLAUDE_RUNS)).toEqual([])
  })

  it('ignores the id when it is not the value of a session flag', () => {
    const psOutput = `  301 claude --name t1 Message the agent whose session is ${SESSION}`
    expect(sessionPids(psOutput, CLAUDE_RUNS)).toEqual([])
  })

  it("matches a custom agent's own session flags, joined or split", () => {
    const psOutput = [`  401 codex --session ${SESSION}`, `  402 aider --chat=${SESSION}`, `  403 claude --session ${SESSION}`].join('\n')
    const customRuns = [['--session', SESSION], [`--chat=${SESSION}`]]
    expect(sessionPids(psOutput, customRuns)).toEqual([401, 402, 403])
    expect(sessionPids(psOutput, CLAUDE_RUNS)).toEqual([])
  })

  it('never matches on an empty run from an agent without session flags', () => {
    expect(sessionPids(`  501 claude --session-id ${SESSION}`, [[]])).toEqual([])
  })
})

const fakeHost = (listings: string[]) => {
  const signals: { pids: number[]; signal: KillSignal }[] = []
  let listingIndex = 0
  const host: ProcessHost = {
    listProcesses: async () => listings[Math.min(listingIndex++, listings.length - 1)],
    signal: async (pids, signal) => void signals.push({ pids, signal })
  }
  return { host, signals }
}

const agentLine = (pid: number) => `  ${pid} claude --session-id ${SESSION} do it`
const noWait = async () => undefined

describe('killAgentSession', () => {
  it('reports not-found when nothing runs under the session', async () => {
    const { host, signals } = fakeHost([''])
    expect(await killAgentSession(host, CLAUDE_RUNS, noWait)).toEqual({ outcome: 'not-found' })
    expect(signals).toEqual([])
  })

  it('reports killed once SIGTERM ends the agent', async () => {
    const { host, signals } = fakeHost([agentLine(11), ''])
    expect(await killAgentSession(host, CLAUDE_RUNS, noWait)).toEqual({ outcome: 'killed' })
    expect(signals).toEqual([{ pids: [11], signal: 'TERM' }])
  })

  it('escalates to SIGKILL for an agent that ignores SIGTERM', async () => {
    const { host, signals } = fakeHost([agentLine(12), agentLine(12), ''])
    expect(await killAgentSession(host, CLAUDE_RUNS, noWait)).toEqual({ outcome: 'killed' })
    expect(signals).toEqual([
      { pids: [12], signal: 'TERM' },
      { pids: [12], signal: 'KILL' }
    ])
  })

  it('reports failed while the agent is still running', async () => {
    const { host } = fakeHost([agentLine(13)])
    expect(await killAgentSession(host, CLAUDE_RUNS, noWait)).toEqual({ outcome: 'failed', error: 'process 13 still running' })
  })

  it('reports failed when the host cannot be reached', async () => {
    const host: ProcessHost = {
      listProcesses: async () => {
        throw new Error('ssh: connect to host box: Connection refused')
      },
      signal: async () => undefined
    }
    expect(await killAgentSession(host, CLAUDE_RUNS, noWait)).toEqual({
      outcome: 'failed',
      error: 'ssh: connect to host box: Connection refused'
    })
  })
})
