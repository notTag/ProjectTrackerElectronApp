import { randomUUID } from 'node:crypto'

import type { StateRepository } from './storage/stateRepository.js'
import type { GithubAssetUpload, GithubRequest } from './githubRequest.js'
import { findTicketPullRequest } from './ticketPullRequest.js'
import { toPullRequestStatus, type GithubPullRequest } from '../src/shared/github.js'
import {
  RELEASE_LANE_ID,
  RELEASE_STEP_IDS,
  RELEASED_LANE_ID,
  releaseStepName,
  shippingTickets,
  type ReleaseCheck,
  type ReleasePosition,
  type ReleaseProblem,
  type ReleaseRun,
  type ReleaseStatus,
  type ReleaseStepId,
  type ReleaseTicket
} from '../src/shared/release.js'
import type { Ticket } from '../src/shared/tickets.js'

export const RELEASE_COMMANDS = {
  checkCredentials: 'node scripts/check-release-env.mjs --notarize-only',
  releaseMinor: 'mise run release:minor',
  publishDraft: 'bun run release'
} as const

export type ReleaseCommand = (typeof RELEASE_COMMANDS)[keyof typeof RELEASE_COMMANDS]

const MAIN_BRANCH = 'main'
const FEATURE_MAP_FILE = 'feature-map.md'
const UPDATE_MANIFEST = 'latest-mac.yml'
const BLOCKMAP_SUFFIX = '.blockmap'
const KEPT_OUTPUT_LINES = 200
const GITHUB_NAME = /^[\w.-]+$/
const PLAIN_VERSION = /^(\d+)\.(\d+)\.\d+$/

export class ReleaseError extends Error {
  constructor(readonly problem: ReleaseProblem) {
    super(problem.title)
  }
}

export interface ReleaseTarget {
  owner: string
  repo: string
}

export interface GithubReleaseAsset {
  id: number
  name: string
  state: string
}

export interface GithubRelease {
  id: number
  tag_name: string
  draft: boolean
  html_url: string
  assets: GithubReleaseAsset[]
}

