import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createSeedState,
  getBoard,
  GITHUB_OUTAGE_MESSAGE,
  type ProjectRecord,
  type ProjectTrackerState,
  type Ticket
} from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'
import { api, offlineError } from '@/stores/projectsApiMock'
import {
  mockEntityWrites,
  PROJECT_PATH,
  stateWithTicketIn
} from '@/stores/projectsStoreHarness'

vi.mock('@/services/projectTrackerApi', async () => ({
  projectTrackerApi: (await import('@/stores/projectsApiMock')).api
}))

const outageError = new Error(
  `Error invoking remote method 'project:fetch-github-issues': Error: ${GITHUB_OUTAGE_MESSAGE} (HTTP 503). Try again in a while.`
)

const projectRecord = (path: string, githubUrl?: string, name = 'app'): ProjectRecord => ({
  path,
  name,
  status: 'active',
  priority: 'none',
  notes: '',
  source: 'first-party',
  githubUrl,
  hasGit: true,
  hasPackageJson: true,
  hasReadme: false,
  lastScannedAt: '2026-01-01T00:00:00.000Z'
})

describe('refreshPullRequest', () => {
  const PULL_REQUEST_URL = 'https://github.com/o/r/pull/9'
  const SEEDED_UPDATED_AT = '2026-01-01T00:00:00.000Z'

  const storeWithOpenPullRequest = () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('dev')
    Object.assign(getBoard(state, PROJECT_PATH).tickets[0], {
      pullRequestUrl: PULL_REQUEST_URL,
      pullRequestState: 'open',
      updatedAt: SEEDED_UPDATED_AT
    })
    const projects = [projectRecord(PROJECT_PATH, 'https://github.com/o/r')]
    store.state = { ...state, snapshot: { ...state.snapshot, projects } }
    return store
  }
  const savedTicket = (store: ReturnType<typeof useProjectsStore>) => getBoard(store.state, PROJECT_PATH).tickets[0]

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('saves a PR state change without stamping updatedAt', async () => {
    const mergedAt = '2026-01-05T00:00:00.000Z'
    api.fetchTicketPullRequest.mockResolvedValue({ url: PULL_REQUEST_URL, state: 'merged', mergedAt })
    const store = storeWithOpenPullRequest()

    await store.refreshPullRequest(PROJECT_PATH, savedTicket(store))

    expect(savedTicket(store)).toMatchObject({ pullRequestState: 'merged', pullRequestMergedAt: mergedAt })
    expect(savedTicket(store).updatedAt).toBe(SEEDED_UPDATED_AT)
    const sentPatch = api.updateTicket.mock.calls[0][1]
    expect(sentPatch).toMatchObject({ pullRequestState: 'merged', updatedAt: SEEDED_UPDATED_AT })
  })

  it('writes nothing when GitHub reports no change', async () => {
    api.fetchTicketPullRequest.mockResolvedValue({ url: PULL_REQUEST_URL, state: 'open', mergedAt: undefined })
    const store = storeWithOpenPullRequest()

    await store.refreshPullRequest(PROJECT_PATH, savedTicket(store))

    expect(api.updateTicket).not.toHaveBeenCalled()
  })

  it('drops the answer when the URL changed while GitHub was asked', async () => {
    const store = storeWithOpenPullRequest()
    const pastedUrl = 'https://github.com/o/r/pull/10'
    api.fetchTicketPullRequest.mockImplementation(async () => {
      savedTicket(store).pullRequestUrl = pastedUrl
      return { url: PULL_REQUEST_URL, state: 'merged', mergedAt: '2026-01-05T00:00:00.000Z' }
    })

    await store.refreshPullRequest(PROJECT_PATH, { ...savedTicket(store) })

    expect(savedTicket(store)).toMatchObject({ pullRequestUrl: pastedUrl, pullRequestState: 'open' })
    expect(api.updateTicket).not.toHaveBeenCalled()
  })
})

const storeWithProjects = (...projects: ProjectRecord[]) => {
  const store = useProjectsStore()
  store.state = { ...createSeedState(), snapshot: { ...createSeedState().snapshot, projects } }
  return store
}

const storeWithProject = (path: string, githubUrl?: string, name = 'app') =>
  storeWithProjects(projectRecord(path, githubUrl, name))


