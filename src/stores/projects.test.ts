import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { toPlainJson } from '@/shared/plainJson'
import {
  compareLaneOrder,
  createSeedState,
  FORCE_LOCAL_MACHINE,
  getBoard,
  type ProjectRecord,
  type Project999State,
  type ScanProgress,
  type TicketAgentRun
} from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import { useProjectsStore } from '@/stores/projects'
import { api } from '@/stores/projectsApiMock'
import {
  flushLaunches,
  mockEntityWrites,
  openedInProject,
  PROJECT_PATH,
  REPO_TICKET_NUMBER,
  stateWithTicketIn
} from '@/stores/projectsStoreHarness'

vi.mock('@/services/project999Api', async () => ({
  project999Api: (await import('@/stores/projectsApiMock')).api
}))

describe('markAgentRunSeen', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
    mockEntityWrites()
  })

  const withRun = (at: string): Project999State => {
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
    expect(api.saveProjectState).not.toHaveBeenCalled()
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
    api.autoRunLane.mockImplementation(openedInProject)
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
    mockEntityWrites()
  })

  const armedStore = ({ laneFullAuto = false, ticketFullAuto = true } = {}) => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('prd')
    const prdLane = getBoard(state, PROJECT_PATH).lanes.find((lane) => lane.id === 'prd')!
    prdLane.fullAuto = laneFullAuto
    const ticket = getBoard(state, PROJECT_PATH).tickets[0]
    Object.assign(ticket, { moveToLaneId: 'dev', fullAuto: ticketFullAuto, checklist: [{ text: 'a', done: false }] })
    store.state = state
    return { store, ticket }
  }
  const storedTicket = (store: ReturnType<typeof useProjectsStore>) => store.board(PROJECT_PATH).tickets[0]

  it('moves the ticket when ▶ Run succeeds, in one write, keeping Full auto on', async () => {
    const { store, ticket } = armedStore()
    api.runTicketAgent.mockResolvedValue({ output: 'ok', succeeded: true })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(storedTicket(store)).toMatchObject({ laneId: 'dev', moveToLaneId: undefined, fullAuto: true })
    // The first write is the running record; the result and move share the second.
    expect(api.updateTicket).toHaveBeenCalledTimes(2)
    expect(api.saveProjectState).not.toHaveBeenCalled()
    expect(store.notice).toBe('Moved #7 to In Development.')
    expect(store.error).toBeNull()
    await flushLaunches()
    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
  })

  it('records a blocked ▶ Run as blocked and leaves the ticket in its lane', async () => {
    const { store, ticket } = armedStore()
    api.runTicketAgent.mockResolvedValue({ output: 'RUN STATUS: blocked — need gh', succeeded: false, blocked: true })

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude', 'prompt')

    expect(storedTicket(store).laneId).toBe('prd')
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

    expect(storedTicket(store).laneId).toBe('prd')
  })

  describe('remote ▶ Run with Next Lane rules', () => {
    const remote = { machine: 'box', remotePath: '~/app' }
    const routedStore = ({ fullAuto = true } = {}) => {
      const store = useProjectsStore()
      const state = stateWithTicketIn('prd')
      const prdLane = getBoard(state, PROJECT_PATH).lanes.find((lane) => lane.id === 'prd')!
      Object.assign(prdLane, { nextLaneId: 'dev', nextLaneRules: [{ rule: 'needs rethinking', laneId: 'idea' }] })
      const ticket = getBoard(state, PROJECT_PATH).tickets[0]
      ticket.fullAuto = fullAuto
      store.state = state
      return { store, ticket }
    }
    const runRemotely = async (store: ReturnType<typeof useProjectsStore>, output: string, result = { succeeded: true }) => {
      api.runTicketAgent.mockResolvedValue({ output, ...result })
      await store.runTicketAgent(PROJECT_PATH, storedTicket(store), 'claude', 'prompt', { remote })
    }

    it('moves to the reported routed lane instead of the default Next Lane', async () => {
      const { store } = routedStore()
      await runRemotely(store, 'done\nNEXT LANE: idea\nRUN STATUS: done')
      expect(storedTicket(store).laneId).toBe('idea')
      expect(api.updateTicket).toHaveBeenCalledTimes(2)
    })

    it.each([
      ['an unknown id', 'NEXT LANE: shipping'],
      ['a missing line', 'done']
    ])('falls back to the default Next Lane on %s', async (_case, output) => {
      const { store } = routedStore()
      await runRemotely(store, output)
      expect(storedTicket(store).laneId).toBe('dev')
    })

    it.each([
      ['blocked', { succeeded: false, blocked: true }],
      ['failed', { succeeded: false }]
    ])('writes nothing for a %s run', async (_case, result) => {
      const { store } = routedStore()
      await runRemotely(store, 'NEXT LANE: idea', result)
      expect(storedTicket(store).laneId).toBe('prd')
      expect(storedTicket(store).moveToLaneId).toBeUndefined()
    })

    it('writes nothing when the ticket was dragged out of the run lane mid-run', async () => {
      const { store } = routedStore()
      api.runTicketAgent.mockImplementation(async () => {
        storedTicket(store).laneId = 'dev'
        return { output: 'NEXT LANE: idea', succeeded: true }
      })
      await store.runTicketAgent(PROJECT_PATH, storedTicket(store), 'claude', 'prompt', { remote })
      expect(storedTicket(store).laneId).toBe('dev')
      expect(storedTicket(store).moveToLaneId).toBeUndefined()
    })

    it('ignores the line on a local run', async () => {
      const { store } = routedStore()
      api.runTicketAgent.mockResolvedValue({ output: 'NEXT LANE: idea', succeeded: true })
      await store.runTicketAgent(PROJECT_PATH, storedTicket(store), 'claude', 'prompt')
      expect(storedTicket(store).laneId).toBe('dev')
    })

    it('sets the target without moving a ticket or turning Full auto on when Full auto is off', async () => {
      const { store } = routedStore({ fullAuto: false })
      await runRemotely(store, 'NEXT LANE: idea')
      expect(storedTicket(store)).toMatchObject({ laneId: 'prd', moveToLaneId: 'idea' })
      expect(storedTicket(store).fullAuto).toBeFalsy()
    })
  })

  it('moves on a checklist ticked done in this window, and full auto hands the move off', async () => {
    const { store } = armedStore()

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { checklist: [{ text: 'a', done: true }] })
    await flushLaunches()

    expect(storedTicket(store).laneId).toBe('dev')
    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    expect(api.refreshProjectState).not.toHaveBeenCalled()
    expect(api.getProjectState).not.toHaveBeenCalled()
  })

  it('leaves a completed ticket with Full auto off in its Full auto lane', async () => {
    const { store } = armedStore({ laneFullAuto: true, ticketFullAuto: false })

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { checklist: [{ text: 'a', done: true }] })
    await flushLaunches()

    expect(storedTicket(store)).toMatchObject({ laneId: 'prd', readyLaneId: 'prd' })
    expect(api.autoRunLane).not.toHaveBeenCalled()
  })

  it('moves on a checklist an agent completed in the DB, picked up by refresh', async () => {
    const { store } = armedStore()
    const fresh: Project999State = JSON.parse(JSON.stringify(store.state))
    getBoard(fresh, PROJECT_PATH).tickets[0].checklist = [{ text: 'a', done: true }]
    api.refreshProjectState.mockResolvedValue(fresh)

    await store.refresh()

    expect(storedTicket(store)).toMatchObject({ laneId: 'dev', fullAuto: true })
    expect(api.updateTicket).toHaveBeenCalledTimes(1)
    expect(api.updateTicket.mock.calls[0][1]).toMatchObject({ laneId: 'dev' })
    expect(api.saveProjectState).not.toHaveBeenCalled()
    await flushLaunches()
  })
})

