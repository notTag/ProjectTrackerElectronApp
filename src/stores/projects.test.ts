import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { toPlainJson } from '@/shared/plainJson'
import {
  compareLaneOrder,
  createSeedState,
  getBoard,
  GITHUB_UNREACHABLE_MESSAGE,
  type ProjectRecord,
  type ProjectTrackerState,
  type ScanProgress,
  type Ticket
} from '@/shared/projectTypes'

const api = vi.hoisted(() => ({
  getProjectState: vi.fn(),
  refreshProjectState: vi.fn(),
  saveProjectState: vi.fn(),
  scanProjectDirectories: vi.fn(),
  onScanProgress: vi.fn((_callback: (progress: ScanProgress) => void) => () => undefined),
  cancelScan: vi.fn(async () => undefined),
  createTicket: vi.fn(),
  updateTicket: vi.fn(),
  deleteTicket: vi.fn(),
  createLane: vi.fn(),
  updateLane: vi.fn(),
  reorderLanes: vi.fn(),
  deleteLane: vi.fn(),
  updateProject: vi.fn(),
  autoRunLane: vi.fn(),
  runTicketAgent: vi.fn(),
  prepareTicketWorktrees: vi.fn(),
  fetchProjectGithubIssues: vi.fn(),
  fetchTicketPullRequest: vi.fn(),
  appStartedAt: vi.fn(async () => '2026-01-02T12:00:00.000Z'),
  terminalTabsAlive: vi.fn(),
  readLaneMarkdownContext: vi.fn(),
  ensureLaneMarkdownFiles: vi.fn()
}))

const offlineError = new Error(
  `Error invoking remote method 'project:fetch-github-issues': Error: ${GITHUB_UNREACHABLE_MESSAGE}`
)
vi.mock('@/services/projectTrackerApi', () => ({ projectTrackerApi: api }))

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })

const { useProjectsStore } = await import('./projects')

const saveProjectState = api.saveProjectState

// Per-entity calls echo what the store already holds, the way the repository
// returns the row as stored. Created tickets get a repo-side number.
const REPO_TICKET_NUMBER = 42
const allTickets = () => Object.values(useProjectsStore().state.boards ?? {}).flatMap((board) => board.tickets)
const allLanes = () =>
  Object.values(useProjectsStore().state.boards ?? {}).flatMap((board) => [
    ...board.lanes,
    ...(board.unassignedLane ? [board.unassignedLane] : [])
  ])
const mockEntityWrites = () => {
  api.createTicket.mockImplementation(async (_path: string, ticket: Ticket) => ({ ...ticket, number: REPO_TICKET_NUMBER }))
  api.updateTicket.mockImplementation(async (id: string, patch: Partial<Ticket>) => ({
    ...allTickets().find((ticket) => ticket.id === id),
    ...patch
  }))
  api.createLane.mockImplementation(async (_path: string, lane: unknown) => lane)
  api.updateLane.mockImplementation(async (_path: string, laneId: string, patch: object) => ({
    ...allLanes().find((lane) => lane.id === laneId),
    ...patch
  }))
  api.reorderLanes.mockResolvedValue(undefined)
  api.deleteLane.mockResolvedValue(undefined)
  api.deleteTicket.mockResolvedValue(undefined)
  api.updateProject.mockImplementation(async (path: string, patch: object) => ({
    ...useProjectsStore().state.snapshot.projects.find((project) => project.path === path),
    ...patch
  }))
}

const PROJECT_PATH = '/code/app'

const stateWithTicketIn = (laneId: string): ProjectTrackerState => {
  const ticket: Ticket = {
    id: 'ticket-1',
    number: 7,
    laneId,
    title: 'Add the thing',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z'
  }
  return {
    ...createSeedState(),
    boards: {
      [PROJECT_PATH]: {
        lanes: [
          { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '', fullAuto: true },
          { id: 'prd', name: 'PRD', agentPrompt: 'Write a PRD.', agentFilePath: '', fullAuto: true },
          { id: 'dev', name: 'In Development', agentPrompt: 'Build it.', agentFilePath: '', autoRunTerminalId: 'iterm2' }
        ],
        tickets: [ticket]
      }
    }
  }
}

const flushLaunches = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('markAgentRunSeen', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  const withRun = (at: string): ProjectTrackerState => {
    const state = stateWithTicketIn('dev')
    const [ticket] = getBoard(state, PROJECT_PATH).tickets
    ticket.agentRun = { at, laneId: 'dev', output: `run at ${at}`, succeeded: false }
    return state
  }
  const savedTicket = (store: ReturnType<typeof useProjectsStore>) => getBoard(store.state, PROJECT_PATH).tickets[0]

  it('marks the run seen without stamping updatedAt', async () => {
    const store = useProjectsStore()
    store.state = withRun('2026-01-02T00:00:00.000Z')

    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00.000Z'), toFake: ['Date'] })
    try {
      await store.markAgentRunSeen(PROJECT_PATH, 'ticket-1', '2026-01-02T00:00:00.000Z')
    } finally {
      vi.useRealTimers()
    }

    expect(savedTicket(store).agentRun?.seenAt).toBe('2030-01-01T00:00:00.000Z')
    expect(savedTicket(store).updatedAt).toBeUndefined()
  })

  it('leaves a newer run unseen and intact', async () => {
    const store = useProjectsStore()
    store.state = withRun('2026-01-03T00:00:00.000Z')

    await store.markAgentRunSeen(PROJECT_PATH, 'ticket-1', '2026-01-02T00:00:00.000Z')

    expect(savedTicket(store).agentRun).toStrictEqual({
      at: '2026-01-03T00:00:00.000Z',
      laneId: 'dev',
      output: 'run at 2026-01-03T00:00:00.000Z',
      succeeded: false
    })
  })
})

