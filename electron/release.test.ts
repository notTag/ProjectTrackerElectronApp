import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReleaseCheck, ReleaseRun, ReleaseTicket } from '../src/shared/release.js'
import type { Project999State, Ticket } from '../src/shared/projectTypes.js'
import {
  createReleaseService,
  hasOpenQuestions,
  mainDraftOf,
  nextMinorVersion,
  RELEASE_COMMANDS,
  releasePositionOf,
  releaseTargetOf,
  strayBlockmapDrafts,
  ticketsMissingFromFeatureMap,
  type GithubRelease,
  type ReleaseCommand,
  type ReleaseDependencies
} from './release.js'
import { readBuildFile, readPackageJson, runGit } from './releaseHost.js'

const TOKEN = 'secret-token'
const REPO_API = '/repos/acme/app'
const INSTALLERS = ['app-1.1.0-arm64-mac.zip', 'app-1.1.0-arm64.dmg', 'latest-mac.yml']
const BLOCKMAP = 'app-1.1.0-arm64-mac.zip.blockmap'

const uploaded = (...names: string[]) => names.map((name, index) => ({ id: index + 1, name, state: 'uploaded' }))
const releaseWith = (id: number, tag: string, names: string[], draft = true): GithubRelease => ({
  id,
  tag_name: tag,
  draft,
  html_url: `https://github.com/acme/app/releases/${tag}`,
  assets: uploaded(...names)
})

describe('release decisions', () => {
  it.each([
    ['## Open questions\nNone', false],
    ['## Open questions\n- None.', false],
    ['## Open questions\nNone\n\nPRD: docs/prd/x.md', false],
    ['## Open questions\n- None. Defaults chosen in full auto.', false],
    ['## Open questions\nNone of the themes fit. Which one?', true],
    ['## Open questions\n\n## Next\nWhat?', false],
    ['No heading here', false],
    ['## Open questions\nWhich colour?', true],
    ['## Open Questions\n### UI\n- Which colour?\n## Next', true]
  ])('open questions in %j → %s', (description, expected) => {
    expect(hasOpenQuestions(description)).toBe(expected)
  })

  it.each([
    [{ isTagged: true, isPublished: true, hasCommitsAfterTag: true, isUntaggedBump: false }, 'new-batch'],
    [{ isTagged: true, isPublished: true, hasCommitsAfterTag: false, isUntaggedBump: true }, 'stamp-only'],
    [{ isTagged: true, isPublished: false, hasCommitsAfterTag: false, isUntaggedBump: true }, 'resume'],
    [{ isTagged: true, isPublished: false, hasCommitsAfterTag: true, isUntaggedBump: false }, 'needs-person'],
    [{ isTagged: false, isPublished: false, hasCommitsAfterTag: true, isUntaggedBump: false }, 'new-batch'],
    [{ isTagged: false, isPublished: false, hasCommitsAfterTag: true, isUntaggedBump: true }, 'needs-person']
  ])('position of %j → %s', (facts, expected) => {
    expect(releasePositionOf(facts)).toBe(expected)
  })

  it('matches whole ticket numbers in feature map commits', () => {
    const tickets = [{ number: 30 }, { number: 303 }] as ReleaseTicket[]
    const missing = ticketsMissingFromFeatureMap(tickets, ['docs: feature map for #303, #41'])
    expect(missing.map((ticket) => ticket.number)).toEqual([30])
  })

  it('bumps the minor version and refuses anything but MAJOR.MINOR.PATCH', () => {
    expect(nextMinorVersion('0.12.3')).toBe('0.13.0')
    expect(() => nextMinorVersion('1.0.0-beta.1')).toThrow('not MAJOR.MINOR.PATCH')
  })

  it('needs a release script and a GitHub publish target', () => {
    const publish = [{ provider: 'github', owner: 'acme', repo: 'app' }]
    expect(releaseTargetOf(JSON.stringify({ scripts: { release: 'x' }, build: { publish } }))).toEqual({ owner: 'acme', repo: 'app' })
    expect(releaseTargetOf(JSON.stringify({ scripts: {}, build: { publish } }))).toBeUndefined()
    expect(releaseTargetOf(JSON.stringify({ scripts: { release: 'x' } }))).toBeUndefined()
    expect(releaseTargetOf('not json')).toBeUndefined()
    expect(releaseTargetOf(undefined)).toBeUndefined()
  })

  it('picks the draft holding latest-mac.yml and only strays that hold a lone blockmap', () => {
    const main = releaseWith(1, 'v1.1.0', INSTALLERS)
    const stray = releaseWith(2, 'v1.1.0', [BLOCKMAP])
    const otherVersion = releaseWith(3, 'v0.7.0', ['old.zip.blockmap'])
    const otherDraft = releaseWith(4, 'v1.1.0', [BLOCKMAP, 'notes.txt'])
    const releases = [stray, otherVersion, otherDraft, main]
    expect(mainDraftOf(releases, 'v1.1.0')).toBe(main)
    expect(strayBlockmapDrafts(releases, 'v1.1.0', main)).toEqual([stray])
  })

  it('refuses a missing, doubled or half-uploaded draft', () => {
    const main = releaseWith(1, 'v1.1.0', INSTALLERS)
    const halfUploaded = { ...main, assets: main.assets.map((asset) => (asset.name.endsWith('.dmg') ? { ...asset, state: 'starter' } : asset)) }
    expect(() => mainDraftOf([], 'v1.1.0')).toThrow('No draft')
    expect(() => mainDraftOf([main, { ...main, id: 2 }], 'v1.1.0')).toThrow('2 drafts')
    expect(() => mainDraftOf([halfUploaded], 'v1.1.0')).toThrow('incomplete')
  })
})