describe('dropTickets', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockEntityWrites()
  })

  const stateWithThreeTickets = (): Project999State => {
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

    expect(api.saveProjectState).not.toHaveBeenCalled()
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

  it('shows a refused write without the IPC prefix', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    api.updateTicket.mockRejectedValue(new Error("Error invoking remote method 'ticket:update': Error: Restore is unavailable."))

    await store.updateTicket(PROJECT_PATH, 'ticket-1', { title: 'Retitled' })

    expect(store.error).toBe('Restore is unavailable.')
  })

  it('scans and board preferences still save the whole state', async () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
    api.scanProjectDirectories.mockResolvedValue({ snapshot: { projects: [] }, failures: [] })
    const expectedPreferences = toPlainJson({ ...store.boardPreferences(PROJECT_PATH), hiddenLaneIds: ['idea'] })

    await store.saveBoardPreferences(PROJECT_PATH, { ...expectedPreferences, hiddenLaneIds: ['idea'] })
    await store.scan('/code')

    expect(api.saveProjectState).toHaveBeenCalledTimes(2)
    const [[preferencesSave], [scanSave]] = api.saveProjectState.mock.calls
    expect(preferencesSave.boardPreferences[PROJECT_PATH]).toEqual(expectedPreferences)
    expect(scanSave.scanDirectories).toContain('/code')
  })
})