describe('full auto handoff', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.autoRunLane.mockResolvedValue({ worktreePaths: [] })
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  it("launches the destination lane's agent when a refresh shows an outside move", async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')
    api.refreshProjectState.mockResolvedValue(stateWithTicketIn('dev'))

    await store.refresh()
    await flushLaunches()

    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    const [projectPath, terminalId, launches, useWorktrees] = api.autoRunLane.mock.calls[0]
    expect(projectPath).toBe(PROJECT_PATH)
    expect(terminalId).toBe('iterm2')
    expect(useWorktrees).toBe(true)
    expect(launches[0].command).toContain('Build it.')
    expect(store.notice).toBe('Full auto: #7 → In Development')
  })

  it("opens the destination lane's orchestrator, with its additional context, for the handed-off tickets", async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')
    api.refreshProjectState.mockResolvedValue(stateWithTicketIn('dev'))
    api.readLaneMarkdownContext.mockImplementation(async (kind: string) =>
      kind === 'orchestrator' ? { filePath: '/code/orchestrator.md', content: 'Ping me on Slack.' } : null
    )

    await store.refresh()
    await flushLaunches()

    const [, , , , orchestrator] = api.autoRunLane.mock.calls[0]
    expect(orchestrator.title).toBe('AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT')
    expect(orchestrator.command).toContain('#7')
    expect(orchestrator.command).toContain('Ping me on Slack.')
  })

  it('launches In Development from ticket data when a ticket skips PRD with no agent run', async () => {
    // Same round trip the preload applies to every IPC result.
    api.refreshProjectState.mockImplementation(async () => toPlainJson(stateWithTicketIn('dev')))
    api.autoRunLane.mockImplementation(async () => toPlainJson({ worktreePaths: [] }))
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')

    await store.refresh()
    await flushLaunches()

    expect(store.error).toBeNull()
    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    const [, , launches] = api.autoRunLane.mock.calls[0]
    expect(launches[0].command).toContain('Add the thing')
  })

  it('hands off to a lane whose instructions live only in its file, with the file text as context', async () => {
    const fileOnlyDev = (laneId: string) => {
      const state = stateWithTicketIn(laneId)
      const devLane = state.boards![PROJECT_PATH].lanes[2]
      Object.assign(devLane, { agentPrompt: '', agentFilePath: 'docs/dev.txt' })
      return state
    }
    const store = useProjectsStore()
    store.state = fileOnlyDev('prd')
    api.refreshProjectState.mockResolvedValue(fileOnlyDev('dev'))
    api.readLaneMarkdownContext.mockResolvedValue({ filePath: '/code/app/docs/dev.txt', content: 'Build it from the file.' })

    await store.refresh()
    await flushLaunches()

    expect(api.readLaneMarkdownContext).toHaveBeenCalledWith('agent', PROJECT_PATH, 'In Development', 'docs/dev.txt')
    const [, , launches] = api.autoRunLane.mock.calls[0]
    expect(launches[0].command).toContain('Additional context (from /code/app/docs/dev.txt):\nBuild it from the file.')
  })

  it('skips a handoff to a lane with only a path whose file is blank', async () => {
    const pathOnlyDev = (laneId: string) => {
      const state = stateWithTicketIn(laneId)
      Object.assign(state.boards![PROJECT_PATH].lanes[2], { agentPrompt: '', agentFilePath: 'docs/dev.md' })
      return state
    }
    const store = useProjectsStore()
    store.state = pathOnlyDev('prd')
    api.refreshProjectState.mockResolvedValue(pathOnlyDev('dev'))
    api.readLaneMarkdownContext.mockResolvedValue(null)

    await store.refresh()
    await flushLaunches()

    expect(api.autoRunLane).not.toHaveBeenCalled()
  })

  it('launches nothing for a move made in this window', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { laneId: 'dev' })
    await flushLaunches()

    expect(api.autoRunLane).not.toHaveBeenCalled()
  })

  it('catches an outside move that arrives through a save instead of a refresh', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')
    api.saveProjectState.mockResolvedValue(stateWithTicketIn('dev'))

    await store.saveBoardPreferences(PROJECT_PATH, store.boardPreferences(PROJECT_PATH))
    await flushLaunches()

    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    expect(api.autoRunLane.mock.calls[0][0]).toBe(PROJECT_PATH)
    expect(store.notice).toBe('Full auto: #7 → In Development')
  })

  it('queues a handoff into a lane that is already launching and runs it once the lane frees up', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')
    let finishFirstLaunch = () => {}
    api.autoRunLane.mockReturnValueOnce(
      new Promise((resolve) => (finishFirstLaunch = () => resolve({ worktreePaths: [] })))
    )
    void store.autoRunLane(PROJECT_PATH, 'dev', 'iterm2', 'iTerm2', [], false)
    api.refreshProjectState.mockResolvedValue(stateWithTicketIn('dev'))

    await store.refresh()
    await flushLaunches()
    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    expect(store.notice).toBe('Full auto queued #7: In Development Auto Run already running')

    finishFirstLaunch()
    await flushLaunches()
    expect(api.autoRunLane).toHaveBeenCalledTimes(2)
    expect(store.notice).toBe('Full auto: #7 → In Development')
  })

  it('is not blocked by a same-named lane launching in another project', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('prd')
    store.autoRunning['/code/other\ndev'] = true
    api.refreshProjectState.mockResolvedValue(stateWithTicketIn('dev'))

    await store.refresh()
    await flushLaunches()

    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    expect(api.autoRunLane.mock.calls[0][0]).toBe(PROJECT_PATH)
    expect(store.notice).toBe('Full auto: #7 → In Development')
  })
})

const PROJECT = '/projects/demo'
const lane = (id: string) => ({ id, name: id, agentPrompt: '', agentFilePath: '' })

