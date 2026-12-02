import { describe, expect, it } from 'vitest'

import {
  CLONE_TIMEOUT_MS,
  ensureRemoteRepository,
  type MachineRunner,
  type MachineRunOptions,
  readOriginUrl,
  validateCloneUrl
} from './ticketWorktree.js'

const REMOTE_PATH = '~/projects/app'
const ORIGIN_URL = 'git@github.com:owner/app.git'

type RecordedRun = { args: string[]; options?: MachineRunOptions }

const fakeRunner = (options: { remotePathExists?: boolean; pathExistsError?: Error; cloneError?: Error } = {}) => {
  const runs: RecordedRun[] = []
  const runner: MachineRunner = {
    run: async (args, runOptions) => {
      runs.push({ args, options: runOptions })
      if (options.cloneError) throw options.cloneError
      return ''
    },
    pathExists: (filePath) => {
      if (options.pathExistsError) throw options.pathExistsError
      return filePath === REMOTE_PATH && Boolean(options.remotePathExists)
    },
    readText: () => '',
    appendText: () => {}
  }
  return { runner, runs }
}

const countingOriginReader = (url = ORIGIN_URL) => {
  const reader = { calls: 0, read: async () => (reader.calls++, url) }
  return reader
}

describe('ensureRemoteRepository', () => {
  it('clones origin into a missing path with the long clone timeout', async () => {
    const { runner, runs } = fakeRunner()
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, countingOriginReader().read)).resolves.toBe('cloned')
    expect(runs).toEqual([
      { args: ['clone', '--quiet', '--', ORIGIN_URL, REMOTE_PATH], options: { timeoutMs: CLONE_TIMEOUT_MS } }
    ])
  })

  it('reuses an existing path without reading origin or cloning', async () => {
    const { runner, runs } = fakeRunner({ remotePathExists: true })
    const originReader = countingOriginReader()
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, originReader.read)).resolves.toBe('existing')
    expect(runs).toEqual([])
    expect(originReader.calls).toBe(0)
  })

  it('lets an unreachable machine fail before any clone', async () => {
    const { runner, runs } = fakeRunner({ pathExistsError: new Error('ssh exited 255') })
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, countingOriginReader().read)).rejects.toThrow('ssh exited 255')
    expect(runs).toEqual([])
  })

  it('reports a failed clone with git stderr and the machine path', async () => {
    const cloneError = Object.assign(new Error('exit 128'), { stderr: 'Host key verification failed.\n' })
    const { runner } = fakeRunner({ cloneError })
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, countingOriginReader().read, `devbox:${REMOTE_PATH}`)).rejects.toThrow(
      `Could not clone origin into devbox:${REMOTE_PATH} — Host key verification failed.`
    )
  })

  it('never shows the clone command line when git leaves no stderr', async () => {
    const cloneError = new Error('Command failed: ssh devbox git clone -- ssh://deploy:hunter2@git.internal/r.git')
    const { runner } = fakeRunner({ cloneError })
    const rejection = ensureRemoteRepository(REMOTE_PATH, runner, countingOriginReader().read)
    await expect(rejection).rejects.toThrow(`timed out or lost the connection. Remove ${REMOTE_PATH}`)
    await expect(rejection).rejects.not.toThrow('hunter2')
  })

  it('sends nothing to the machine when there is no origin', async () => {
    const { runner, runs } = fakeRunner()
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, countingOriginReader('').read)).rejects.toThrow('needs an origin remote')
    expect(runs).toEqual([])
  })

  it('sends nothing to the machine when reading origin fails', async () => {
    const { runner, runs } = fakeRunner()
    const failingReader = async () => Promise.reject(new Error('not a git repository'))
    await expect(ensureRemoteRepository(REMOTE_PATH, runner, failingReader)).rejects.toThrow('not a git repository')
    expect(runs).toEqual([])
  })
})

describe('validateCloneUrl', () => {
  it.each(['git@github.com:o/r.git', 'ssh://git@github.com/o/r.git', 'https://github.com/o/r.git', '/srv/git/r.git'])(
    'accepts %s',
    (url) => expect(validateCloneUrl(`  ${url}\n`)).toBe(url)
  )

  it.each([
    ['', 'needs an origin remote'],
    ['-uhttps://x', 'starts with "-"'],
    ['https://github.com/o/r\nx', 'control characters'],
    ['https://user:secret-token@github.com/o/r', 'contains credentials'],
    ['https://secret-token@github.com/o/r', 'contains credentials'],
    ['ssh://deploy:hunter2@git.internal/r.git', 'contains credentials']
  ])('rejects %j', (url, reason) => {
    expect(() => validateCloneUrl(url)).toThrow(reason)
  })

  it('never echoes the token back', () => {
    const rejection = (() => {
      try {
        validateCloneUrl('https://user:secret-token@github.com/o/r')
      } catch (error) {
        return String(error)
      }
    })()
    expect(rejection).not.toContain('secret-token')
  })
})

describe('readOriginUrl', () => {
  const runnerFailingWith = (error: unknown): MachineRunner => ({
    run: async () => Promise.reject(error),
    pathExists: () => true,
    readText: () => '',
    appendText: () => {}
  })

  it('treats a missing origin remote as no origin', async () => {
    const noSuchRemote = Object.assign(new Error('exit 2'), { code: 2, stderr: 'error: No such remote' })
    await expect(readOriginUrl('/repo', runnerFailingWith(noSuchRemote))).resolves.toBe('')
  })

  it('passes other failures through with git stderr', async () => {
    const notARepository = Object.assign(new Error('exit 128'), { code: 128, stderr: 'fatal: not a git repository' })
    await expect(readOriginUrl('/repo', runnerFailingWith(notARepository))).rejects.toThrow('Could not read origin — fatal: not a git repository')
  })
})