describe('scan progress and cancel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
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
    expect(api.saveProjectState).toHaveBeenCalledOnce()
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
    expect(api.saveProjectState).not.toHaveBeenCalled()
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

describe('load', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.terminalTabsAlive.mockResolvedValue([])
  })

  it('hands the database the app opened to every ticket prompt', async () => {
    api.getProjectState.mockResolvedValue(stateWithTicketIn('dev'))
    const store = useProjectsStore()

    await store.load()

    const [ticket] = getBoard(store.state, PROJECT_PATH).tickets
    expect(store.promptContextFor(ticket, PROJECT_PATH).databasePath).toBe('/tmp/x y/project999.sqlite')
  })

  it('learns the database from a refresh that lands before load', async () => {
    api.refreshProjectState.mockResolvedValue(stateWithTicketIn('dev'))
    const store = useProjectsStore()

    await store.refresh()

    expect(store.databasePath).toBe('/tmp/x y/project999.sqlite')
  })

  it('still loads the boards when the database path is unavailable', async () => {
    api.getProjectState.mockResolvedValue(stateWithTicketIn('dev'))
    api.getDatabasePath.mockRejectedValueOnce(new Error('no handler'))
    const store = useProjectsStore()

    await store.load()

    expect(store.loaded).toBe(true)
    expect(store.databasePath).toBeUndefined()
  })
})