describe('release service', { timeout: 30_000 }, () => {
  let template: string
  let root: string
  let projectPath: string
  let tickets: Ticket[]
  let lanes: { id: string; name: string }[]
  let releases: GithubRelease[]
  let mergeCommits: Record<number, string>
  let token: string | undefined
  let commandFailures: Partial<Record<ReleaseCommand, string>>
  let commandsRun: ReleaseCommand[]
  let githubWrites: string[]
  let progress: ReleaseRun[]
  let mergedInto: Record<number, string>
  let failingRequest: string | undefined
  let onTicketsMoved: ReturnType<typeof vi.fn<() => void>>

  const gitIn = (directory: string, ...args: string[]) =>
    execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const git = (...args: string[]) => gitIn(projectPath, ...args)

  const configureAuthor = (directory: string) => {
    gitIn(directory, 'config', 'user.email', 'test@example.com')
    gitIn(directory, 'config', 'user.name', 'Test')
    gitIn(directory, 'config', 'commit.gpgsign', 'false')
    gitIn(directory, 'config', 'tag.gpgsign', 'false')
  }

  const commitFile = (fileName: string, content: string, subject: string) => {
    writeFileSync(path.join(projectPath, fileName), content)
    git('add', fileName)
    git('commit', '-m', subject)
    return git('rev-parse', 'HEAD')
  }

  const setVersion = (version: string) => {
    const packageJson = JSON.parse(readFileSync(path.join(projectPath, 'package.json'), 'utf8'))
    commitFile('package.json', JSON.stringify({ ...packageJson, version }), version)
    git('tag', '-a', `v${version}`, '-m', version)
  }

  const addDraft = (version: string, names = INSTALLERS) => releases.push(releaseWith(releases.length + 1, `v${version}`, names))

  const ticket = (number: number, extra: Partial<Ticket> = {}): Ticket => ({
    id: `t${number}`,
    number,
    title: `Ticket ${number}`,
    description: '',
    laneId: 'in-dev',
    createdAt: '2026-01-01',
    pullRequestUrl: `https://github.com/acme/app/pull/${number}`,
    ...extra
  })

  const mergeTicket = (number: number) => {
    mergeCommits[number] = commitFile('feature-map.md', `entry ${number}`, `docs: feature map for #${number}`)
    tickets.push(ticket(number))
  }

  const fakeCommands: Record<ReleaseCommand, () => void> = {
    [RELEASE_COMMANDS.checkCredentials]: () => undefined,
    [RELEASE_COMMANDS.releaseMinor]: () => {
      setVersion('1.1.0')
      addDraft('1.1.0')
      git('push', '--follow-tags')
    },
    [RELEASE_COMMANDS.publishDraft]: () => {
      addDraft('1.1.0')
    }
  }

  const requestGithub = async (apiPath: string, body?: unknown, method?: string): Promise<unknown> => {
    const requestName = `${method ?? 'GET'} ${apiPath}`
    if (method) githubWrites.push(requestName)
    if (requestName === failingRequest) throw new Error('502 Bad Gateway')
    const pullNumber = Number(/\/pulls\/(\d+)$/.exec(apiPath)?.[1])
    if (pullNumber) {
      const mergeCommit = mergeCommits[pullNumber]
      return {
        html_url: `https://github.com/acme/app/pull/${pullNumber}`,
        number: pullNumber,
        state: mergeCommit ? 'closed' : 'open',
        merged_at: mergeCommit ? '2026-01-02' : null,
        merge_commit_sha: mergeCommit,
        base: { ref: mergedInto[pullNumber] ?? 'main' }
      }
    }
    if (apiPath.startsWith(`${REPO_API}/pulls?`)) return []
    if (apiPath.startsWith(`${REPO_API}/releases?`)) return structuredClone(releases)
    const tag = /\/releases\/tags\/(.+)$/.exec(apiPath)?.[1]
    if (tag) return releases.find((release) => !release.draft && release.tag_name === tag)
    const releaseId = Number(/\/releases\/(\d+)$/.exec(apiPath)?.[1])
    const assetId = Number(/\/releases\/assets\/(\d+)$/.exec(apiPath)?.[1])
    if (assetId) {
      for (const release of releases) release.assets = release.assets.filter((asset) => asset.id !== assetId)
      return undefined
    }
    if (method === 'DELETE') {
      releases = releases.filter((release) => release.id !== releaseId)
      return undefined
    }
    const release = releases.find((candidate) => candidate.id === releaseId)!
    Object.assign(release, { draft: (body as { draft: boolean }).draft })
    return release
  }

  const createService = () =>
    createReleaseService({
      git: runGit,
      runCommand: async (_path, command, githubToken, onLine) => {
        commandsRun.push(command)
        onLine(`using ${githubToken}`)
        const failure = commandFailures[command]
        if (failure) throw new Error(failure)
        fakeCommands[command]()
      },
      readPackageJson,
      readBuildFile,
      requestGithub: requestGithub as ReleaseDependencies['requestGithub'],
      uploadAsset: async (apiPath, fileName) => {
        const releaseId = Number(/\/releases\/(\d+)\/assets$/.exec(apiPath)?.[1])
        releases.find((release) => release.id === releaseId)!.assets.push(...uploaded(fileName))
      },
      resolveToken: async () => token,
      repository: {
        getState: () => ({ boards: { [projectPath]: { lanes, tickets } } }) as unknown as Project999State,
        moveReleasedTickets: (_path, ticketIds, version) => {
          const isInLane = (id: string) => tickets.some((candidate) => candidate.id === id && candidate.laneId === 'in-dev')
          if (!ticketIds.every(isInLane)) throw new Error('tickets left the lane')
          tickets = tickets.map((candidate) =>
            ticketIds.includes(candidate.id) ? { ...candidate, laneId: 'in-production', version } : candidate
          )
        }
      },
      onProgress: (run) => progress.push(structuredClone(run)),
      onTicketsMoved,
      now: () => 0
    })

  const releaseNow = async (service = createService()) => {
    const check = await service.check(projectPath)
    await service.start(projectPath, check.id)
    return { check, run: service.status(projectPath).run! }
  }

  const blockerTitles = (check: ReleaseCheck) => check.blockers.map((blocker) => blocker.title)
  const failedStepOf = (run: ReleaseRun) => run.steps.find((step) => step.state === 'failed')?.id
  const lanesOfTickets = () => tickets.map((candidate) => candidate.laneId)
  const bumpCount = () => commandsRun.filter((command) => command === RELEASE_COMMANDS.releaseMinor).length

  beforeAll(() => {
    template = mkdtempSync(path.join(tmpdir(), 'release-template-'))
    const origin = path.join(template, 'origin.git')
    projectPath = path.join(template, 'app')
    execFileSync('git', ['init', '--bare', '-b', 'main', origin], { stdio: 'ignore' })
    execFileSync('git', ['init', '-b', 'main', projectPath], { stdio: 'ignore' })
    configureAuthor(projectPath)
    git('remote', 'add', 'origin', '../origin.git')
    const build = { publish: [{ provider: 'github', owner: 'acme', repo: 'app' }] }
    writeFileSync(path.join(projectPath, 'package.json'), JSON.stringify({ scripts: { release: 'x' }, build }))
    writeFileSync(path.join(projectPath, '.gitignore'), 'dist\n')
    git('add', '.')
    git('commit', '-m', 'chore: package')
    setVersion('1.0.0')
    git('push', '-u', '--follow-tags', 'origin', 'main')
    mkdirSync(path.join(projectPath, 'dist'))
    writeFileSync(path.join(projectPath, 'dist', BLOCKMAP), 'blockmap')
  })

  afterAll(() => rmSync(template, { recursive: true, force: true }))

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'release-service-'))
    cpSync(template, root, { recursive: true })
    projectPath = path.join(root, 'app')
    tickets = []
    lanes = [{ id: 'in-dev', name: 'In Dev Env' }, { id: 'in-production', name: 'Done' }]
    releases = [releaseWith(90, 'v0.7.0', ['old.zip.blockmap']), releaseWith(91, 'v1.0.0', INSTALLERS, false)]
    mergeCommits = {}
    mergedInto = {}
    token = TOKEN
    commandFailures = {}
    commandsRun = []
    githubWrites = []
    progress = []
    failingRequest = undefined
    onTicketsMoved = vi.fn<() => void>()
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('check lists every lane ticket with its reason and changes nothing', async () => {
    mergeTicket(1)
    tickets.push(ticket(2, { description: '## Open questions\nWhich?' }))
    tickets.push(ticket(3, { pullRequestUrl: undefined }))
    tickets.push(ticket(4, { laneId: 'idea' }))
    const headBefore = git('rev-parse', 'HEAD')
    const check = await createService().check(projectPath)
    expect(check).toMatchObject({ position: 'new-batch', version: '1.1.0', releasedLaneName: 'Done', blockers: [] })
    expect(check.tickets).toEqual([
      expect.objectContaining({ number: 3, ready: false, reason: 'No pull request found' }),
      expect.objectContaining({ number: 2, ready: false, reason: 'PR not merged yet', hasOpenQuestions: true }),
      expect.objectContaining({ number: 1, ready: true, pullRequest: { url: 'https://github.com/acme/app/pull/1', number: 1, state: 'merged' } })
    ])
    expect(githubWrites).toEqual([])
    expect(git('rev-parse', 'HEAD')).toBe(headBefore)
  })

  it('releases the batch, publishes one draft and moves only its tickets', async () => {
    mergeTicket(1)
    tickets.push(ticket(2))
    const { run } = await releaseNow()
    expect(run).toMatchObject({ status: 'released', reached: 'moved', releaseUrl: 'https://github.com/acme/app/releases/v1.1.0' })
    expect(run.steps.every((step) => step.state === 'done')).toBe(true)
    expect(tickets.map(({ laneId, version }) => [laneId, version])).toEqual([['in-production', '1.1.0'], ['in-dev', undefined]])
    const published = releases.filter((release) => release.tag_name === 'v1.1.0')
    expect(published).toHaveLength(1)
    expect(published[0].draft).toBe(false)
    expect(published[0].assets.map((asset) => asset.name)).toEqual([...INSTALLERS, BLOCKMAP])
    expect(releases.some((release) => release.tag_name === 'v0.7.0')).toBe(true)
    expect(onTicketsMoved).toHaveBeenCalledOnce()
  })

  it('removes the lone blockmap draft of this version only', async () => {
    mergeTicket(1)
    releases.push(releaseWith(50, 'v1.1.0', [BLOCKMAP]))
    await releaseNow()
    expect(githubWrites).toContain(`DELETE ${REPO_API}/releases/50`)
    expect(githubWrites.filter((write) => write.startsWith('DELETE'))).toHaveLength(1)
  })

  it('never reports the token', async () => {
    mergeTicket(1)
    await releaseNow()
    expect(JSON.stringify(progress)).not.toContain(TOKEN)
  })

  it('blocks on a dirty tree, naming the files', async () => {
    mergeTicket(1)
    writeFileSync(path.join(projectPath, 'package.json'), '{"scripts":{"release":"x"},"build":{"publish":{"provider":"github","owner":"acme","repo":"app"}}}')
    writeFileSync(path.join(projectPath, 'new.txt'), '')
    const service = createService()
    const check = await service.check(projectPath)
    expect(check.blockers).toEqual([expect.objectContaining({ detail: 'package.json, new.txt' })])
    expect(() => service.start(projectPath, check.id)).toThrow('uncommitted changes')
  })

  it('blocks on a missing token, missing credentials, a missing lane and zero ready tickets', async () => {
    tickets.push(ticket(2))
    commandFailures = { [RELEASE_COMMANDS.checkCredentials]: 'Exit code 1' }
    lanes = [lanes[0]]
    const check = await createService().check(projectPath)
    expect(blockerTitles(check)).toEqual([
      'The Apple release credentials did not pass.',
      'This board has no "in-production" lane to move tickets to.',
      'No ticket is ready. Merge a pull request first.'
    ])
    token = undefined
    const withoutToken = await createService().check(projectPath)
    expect(blockerTitles(withoutToken)).toContain('No GitHub token found.')
  })

  it('stops before the bump when a ticket has no feature map entry', async () => {
    mergeCommits[1] = commitFile('code.ts', '1', 'feat: #1')
    tickets.push(ticket(1))
    const { run } = await releaseNow()
    expect(failedStepOf(run)).toBe('feature-map')
    expect(run).toMatchObject({ reached: 'nothing', failure: { detail: '#1' } })
    expect(bumpCount()).toBe(0)
    expect(lanesOfTickets()).toEqual(['in-dev'])
  })

  it('stops before the bump when main cannot fast-forward', async () => {
    mergeTicket(1)
    const service = createService()
    const { id } = await service.check(projectPath)
    const otherClone = path.join(root, 'other')
    execFileSync('git', ['clone', path.join(root, 'origin.git'), otherClone], { stdio: 'ignore' })
    configureAuthor(otherClone)
    gitIn(otherClone, 'commit', '--allow-empty', '-m', 'elsewhere')
    gitIn(otherClone, 'push')
    await service.start(projectPath, id)
    const run = service.status(projectPath).run!
    expect(failedStepOf(run)).toBe('preflight')
    expect(bumpCount()).toBe(0)
  })

  it('sees commits that are only on GitHub as a new batch', async () => {
    const otherClone = path.join(root, 'other')
    execFileSync('git', ['clone', path.join(root, 'origin.git'), otherClone], { stdio: 'ignore' })
    configureAuthor(otherClone)
    writeFileSync(path.join(otherClone, 'feature-map.md'), 'entry')
    gitIn(otherClone, 'add', 'feature-map.md')
    gitIn(otherClone, 'commit', '-m', 'docs: feature map for #1')
    gitIn(otherClone, 'push')
    mergeCommits[1] = gitIn(otherClone, 'rev-parse', 'HEAD')
    tickets.push(ticket(1))
    const { check, run } = await releaseNow()
    expect(check).toMatchObject({ position: 'new-batch', version: '1.1.0', blockers: [] })
    expect(run.status).toBe('released')
  })

  it('a failed publish leaves tickets alone and resumes without a second bump', async () => {
    mergeTicket(1)
    failingRequest = `PATCH ${REPO_API}/releases/3`
    const service = createService()
    const { run } = await releaseNow(service)
    expect(failedStepOf(run)).toBe('publish')
    expect(run).toMatchObject({ reached: 'tagged', failure: { title: 'Publish on GitHub failed', detail: '502 Bad Gateway' } })
    expect(lanesOfTickets()).toEqual(['in-dev'])

    failingRequest = undefined
    const resumed = await releaseNow(service)
    expect(resumed.check).toMatchObject({ position: 'resume', version: '1.1.0', stepsAlreadyDone: ['preflight', 'feature-map', 'build'] })
    expect(resumed.run.status).toBe('released')
    expect(bumpCount()).toBe(1)
    expect(lanesOfTickets()).toEqual(['in-production'])
  })

  it('a build that failed after tagging rebuilds without a bump and pushes the tag', async () => {
    mergeTicket(1)
    setVersion('1.1.0')
    const { check, run } = await releaseNow()
    expect(check).toMatchObject({ position: 'resume', stepsAlreadyDone: ['preflight', 'feature-map'] })
    expect(run.status).toBe('released')
    expect(commandsRun).toContain(RELEASE_COMMANDS.publishDraft)
    expect(bumpCount()).toBe(0)
    expect(git('ls-remote', 'origin', 'refs/tags/v1.1.0')).toContain(git('rev-parse', 'refs/tags/v1.1.0'))
  })

  it('leaves out a ticket merged after the tag when resuming', async () => {
    mergeTicket(1)
    setVersion('1.1.0')
    addDraft('1.1.0')
    mergeCommits[2] = 'f'.repeat(40)
    tickets.push(ticket(2))
    const { check } = await releaseNow()
    expect(check.tickets[0]).toMatchObject({ number: 2, ready: false, reason: 'Merged after v1.1.0 was tagged' })
    expect(tickets.map(({ laneId, version }) => [laneId, version])).toEqual([['in-production', '1.1.0'], ['in-dev', undefined]])
  })

  it('only moves tickets when the release is already published', async () => {
    mergeTicket(1)
    setVersion('1.1.0')
    git('push', '--follow-tags')
    releases.push(releaseWith(60, 'v1.1.0', INSTALLERS, false))
    const { check, run } = await releaseNow()
    expect(check.position).toBe('stamp-only')
    expect(run.status).toBe('released')
    expect(commandsRun).toEqual([])
    expect(githubWrites).toEqual([])
    expect(lanesOfTickets()).toEqual(['in-production'])
  })

  it('leaves a ticket out when its pull request was merged into a branch that has not reached main', async () => {
    mergeTicket(1)
    mergeTicket(2)
    mergedInto = { 1: 't9-parent', 2: 't9-parent' }
    mergeCommits[1] = 'f'.repeat(40)
    const check = await createService().check(projectPath)
    expect(check.tickets).toEqual([
      expect.objectContaining({ number: 2, ready: true }),
      expect.objectContaining({ number: 1, ready: false, reason: 'PR merged into t9-parent, not main' })
    ])
  })

  it('stops before the bump when a merge commit is not on main', async () => {
    mergeTicket(1)
    mergeCommits[1] = 'f'.repeat(40)
    const { run } = await releaseNow()
    expect(failedStepOf(run)).toBe('preflight')
    expect(run.failure).toMatchObject({ title: 'The merged pull request is not on main for:', detail: '#1' })
    expect(bumpCount()).toBe(0)
  })

  it('does not take the number in a merge commit for a feature map entry', async () => {
    git('switch', '-c', 'side')
    commitFile('feature-map.md', 'side', 'docs: feature map for #7')
    git('switch', 'main')
    commitFile('feature-map.md', 'main', 'docs: feature map for #8')
    git('merge', '-X', 'ours', '-m', 'Merge pull request #1 from side', 'side')
    writeFileSync(path.join(projectPath, 'feature-map.md'), 'both')
    git('add', 'feature-map.md')
    git('commit', '--amend', '--no-edit')
    mergeCommits[1] = git('rev-parse', 'HEAD')
    tickets.push(ticket(1))
    const { run } = await releaseNow()
    expect(failedStepOf(run)).toBe('feature-map')
  })

  it('replaces a blockmap upload that never finished', async () => {
    mergeTicket(1)
    setVersion('1.1.0')
    addDraft('1.1.0')
    releases.at(-1)!.assets.push({ id: 77, name: BLOCKMAP, state: 'starter' })
    const { run } = await releaseNow()
    expect(run.status).toBe('released')
    expect(githubWrites).toContain(`DELETE ${REPO_API}/releases/assets/77`)
    expect(releases.at(-1)!.assets.filter((asset) => asset.name === BLOCKMAP)).toEqual([expect.objectContaining({ state: 'uploaded' })])
  })

  it('stamps a published batch with its own version even when main has moved on', async () => {
    mergeTicket(1)
    setVersion('1.1.0')
    releases.push(releaseWith(60, 'v1.1.0', INSTALLERS, false))
    mergeTicket(2)
    const { check, run } = await releaseNow()
    expect(check).toMatchObject({ position: 'stamp-only', version: '1.1.0' })
    expect(run.status).toBe('released')
    expect(tickets.map(({ laneId, version }) => [laneId, version])).toEqual([['in-production', '1.1.0'], ['in-dev', undefined]])
  })

  it('refuses to start a check that another window replaced', async () => {
    mergeTicket(1)
    const service = createService()
    const shown = await service.check(projectPath)
    await service.check(projectPath)
    expect(() => service.start(projectPath, shown.id)).toThrow('checked again in another window')
  })

  it('needs a person when an unpublished tag has newer commits', async () => {
    setVersion('1.1.0')
    mergeTicket(1)
    const service = createService()
    const check = await service.check(projectPath)
    expect(check).toMatchObject({ position: 'needs-person', version: '1.1.0' })
    expect(check.blockers[0].fix).toContain('1 newer commit.')
    expect(() => service.start(projectPath, check.id)).toThrow('main has moved on')
  })

  it('reports a finished release with nothing new as having no ready ticket', async () => {
    const check = await createService().check(projectPath)
    expect(check).toMatchObject({ position: 'new-batch', version: '1.1.0' })
    expect(blockerTitles(check)).toEqual(['No ticket is ready. Merge a pull request first.'])
  })

  it('stops with tickets unmoved when one left the lane during the release', async () => {
    mergeTicket(1)
    mergeTicket(2)
    const service = createService()
    const { id } = await service.check(projectPath)
    const finished = service.start(projectPath, id)
    tickets = tickets.map((candidate) => (candidate.number === 2 ? { ...candidate, laneId: 'idea' } : candidate))
    await finished
    const run = service.status(projectPath).run!
    expect(failedStepOf(run)).toBe('move-tickets')
    expect(run.reached).toBe('published')
    expect(lanesOfTickets()).toEqual(['in-dev', 'idea'])
  })

  it('refuses a start without a check and a second start', async () => {
    mergeTicket(1)
    const service = createService()
    expect(() => service.start(projectPath, 'unknown')).toThrow('Check the release')
    const { id } = await service.check(projectPath)
    const finished = service.start(projectPath, id)
    expect(() => service.start(projectPath, id)).toThrow('already running')
    await expect(service.check(projectPath)).rejects.toThrow('already running')
    await finished
  })
})