const storeWithLanes = (...laneIds: string[]) => {
  const store = useProjectsStore()
  store.state = { ...createSeedState(), boards: { [PROJECT]: { lanes: laneIds.map(lane), tickets: [] } } }
  return store
}

const laneOrder = (store: ReturnType<typeof useProjectsStore>) => store.board(PROJECT).lanes.map((entry) => entry.id)

describe('placeLane', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockEntityWrites()
  })

  it('places the lane before the write resolves, then keeps it there', async () => {
    let finishWrite: () => void = () => undefined
    api.reorderLanes.mockImplementation(() => new Promise<void>((resolve) => (finishWrite = resolve)))
    const store = storeWithLanes('a', 'b', 'c')

    const moving = store.placeLane(PROJECT, 'c', { kind: 'column', beforeLaneId: 'a' })
    expect(laneOrder(store)).toEqual(['c', 'a', 'b'])

    await vi.waitFor(() => expect(api.reorderLanes).toHaveBeenCalledWith(PROJECT, ['c', 'a', 'b']))
    finishWrite()
    await moving
    expect(laneOrder(store)).toEqual(['c', 'a', 'b'])
    expect(store.error).toBeNull()
    expect(saveProjectState).not.toHaveBeenCalled()
  })

  it('moves the lane back to its original slot and re-reads when the write fails', async () => {
    api.reorderLanes.mockRejectedValue(new Error('disk full'))
    const store = storeWithLanes('a', 'b', 'c')

    await store.placeLane(PROJECT, 'a', { kind: 'column', beforeLaneId: null })

    expect(laneOrder(store)).toEqual(['a', 'b', 'c'])
    expect(api.getProjectState).toHaveBeenCalledTimes(1)
    expect(store.error).toBe('disk full')
    expect(store.saving).toBe(false)
  })

  it('does not write when the drop moves nothing', async () => {
    const store = storeWithLanes('a', 'b', 'c')
    await store.placeLane(PROJECT, 'b', { kind: 'column', beforeLaneId: 'c' })
    expect(api.reorderLanes).not.toHaveBeenCalled()
  })

  it('writes the stack flag and order together when stacking a lane', async () => {
    const store = storeWithLanes('a', 'b', 'c')

    await store.placeLane(PROJECT, 'c', { kind: 'stack', anchorLaneId: 'a', side: 'below' })

    expect(laneOrder(store)).toEqual(['a', 'c', 'b'])
    expect(api.updateLane).toHaveBeenCalledWith(PROJECT, 'c', { stacksBelowPrevious: true })
    expect(api.reorderLanes).toHaveBeenCalledWith(PROJECT, ['a', 'c', 'b'])
  })

  it('creates the default lanes, stacked, when the board was never saved', async () => {
    const store = useProjectsStore()
    store.state = createSeedState()
    const [first, second] = store.board(PROJECT).lanes

    await store.placeLane(PROJECT, second.id, { kind: 'stack', anchorLaneId: first.id, side: 'below' })

    expect(api.updateLane).not.toHaveBeenCalled()
    expect(api.createLane).toHaveBeenCalledWith(PROJECT, expect.objectContaining({ id: second.id, stacksBelowPrevious: true }))
    expect(store.board(PROJECT).lanes[1]).toMatchObject({ id: second.id, stacksBelowPrevious: true })
  })

  it('un-stacks the lane again when the stacking write fails', async () => {
    api.reorderLanes.mockRejectedValue(new Error('disk full'))
    const store = storeWithLanes('a', 'b', 'c')

    await store.placeLane(PROJECT, 'c', { kind: 'stack', anchorLaneId: 'a', side: 'above' })

    expect(laneOrder(store)).toEqual(['a', 'b', 'c'])
    const stackFlags = store.board(PROJECT).lanes.map((lane) => Boolean(lane.stacksBelowPrevious))
    expect(stackFlags).toEqual([false, false, false])
  })

  it('takes a failed move back before a write queued behind it reads the state', async () => {
    api.reorderLanes.mockRejectedValueOnce(new Error('disk full'))
    const store = storeWithLanes('a', 'b', 'c')

    const moving = store.placeLane(PROJECT, 'a', { kind: 'column', beforeLaneId: null })
    const laterSave = store.updateLane(PROJECT, 'b', { name: 'renamed' })
    await Promise.all([moving, laterSave])

    expect(api.reorderLanes).toHaveBeenCalledTimes(1)
    expect(api.updateLane).toHaveBeenCalledWith(PROJECT, 'b', { name: 'renamed' })
    expect(laneOrder(store)).toEqual(['a', 'b', 'c'])
  })
})