describe('autoPullGithubIssues', () => {
  // The pulled-once set lives for the module's lifetime (one app launch), so
  // each test uses its own project path.
  const issue = { number: 3, title: 'Crash on save', body: '', htmlUrl: 'https://github.com/o/r/issues/3' }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  it('pulls once per project, however often the board is opened', async () => {
    api.fetchProjectGithubIssues.mockResolvedValue({ open: [issue], closed: [] })
    const store = storeWithProject('/code/pull-once', 'https://github.com/o/r')

    await Promise.all([store.autoPullGithubIssues('/code/pull-once'), store.autoPullGithubIssues('/code/pull-once')])
    await store.autoPullGithubIssues('/code/pull-once')

    expect(api.fetchProjectGithubIssues).toHaveBeenCalledTimes(1)
    const importedTitles = getBoard(store.state, '/code/pull-once').tickets.map((ticket) => ticket.title)
    expect(importedTitles).toEqual(['Crash on save'])
    expect(store.notice).toBe('Imported 1 issue into app.')
  })

  it('skips a project without a repo, with no error banner', async () => {
    const store = storeWithProject('/code/no-repo')

    await store.autoPullGithubIssues('/code/no-repo')

    expect(api.fetchProjectGithubIssues).not.toHaveBeenCalled()
    expect(store.error).toBeNull()
  })

  it('stays silent when nothing new arrived', async () => {
    api.fetchProjectGithubIssues.mockResolvedValue({ open: [], closed: [] })
    const store = storeWithProject('/code/nothing-new', 'https://github.com/o/r')

    await store.autoPullGithubIssues('/code/nothing-new')

    expect(store.notice).toBeNull()
    expect(api.createTicket).not.toHaveBeenCalled()
  })

  it('omits the closed-issue cutoff when nothing is imported yet', async () => {
    api.fetchProjectGithubIssues.mockResolvedValue({ open: [], closed: [] })
    const store = storeWithProject('/code/no-imports', 'https://github.com/o/r')

    await store.pullGithubIssues('/code/no-imports')

    expect(api.fetchProjectGithubIssues).toHaveBeenCalledWith('https://github.com/o/r', undefined)
  })

  it('moves and removes closed imports and reports both', async () => {
    const path = '/code/sync-closed'
    const store = storeWithProject(path, 'https://github.com/o/r')
    const imported = (issueNumber: number): Ticket => ({
      id: `t${issueNumber}`,
      number: issueNumber,
      laneId: 'github-issues',
      title: `Issue ${issueNumber}`,
      description: '',
      createdAt: '2026-03-01T00:00:00.000Z',
      externalId: `github:${issueNumber}`
    })
    const board = {
      lanes: [
        { id: 'github-issues', name: 'GitHub Issues', agentPrompt: '', agentFilePath: '' },
        { id: 'in-production', name: 'In Prod Env', agentPrompt: '', agentFilePath: '', closesTicket: true }
      ],
      tickets: [imported(1), imported(2)]
    }
    store.state = { ...store.state, boards: { [path]: board } }
    const closedIssue = (issueNumber: number, stateReason: string) => ({
      number: issueNumber,
      title: '',
      body: '',
      htmlUrl: '',
      stateReason
    })
    api.fetchProjectGithubIssues.mockResolvedValue({
      open: [],
      closed: [closedIssue(1, 'completed'), closedIssue(2, 'not_planned')]
    })

    await store.pullGithubIssues(path)

    expect(api.fetchProjectGithubIssues).toHaveBeenCalledWith('https://github.com/o/r', '2026-03-01T00:00:00.000Z')
    expect(api.updateTicket).toHaveBeenCalledWith('t1', expect.objectContaining({ laneId: 'in-production' }))
    expect(api.deleteTicket).toHaveBeenCalledWith('t2')
    const tickets = getBoard(store.state, path).tickets
    expect(tickets.map((ticket) => [ticket.id, ticket.laneId])).toEqual([['t1', 'in-production']])
    expect(store.notice).toBe('app: Moved 1 to In Prod Env, removed 1 closed.')
  })

  it('shows a failed pull as an error and does not retry it', async () => {
    api.fetchProjectGithubIssues.mockRejectedValue(new Error('GitHub rate limit exceeded'))
    const store = storeWithProject('/code/offline', 'https://github.com/o/r')

    await store.autoPullGithubIssues('/code/offline')
    await store.autoPullGithubIssues('/code/offline')

    expect(store.error).toBe('app: GitHub rate limit exceeded')
    expect(api.fetchProjectGithubIssues).toHaveBeenCalledTimes(1)
    expect(store.githubLoading['/code/offline']).toBe(false)
  })

  it('stays silent when GitHub is unreachable and pulls again on the next open', async () => {
    api.fetchProjectGithubIssues.mockRejectedValueOnce(offlineError).mockResolvedValueOnce({ open: [issue], closed: [] })
    const store = storeWithProject('/code/unreachable', 'https://github.com/o/r')

    await store.autoPullGithubIssues('/code/unreachable')
    expect(store.error).toBeNull()
    expect(store.githubLoading['/code/unreachable']).toBe(false)

    await store.autoPullGithubIssues('/code/unreachable')
    expect(api.fetchProjectGithubIssues).toHaveBeenCalledTimes(2)
    expect(store.notice).toBe('Imported 1 issue into app.')
  })

  it('stays silent during a GitHub outage and pulls again on the next open', async () => {
    api.fetchProjectGithubIssues.mockRejectedValueOnce(outageError).mockResolvedValueOnce({ open: [issue], closed: [] })
    const store = storeWithProject('/code/outage', 'https://github.com/o/r')

    await store.autoPullGithubIssues('/code/outage')
    expect(store.error).toBeNull()

    await store.autoPullGithubIssues('/code/outage')
    expect(api.fetchProjectGithubIssues).toHaveBeenCalledTimes(2)
    expect(store.notice).toBe('Imported 1 issue into app.')
  })

  it('shows a manual pull during a GitHub outage without the IPC wrapper', async () => {
    api.fetchProjectGithubIssues.mockRejectedValueOnce(outageError)
    const store = storeWithProject('/code/manual-outage', 'https://github.com/o/r')

    await store.pullGithubIssues('/code/manual-outage')

    expect(store.error).toBe('app: GitHub is having trouble right now (HTTP 503). Try again in a while.')
  })

  it('names the pulled project, not whichever board is open when the fetch resolves', async () => {
    let resolveFetch: (issues: { open: (typeof issue)[]; closed: [] }) => void = () => undefined
    api.fetchProjectGithubIssues
      .mockReturnValueOnce(new Promise((resolve) => (resolveFetch = resolve)))
      .mockResolvedValueOnce({ open: [], closed: [] })
    const store = storeWithProjects(
      projectRecord('/code/board-a', 'https://github.com/o/a', 'board-a'),
      projectRecord('/code/board-b', 'https://github.com/o/b', 'board-b')
    )

    const pullForA = store.autoPullGithubIssues('/code/board-a')
    // the user switches to board B while A's fetch is in flight
    await store.autoPullGithubIssues('/code/board-b')
    resolveFetch({ open: [issue], closed: [] })
    await pullForA

    expect(store.notice).toBe('Imported 1 issue into board-a.')
  })

  it('names the project when saving the pulled issues fails', async () => {
    api.fetchProjectGithubIssues.mockResolvedValue({ open: [issue], closed: [] })
    api.createLane.mockRejectedValue(new Error('disk full'))
    api.createTicket.mockRejectedValue(new Error('disk full'))
    const store = storeWithProject('/code/save-fails', 'https://github.com/o/r')

    await store.pullGithubIssues('/code/save-fails')

    expect(store.error).toBe('app: disk full')
    expect(store.notice).toBeNull()
  })

  it('names the project when a manual pull has no repo', async () => {
    const store = storeWithProject('/code/manual-no-repo')

    await store.pullGithubIssues('/code/manual-no-repo')

    expect(store.error).toBe('app has no linked GitHub repository.')
  })
})

