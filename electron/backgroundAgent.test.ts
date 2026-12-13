import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { RUN_STATUS_INSTRUCTION, runAgentHeadlessWithRetry } from './agentRun.js'
import { isBackgroundId, runningBackgroundIds, startBackgroundAgent, stopBackgroundAgent } from './backgroundAgent.js'

const RUNNING_ID = '1a2b3c4d'

const FAKE_CLI = `
const fs = require('node:fs')
const [, , logPath, ...args] = process.argv
fs.appendFileSync(logPath, JSON.stringify(args) + '\\n')
if (args[0] === '--bg') console.log('backgrounded · ${RUNNING_ID} · ' + args[args.indexOf('--name') + 1])
if (args[0] === 'agents') console.log(JSON.stringify([{ id: '${RUNNING_ID}', status: 'busy', state: 'working' }, { id: 'abcdef01', status: 'idle', state: 'done' }, { id: 'not-an-id' }]))
if (args[0] === 'stop') console.log('stopped ' + args[1])
`

let workDirectory = ''
let logPath = ''

const fakeAgent = () => ({
  id: 'fake',
  name: 'Fake',
  command: process.execPath,
  headlessArgs: [],
  modelArgs: ['--model'],
  sessionNameArgs: ['--name'],
  backgroundArgs: [path.join(workDirectory, 'cli.js'), logPath, '--bg'],
  backgroundListArgs: [path.join(workDirectory, 'cli.js'), logPath, 'agents', '--json'],
  backgroundStopArgs: [path.join(workDirectory, 'cli.js'), logPath, 'stop']
})

const loggedCalls = (): string[][] => readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line))

beforeAll(() => {
  workDirectory = mkdtempSync(path.join(tmpdir(), 'background-agent-'))
  logPath = path.join(workDirectory, 'calls.log')
  writeFileSync(path.join(workDirectory, 'cli.js'), FAKE_CLI)
})

afterAll(() => rmSync(workDirectory, { recursive: true, force: true }))

describe('background agent (#238)', () => {
  it('starts with the session name and model before a prompt guarded from option parsing, and reads back its id', async () => {
    const start = await startBackgroundAgent(fakeAgent(), '- watch the lane', workDirectory, tmpdir(), {
      model: 'opus',
      sessionName: 'AUTORUN-ORCHESTRATOR-DEV'
    })

    expect(start).toMatchObject({ started: true, backgroundId: RUNNING_ID })
    expect(loggedCalls().at(-1)).toEqual(['--bg', '--model', 'opus', '--name', 'AUTORUN-ORCHESTRATOR-DEV', 'Instructions:\n- watch the lane'])
  })

  it('lists only well-formed background ids of sessions whose turn has not ended', async () => {
    expect(await runningBackgroundIds(fakeAgent(), workDirectory, tmpdir())).toEqual([RUNNING_ID])
  })

  it('stops a listed session, and never passes an unlisted id to the stop command', async () => {
    const stopped = await stopBackgroundAgent(fakeAgent(), RUNNING_ID, workDirectory, tmpdir())
    const gone = await stopBackgroundAgent(fakeAgent(), 'ffffffff', workDirectory, tmpdir())

    expect(stopped).toMatchObject({ stopped: true })
    expect(gone).toEqual({ stopped: true, output: 'ffffffff was not running.' })
    const stopCalls = loggedCalls().filter((args) => args[0] === 'stop')
    expect(stopCalls).toEqual([['stop', RUNNING_ID]])
  })

  it('accepts only 8-character hex ids', () => {
    expect([RUNNING_ID, 'stop --all', '1A2B3C4D9', ''].map(isBackgroundId)).toEqual([true, false, false, false])
  })

  it('gives a headless ticket run its session name so the orchestrator can message it', async () => {
    const echoArgs = { ...fakeAgent(), headlessArgs: ['-e', 'console.log(process.argv.slice(1).join(" "))', '--'] }
    const result = await runAgentHeadlessWithRetry(echoArgs, 'prompt', tmpdir(), tmpdir(), { sessionName: '7-In-Development' })
    expect(result.output).toBe(`--name 7-In-Development prompt\n\n${RUN_STATUS_INSTRUCTION}`)
  })
})