describe('Auto Run on a remote machine', () => {
  const SESSION_ID = '0b9c3f9e-7d1a-4c2b-9e5f-1a2b3c4d5e6f'
  const MACHINE = 'saved:vps-1'
  const REMOTE_PATHS = { [MACHINE]: '~/repo' }
  const MACHINE_SETTINGS = {
    machines: [{ id: 'vps-1', name: 'Hetzner box', host: '203.0.113.7' }],
    sshConfigPath: '',
    configHosts: ['box'],
    remoteRepoPaths: { [PROJECT_PATH]: { [MACHINE]: '~/repo' } }
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
    api.listMachines.mockResolvedValue(MACHINE_SETTINGS)
    mockEntityWrites()
  })

  const storeWithDevTicket = () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    const ticket = getBoard(store.state, PROJECT_PATH).tickets[0]
    const launch = { number: ticket.number, branchName: 't7-add', command: 'claude', title: '7-In-Development', machine: MACHINE }
    const entry = { ticket, launch, agentId: 'claude', sessionId: SESSION_ID }
    return { store, entry }
  }
  const storedRun = (store: ReturnType<typeof useProjectsStore>) => getBoard(store.state, PROJECT_PATH).tickets[0].agentRun

  it('records the remote worktree on the run, never as a local ticket worktree', async () => {
    const { store, entry } = storeWithDevTicket()
    const worktreePath = '/home/me/repo/.worktrees/t7'
    api.autoRunLane.mockResolvedValue({ runDirectories: [worktreePath] })

    await store.autoRunLane(PROJECT_PATH, 'dev', 'iterm2', 'iTerm2', [entry], true, undefined, '', REMOTE_PATHS)

    expect(api.autoRunLane).toHaveBeenCalledWith(PROJECT_PATH, 'iterm2', [entry.launch], true, undefined, '', REMOTE_PATHS, undefined)
    expect(storedRun(store)).toMatchObject({ host: MACHINE, cwd: worktreePath, status: 'running' })
    const ticket = getBoard(store.state, PROJECT_PATH).tickets[0]
    expect(ticket.worktreePath).toBeUndefined()
    expect(ticket.branchName).toBe('t7-add')
  })

  it('sends the orchestrator machine to main and names it in the notice (#165)', async () => {
    const { store, entry } = storeWithDevTicket()
    await useMachinesStore().load()
    const orchestrator = { command: 'claude watch', title: 'AUTORUN-ORCHESTRATOR-DEV' }
    api.autoRunLane.mockResolvedValue({ runDirectories: [PROJECT_PATH] })

    await store.autoRunLane(PROJECT_PATH, 'dev', 'iterm2', 'iTerm2', [entry], false, orchestrator, MACHINE, REMOTE_PATHS)

    expect(api.autoRunLane).toHaveBeenCalledWith(PROJECT_PATH, 'iterm2', [entry.launch], false, orchestrator, MACHINE, REMOTE_PATHS, undefined)
    expect(store.notice).toContain('plus an orchestrator tab on Hetzner box')
  })

  it('runs in the remote repository root when worktrees are off', async () => {
    const { store, entry } = storeWithDevTicket()
    api.autoRunLane.mockResolvedValue({ runDirectories: ['/home/me/repo'] })

    await store.autoRunLane(PROJECT_PATH, 'dev', 'iterm2', 'iTerm2', [entry], false, undefined, '', REMOTE_PATHS)

    expect(storedRun(store)).toMatchObject({ host: MACHINE, cwd: '/home/me/repo' })
    expect(getBoard(store.state, PROJECT_PATH).tickets[0].worktreePath).toBeUndefined()
  })

  it('leaves no ticket running when the machine cannot be reached', async () => {
    const { store, entry } = storeWithDevTicket()
    api.autoRunLane.mockRejectedValue(new Error('Cannot reach Hetzner box over SSH: timed out'))

    await store.autoRunLane(PROJECT_PATH, 'dev', 'iterm2', 'iTerm2', [entry], true, undefined, '', REMOTE_PATHS)

    expect(storedRun(store)).toMatchObject({ status: 'failed', output: 'Cannot reach Hetzner box over SSH: timed out' })
    expect(store.error).toBe('Cannot reach Hetzner box over SSH: timed out')
  })

  it('resumes a remote run on the machine it ran on', async () => {
    const { store } = storeWithDevTicket()
    const ticket = getBoard(store.state, PROJECT_PATH).tickets[0]
    ticket.agentRun = {
      at: '2026-01-01T00:00:00.000Z',
      laneId: 'dev',
      output: '',
      status: 'interrupted',
      mode: 'terminal',
      sessionId: SESSION_ID,
      cwd: '/home/me/repo',
      agentId: 'claude',
      terminalId: 'iterm2',
      host: MACHINE
    }
    api.openProjectIn.mockResolvedValue({ ok: true, appLabel: 'iTerm2', ranCommand: 'ssh' })

    await store.resumeTicketAgent(PROJECT_PATH, ticket)

    const resumeCommand = expect.stringContaining("cd '/home/me/repo' && ")
    const remote = { machine: MACHINE }
    expect(api.openProjectIn).toHaveBeenCalledWith(PROJECT_PATH, 'iterm2', resumeCommand, expect.any(String), remote)
    expect(storedRun(store)).toMatchObject({ status: 'running', host: MACHINE })
  })

  it('records a remote headless run against its machine and remote repo', async () => {
    const { store } = storeWithDevTicket()
    const ticket = getBoard(store.state, PROJECT_PATH).tickets[0]
    api.runTicketAgent.mockResolvedValue({ succeeded: true, output: 'done', attempts: 1 })
    const remote = { machine: MACHINE, remotePath: '~/repo' }

    await store.runTicketAgent(PROJECT_PATH, ticket, 'claude-code', 'prompt', { remote })

    const [, , , , , cwd, sentRemote] = api.runTicketAgent.mock.calls[0]
    expect(cwd).toBeUndefined()
    expect(sentRemote).toEqual(remote)
    expect(storedRun(store)).toMatchObject({ status: 'succeeded', host: MACHINE, cwd: 'repo', mode: 'headless' })
  })

  const handOffToRemoteLane = async (laneMachine: string, lastRunMachine?: string) => {
    const withRemoteDevLane = (laneId: string) => {
      const state = stateWithTicketIn(laneId)
      Object.assign(state.boards![PROJECT_PATH].lanes[2], { autoRunHost: laneMachine })
      const lastRun = { at: '2026-12-04T00:00:00.000Z', laneId: 'prd', output: '', status: 'succeeded', host: lastRunMachine }
      if (lastRunMachine) getBoard(state, PROJECT_PATH).tickets[0].agentRun = lastRun as TicketAgentRun
      return state
    }
    const store = useProjectsStore()
    store.state = withRemoteDevLane('prd')
    api.refreshProjectState.mockResolvedValue(withRemoteDevLane('dev'))
    api.autoRunLane.mockImplementation(openedInProject)
    await store.refresh()
    await flushLaunches()
    return store
  }

  it("hands off to a remote lane on the lane's machine, with its remembered path", async () => {
    const store = await handOffToRemoteLane(MACHINE)

    expect(api.autoRunLane).toHaveBeenCalledTimes(1)
    const [, , launches, , orchestrator, orchestratorMachine, remotePaths] = api.autoRunLane.mock.calls[0]
    expect(orchestratorMachine).toBe('')
    expect(launches[0].machine).toBe(MACHINE)
    expect(launches[0].command).toContain('Running on Hetzner box')
    expect(remotePaths).toEqual(REMOTE_PATHS)
    expect(orchestrator).toBeDefined()
    expect(store.notice).toBe('Full auto: #7 → In Development')
  })

  it('keeps a ticket on the machine it last ran on when the next lane has no machine', async () => {
    await handOffToRemoteLane('', MACHINE)

    const [, , launches, , , , remotePaths] = api.autoRunLane.mock.calls[0]
    expect(launches[0].machine).toBe(MACHINE)
    expect(remotePaths).toEqual(REMOTE_PATHS)
  })

  it("runs locally when the next lane forces Local, wherever the ticket last ran", async () => {
    await handOffToRemoteLane(FORCE_LOCAL_MACHINE, MACHINE)

    const [, , launches] = api.autoRunLane.mock.calls[0]
    expect(launches[0].machine).toBeUndefined()
  })

  it('runs locally when the machine the ticket last ran on is gone', async () => {
    await handOffToRemoteLane('', 'saved:removed')

    const [, , launches] = api.autoRunLane.mock.calls[0]
    expect(launches[0].machine).toBeUndefined()
  })

  it('starts nothing anywhere when the handoff machine is missing', async () => {
    const store = await handOffToRemoteLane('saved:removed')

    expect(api.autoRunLane).not.toHaveBeenCalled()
    expect(store.error).toBe('Full auto did not start #7: Unknown machine: saved:removed')
    expect(getBoard(store.state, PROJECT_PATH).tickets[0].agentRun).toBeUndefined()
  })
})