describe('Move to on completion', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.autoRunLane.mockResolvedValue({ worktreePaths: [] })
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  const armedStore = ({ fullAuto = false } = {}) => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('prd')
    const prdLane = getBoard(state, PROJECT_PATH).lanes.find((lane) => lane.id === 'prd')!
    prdLane.fullAuto = fullAuto
    const ticket = getBoard(state, PROJECT_PATH).tickets[0]
    Object.assign(ticket, { moveToLaneId: 'dev', moveOnComplete: true, checklist: [{ text: 'a', done: false }] })
    store.state = state
    return { store, ticket }
  }
  const storedTicket = (store: ReturnType<typeof useProjectsStore>) => store.board(PROJECT_PATH).tickets[0]

  it('moves the ticket and disarms it when ▶ Run succeeds, in one write', async () => {
    const { store, ticket } = armedStore()
    api.runTicketAgent.mockResolvedValue({ output: 'ok', succeeded: true })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(storedTicket(store)).toMatchObject({ laneId: 'dev', moveToLaneId: undefined, moveOnComplete: false })
    // The first write is the running record; the result, move and disarm share the second.
    expect(api.updateTicket).toHaveBeenCalledTimes(2)
    expect(saveProjectState).not.toHaveBeenCalled()
    expect(store.notice).toBe('Moved #7 to In Development.')
    expect(store.error).toBeNull()
  })

  it('records a blocked ▶ Run as blocked and leaves the ticket in its lane', async () => {
    const { store, ticket } = armedStore()
    api.runTicketAgent.mockResolvedValue({ output: 'RUN STATUS: blocked — need gh', succeeded: false, blocked: true })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(storedTicket(store)).toMatchObject({ laneId: 'prd', moveOnComplete: true })
    expect(storedTicket(store).agentRun).toMatchObject({ status: 'blocked', succeeded: false })
    expect(store.error).toBe("Agent on #7 is blocked — see the ticket's last run.")
  })

  const liveTerminalRun = (laneId: string) => ({
    at: '2026-11-27T07:00:00.000Z',
    startedAt: '2026-11-27T07:00:00.000Z',
    laneId,
    output: '',
    status: 'running' as const,
    mode: 'terminal' as const,
    sessionId: 'session-a',
    tabTitle: '7-PRD',
    cwd: PROJECT_PATH,
    agentId: 'claude'
  })

  it('keeps a live terminal agent in this lane and never starts ▶ Run, even from a stale modal copy', async () => {
    const { store, ticket } = armedStore()
    const staleModalTicket = { ...ticket }
    ticket.agentRun = liveTerminalRun('prd')

    await store.runTicketAgent(PROJECT_PATH, staleModalTicket, 'claude', 'prompt')

    expect(api.runTicketAgent).not.toHaveBeenCalled()
    expect(api.updateTicket).not.toHaveBeenCalled()
    expect(storedTicket(store).agentRun).toMatchObject({ sessionId: 'session-a', mode: 'terminal', status: 'running' })
    expect(store.notice).toBe('Skipped #7: agent already running in PRD')
  })

  it('starts ▶ Run when the running agent belongs to another lane', async () => {
    const { store, ticket } = armedStore()
    ticket.agentRun = liveTerminalRun('dev')
    api.runTicketAgent.mockResolvedValue({ output: 'ok', succeeded: true })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(api.runTicketAgent).toHaveBeenCalledTimes(1)
  })

  it('leaves the ticket where it is when ▶ Run fails', async () => {
    const { store, ticket } = armedStore()
    api.runTicketAgent.mockResolvedValue({ output: 'boom', succeeded: false })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(storedTicket(store)).toMatchObject({ laneId: 'prd', moveOnComplete: true })
  })

  it('moves on a checklist ticked done in this window, and full auto hands the move off', async () => {
    const { store } = armedStore({ fullAuto: true })

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { checklist: [{ text: 'a', done: true }] })
    await flushLaunches()

    expect(storedTicket(store).laneId).toBe('dev')
    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    expect(api.refreshProjectState).not.toHaveBeenCalled()
    expect(api.getProjectState).not.toHaveBeenCalled()
  })

  it('moves on a checklist an agent completed in the DB, picked up by refresh', async () => {
    const { store } = armedStore()
    const fresh: ProjectTrackerState = JSON.parse(JSON.stringify(store.state))
    getBoard(fresh, PROJECT_PATH).tickets[0].checklist = [{ text: 'a', done: true }]
    api.refreshProjectState.mockResolvedValue(fresh)

    await store.refresh()

    expect(storedTicket(store)).toMatchObject({ laneId: 'dev', moveOnComplete: false })
    expect(api.updateTicket).toHaveBeenCalledTimes(1)
    expect(api.updateTicket.mock.calls[0][1]).toMatchObject({ laneId: 'dev', moveOnComplete: false })
    expect(saveProjectState).not.toHaveBeenCalled()
  })
})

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
})