export interface ReleaseDependencies {
  git: (projectPath: string, args: string[]) => Promise<string>
  runCommand: (
    projectPath: string,
    command: ReleaseCommand,
    githubToken: string | undefined,
    onLine: (line: string) => void
  ) => Promise<void>
  readPackageJson: (projectPath: string) => string | undefined
  readBuildFile: (projectPath: string, fileName: string) => Uint8Array<ArrayBuffer> | undefined
  requestGithub: GithubRequest
  uploadAsset: GithubAssetUpload
  resolveToken: () => Promise<string | undefined>
  repository: Pick<StateRepository, 'getState' | 'moveReleasedTickets'>
  onProgress: (run: ReleaseRun) => void
  onTicketsMoved: () => void
  now: () => number
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export const releaseTargetOf = (packageJsonText: string | undefined): ReleaseTarget | undefined => {
  if (!packageJsonText) return undefined
  try {
    const { scripts, build } = JSON.parse(packageJsonText)
    if (typeof scripts?.release !== 'string') return undefined
    const publishEntries = [build?.publish].flat()
    const githubEntry = publishEntries.find((entry) => entry?.provider === 'github')
    const names = [githubEntry?.owner, githubEntry?.repo]
    const namesAreValid = names.every((name) => typeof name === 'string' && GITHUB_NAME.test(name))
    return namesAreValid ? { owner: githubEntry.owner, repo: githubEntry.repo } : undefined
  } catch {
    return undefined
  }
}

export const nextMinorVersion = (version: string): string => {
  const parts = PLAIN_VERSION.exec(version)
  if (!parts) {
    throw new ReleaseError({ title: `package.json has version "${version}", which is not MAJOR.MINOR.PATCH.` })
  }
  return `${parts[1]}.${Number(parts[2]) + 1}.0`
}

export const hasOpenQuestions = (description: string): boolean => {
  const lines = description.split(/\r?\n/)
  const headingIndex = lines.findIndex((line) => /^##\s+open questions\s*:?\s*$/i.test(line))
  if (headingIndex === -1) return false
  const linesBelow = lines.slice(headingIndex + 1)
  const nextHeadingIndex = linesBelow.findIndex((line) => /^#{1,2}\s/.test(line))
  const sectionLines = nextHeadingIndex === -1 ? linesBelow : linesBelow.slice(0, nextHeadingIndex)
  const firstLine = sectionLines.map((line) => line.trim()).find(Boolean)
  if (!firstLine) return false
  const saysNone = /^([-*]\s*)?none\s*([.,;:(—–-]|$)/i.test(firstLine)
  return !saysNone
}

export const releasePositionOf = (facts: {
  isTagged: boolean
  isPublished: boolean
  hasCommitsAfterTag: boolean
  isUntaggedBump: boolean
}): ReleasePosition => {
  if (!facts.isTagged) return facts.isUntaggedBump ? 'needs-person' : 'new-batch'
  if (facts.isPublished) return facts.hasCommitsAfterTag ? 'new-batch' : 'stamp-only'
  return facts.hasCommitsAfterTag ? 'needs-person' : 'resume'
}

export const ticketsMissingFromFeatureMap = (tickets: ReleaseTicket[], commitSubjects: string[]): ReleaseTicket[] =>
  tickets.filter((ticket) => {
    const namesTicket = new RegExp(`#${ticket.number}(?!\\d)`)
    return !commitSubjects.some((subject) => namesTicket.test(subject))
  })

const uploadedAssetNames = (release: GithubRelease) =>
  release.assets.filter((asset) => asset.state === 'uploaded').map((asset) => asset.name)

const draftsOf = (releases: GithubRelease[], tag: string) =>
  releases.filter((release) => release.draft && release.tag_name === tag)

const missingInstallers = (release: GithubRelease) => {
  const names = uploadedAssetNames(release)
  return ['.zip', '.dmg', UPDATE_MANIFEST].filter((ending) => !names.some((name) => name.endsWith(ending)))
}

export const mainDraftOf = (releases: GithubRelease[], tag: string): GithubRelease => {
  const candidates = draftsOf(releases, tag).filter((draft) => uploadedAssetNames(draft).includes(UPDATE_MANIFEST))
  if (candidates.length === 0) throw new ReleaseError({ title: `No draft for ${tag} holds ${UPDATE_MANIFEST}.` })
  if (candidates.length > 1) {
    throw new ReleaseError({
      title: `${candidates.length} drafts for ${tag} hold ${UPDATE_MANIFEST}.`,
      fix: 'Delete the wrong one on GitHub, then run again.'
    })
  }
  const [mainDraft] = candidates
  const missing = missingInstallers(mainDraft)
  if (missing.length > 0) {
    throw new ReleaseError({ title: `The draft for ${tag} is incomplete.`, detail: `Missing: ${missing.join(', ')}` })
  }
  return mainDraft
}

export const strayBlockmapDrafts = (releases: GithubRelease[], tag: string, mainDraft: GithubRelease) =>
  draftsOf(releases, tag).filter((draft) => {
    const [onlyAsset] = draft.assets
    const holdsOnlyBlockmap = draft.assets.length === 1 && onlyAsset.name.endsWith(BLOCKMAP_SUFFIX)
    return draft.id !== mainDraft.id && holdsOnlyBlockmap
  })

const hasCompleteDraft = (releases: GithubRelease[], tag: string) => {
  try {
    return Boolean(mainDraftOf(releases, tag))
  } catch {
    return false
  }
}

const notReadyReason = (pullRequest: GithubPullRequest | null): string | undefined => {
  if (!pullRequest) return 'No pull request found'
  const { state } = toPullRequestStatus(pullRequest)
  if (state === 'merged') return undefined
  return state === 'closed' ? 'PR closed without merging' : 'PR not merged yet'
}

const releaseTicketOf = (ticket: Ticket, pullRequest: GithubPullRequest | null, reason?: string): ReleaseTicket => {
  const status = pullRequest && toPullRequestStatus(pullRequest)
  return {
    id: ticket.id,
    number: ticket.number,
    title: ticket.title,
    pullRequest: status ? { url: status.url, number: status.number, state: status.state } : undefined,
    mergeCommit: pullRequest?.merge_commit_sha ?? undefined,
    ready: !reason,
    reason,
    hasOpenQuestions: hasOpenQuestions(ticket.description)
  }
}

interface TicketWithPullRequest {
  ticket: Ticket
  pullRequest: GithubPullRequest | null
  reason?: string
}

interface RepoFacts {
  position: ReleasePosition
  isPublished: boolean
  currentVersion: string
  tag: string
  releases: GithubRelease[]
  commitsAfterTag: number
}

const TREE_IS_DIRTY = 'The main checkout has uncommitted changes. Commit or discard them:'
const NO_TOKEN: ReleaseProblem = {
  title: 'No GitHub token found.',
  fix: 'Run gh auth login, or set GITHUB_TOKEN.'
}

type UnidentifiedCheck = Omit<ReleaseCheck, 'id'>

export const createReleaseService = (dependencies: ReleaseDependencies) => {
  const { git, requestGithub, repository } = dependencies
  const confirmedChecks = new Map<string, ReleaseCheck>()
  let latestRun: ReleaseRun | null = null

  const targetOf = (projectPath: string): ReleaseTarget => {
    const target = releaseTargetOf(dependencies.readPackageJson(projectPath))
    if (!target) throw new ReleaseError({ title: 'This project has no release script with a GitHub publish target.' })
    return target
  }

  const repoApiPath = (projectPath: string) => {
    const { owner, repo } = targetOf(projectPath)
    return `/repos/${owner}/${repo}`
  }

  const gitOrUndefined = (projectPath: string, args: string[]) => git(projectPath, args).catch(() => undefined)

  const isAncestor = async (projectPath: string, commit: string, descendant: string) => {
    const result = await gitOrUndefined(projectPath, ['merge-base', '--is-ancestor', commit, descendant])
    return result !== undefined
  }

  const remoteRef = async (projectPath: string, ref: string) => {
    const listing = await git(projectPath, ['ls-remote', 'origin', ref])
    return listing.split(/\s/)[0] || undefined
  }

  const versionOnMain = async (projectPath: string): Promise<string> => {
    const packageJsonText = await git(projectPath, ['show', `${MAIN_BRANCH}:package.json`])
    return String(JSON.parse(packageJsonText).version)
  }

  const listReleases = (projectPath: string) =>
    requestGithub<GithubRelease[]>(`${repoApiPath(projectPath)}/releases?per_page=100`)

  const readRepoFacts = async (projectPath: string): Promise<RepoFacts> => {
    const currentVersion = await versionOnMain(projectPath)
    const tag = `v${currentVersion}`
    const mainRef = `refs/heads/${MAIN_BRANCH}`
    const [releases, tagCommit, mainCommit, mainSubject, remoteMain] = await Promise.all([
      listReleases(projectPath),
      gitOrUndefined(projectPath, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`]),
      git(projectPath, ['rev-parse', mainRef]),
      git(projectPath, ['log', '-1', '--format=%s', mainRef]),
      remoteRef(projectPath, mainRef)
    ])
    const remoteIsKnown = !remoteMain || (await isAncestor(projectPath, remoteMain, mainRef))
    const hasCommitsAfterTag = tagCommit !== mainCommit || !remoteIsKnown
    const commitCount = tagCommit
      ? await git(projectPath, ['rev-list', '--count', `refs/tags/${tag}..${mainRef}`])
      : '0'
    const isPublished = releases.some((release) => !release.draft && release.tag_name === tag)
    const position = releasePositionOf({
      isTagged: Boolean(tagCommit),
      isPublished,
      hasCommitsAfterTag,
      isUntaggedBump: mainSubject === currentVersion
    })
    return { position, isPublished, currentVersion, tag, releases, commitsAfterTag: Number(commitCount) }
  }

  const boardOf = (projectPath: string) => repository.getState().boards?.[projectPath] ?? { lanes: [], tickets: [] }

  const laneTicketsOf = (projectPath: string) =>
    boardOf(projectPath)
      .tickets.filter((ticket) => ticket.laneId === RELEASE_LANE_ID)
      .sort((first, second) => second.number - first.number)

  const mergedElsewhereReason = async (projectPath: string, { base, merge_commit_sha: mergeCommit }: GithubPullRequest) => {
    if (!base || base.ref === MAIN_BRANCH) return undefined
    const hasReachedMain = Boolean(mergeCommit) && (await isAncestor(projectPath, mergeCommit!, MAIN_BRANCH))
    return hasReachedMain ? undefined : `PR merged into ${base.ref}, not ${MAIN_BRANCH}`
  }

  const withPullRequest = async (projectPath: string, githubUrl: string, ticket: Ticket): Promise<TicketWithPullRequest> => {
    try {
      const { branchName, pullRequestUrl } = ticket
      const pullRequest = await findTicketPullRequest(requestGithub, { githubUrl, branchName, pullRequestUrl })
      const reason = notReadyReason(pullRequest) ?? (await mergedElsewhereReason(projectPath, pullRequest!))
      return { ticket, pullRequest, reason }
    } catch (error) {
      return { ticket, pullRequest: null, reason: `Could not read its pull request: ${messageOf(error)}` }
    }
  }

  const ticketsWithPullRequests = (projectPath: string) => {
    const { owner, repo } = targetOf(projectPath)
    const githubUrl = `https://github.com/${owner}/${repo}`
    return Promise.all(laneTicketsOf(projectPath).map((ticket) => withPullRequest(projectPath, githubUrl, ticket)))
  }

  const keepOnlyTagged = (projectPath: string, tag: string, entries: TicketWithPullRequest[]) =>
    Promise.all(
      entries.map(async (entry): Promise<TicketWithPullRequest> => {
        if (entry.reason) return entry
        const mergeCommit = entry.pullRequest?.merge_commit_sha
        const isInTag = Boolean(mergeCommit) && (await isAncestor(projectPath, mergeCommit!, `refs/tags/${tag}`))
        return isInTag ? entry : { ...entry, reason: `Merged after ${tag} was tagged` }
      })
    )

  const dirtyFiles = async (projectPath: string) => {
    const status = await git(projectPath, ['status', '--porcelain'])
    return status.split('\n').filter(Boolean).map((line) => line.trim().replace(/^\S+\s+/, ''))
  }

  const dirtyTreeProblem = async (projectPath: string): Promise<ReleaseProblem | undefined> => {
    const files = await dirtyFiles(projectPath)
    return files.length > 0 ? { title: TREE_IS_DIRTY, detail: files.join(', ') } : undefined
  }

  const credentialsProblem = async (projectPath: string): Promise<ReleaseProblem | undefined> => {
    const lines: string[] = []
    try {
      await dependencies.runCommand(projectPath, RELEASE_COMMANDS.checkCredentials, undefined, (line) => lines.push(line))
      return undefined
    } catch (error) {
      const headerIndex = lines.findIndex((line) => line.includes('aborted before building'))
      const reported = lines.slice(headerIndex + 1).join('\n').trim()
      return {
        title: 'The Apple release credentials did not pass.',
        detail: reported || messageOf(error),
        fix: 'Export them in your shell profile.'
      }
    }
  }

  const releasedLaneNameOf = (projectPath: string) =>
    boardOf(projectPath).lanes.find((lane) => lane.id === RELEASED_LANE_ID)?.name

  const missingLaneProblem = (projectPath: string): ReleaseProblem | undefined =>
    releasedLaneNameOf(projectPath)
      ? undefined
      : { title: `This board has no "${RELEASED_LANE_ID}" lane to move tickets to.`, fix: 'Add or switch to a workflow that has it.' }

  const movedOnProblem = ({ tag, commitsAfterTag }: RepoFacts): ReleaseProblem => {
    const newerCommits = commitsAfterTag > 0 ? `${commitsAfterTag} newer commit${commitsAfterTag === 1 ? '' : 's'}` : 'newer commits'
    return {
      title: `main has moved on since ${tag} was tagged`,
      fix: `The tag was never published, and main has ${newerCommits}. Publish or delete the ${tag} tag by hand, then check again.`
    }
  }

  const untaggedBumpProblem = ({ tag }: RepoFacts): ReleaseProblem => ({
    title: `main was bumped to ${tag} but has no tag`,
    fix: `Tag that commit ${tag} or remove it by hand, then check again.`
  })

  const needsPersonProblem = async (projectPath: string, facts: RepoFacts) => {
    const localTag = await gitOrUndefined(projectPath, ['rev-parse', '--verify', '--quiet', `refs/tags/${facts.tag}`])
    return localTag ? movedOnProblem(facts) : untaggedBumpProblem(facts)
  }

  const presentProblems = (problems: (ReleaseProblem | undefined)[]) =>
    problems.filter((problem): problem is ReleaseProblem => problem !== undefined)

  const checkWithoutToken = async (projectPath: string, releasedLaneName: string): Promise<UnidentifiedCheck> => ({
    position: 'new-batch',
    version: nextMinorVersion(await versionOnMain(projectPath)),
    tickets: laneTicketsOf(projectPath).map((ticket) => releaseTicketOf(ticket, null, 'Needs a GitHub token to check')),
    releasedLaneName,
    stepsAlreadyDone: [],
    blockers: presentProblems([await dirtyTreeProblem(projectPath), NO_TOKEN, missingLaneProblem(projectPath)])
  })

  const checkNewBatch = async (
    projectPath: string,
    facts: RepoFacts,
    entries: TicketWithPullRequest[]
  ): Promise<UnidentifiedCheck> => {
    const tickets = entries.map(({ ticket, pullRequest, reason }) => releaseTicketOf(ticket, pullRequest, reason))
    const hasReadyTicket = tickets.some((ticket) => ticket.ready)
    const hasNothingNew = facts.position === 'stamp-only'
    const [dirtyTree, credentials] = await Promise.all([
      dirtyTreeProblem(projectPath),
      credentialsProblem(projectPath)
    ])
    const noneReady = hasReadyTicket ? undefined : { title: 'No ticket is ready. Merge a pull request first.' }
    const nothingNew = hasReadyTicket && hasNothingNew ? { title: `main has nothing new since ${facts.tag}.` } : undefined
    return {
      position: 'new-batch',
      version: nextMinorVersion(facts.currentVersion),
      tickets,
      releasedLaneName: releasedLaneNameOf(projectPath) ?? RELEASED_LANE_ID,
      stepsAlreadyDone: [],
      blockers: presentProblems([dirtyTree, credentials, missingLaneProblem(projectPath), noneReady, nothingNew])
    }
  }

  const checkUnfinishedRelease = async (
    projectPath: string,
    facts: RepoFacts,
    entries: TicketWithPullRequest[]
  ): Promise<UnidentifiedCheck> => {
    const { isPublished } = facts
    const isBuilt = isPublished || hasCompleteDraft(facts.releases, facts.tag)
    const doneThroughStep: ReleaseStepId = isPublished ? 'publish' : isBuilt ? 'build' : 'feature-map'
    const doneStepCount = RELEASE_STEP_IDS.indexOf(doneThroughStep) + 1
    const tickets = entries.map(({ ticket, pullRequest, reason }) => releaseTicketOf(ticket, pullRequest, reason))
    const [dirtyTree, credentials] = await Promise.all([
      isPublished ? undefined : dirtyTreeProblem(projectPath),
      isBuilt ? undefined : credentialsProblem(projectPath)
    ])
    return {
      position: isPublished ? 'stamp-only' : 'resume',
      version: facts.currentVersion,
      tickets,
      releasedLaneName: releasedLaneNameOf(projectPath) ?? RELEASED_LANE_ID,
      stepsAlreadyDone: RELEASE_STEP_IDS.slice(0, doneStepCount),
      blockers: presentProblems([dirtyTree, credentials, missingLaneProblem(projectPath)])
    }
  }

  const inspect = async (projectPath: string): Promise<UnidentifiedCheck> => {
    const token = await dependencies.resolveToken()
    if (!token) return checkWithoutToken(projectPath, releasedLaneNameOf(projectPath) ?? RELEASED_LANE_ID)

    const [facts, entries] = await Promise.all([readRepoFacts(projectPath), ticketsWithPullRequests(projectPath)])
    if (facts.position === 'needs-person') {
      return {
        position: 'needs-person',
        version: facts.currentVersion,
        tickets: [],
        releasedLaneName: releasedLaneNameOf(projectPath) ?? RELEASED_LANE_ID,
        stepsAlreadyDone: [],
        blockers: [await needsPersonProblem(projectPath, facts)]
      }
    }

    const taggedEntries = await keepOnlyTagged(projectPath, facts.tag, entries)
    const hasTaggedTicket = taggedEntries.some((entry) => !entry.reason)
    const isUnfinishedRelease = facts.position === 'resume' || (facts.isPublished && hasTaggedTicket)
    if (isUnfinishedRelease) return checkUnfinishedRelease(projectPath, facts, taggedEntries)
    return checkNewBatch(projectPath, facts, entries)
  }

  const isRunning = () => latestRun?.status === 'running'

  const refuseWhileRunning = () => {
    if (isRunning()) throw new Error('A release is already running.')
  }

  const check = async (projectPath: string): Promise<ReleaseCheck> => {
    refuseWhileRunning()
    confirmedChecks.delete(projectPath)
    const result = { ...(await inspect(projectPath)), id: randomUUID() }
    confirmedChecks.set(projectPath, result)
    return result
  }

  const report = (run: ReleaseRun) => dependencies.onProgress(run)

  const appendOutput = (run: ReleaseRun, line: string) => {
    run.output = [...run.output, line].slice(-KEPT_OUTPUT_LINES)
    report(run)
  }

  const runStep = async (run: ReleaseRun, stepId: ReleaseStepId, work: () => Promise<void>) => {
    const step = run.steps.find((candidate) => candidate.id === stepId)!
    step.state = 'current'
    step.startedAt = dependencies.now()
    step.endedAt = undefined
    report(run)
    await work()
    step.state = 'done'
    step.endedAt = dependencies.now()
    report(run)
  }

  const requireToken = async () => {
    const token = await dependencies.resolveToken()
    if (!token) throw new ReleaseError(NO_TOKEN)
    return token
  }

  const throwIfProblem = (problem: ReleaseProblem | undefined) => {
    if (problem) throw new ReleaseError(problem)
  }

  const runReleaseCommand = async (run: ReleaseRun, command: ReleaseCommand) => {
    const token = await requireToken()
    appendOutput(run, `$ ${command}`)
    const hideToken = (line: string) => line.split(token).join('***')
    try {
      await dependencies.runCommand(run.projectPath, command, token, (line) => appendOutput(run, hideToken(line)))
    } catch (error) {
      throw new ReleaseError({ title: `${command} failed`, detail: hideToken(messageOf(error)) })
    }
  }

  const requireMergedIntoMain = async (run: ReleaseRun) => {
    const shipping = shippingTickets(run)
    const isOnMain = await Promise.all(
      shipping.map(({ mergeCommit }) => mergeCommit !== undefined && isAncestor(run.projectPath, mergeCommit, MAIN_BRANCH))
    )
    const missing = shipping.filter((_ticket, index) => !isOnMain[index])
    if (missing.length === 0) return
    throw new ReleaseError({
      title: `The merged pull request is not on ${MAIN_BRANCH} for:`,
      detail: missing.map((ticket) => `#${ticket.number}`).join(', '),
      fix: `Merge them into ${MAIN_BRANCH}, or move the tickets out of the lane.`
    })
  }

  const preflight = async (run: ReleaseRun) => {
    const { projectPath } = run
    throwIfProblem(await dirtyTreeProblem(projectPath))
    await git(projectPath, ['switch', MAIN_BRANCH])
    await git(projectPath, ['pull', '--ff-only'])
    await requireToken()
    const willBuild = !run.stepsAlreadyDone.includes('build')
    if (willBuild) throwIfProblem(await credentialsProblem(projectPath))

    const facts = await readRepoFacts(projectPath)
    const isNewBatch = run.position === 'new-batch'
    const versionNow = isNewBatch ? nextMinorVersion(facts.currentVersion) : facts.currentVersion
    const isAsConfirmed = facts.position === run.position && versionNow === run.version
    if (!isAsConfirmed) {
      throw new ReleaseError({ title: 'main changed since this release was checked.', fix: 'Check again before releasing.' })
    }
    await requireMergedIntoMain(run)
  }

  const requireFeatureMapEntries = async (run: ReleaseRun) => {
    const log = await git(run.projectPath, ['log', MAIN_BRANCH, '--no-merges', '--format=%s', '--', FEATURE_MAP_FILE])
    const missing = ticketsMissingFromFeatureMap(shippingTickets(run), log.split('\n'))
    if (missing.length === 0) return
    throw new ReleaseError({
      title: `${FEATURE_MAP_FILE} has no commit on main for:`,
      detail: missing.map((ticket) => `#${ticket.number}`).join(', '),
      fix: 'Commit and push their entries, naming each ticket in the commit subject.'
    })
  }

  const buildAndTag = async (run: ReleaseRun) => {
    if (run.position === 'resume') return runReleaseCommand(run, RELEASE_COMMANDS.publishDraft)
    await runReleaseCommand(run, RELEASE_COMMANDS.releaseMinor)
    const builtVersion = await versionOnMain(run.projectPath)
    if (builtVersion !== run.version) {
      throw new ReleaseError({ title: `The build is v${builtVersion}, not v${run.version}.`, fix: 'Check again before releasing.' })
    }
    run.reached = 'tagged'
  }

  const confirmTagOnOrigin = async (run: ReleaseRun, tag: string) => {
    const { projectPath } = run
    const tagRef = `refs/tags/${tag}`
    const localTag = await git(projectPath, ['rev-parse', tagRef])
    if (!(await remoteRef(projectPath, tagRef))) {
      await git(projectPath, ['push', '--follow-tags', 'origin', MAIN_BRANCH])
    }
    const pushedTag = await remoteRef(projectPath, tagRef)
    if (pushedTag !== localTag) throw new ReleaseError({ title: `${tag} on origin is not the tag built here.` })
    appendOutput(run, `✓ tag ${tag} on origin`)
  }

  const addMissingBlockmap = async (run: ReleaseRun, mainDraft: GithubRelease) => {
    const assetNames = uploadedAssetNames(mainDraft)
    const zipName = assetNames.find((name) => name.endsWith('.zip'))!
    const blockmapName = `${zipName}${BLOCKMAP_SUFFIX}`
    if (assetNames.includes(blockmapName)) return
    const blockmap = dependencies.readBuildFile(run.projectPath, blockmapName)
    if (!blockmap) throw new ReleaseError({ title: `dist/${blockmapName} is missing.`, detail: 'The draft needs it for updates.' })
    const releasesPath = `${repoApiPath(run.projectPath)}/releases`
    const brokenUpload = mainDraft.assets.find((asset) => asset.name === blockmapName)
    if (brokenUpload) await requestGithub(`${releasesPath}/assets/${brokenUpload.id}`, undefined, 'DELETE')
    appendOutput(run, `uploading ${blockmapName}`)
    const assetsPath = `${releasesPath}/${mainDraft.id}/assets`
    await dependencies.uploadAsset(assetsPath, blockmapName, blockmap)
  }

  const publish = async (run: ReleaseRun) => {
    const tag = `v${run.version}`
    const releasesPath = `${repoApiPath(run.projectPath)}/releases`
    await confirmTagOnOrigin(run, tag)
    const releases = await listReleases(run.projectPath)
    const mainDraft = mainDraftOf(releases, tag)
    appendOutput(run, `✓ draft with ${UPDATE_MANIFEST} found`)
    await addMissingBlockmap(run, mainDraft)
    for (const strayDraft of strayBlockmapDrafts(releases, tag, mainDraft)) {
      await requestGithub(`${releasesPath}/${strayDraft.id}`, undefined, 'DELETE')
      appendOutput(run, `✓ removed the extra blockmap draft ${strayDraft.id}`)
    }
    const publication = { draft: false, make_latest: 'true' }
    const published = await requestGithub<GithubRelease>(`${releasesPath}/${mainDraft.id}`, publication, 'PATCH')
    if (published.draft) throw new ReleaseError({ title: `GitHub kept ${tag} as a draft.` })
    run.releaseUrl = published.html_url
    run.reached = 'published'
    appendOutput(run, `✓ ${tag} published`)
  }

  const moveTickets = async (run: ReleaseRun) => {
    const ticketIds = shippingTickets(run).map((ticket) => ticket.id)
    repository.moveReleasedTickets(run.projectPath, ticketIds, run.version)
    run.reached = 'moved'
    dependencies.onTicketsMoved()
  }

  const confirmResult = async (run: ReleaseRun) => {
    const releasePath = `${repoApiPath(run.projectPath)}/releases/tags/v${run.version}`
    const release = await requestGithub<GithubRelease>(releasePath)
    run.releaseUrl = release.html_url
    const ticketById = new Map(boardOf(run.projectPath).tickets.map((ticket) => [ticket.id, ticket]))
    const unmoved = shippingTickets(run).filter(({ id }) => {
      const ticket = ticketById.get(id)
      return ticket?.laneId !== RELEASED_LANE_ID || ticket.version !== run.version
    })
    if (unmoved.length === 0) return
    throw new ReleaseError({
      title: `These tickets are not in ${run.releasedLaneName} with version ${run.version}:`,
      detail: unmoved.map((ticket) => `#${ticket.number}`).join(', ')
    })
  }

  const runRemainingSteps = async (run: ReleaseRun) => {
    const isPublished = run.position === 'stamp-only'
    if (!isPublished) await runStep(run, 'preflight', () => preflight(run))
    const work: Record<ReleaseStepId, () => Promise<void>> = {
      preflight: async () => undefined,
      'feature-map': () => requireFeatureMapEntries(run),
      build: () => buildAndTag(run),
      publish: () => publish(run),
      'move-tickets': () => moveTickets(run),
      confirm: () => confirmResult(run)
    }
    const stepsLeft = RELEASE_STEP_IDS.filter((stepId) => stepId !== 'preflight' && !run.stepsAlreadyDone.includes(stepId))
    for (const stepId of stepsLeft) await runStep(run, stepId, work[stepId])
  }

  const recordFailure = async (run: ReleaseRun, error: unknown) => {
    const failedStep = run.steps.find((step) => step.state === 'current')
    if (failedStep) {
      failedStep.state = 'failed'
      failedStep.endedAt = dependencies.now()
    }
    const stepName = failedStep ? releaseStepName(failedStep.id, run) : 'The release'
    run.failure =
      error instanceof ReleaseError ? error.problem : { title: `${stepName} failed`, detail: messageOf(error) }
    if (run.reached === 'nothing') {
      const tagRef = `refs/tags/v${run.version}`
      const tag = await gitOrUndefined(run.projectPath, ['rev-parse', '--verify', '--quiet', tagRef])
      if (tag) run.reached = 'tagged'
    }
    run.status = 'failed'
    report(run)
  }

  const execute = async (run: ReleaseRun) => {
    try {
      await runRemainingSteps(run)
      run.status = 'released'
      report(run)
    } catch (error) {
      await recordFailure(run, error)
    }
  }

  const reachedAtStart = { 'new-batch': 'nothing', resume: 'tagged', 'stamp-only': 'published', 'needs-person': 'nothing' } as const

  const start = (projectPath: string, checkId: string): Promise<void> => {
    refuseWhileRunning()
    const confirmed = confirmedChecks.get(projectPath)
    if (!confirmed) throw new Error('Check the release before starting it.')
    if (confirmed.id !== checkId) throw new Error('This release was checked again in another window. Check again before starting it.')
    if (confirmed.blockers.length > 0) throw new Error(confirmed.blockers[0].title)
    confirmedChecks.delete(projectPath)
    const { id: _checkId, blockers: _none, ...plan } = confirmed
    const run: ReleaseRun = {
      ...plan,
      projectPath,
      status: 'running',
      steps: RELEASE_STEP_IDS.map((id) => ({ id, state: plan.stepsAlreadyDone.includes(id) ? 'done' : 'todo' })),
      reached: reachedAtStart[plan.position],
      output: []
    }
    latestRun = run
    return execute(run)
  }

  const status = (projectPath: string): ReleaseStatus => ({
    available: releaseTargetOf(dependencies.readPackageJson(projectPath)) !== undefined,
    run: latestRun?.projectPath === projectPath ? latestRun : null
  })

  return { status, check, start }
}
