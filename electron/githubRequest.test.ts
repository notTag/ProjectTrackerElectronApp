import { describe, expect, it, vi } from 'vitest'

import { GITHUB_UNREACHABLE_MESSAGE } from '../src/shared/projectTypes.js'
import { createGithubAssetUpload, createGithubRequest } from './githubRequest.js'

const respondWith = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }))

const requestWith = (fetchImpl: typeof fetch, token?: string) =>
  createGithubRequest(fetchImpl, async () => token, 'Project Tracker')

describe('requestGithub error mapping', () => {
  it.each([
    [401, undefined, 'GitHub needs a sign-in for this. Run gh auth login or set GITHUB_TOKEN.'],
    [401, 'tok', 'GitHub rejected the token. Re-run gh auth login or update GITHUB_TOKEN.'],
    [
      404,
      undefined,
      'Repository not found. If it is private, sign in with the GitHub CLI (gh auth login) or set GITHUB_TOKEN.'
    ],
    [404, 'tok', 'Repository not found on GitHub.'],
    [403, 'tok', 'GitHub rate limit reached. Try again in a while.'],
    [500, 'tok', 'GitHub is having trouble right now (HTTP 500). Try again in a while.'],
    [503, 'tok', 'GitHub is having trouble right now (HTTP 503). Try again in a while.'],
    [422, 'tok', 'GitHub request failed (HTTP 422).']
  ])('HTTP %i with token=%s → user-facing message', async (status, token, message) => {
    const request = requestWith(respondWith(status), token)
    await expect(request('/repos/o/r')).rejects.toThrow(message)
  })

  it('offline: a rejected fetch becomes a readable message, original error kept as cause', async () => {
    const networkError = new TypeError('fetch failed')
    const request = requestWith(vi.fn<typeof fetch>(async () => Promise.reject(networkError)))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failure = await request('/repos/o/r').catch((error: Error) => error)
    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe(GITHUB_UNREACHABLE_MESSAGE)
    expect((failure as Error).cause).toBe(networkError)
  })
})

describe('requestGithub timeout', () => {
  it('a stalled connection is cut after 10s and reads as unreachable', async () => {
    const realTimeout = AbortSignal.timeout.bind(AbortSignal)
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(20))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Never answers; only the abort signal can end it, like a captive portal.
    const stalledFetch = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const failure = await requestWith(stalledFetch)('/repos/o/r').catch((error: Error) => error)
    expect(timeoutSpy).toHaveBeenCalledWith(10_000)
    expect((failure as Error).message).toBe(GITHUB_UNREACHABLE_MESSAGE)
    expect(((failure as Error).cause as Error).name).toBe('TimeoutError')
    timeoutSpy.mockRestore()
  })
})

describe('requestGithub success', () => {
  it('GETs without a body or Authorization when there is no token', async () => {
    const fetchImpl = respondWith(200, [{ id: 1 }])
    const data = await requestWith(fetchImpl)<unknown[]>('/repos/o/r/pulls')
    expect(data).toEqual([{ id: 1 }])
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.github.com/repos/o/r/pulls')
    expect(init?.method).toBeUndefined()
    expect(init?.body).toBeUndefined()
    expect(init?.headers).not.toHaveProperty('Authorization')
  })

  it('POSTs a JSON body with a bearer token when one exists', async () => {
    const fetchImpl = respondWith(200, { data: {} })
    await requestWith(fetchImpl, 'tok')('/graphql', { query: '{ viewer { login } }' })
    const [, init] = fetchImpl.mock.calls[0]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({ query: '{ viewer { login } }' }))
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok', 'User-Agent': 'Project Tracker' })
  })
})

describe('GitHub release writes', () => {
  it('PATCHes a body and DELETEs without one, accepting an empty 204', async () => {
    const patchFetch = respondWith(200, { draft: false })
    await requestWith(patchFetch, 'tok')('/repos/o/r/releases/1', { draft: false }, 'PATCH')
    expect(patchFetch.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: '{"draft":false}' })

    const deleteFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }))
    await expect(requestWith(deleteFetch, 'tok')('/repos/o/r/releases/1', undefined, 'DELETE')).resolves.toBeUndefined()
    expect(deleteFetch.mock.calls[0][1]?.method).toBe('DELETE')
  })

  it('a refused change points at the token scope, not the rate limit', async () => {
    const request = requestWith(respondWith(403), 'tok')
    await expect(request('/repos/o/r/releases/1', {}, 'PATCH')).rejects.toThrow('repo scope')
  })

  it('uploads the bytes to uploads.github.com and names the file when it fails', async () => {
    const fetchImpl = respondWith(201)
    const bytes = new Uint8Array([1, 2])
    await createGithubAssetUpload(fetchImpl, async () => 'tok', 'app')('/repos/o/r/releases/1/assets', 'a b.zip', bytes)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://uploads.github.com/repos/o/r/releases/1/assets?name=a%20b.zip')
    expect(init).toMatchObject({ method: 'POST', body: bytes, headers: { Authorization: 'Bearer tok' } })

    const failingUpload = createGithubAssetUpload(respondWith(502), async () => 'tok', 'app')
    await expect(failingUpload('/repos/o/r/releases/1/assets', 'a.zip', bytes)).rejects.toThrow('Uploading a.zip failed (HTTP 502).')
  })
})