describe('dropTickets', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockEntityWrites()
  })

  const stateWithThreeTickets = (): ProjectTrackerState => {
    const state = stateWithTicketIn('idea')
    const board = state.boards![PROJECT_PATH]
    const [ideaTicket] = board.tickets
    const secondIdeaTicket = { ...ideaTicket, id: 'ticket-2', number: 8 }
    const prdTicket = { ...ideaTicket, id: 'ticket-3', number: 9, laneId: 'prd' }
    const tickets = [ideaTicket, secondIdeaTicket, prdTicket]
    return { ...state, boards: { [PROJECT_PATH]: { ...board, tickets } } }
  }

  const toBottom = { beforeTicketId: null, afterTicketId: null }
  const laneOrder = (store: ReturnType<typeof useProjectsStore>, laneId: string) =>
    store
      .board(PROJECT_PATH)
      .tickets.filter((ticket) => ticket.laneId === laneId)
      .sort(compareLaneOrder)
      .map((ticket) => ticket.id)

  it('moves every id in one board edit with a shared updatedAt', async () => {
    const store = useProjectsStore()
    store.state = stateWithThreeTickets()
    const updateBoard = vi.spyOn(store, 'updateBoard')

    await store.dropTickets(PROJECT_PATH, ['ticket-1', 'ticket-2', 'ticket-3'], 'dev', toBottom)

    expect(updateBoard).toHaveBeenCalledTimes(1)
    expect(api.updateTicket).toHaveBeenCalledTimes(3)
    const sentPatches = api.updateTicket.mock.calls.map(([, patch]) => patch)
    const sentUpdatedAts = new Set(sentPatches.map((patch) => patch.updatedAt))
    expect(sentPatches.every((patch) => patch.laneId === 'dev')).toBe(true)
    expect(sentUpdatedAts.size).toBe(1)
    expect(laneOrder(store, 'dev')).toEqual(['ticket-1', 'ticket-2', 'ticket-3'])
  })

  it('stamps updatedAt only on tickets that changed lane', async () => {
    const store = useProjectsStore()
    store.state = stateWithThreeTickets()
    const prdUpdatedAtBefore = store.board(PROJECT_PATH).tickets.find((ticket) => ticket.id === 'ticket-3')?.updatedAt

    await store.dropTickets(PROJECT_PATH, ['ticket-1'], 'prd', { beforeTicketId: 'ticket-3', afterTicketId: null })

    const tickets = store.board(PROJECT_PATH).tickets
    const prdTicket = tickets.find((ticket) => ticket.id === 'ticket-3')
    const movedTicket = tickets.find((ticket) => ticket.id === 'ticket-1')
    expect(laneOrder(store, 'prd')).toEqual(['ticket-1', 'ticket-3'])
    expect(prdTicket?.updatedAt).toBe(prdUpdatedAtBefore)
    expect(movedTicket?.updatedAt).not.toBe(prdUpdatedAtBefore)
  })

  it('reorders within a lane without stamping updatedAt', async () => {
    const store = useProjectsStore()
    store.state = stateWithThreeTickets()
    const updatedAtBefore = store.board(PROJECT_PATH).tickets.map((ticket) => ticket.updatedAt)

    await store.dropTickets(PROJECT_PATH, ['ticket-2'], 'idea', { beforeTicketId: 'ticket-1', afterTicketId: null })

    const sentPatches = api.updateTicket.mock.calls.map(([, patch]) => patch)
    expect(laneOrder(store, 'idea')).toEqual(['ticket-2', 'ticket-1'])
    expect(sentPatches.map((patch) => patch.lanePosition)).toEqual([2, 1])
    expect(store.board(PROJECT_PATH).tickets.map((ticket) => ticket.updatedAt)).toEqual(updatedAtBefore)
  })

  it('skips the save for a drop that lands where the tickets already are', async () => {
    const store = useProjectsStore()
    store.state = stateWithThreeTickets()
    const updateBoard = vi.spyOn(store, 'updateBoard')

    await store.dropTickets(PROJECT_PATH, ['ticket-1'], 'idea', { beforeTicketId: 'ticket-2', afterTicketId: null })
    await store.dropTickets(PROJECT_PATH, ['ticket-2'], 'idea', toBottom)
    await store.dropTickets(PROJECT_PATH, [], 'dev', toBottom)

    expect(updateBoard).not.toHaveBeenCalled()
    expect(api.updateTicket).not.toHaveBeenCalled()
  })

  it('drops a slot left in another lane, so moving back lands at the bottom', async () => {
    const store = useProjectsStore()
    store.state = stateWithThreeTickets()
    await store.dropTickets(PROJECT_PATH, ['ticket-2'], 'idea', { beforeTicketId: 'ticket-1', afterTicketId: null })

    await store.updateTicket(PROJECT_PATH, 'ticket-2', { laneId: 'prd' })
    const leftTicket = store.board(PROJECT_PATH).tickets.find((ticket) => ticket.id === 'ticket-2')
    expect(leftTicket?.lanePosition).toBeUndefined()
    expect(leftTicket?.lanePositionLaneId).toBeUndefined()

    await store.updateTicket(PROJECT_PATH, 'ticket-2', { laneId: 'idea' })
    expect(laneOrder(store, 'idea')).toEqual(['ticket-1', 'ticket-2'])
  })
})

