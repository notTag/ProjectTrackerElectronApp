import { GITHUB_OUTAGE_MESSAGE, GITHUB_UNREACHABLE_MESSAGE } from '../src/shared/projectTypes.js'

const REQUEST_TIMEOUT_MS = 10_000
const UPLOAD_TIMEOUT_MS = 300_000

type GithubWriteMethod = 'POST' | 'PATCH' | 'DELETE'

export type GithubRequest = <T>(apiPath: string, body?: unknown, method?: GithubWriteMethod) => Promise<T>
export type GithubAssetUpload = (apiPath: string, fileName: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void>

const githubHeaders = (userAgent: string, token: string | undefined): Record<string, string> => ({
  Accept: 'application/vnd.github+json',
  'User-Agent': userAgent,
  ...(token && { Authorization: `Bearer ${token}` })
})

// Single door to the GitHub REST API so auth, headers and the status-to-message
// mapping stay identical for every caller. fetch and the token lookup are
// injected so the mapping is testable without Electron or the network.
// A body makes it a JSON POST (the GraphQL endpoint); otherwise a GET.
export const createGithubRequest = (
  fetchImpl: typeof fetch,
  resolveToken: () => Promise<string | undefined>,
  userAgent: string
): GithubRequest =>
  async <T>(apiPath: string, body?: unknown, method?: GithubWriteMethod): Promise<T> => {
    const token = await resolveToken()
    const headers = githubHeaders(userAgent, token)
    // The timeout turns a stalled connection (captive portal) into a rejection.
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const writeMethod = method ?? (body === undefined ? undefined : 'POST')
    const init: RequestInit = {
      headers,
      signal,
      ...(writeMethod && { method: writeMethod }),
      ...(body !== undefined && { body: JSON.stringify(body) })
    }

    // fetch rejects only when no HTTP response arrived (DNS, no route, refused,
    // timeout): that is "offline" to the user. The real cause goes to the log.
    let response: Response
    try {
      response = await fetchImpl(`https://api.github.com${apiPath}`, init)
    } catch (error) {
      console.warn('GitHub request failed before a response:', error)
      throw new Error(GITHUB_UNREACHABLE_MESSAGE, { cause: error })
    }

    if (response.status === 401 && !token) {
      throw new Error('GitHub needs a sign-in for this. Run gh auth login or set GITHUB_TOKEN.')
    }
    if (response.status === 404) {
      throw new Error(
        token
          ? 'Repository not found on GitHub.'
          : 'Repository not found. If it is private, sign in with the GitHub CLI (gh auth login) or set GITHUB_TOKEN.'
      )
    }
    if (response.status === 401) throw new Error('GitHub rejected the token. Re-run gh auth login or update GITHUB_TOKEN.')
    const isChange = method !== undefined
    if (response.status === 403 && isChange) {
      throw new Error('GitHub refused the change (HTTP 403). The token may lack the repo scope.')
    }
    // ponytail: every 403 reads as a rate limit; a token missing a scope also
    // gets 403. Check x-ratelimit-remaining: 0 to tell them apart if it confuses anyone.
    if (response.status === 403) throw new Error('GitHub rate limit reached. Try again in a while.')
    if (response.status >= 500) {
      throw new Error(`${GITHUB_OUTAGE_MESSAGE} (HTTP ${response.status}). Try again in a while.`)
    }
    if (!response.ok) throw new Error(`GitHub request failed (HTTP ${response.status}).`)
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
  }

export const createGithubAssetUpload = (
  fetchImpl: typeof fetch,
  resolveToken: () => Promise<string | undefined>,
  userAgent: string
): GithubAssetUpload =>
  async (apiPath, fileName, bytes) => {
    const token = await resolveToken()
    const headers = { ...githubHeaders(userAgent, token), 'Content-Type': 'application/octet-stream' }
    const uploadUrl = `https://uploads.github.com${apiPath}?name=${encodeURIComponent(fileName)}`
    const signal = AbortSignal.timeout(UPLOAD_TIMEOUT_MS)
    const response = await fetchImpl(uploadUrl, { method: 'POST', headers, signal, body: bytes })
    if (!response.ok) throw new Error(`Uploading ${fileName} failed (HTTP ${response.status}).`)
  }
