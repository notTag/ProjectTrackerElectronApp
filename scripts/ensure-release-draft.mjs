import { readFileSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import { GITHUB_TOKEN_NAMES } from './check-release-env.mjs'

export const releaseDraftAction = (releases, version) => {
  const tagNames = [`v${version}`, version]
  const releasesForVersion = releases.filter((release) => tagNames.includes(release.tag_name))
  if (releasesForVersion.some((release) => release.draft)) return 'reuse-draft'
  if (releasesForVersion.length > 0) return 'already-published'
  return 'create-draft'
}

const requestGitHub = async (url, token, options = {}) => {
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` }
  const response = await fetch(url, { ...options, headers })
  if (response.ok) return response.json()

  const responseBody = await response.text()
  throw new Error(`GitHub ${options.method ?? 'GET'} ${url} failed with ${response.status}: ${responseBody}`)
}

const ensureReleaseDraft = async ({ version, owner, repo, token }) => {
  const releasesUrl = `https://api.github.com/repos/${owner}/${repo}/releases`
  const tag = `v${version}`
  const releases = await requestGitHub(releasesUrl, token)
  const action = releaseDraftAction(releases, version)

  if (action === 'already-published') {
    console.warn(`Release ${tag} is already published, so no draft was created`)
    return
  }
  if (action === 'create-draft') {
    const draft = { tag_name: tag, name: version, draft: true }
    await requestGitHub(releasesUrl, token, { method: 'POST', body: JSON.stringify(draft) })
  }
  console.log(`Draft release ${tag} is ready for upload`)
}

const entryScriptPath = process.argv[1]
const entryScriptUrl = entryScriptPath ? pathToFileURL(realpathSync(entryScriptPath)).href : null
const isRunDirectly = import.meta.url === entryScriptUrl

if (isRunDirectly) {
  const packageJsonUrl = new URL('../package.json', import.meta.url)
  const packageJsonText = readFileSync(packageJsonUrl, 'utf8')
  const { version, build } = JSON.parse(packageJsonText)
  const [{ owner, repo }] = build.publish
  const tokenName = GITHUB_TOKEN_NAMES.find((name) => process.env[name])
  const token = process.env[tokenName]
  await ensureReleaseDraft({ version, owner, repo, token })
}