describe('per-entity writes', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockEntityWrites()
  })

  const ticketIds = (store: ReturnType<typeof useProjectsStore>) => store.board(PROJECT_PATH).tickets.map((ticket) => ticket.id)

  it('board and project edits never send the whole state', async () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('idea')
    const project: ProjectRecord = {
      path: PROJECT_PATH, name: 'app', status: 'active', priority: 'none', notes: '', source: 'first-party',
      hasGit: true, hasPackageJson: true, hasReadme: false, lastScannedAt: '2026-01-01T00:00:00.000Z'
    }
    store.state = { ...state, snapshot: { ...state.snapshot, projects: [project] } }

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { title: 'Retitled' })
    const newTicketId = await store.addTicket(PROJECT_PATH, 'idea', 'New one')
    await store.removeTicket(PROJECT_PATH, 'ticket-1')
    await store.addLane(PROJECT_PATH, 'QA')
    await store.updateLane(PROJECT_PATH, 'prd', { name: 'Spec' })
    await store.placeLane(PROJECT_PATH, 'dev', { kind: 'column', beforeLaneId: 'idea' })
    await store.removeLane(PROJECT_PATH, 'prd')
    await store.updateProject(PROJECT_PATH, { notes: 'hello' })

    expect(saveProjectState).not.toHaveBeenCalled()
    expect(store.error).toBeNull()
    expect(api.updateTicket).toHaveBeenCalledWith('ticket-1', expect.objectContaining({ title: 'Retitled' }))
    expect(api.createTicket).toHaveBeenCalledTimes(1)
    expect(api.createTicket).toHaveBeenCalledWith(PROJECT_PATH, expect.objectContaining({ id: newTicketId, title: 'New one' }))
    expect(api.deleteTicket).toHaveBeenCalledWith('ticket-1')
    expect(api.createLane).toHaveBeenCalledWith(PROJECT_PATH, expect.objectContaining({ name: 'QA' }))
    expect(api.updateLane).toHaveBeenCalledWith(PROJECT_PATH, 'prd', { name: 'Spec' })
    expect(api.reorderLanes).toHaveBeenCalledTimes(1)
    expect(api.deleteLane).toHaveBeenCalledWith(PROJECT_PATH, 'prd')
    expect(api.updateProject).toHaveBeenCalledWith(PROJECT_PATH, { notes: 'hello' })
    expect(store.state.snapshot.projects[0].notes).toBe('hello')
  })

  it("reads each kind's lane file, and launches without it when the read fails", async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    const prd = { ...store.board(PROJECT_PATH).lanes[1], agentFilePath: 'docs/agent.txt', orchestratorFilePath: 'docs/orchestrator.md' }
    const additionalContext = { filePath: '/code/app/docs/orchestrator.md', content: 'Ping me on Slack.' }
    api.readLaneMarkdownContext.mockResolvedValueOnce(additionalContext)

    await expect(store.readLaneMarkdownContext(PROJECT_PATH, prd, 'orchestrator')).resolves.toEqual(additionalContext)
    expect(api.readLaneMarkdownContext).toHaveBeenCalledWith('orchestrator', PROJECT_PATH, 'PRD', 'docs/orchestrator.md')

    api.readLaneMarkdownContext.mockResolvedValueOnce(null)
    await expect(store.readLaneMarkdownContext(PROJECT_PATH, prd, 'agent')).resolves.toBeUndefined()
    expect(api.readLaneMarkdownContext).toHaveBeenLastCalledWith('agent', PROJECT_PATH, 'PRD', 'docs/agent.txt')
    api.readLaneMarkdownContext.mockRejectedValueOnce(new Error('Invalid read request.'))
    await expect(store.readLaneMarkdownContext(PROJECT_PATH, prd, 'agent')).resolves.toBeUndefined()
  })

  it('stores the default file paths main filled in for a lane', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    const prd = store.board(PROJECT_PATH).lanes[1]
    const agentFilePath = '/code/app/SwimlaneAgentPrompt/PRD/AgentPrompt.md'
    api.ensureLaneMarkdownFiles.mockResolvedValueOnce({ ...prd, agentFilePath })

    await store.ensureLaneMarkdownFiles(PROJECT_PATH, prd.id)

    expect(api.ensureLaneMarkdownFiles).toHaveBeenCalledWith(PROJECT_PATH, 'prd')
    expect(store.board(PROJECT_PATH).lanes[1].agentFilePath).toBe(agentFilePath)
  })

  it('keeps a lane edit made while the default file paths were being filled in', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    const prd = store.board(PROJECT_PATH).lanes[1]
    const agentFilePath = '/code/app/SwimlaneAgentPrompt/PRD/AgentPrompt.md'
    let respond: (lane: typeof prd) => void = () => {}
    api.ensureLaneMarkdownFiles.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)))

    const ensuring = store.ensureLaneMarkdownFiles(PROJECT_PATH, prd.id)
    store.state.boards![PROJECT_PATH].lanes[1] = { ...prd, agentPrompt: 'Typed meanwhile' }
    respond({ ...prd, agentFilePath })
    await ensuring

    const lane = store.board(PROJECT_PATH).lanes[1]
    expect(lane.agentFilePath).toBe(agentFilePath)
    expect(lane.agentPrompt).toBe('Typed meanwhile')
  })

  it('skips filling in default file paths when the lane already has both', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    const lanes = store.state.boards![PROJECT_PATH].lanes
    lanes[1] = { ...lanes[1], agentFilePath: 'a.md', orchestratorFilePath: 'b.md' }

    await store.ensureLaneMarkdownFiles(PROJECT_PATH, lanes[1].id)

    expect(api.ensureLaneMarkdownFiles).not.toHaveBeenCalled()
  })

  it('a created ticket takes the number the repository returns', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')

    await store.addTicket(PROJECT_PATH, 'idea', 'New one')

    const created = store.board(PROJECT_PATH).tickets.find((ticket) => ticket.title === 'New one')
    expect(created?.number).toBe(REPO_TICKET_NUMBER)
    expect(ticketIds(store)).toHaveLength(2)
  })

  it('writes the default lanes of a board that was never saved', async () => {
    const store = useProjectsStore()
    store.state = createSeedState()

    await store.addTicket('/code/fresh', 'idea', 'First')

    expect(api.createLane.mock.calls.map(([, lane]) => lane.id)).toEqual(getBoard(createSeedState(), '/code/fresh').lanes.map((lane) => lane.id))
    expect(api.createTicket).toHaveBeenCalledTimes(1)
  })

  it('re-reads after a failed write', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    const fresh = stateWithTicketIn('prd')
    api.updateTicket.mockRejectedValue(new Error('locked'))
    api.getProjectState.mockResolvedValue(fresh)

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { title: 'Retitled' })

    expect(store.error).toBe('locked')
    expect(store.board(PROJECT_PATH).tickets[0].laneId).toBe('prd')
  })

  it('scans and board preferences still save the whole state', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    api.scanProjectDirectories.mockResolvedValue({ snapshot: { projects: [] }, failures: [] })
    const expectedPreferences = toPlainJson({ ...store.boardPreferences(PROJECT_PATH), hiddenLaneIds: ['idea'] })

    await store.saveBoardPreferences(PROJECT_PATH, { ...expectedPreferences, hiddenLaneIds: ['idea'] })
    await store.scan('/code')

    expect(saveProjectState).toHaveBeenCalledTimes(2)
    const [[preferencesSave], [scanSave]] = saveProjectState.mock.calls
    expect(preferencesSave.boardPreferences[PROJECT_PATH]).toEqual(expectedPreferences)
    expect(scanSave.scanDirectories).toContain('/code')
  })
})

