import { describe, expect, it } from 'vitest'

import { freshMainRef, type MachineRunner } from './ticketWorktree.js'

const LOCK_RACE_STDERR =
  "error: cannot lock ref 'refs/remotes/origin/t276': is at 07aab1de but expected f7cf74ce"

const gitFailure = (stderr: string) => Object.assign(new Error('git failed'), { stderr })

const isFetch = (args: string[]) => args[2] === 'fetch'

type FetchBehavior = () => Promise<void>

const fakeRunner = (fetchBehaviors: FetchBehavior[], machineKey?: string) => {
  let fetchCount = 0
  const runner: MachineRunner = {
    machineKey,
    run: async (args) => {
      if (args[2] === 'remote') return 'origin\n'
      if (args[2] === 'symbolic-ref') return 'origin/main\n'
      if (!isFetch(args)) return ''
      const behavior = fetchBehaviors[fetchCount] ?? (async () => {})
      fetchCount++
      await behavior()
      return ''
    },
    pathExists: () => false,
    readText: () => '',
    appendText: () => {}
  }
  return { runner, fetchCount: () => fetchCount }
}

const deferred = () => {
  let resolve = () => {}
  const promise = new Promise<void>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const flushMicrotasks = () => new Promise((settle) => setImmediate(settle))

describe('freshMainRef fetch', () => {
  it('queues a second fetch of the same repository until the first settles', async () => {
    const firstFetch = deferred()
    const { runner, fetchCount } = fakeRunner([() => firstFetch.promise])

    const firstRun = freshMainRef('/repo-serial', runner)
    const secondRun = freshMainRef('/repo-serial', runner)
    await flushMicrotasks()
    expect(fetchCount()).toBe(1)

    firstFetch.resolve()
    await expect(Promise.all([firstRun, secondRun])).resolves.toEqual(['origin/main', 'origin/main'])
    expect(fetchCount()).toBe(2)
  })

  it('runs fetches of different machines side by side', async () => {
    const localFetch = deferred()
    const local = fakeRunner([() => localFetch.promise])
    const remote = fakeRunner([], 'build@host')

    const localRun = freshMainRef('/repo-parallel', local.runner)
    await expect(freshMainRef('/repo-parallel', remote.runner)).resolves.toBe('origin/main')

    localFetch.resolve()
    await localRun
  })

  it('retries a fetch that lost a ref-lock race', async () => {
    const { runner, fetchCount } = fakeRunner([
      async () => {
        throw gitFailure(LOCK_RACE_STDERR)
      }
    ])
    await expect(freshMainRef('/repo-retry', runner)).resolves.toBe('origin/main')
    expect(fetchCount()).toBe(2)
  })

  it('retries a prune that found packed-refs locked', async () => {
    const { runner, fetchCount } = fakeRunner([
      async () => {
        throw gitFailure("error: Unable to create '/repo/.git/packed-refs.lock': File exists.")
      }
    ])
    await expect(freshMainRef('/repo-packed-refs', runner)).resolves.toBe('origin/main')
    expect(fetchCount()).toBe(2)
  })

  it('gives up after three ref-lock failures', async () => {
    const lockRace = async () => {
      throw gitFailure(LOCK_RACE_STDERR)
    }
    const { runner, fetchCount } = fakeRunner([lockRace, lockRace, lockRace, lockRace])
    await expect(freshMainRef('/repo-exhausted', runner)).rejects.toThrow(`Could not fetch origin — ${LOCK_RACE_STDERR}`)
    expect(fetchCount()).toBe(3)
  })

  it('fails at once on any other fetch error', async () => {
    const { runner, fetchCount } = fakeRunner([
      async () => {
        throw gitFailure('fatal: could not read from remote repository')
      }
    ])
    await expect(freshMainRef('/repo-offline', runner)).rejects.toThrow(
      'Could not fetch origin — fatal: could not read from remote repository'
    )
    expect(fetchCount()).toBe(1)
  })
})