describe('refreshBoardPullRequests', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('stops after the first request when GitHub is unreachable', async () => {
    const store = storeWithProject(PROJECT_PATH, 'https://github.com/o/r')
    const { boards } = stateWithTicketIn('dev')
    const board = getBoard({ ...store.state, boards }, PROJECT_PATH)
    const [template] = board.tickets
    board.tickets = [1, 2, 3].map((number) => ({ ...template, id: `ticket-${number}`, number, branchName: `t${number}` }))
    store.state = { ...store.state, boards }
    api.fetchTicketPullRequest.mockRejectedValueOnce(offlineError)

    await store.refreshBoardPullRequests(PROJECT_PATH)

    expect(api.fetchTicketPullRequest).toHaveBeenCalledTimes(1)
    expect(store.error).toBeNull()
  })

  it('stops after the first request during a GitHub outage', async () => {
    const store = storeWithProject(PROJECT_PATH, 'https://github.com/o/r')
    const { boards } = stateWithTicketIn('dev')
    const board = getBoard({ ...store.state, boards }, PROJECT_PATH)
    const [template] = board.tickets
    board.tickets = [1, 2, 3].map((number) => ({ ...template, id: `ticket-${number}`, number, branchName: `t${number}` }))
    store.state = { ...store.state, boards }
    api.fetchTicketPullRequest.mockRejectedValueOnce(outageError)

    await store.refreshBoardPullRequests(PROJECT_PATH)

    expect(api.fetchTicketPullRequest).toHaveBeenCalledTimes(1)
  })
})