describe('mid-session failure recovery', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockEntityWrites()
    api.autoRunLane.mockResolvedValue({ worktreePaths: [] })
  })
  const storedRun = (store: ReturnType<typeof useProjectsStore>) => store.board(PROJECT_PATH).tickets[0].agentRun

  it('records a running headless run with its session id before the agent starts', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    const ticket = store.board(PROJECT_PATH).tickets[0]
    let runDuringAgent: ReturnType<typeof storedRun>
    api.runTicketAgent.mockImplementation(async () => {
      runDuringAgent = storedRun(store)
      return { output: 'ok', succeeded: true, attempts: 2 }
    })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude-code', 'prompt')

    expect(runDuringAgent!).toMatchObject({ status: 'running', mode: 'headless', laneId: 'dev', cwd: PROJECT_PATH })
    const sessionId = api.runTicketAgent.mock.calls[0][4]
    expect(runDuringAgent!.sessionId).toBe(sessionId)
    expect(storedRun(store)).toMatchObject({ status: 'succeeded', succeeded: true, attempts: 2, sessionId })
  })

  it('records each Auto Run tab as running before it opens, then points it at its worktree', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    const ticket = store.board(PROJECT_PATH).tickets[0]
    let runDuringLaunch: ReturnType<typeof storedRun>
    api.autoRunLane.mockImplementation(async () => {
      runDuringLaunch = storedRun(store)
      return { worktreePaths: ['/code/app/.worktrees/t7'] }
    })
    const launch = { number: 7, branchName: 't7-add', command: 'claude' }

    await store.autoRunLane(PROJECT_PATH, 'dev', 'ghostty', 'Ghostty', [
      { ticket, launch, agentId: 'claude-code', sessionId: '3b241101-e2bb-4255-8caf-4136c566a962' }
    ], true)

    expect(runDuringLaunch!).toMatchObject({ status: 'running', mode: 'terminal', terminalId: 'ghostty' })
    expect(storedRun(store)).toMatchObject({ status: 'running', cwd: '/code/app/.worktrees/t7' })
  })

  it("keeps the previous lane's notice up while the next lane launches, then replaces it", async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    store.notice = 'Auto Run opened 1 tab in Ghostty.'
    let noticeDuringLaunch: string | null = null
    api.autoRunLane.mockImplementation(async () => {
      noticeDuringLaunch = store.notice
      return { worktreePaths: [] }
    })

    await store.autoRunLane(PROJECT_PATH, 'prd', 'warp', 'Warp', [], false)

    expect(noticeDuringLaunch).toBe('Auto Run opened 1 tab in Ghostty.')
    expect(store.notice).toBe('Auto Run opened 0 tabs in Warp.')
  })

  it("drops the previous lane's notice when the next lane's launch fails", async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    store.notice = 'Auto Run opened 1 tab in Ghostty.'
    api.autoRunLane.mockRejectedValue(new Error('Warp is not installed.'))

    await store.autoRunLane(PROJECT_PATH, 'prd', 'warp', 'Warp', [], false)

    expect(store.notice).toBeNull()
  })

  it('marks a run whose tab is gone after a restart as interrupted, and says full auto paused', async () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('prd')
    const ticket = getBoard(state, PROJECT_PATH).tickets[0]
    ticket.agentRun = {
      at: '2026-01-02T11:00:00.000Z',
      startedAt: '2026-01-02T11:00:00.000Z',
      laneId: 'prd',
      output: '',
      status: 'running',
      mode: 'terminal',
      terminalId: 'ghostty',
      seenAt: '2026-01-02T11:01:00.000Z'
    }
    store.state = state
    api.terminalTabsAlive.mockResolvedValue(['gone'])

    await store.reconcileAgentRuns()

    expect(api.terminalTabsAlive).toHaveBeenCalledWith('ghostty', ['7-PRD-Add the thing'])
    expect(storedRun(store)).toMatchObject({ status: 'interrupted', succeeded: false, seenAt: undefined })
    expect(store.notice).toBe('Full auto paused on #7: agent interrupted')
    expect(api.autoRunLane).not.toHaveBeenCalled()
  })

  it('looks for the title the tab opened with, not the ticket\'s current title', async () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('dev')
    getBoard(state, PROJECT_PATH).tickets[0].agentRun = {
      at: '2026-01-02T11:00:00.000Z',
      startedAt: '2026-01-02T11:00:00.000Z',
      laneId: 'dev',
      output: '',
      status: 'running',
      mode: 'terminal',
      terminalId: 'terminal',
      tabTitle: '#7 Old title'
    }
    store.state = state
    api.terminalTabsAlive.mockResolvedValue(['alive'])

    await store.reconcileAgentRuns()

    expect(api.terminalTabsAlive).toHaveBeenCalledWith('terminal', ['#7 Old title'])
  })

  it('offers no Resume for a headless run whose call never reached the agent', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    api.runTicketAgent.mockRejectedValue(new Error('Unknown agent'))

    await store.runTicketAgent(PROJECT_PATH, store.board(PROJECT_PATH).tickets[0], 'claude-code', 'prompt')

    expect(storedRun(store)).toMatchObject({ status: 'failed', sessionId: undefined })
  })

  it('leaves a run whose tab is still open', async () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('dev')
    getBoard(state, PROJECT_PATH).tickets[0].agentRun = {
      at: '2026-01-02T11:00:00.000Z',
      startedAt: '2026-01-02T11:00:00.000Z',
      laneId: 'dev',
      output: '',
      status: 'running',
      mode: 'terminal',
      terminalId: 'ghostty'
    }
    store.state = state
    api.terminalTabsAlive.mockResolvedValue(['alive'])

    await store.reconcileAgentRuns()

    expect(storedRun(store)?.status).toBe('running')
    expect(api.updateTicket).not.toHaveBeenCalled()
  })
})