describe('boardRunningItems', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('names nothing while the board is idle', () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual([])
    expect(store.boardAgentsRunning(PROJECT_PATH)).toBe(false)
  })

  it('names a ticket whose agent is running', () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    store.agentRunning = { 'ticket-1': true }
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual(['#7 Add the thing'])
    expect(store.boardAgentsRunning(PROJECT_PATH)).toBe(true)
  })

  it('drops a trailing period from a ticket title so the list reads cleanly', () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('dev')
    getBoard(state, PROJECT_PATH).tickets[0].title = 'Add the thing.'
    store.state = state
    store.agentRunning = { 'ticket-1': true }
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual(['#7 Add the thing'])
  })

  it('names a ticket once when both run sources report it', () => {
    const store = useProjectsStore()
    const state = stateWithTicketIn('dev')
    const [ticket] = getBoard(state, PROJECT_PATH).tickets
    ticket.agentRun = { at: '2026-01-01T00:00:00.000Z', laneId: 'dev', output: '', succeeded: false, status: 'running' }
    store.state = state
    store.agentRunning = { 'ticket-1': true }
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual(['#7 Add the thing'])
  })

  it('names a lane that is launching on this board only', () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('idea')
    store.autoRunning = { [`${PROJECT_PATH}\nprd`]: true, '/code/other\ndev': true, [`${PROJECT_PATH}\ndev`]: false }
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual(['PRD lane (starting)'])
  })

  it('names launching lanes before running tickets', () => {
    const store = useProjectsStore()
    store.state = stateWithTicketIn('dev')
    store.agentRunning = { 'ticket-1': true }
    store.autoRunning = { [`${PROJECT_PATH}\nprd`]: true }
    expect(store.boardRunningItems(PROJECT_PATH)).toStrictEqual(['PRD lane (starting)', '#7 Add the thing'])
  })
})