describe('scan progress and cancel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
  })

  const emptyScan = { snapshot: { projects: [] }, failures: [] }

  it('shows progress while scanning and clears it after', async () => {
    const store = useProjectsStore()
    let emitProgress: (progress: ScanProgress) => void = () => undefined
    const unsubscribe = vi.fn()
    api.onScanProgress.mockImplementation((callback) => {
      emitProgress = callback
      return unsubscribe
    })
    let progressDuringScan: unknown
    api.scanProjectDirectories.mockImplementation(async () => {
      emitProgress({ directoriesSeen: 7, currentPath: '/code/app' })
      progressDuringScan = store.scanProgress
      return emptyScan
    })

    expect(await store.scan('/code')).toBe(true)

    expect(progressDuringScan).toEqual({ directoriesSeen: 7, currentPath: '/code/app' })
    expect(store.scanProgress).toBeNull()
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(saveProjectState).toHaveBeenCalledOnce()
  })

  it.each([
    ['the scan rejects with AbortError', 'reject'],
    ['the scan resolves anyway', 'resolve']
  ])('cancel skips the save when %s', async (_label, outcome) => {
    const store = useProjectsStore()
    const before = toPlainJson(store.state)
    api.scanProjectDirectories.mockImplementation(async () => {
      await store.cancelScan()
      if (outcome === 'reject') throw new Error("Error invoking remote method 'projects:scan': AbortError")
      return { snapshot: { projects: [{ path: '/code/new' }] }, failures: [] }
    })

    expect(await store.scan('/code')).toBe(false)

    expect(api.cancelScan).toHaveBeenCalledOnce()
    expect(saveProjectState).not.toHaveBeenCalled()
    expect(store.state).toEqual(before)
    expect(store.notice).toBe('Scan cancelled.')
    expect(store.error).toBeNull()
    expect(store.scanning).toBe(false)
  })

  it('a second scan while one runs is ignored and leaves the first one scanning', async () => {
    const store = useProjectsStore()
    let finishFirstScan: (result: typeof emptyScan) => void = () => undefined
    api.scanProjectDirectories.mockImplementation(() => new Promise((resolve) => (finishFirstScan = resolve)))

    const firstScan = store.scan('/code')
    expect(await store.scan('/code')).toBe(false)
    expect(store.scanning).toBe(true)

    finishFirstScan(emptyScan)
    expect(await firstScan).toBe(true)
    expect(api.scanProjectDirectories).toHaveBeenCalledOnce()
  })

  it('cancel does nothing when no scan is running', async () => {
    await useProjectsStore().cancelScan()
    expect(api.cancelScan).not.toHaveBeenCalled()
  })
})

describe('autoRunLaneHeadless', () => {
  const WORKTREE_PATH = `${PROJECT_PATH}/.worktrees/t7`
  const entry = () => {
    const ticket = getBoard(useProjectsStore().state, PROJECT_PATH).tickets[0]
    return { ticket, prompt: 'Build it.', branchName: 't7-add-the-thing' }
  }
  const storedTicket = () => getBoard(useProjectsStore().state, PROJECT_PATH).tickets[0]

  let finishRun: (result: { succeeded: boolean; output: string }) => void = () => undefined

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
    api.prepareTicketWorktrees.mockResolvedValue({ worktreePaths: [WORKTREE_PATH] })
    api.runTicketAgent.mockImplementation(
      () => new Promise((resolve) => {
        finishRun = resolve
      })
    )
  })

  it('runs each ticket headless in its worktree with the picked model and opens no tabs', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')

    const started = await store.autoRunLaneHeadless(PROJECT_PATH, 'dev', 'claude-code', 'opus', [entry()], true)

    expect(started).toBe(true)
    expect(api.autoRunLane).not.toHaveBeenCalled()
    expect(api.prepareTicketWorktrees).toHaveBeenCalledWith(PROJECT_PATH, [{ number: 7, branchName: 't7-add-the-thing' }])
    await flushLaunches()
    const [projectPath, agentId, prompt, model, sessionId, cwd] = api.runTicketAgent.mock.calls[0]
    expect([projectPath, agentId, prompt, model, cwd]).toStrictEqual([PROJECT_PATH, 'claude-code', 'Build it.', 'opus', WORKTREE_PATH])
    expect(storedTicket()).toMatchObject({ branchName: 't7-add-the-thing', worktreePath: WORKTREE_PATH })
    expect(storedTicket().agentRun).toMatchObject({ status: 'running', mode: 'headless', cwd: WORKTREE_PATH, sessionId })
    expect(store.notice).toBe('Auto Run started 1 headless run, one worktree each.')

    finishRun({ succeeded: true, output: 'done' })
    await flushLaunches()

    expect(storedTicket().agentRun).toMatchObject({ status: 'succeeded', output: 'done' })
  })

  it('frees the lane once runs start and skips a ticket whose agent is still running', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')

    await store.autoRunLaneHeadless(PROJECT_PATH, 'dev', 'claude-code', '', [entry()], false)
    await flushLaunches()
    expect(Object.values(store.autoRunning)).toStrictEqual([false])

    const secondWhileRunning = await store.autoRunLaneHeadless(PROJECT_PATH, 'dev', 'claude-code', '', [entry()], true)
    expect(secondWhileRunning).toBe(false)
    expect(store.notice).toBe('Skipped #7: agent already running in In Development')
    expect(api.prepareTicketWorktrees).not.toHaveBeenCalled()
    expect(api.runTicketAgent).toHaveBeenCalledTimes(1)

    finishRun({ succeeded: false, output: 'broke' })
    await flushLaunches()
    expect(api.runTicketAgent.mock.calls[0][5]).toBeUndefined()
    expect(storedTicket().agentRun).toMatchObject({ status: 'failed', cwd: PROJECT_PATH })
  })

  it('starts no run when worktree prep fails', async () => {
    api.prepareTicketWorktrees.mockRejectedValue(new Error('Could not fetch origin'))
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')

    const started = await store.autoRunLaneHeadless(PROJECT_PATH, 'dev', 'claude-code', '', [entry()], true)

    expect(started).toBe(false)
    expect(api.runTicketAgent).not.toHaveBeenCalled()
    expect(store.error).toBe('Could not fetch origin')
  })
})
