import { describe, expect, it } from 'vitest'

import {
  createSeedState
} from './projects'
import {
  type SwimLane,
  type Ticket
} from './tickets'
import {
  addTicketToBoard,
  boardLaneColumns,
  cloneTicketOnBoard,
  createDefaultBoard,
  currentLaneOf,
  getBoard,
  getUnassignedLane,
  keepParkedLaneIds,
  laneColumns,
  lanePlacementIn,
  nextTicketNumber,
  normalizeBoard,
  placeLaneInBoard,
  removeLaneFromBoard,
  UNASSIGNED_LANE_ID,
  updateLaneInBoard,
  activeWorkflowTickets,
  workflowBlockedTitle,
  workflowMoveBlock,
  workflowNameProblem,
  workflowOfTicket,
  workflowTicketCount,
  type LanePlacement,
  type ProjectBoard,
  type WorkflowSummary
} from './board'
import {
  syncGithubIssuesToBoard,
  type GithubIssue
} from './github'
import {
  boardWrites
} from './boardWrites'

const workflowSummary = (id: string, name: string, laneIds: string[]): WorkflowSummary => ({
  id,
  name,
  lanes: laneIds.map((laneId) => ({ id: laneId, name: laneId })),
  unsaved: false
})

const ticketIn = (id: string, laneId: string): Ticket => ({
  id,
  number: id.charCodeAt(0),
  laneId,
  title: id,
  description: '',
  createdAt: '2026-01-01T00:00:00.000Z'
})

const boardWithTickets = (): ProjectBoard => ({
  lanes: [
    { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' },
    { id: 'prd', name: 'PRD', agentPrompt: 'Write a PRD with goals and acceptance criteria.', agentFilePath: '' }
  ],
  tickets: [
    { id: 'a', number: 1, laneId: 'idea', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'b', number: 2, laneId: 'prd', title: 'B', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
  ]
})

describe('removeLaneFromBoard', () => {
  it('moves the deleted lane\'s tickets to the unassigned column, keeping the rest put', () => {
    const board = removeLaneFromBoard(boardWithTickets(), 'idea')
    expect(board.lanes.map((lane) => lane.id)).toEqual(['prd'])
    expect(board.tickets.map((ticket) => ticket.laneId)).toEqual([UNASSIGNED_LANE_ID, 'prd'])
  })

  it('keeps the tickets when the last lane is removed', () => {
    const single: ProjectBoard = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [
        { id: 'a', number: 1, laneId: 'idea', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
      ]
    }
    const board = removeLaneFromBoard(single, 'idea')
    expect(board.lanes).toEqual([])
    expect(board.tickets.map((ticket) => ticket.laneId)).toEqual([UNASSIGNED_LANE_ID])
  })

  it('leaves lanes and tickets alone when the id matches nothing', () => {
    const board = boardWithTickets()
    expect(removeLaneFromBoard(board, 'nope')).toEqual(board)
  })
})

describe('stacked lanes', () => {
  const lane = (id: string, stacksBelowPrevious?: boolean): SwimLane => ({
    id,
    name: id,
    agentPrompt: '',
    agentFilePath: '',
    stacksBelowPrevious
  })
  const isStackedId = (id: string) => id.endsWith('^')
  const boardOf = (...laneIds: string[]): ProjectBoard => ({
    lanes: laneIds.map((id) => lane(id.replace('^', ''), isStackedId(id) || undefined)),
    tickets: []
  })
  const layout = (board: ProjectBoard) =>
    laneColumns(board.lanes).map((column) => column.map((entry) => entry.id).join('/'))
  const stackFlags = (board: ProjectBoard) => board.lanes.map((entry) => Boolean(entry.stacksBelowPrevious))

  describe('laneColumns', () => {
    it('gives every lane its own column when nothing is stacked', () => {
      expect(layout(boardOf('a', 'b', 'c'))).toEqual(['a', 'b', 'c'])
    })

    it('groups a stacked lane with the lane before it', () => {
      expect(layout(boardOf('a', 'b^', 'c', 'd^', 'e^'))).toEqual(['a/b', 'c/d/e'])
    })

    it('ignores the flag on the first lane', () => {
      expect(layout(boardOf('a^', 'b'))).toEqual(['a', 'b'])
    })

    it('keeps the rest of a stack together when one of its lanes is hidden', () => {
      const board = boardOf('a', 'gh^', 'b^', 'c')
      const visibleColumns = laneColumns(board.lanes)
        .map((column) => column.filter((entry) => entry.id !== 'gh'))
        .filter((column) => column.length > 0)
      expect(visibleColumns.map((column) => column.map((entry) => entry.id))).toEqual([['a', 'b'], ['c']])
    })
  })

  describe('placeLaneInBoard', () => {
    it('stacks a lane below another', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b', 'c'), 'c', { kind: 'stack', anchorLaneId: 'a', side: 'below' })
      expect(layout(placed)).toEqual(['a/c', 'b'])
    })

    it('stacks a lane below the anchor, not below its whole stack', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b^', 'c'), 'c', { kind: 'stack', anchorLaneId: 'a', side: 'below' })
      expect(layout(placed)).toEqual(['a/c/b'])
    })

    it('stacks a lane above another, taking over its column start', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b', 'c'), 'c', { kind: 'stack', anchorLaneId: 'b', side: 'above' })
      expect(layout(placed)).toEqual(['a', 'c/b'])
      expect(stackFlags(placed)).toEqual([false, false, true])
    })

    it('stacks above the first lane and keeps the first lane flag clear', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b'), 'b', { kind: 'stack', anchorLaneId: 'a', side: 'above' })
      expect(layout(placed)).toEqual(['b/a'])
      expect(stackFlags(placed)).toEqual([false, true])
    })

    it('un-stacks a lane into its own column', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b^', 'c'), 'b', { kind: 'column', beforeLaneId: 'c' })
      expect(layout(placed)).toEqual(['a', 'b', 'c'])
      expect(stackFlags(placed)).toEqual([false, false, false])
    })

    it('makes the next lane the column start when the top of a stack leaves', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b', 'c^', 'd^'), 'b', { kind: 'column', beforeLaneId: 'a' })
      expect(layout(placed)).toEqual(['b', 'a', 'c/d'])
    })

    it('clears the flag when the first lane leaves its stack', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b^', 'c'), 'a', { kind: 'column', beforeLaneId: null })
      expect(layout(placed)).toEqual(['b', 'c', 'a'])
      expect(stackFlags(placed)).toEqual([false, false, false])
    })

    it('lands before the top of a stack when the column anchor is stacked', () => {
      const placed = placeLaneInBoard(boardOf('a', 'b', 'c^'), 'a', { kind: 'column', beforeLaneId: 'c' })
      expect(layout(placed)).toEqual(['a', 'b/c'])
    })

    it('never stacks with No status', () => {
      const board = boardOf('a', 'b')
      expect(placeLaneInBoard(board, 'b', { kind: 'stack', anchorLaneId: UNASSIGNED_LANE_ID, side: 'below' })).toBe(board)
    })

    it('returns the same board when the lane already sits there', () => {
      const board = boardOf('a', 'b^', 'c')
      expect(placeLaneInBoard(board, 'b', { kind: 'stack', anchorLaneId: 'a', side: 'below' })).toBe(board)
      expect(placeLaneInBoard(board, 'a', { kind: 'stack', anchorLaneId: 'b', side: 'above' })).toBe(board)
      expect(placeLaneInBoard(board, 'b', { kind: 'stack', anchorLaneId: 'b', side: 'above' })).toBe(board)
      expect(placeLaneInBoard(board, 'c', { kind: 'column', beforeLaneId: null })).toBe(board)
    })

    it('treats a stale flag on the first lane as a column start', () => {
      const board = boardOf('b^', 'c')
      expect(placeLaneInBoard(board, 'c', { kind: 'column', beforeLaneId: null })).toBe(board)
      const placed = placeLaneInBoard(board, 'c', { kind: 'column', beforeLaneId: 'b' })
      expect(layout(placed)).toEqual(['c', 'b'])
    })

    it('keeps the rest of a stack in its column when its top lane is removed', () => {
      expect(layout(removeLaneFromBoard(boardOf('x', 'a', 'b^'), 'a'))).toEqual(['x', 'b'])
      expect(stackFlags(removeLaneFromBoard(boardOf('a', 'b^', 'c'), 'a'))).toEqual([false, false])
    })

    it('restores the original layout from the placement read before the move', () => {
      const cases: Array<[string[], string, LanePlacement]> = [
        [['a', 'b^', 'c'], 'b', { kind: 'column', beforeLaneId: null }],
        [['a', 'b^', 'c^', 'd'], 'a', { kind: 'column', beforeLaneId: 'd' }],
        [['a', 'b', 'c'], 'b', { kind: 'stack', anchorLaneId: 'c', side: 'below' }]
      ]
      for (const [laneIds, laneId, placement] of cases) {
        const board = boardOf(...laneIds)
        const originalPlacement = lanePlacementIn(board.lanes, laneId)
        const restored = placeLaneInBoard(placeLaneInBoard(board, laneId, placement), laneId, originalPlacement)
        expect(layout(restored)).toEqual(layout(board))
        expect(stackFlags(restored)).toEqual(stackFlags(board))
      }
    })
  })
})

describe('placeLaneInBoard as a column move', () => {
  const lane = (id: string): SwimLane => ({ id, name: id, agentPrompt: '', agentFilePath: '' })
  const boardOf = (...laneIds: string[]): ProjectBoard => ({
    lanes: laneIds.map(lane),
    tickets: [
      { id: 't', number: 1, laneId: 'c', title: 'T', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
    ]
  })
  const laneOrder = (board: ProjectBoard) => board.lanes.map((entry) => entry.id)

  it('moves a lane left, before an earlier lane', () => {
    expect(laneOrder(placeLaneInBoard(boardOf('a', 'b', 'c'), 'c', { kind: 'column', beforeLaneId: 'a' }))).toEqual(['c', 'a', 'b'])
  })

  it('moves a lane right, before a later lane', () => {
    expect(laneOrder(placeLaneInBoard(boardOf('a', 'b', 'c', 'd'), 'a', { kind: 'column', beforeLaneId: 'c' }))).toEqual(['b', 'a', 'c', 'd'])
  })

  it('moves a lane to the end when there is no anchor', () => {
    expect(laneOrder(placeLaneInBoard(boardOf('a', 'b', 'c'), 'a', { kind: 'column', beforeLaneId: null }))).toEqual(['b', 'c', 'a'])
  })

  it('keeps a hidden lane in its slot when the view only sees the others', () => {
    // The view sees [a, b, c]; gh is hidden. Dropping c before a must not
    // displace gh, which an index-based move would.
    expect(laneOrder(placeLaneInBoard(boardOf('gh', 'a', 'b', 'c'), 'c', { kind: 'column', beforeLaneId: 'a' }))).toEqual(['gh', 'c', 'a', 'b'])
  })

  it('puts the lane first when dropped before No status', () => {
    expect(laneOrder(placeLaneInBoard(boardOf('a', 'b', 'c'), 'c', { kind: 'column', beforeLaneId: UNASSIGNED_LANE_ID }))).toEqual(['c', 'a', 'b'])
  })

  it('returns the same board when nothing would move', () => {
    const board = boardOf('a', 'b', 'c')
    expect(placeLaneInBoard(board, 'b', { kind: 'column', beforeLaneId: 'b' })).toBe(board)
    expect(placeLaneInBoard(board, 'b', { kind: 'column', beforeLaneId: 'c' })).toBe(board)
    expect(placeLaneInBoard(board, 'c', { kind: 'column', beforeLaneId: null })).toBe(board)
    expect(placeLaneInBoard(board, 'nope', { kind: 'column', beforeLaneId: 'a' })).toBe(board)
    expect(placeLaneInBoard(board, UNASSIGNED_LANE_ID, { kind: 'column', beforeLaneId: 'a' })).toBe(board)
  })

  it('leaves tickets where they are', () => {
    const board = boardOf('a', 'b', 'c')
    expect(placeLaneInBoard(board, 'c', { kind: 'column', beforeLaneId: 'a' }).tickets).toBe(board.tickets)
  })
})

describe('getBoard', () => {
  it('returns default lanes for a project that has no board yet', () => {
    const board = getBoard(createSeedState(), '/Users/example/Projects/sample-app')
    expect(board.lanes.map((lane) => lane.name)).toEqual(createDefaultBoard().lanes.map((lane) => lane.name))
    expect(board.tickets).toEqual([])
  })
})

describe('createDefaultBoard', () => {
  it('gives the same lane ids on every call so unsaved boards stay stable', () => {
    expect(createDefaultBoard().lanes.map((lane) => lane.id)).toEqual(
      createDefaultBoard().lanes.map((lane) => lane.id)
    )
  })
})

describe('normalizeBoard', () => {
  it('re-homes tickets whose lane no longer exists', () => {
    const orphaned: ProjectBoard = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [
        { id: 'a', number: 1, laneId: 'gone', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
      ]
    }
    expect(normalizeBoard(orphaned).tickets[0].laneId).toBe(UNASSIGNED_LANE_ID)
  })

  it('parks a deleted lane’s tickets when another workflow may still hold the lane', () => {
    const board: ProjectBoard = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [{ id: 'a', number: 1, laneId: 'idea', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' }]
    }
    const withWorkflows = {
      ...board,
      workflows: [workflowSummary('default', 'Development Workflow', ['idea']), workflowSummary('w2', 'Hotfix', [])]
    }
    expect(removeLaneFromBoard(board, 'idea').tickets[0].laneId).toBe(UNASSIGNED_LANE_ID)
    expect(removeLaneFromBoard(withWorkflows, 'idea').tickets[0].laneId).toBe('idea')
  })

  it('hides a ticket whose lane only an inactive workflow holds, and orphans one no workflow holds', () => {
    const board: ProjectBoard = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [
        ticketIn('on-board', 'idea'),
        ticketIn('hidden', 'qa'),
        ticketIn('orphan', 'gone')
      ],
      workflows: [workflowSummary('dev', 'Dev', ['idea']), workflowSummary('ops', 'Ops', ['idea', 'qa'])],
      activeWorkflowId: 'dev'
    }
    const normalized = normalizeBoard(board)
    expect(normalized.tickets.map((ticket) => ticket.laneId)).toEqual(['idea', 'qa', UNASSIGNED_LANE_ID])
    expect(activeWorkflowTickets(normalized).map((ticket) => ticket.id)).toEqual(['on-board', 'orphan'])
  })
})

describe('workflow ticket helpers', () => {
  const board: ProjectBoard = {
    lanes: [
      { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' },
      { id: 'dev', name: 'Dev', agentPrompt: '', agentFilePath: '' }
    ],
    tickets: [ticketIn('a', 'idea'), ticketIn('b', 'idea'), ticketIn('c', 'qa'), ticketIn('d', UNASSIGNED_LANE_ID)],
    workflows: [
      workflowSummary('main', 'Main', ['idea']),
      workflowSummary('ops', 'Ops', ['idea', 'qa']),
      workflowSummary('blank', 'Blank', [])
    ],
    activeWorkflowId: 'main'
  }
  const [main, ops, blank] = board.workflows!

  it('counts a shared lane’s tickets in every workflow holding it, reading live lanes for the active one', () => {
    expect(workflowTicketCount(board, main)).toBe(2)
    expect(workflowTicketCount(board, ops)).toBe(3)
    expect(workflowTicketCount(board, blank)).toBe(0)
  })

  it('places a ticket in the active workflow first, else the first holding its lane, else none', () => {
    expect(workflowOfTicket(board, ticketIn('a', 'idea'))?.id).toBe('main')
    expect(workflowOfTicket(board, ticketIn('c', 'qa'))?.id).toBe('ops')
    expect(workflowOfTicket(board, ticketIn('d', UNASSIGNED_LANE_ID))).toBeUndefined()
  })

  it('blocks moving to a workflow that already holds the lane or has no lanes', () => {
    const ticket = ticketIn('a', 'dev')
    expect(workflowMoveBlock(board, main, ticket)).toBe('holdsTicketLane')
    expect(workflowMoveBlock(board, ops, ticket)).toBeUndefined()
    expect(workflowMoveBlock(board, blank, ticket)).toBe('hasNoLanes')
  })

  it('requires a workflow name that no other workflow uses, ignoring case and spaces', () => {
    const existing = [{ id: 'default', name: 'Development Workflow' }]
    expect(workflowNameProblem('  ', existing)).toBe('Name the workflow.')
    expect(workflowNameProblem(' development workflow ', existing)).toBe('A workflow with that name already exists.')
    expect(workflowNameProblem('Hotfix', existing)).toBe('')
  })

  it('writes no lane change for a ticket parked in another workflow’s lane', () => {
    const parked: ProjectBoard = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [
        { id: 'a', number: 1, laneId: 'qa', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'b', number: 2, laneId: 'qa', title: 'B', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
      ]
    }
    const normalized = normalizeBoard(parked)
    const edited = {
      ...normalized,
      tickets: normalized.tickets.map((ticket) => (ticket.id === 'a' ? { ...ticket, title: 'A2' } : { ...ticket, laneId: 'idea' }))
    }
    const kept = keepParkedLaneIds(parked, edited)
    expect(kept.tickets.map((ticket) => ticket.laneId)).toEqual(['qa', 'idea'])
    expect(boardWrites(parked, kept).map((write) => write.kind === 'ticket:update' && write.patch)).toEqual([
      { title: 'A2', updatedAt: undefined },
      { laneId: 'idea', updatedAt: undefined }
    ])
  })

  it('leaves a board whose tickets all have real lanes untouched', () => {
    const board = boardWithTickets()
    expect(normalizeBoard(board)).toBe(board)
  })
})

const removeLaneByReference = (board: ProjectBoard, lane: { id: string }) => removeLaneFromBoard(board, lane.id)

describe('cloning a ticket', () => {
  const original: Ticket = {
    id: 'b',
    number: 2,
    laneId: 'prd',
    title: ' Build it ',
    description: 'Spec',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    labels: ['feature'],
    assigneeId: 'u1',
    checklist: [{ text: 'Step', done: true }],
    agentId: 'claude',
    model: 'opus',
    fullAuto: true,
    externalLinks: ['https://example.com/doc'],
    externalId: 'github:9',
    externalUrl: 'https://github.com/o/r/issues/9',
    moveToLaneId: 'idea',
    moveRules: 'tests pass',
    moveRulesPassedLaneId: 'prd',
    readyLaneId: 'prd',
    version: '1.2.0',
    branchName: 't2-build',
    worktreePath: '/wt/t2',
    pullRequestUrl: 'https://github.com/o/r/pull/3',
    pullRequestState: 'open',
    pullRequestMergedAt: '2026-01-03T00:00:00.000Z',
    agentRun: { at: '2026-01-02T00:00:00.000Z', laneId: 'prd', output: 'done' },
    images: ['/attachments/b/x.png'],
    laneVisits: [{ laneId: 'prd', enteredAt: '2026-01-01T00:00:00.000Z' }]
  }
  const boardWithOriginal = (): ProjectBoard => ({ ...boardWithTickets(), tickets: [boardWithTickets().tickets[0], original] })
  const cloneOf = (board: ProjectBoard) => board.tickets.find((ticket) => ticket.id === 'clone')

  it('adds the clone with the next number, same lane and a CLONE OF title', () => {
    const clone = cloneOf(cloneTicketOnBoard(boardWithOriginal(), 'b', 'clone'))
    expect(clone).toMatchObject({ number: 3, laneId: 'prd', title: 'CLONE OF T#2 Build it' })
    expect(clone?.createdAt).not.toBe(original.createdAt)
  })

  it('copies metadata, Full auto included, but not branch, worktree, PR, run, import key or images', () => {
    const clone = cloneOf(cloneTicketOnBoard(boardWithOriginal(), 'b', 'clone'))
    expect(clone).toMatchObject({
      description: 'Spec',
      labels: ['feature'],
      assigneeId: 'u1',
      checklist: [{ text: 'Step', done: true }],
      agentId: 'claude',
      model: 'opus',
      fullAuto: true,
      externalLinks: ['https://example.com/doc'],
      externalUrl: original.externalUrl,
      moveToLaneId: 'idea',
      moveRules: 'tests pass',
      version: '1.2.0'
    })
    const resetFields = [
      'updatedAt',
      'branchName',
      'worktreePath',
      'pullRequestUrl',
      'pullRequestState',
      'pullRequestMergedAt',
      'agentRun',
      'externalId',
      'images',
      'moveRulesPassedLaneId',
      'readyLaneId',
      'laneVisits'
    ] as const
    for (const field of resetFields) expect(clone?.[field]).toBeUndefined()
  })

  it('deep copies the checklist so ticking one ticket leaves the other alone', () => {
    const clone = cloneOf(cloneTicketOnBoard(boardWithOriginal(), 'b', 'clone'))
    expect(clone?.checklist?.[0]).not.toBe(original.checklist?.[0])
    expect(clone?.labels).not.toBe(original.labels)
  })

  it('leaves the original untouched and ignores an unknown source', () => {
    const board = boardWithOriginal()
    expect(cloneTicketOnBoard(board, 'b', 'clone').tickets[1]).toBe(original)
    expect(cloneTicketOnBoard(board, 'missing', 'clone')).toBe(board)
  })

  it('keeps a parked source lane instead of the No status fallback', () => {
    const parkedOriginal = { ...original, laneId: UNASSIGNED_LANE_ID }
    const board = { ...boardWithTickets(), tickets: [parkedOriginal] }
    const clone = cloneOf(cloneTicketOnBoard(board, 'b', 'clone', 'other-workflow-lane'))
    expect(clone?.laneId).toBe('other-workflow-lane')
  })

  it('leaves absent list fields absent', () => {
    const bare = { id: 'c', number: 9, laneId: 'prd', title: 'Bare', description: '', createdAt: original.createdAt }
    const clone = cloneOf(cloneTicketOnBoard({ ...boardWithTickets(), tickets: [bare] }, 'c', 'clone'))
    expect(Object.keys(clone ?? {})).not.toContain('labels')
    expect(Object.keys(clone ?? {})).not.toContain('checklist')
  })
})

describe('ticket numbering', () => {
  it('hands the next number to each new ticket', () => {
    const board = addTicketToBoard(boardWithTickets(), { laneId: 'idea', title: 'C', description: '' })
    expect(board.tickets.at(-1)?.number).toBe(3)
    expect(nextTicketNumber(board)).toBe(4)
  })

  it('stores a new ticket\'s Next Lane override without turning Full auto on', () => {
    const nextLaneRules = [{ rule: '', laneId: 'prd' }]
    const board = addTicketToBoard(boardWithTickets(), { laneId: 'idea', title: 'C', description: '', nextLaneRules })
    expect(board.tickets.at(-1)).toMatchObject({ nextLaneRules })
    expect(board.tickets.at(-1)?.fullAuto).toBeUndefined()
  })

  it('numbers imported issues sequentially after existing tickets', () => {
    const issues: GithubIssue[] = [
      { number: 90, title: 'One', body: '', htmlUrl: 'https://github.com/o/r/issues/90' },
      { number: 91, title: 'Two', body: '', htmlUrl: 'https://github.com/o/r/issues/91' }
    ]
    const { board } = syncGithubIssuesToBoard(boardWithTickets(), { open: issues, closed: [] })
    expect(board.tickets.map((ticket) => ticket.number)).toEqual([1, 2, 3, 4])
  })

  it('backfills numbers on tickets saved before numbering existed', () => {
    const legacy = {
      lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }],
      tickets: [
        { id: 'a', laneId: 'idea', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'b', number: 5, laneId: 'idea', title: 'B', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
      ]
    } as unknown as ProjectBoard
    expect(normalizeBoard(legacy).tickets.map((ticket) => ticket.number)).toEqual([6, 5])
  })
})

describe('boardLaneColumns', () => {
  const columnIds = (board: ProjectBoard) => boardLaneColumns(board).map((lane) => lane.id)

  it('lists No status first, then every lane in board order', () => {
    const board = boardWithTickets()
    const laneIds = board.lanes.map((lane) => lane.id)
    expect(columnIds(board)).toEqual([UNASSIGNED_LANE_ID, ...laneIds])
  })

  it('includes a lane added to the board, last', () => {
    const board = boardWithTickets()
    const addedLane = { ...board.lanes[0], id: 'added', name: 'Added' }
    const grown = { ...board, lanes: [...board.lanes, addedLane] }
    expect(columnIds(grown).at(-1)).toBe('added')
  })

  it('still starts with No status when the board never stored one', () => {
    const board = { ...boardWithTickets(), unassignedLane: undefined }
    expect(columnIds(board)[0]).toBe(UNASSIGNED_LANE_ID)
  })
})

describe('updateLaneInBoard', () => {
  it('stores the unassigned column\'s prompt without adding it to lanes', () => {
    const board = updateLaneInBoard(boardWithTickets(), UNASSIGNED_LANE_ID, { agentPrompt: 'Triage this.' })
    expect(board.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
    expect(getUnassignedLane(board).agentPrompt).toBe('Triage this.')
  })

  it('survives a delete-every-lane round trip', () => {
    const configured = updateLaneInBoard(boardWithTickets(), UNASSIGNED_LANE_ID, { agentPrompt: 'Triage this.' })
    const emptied = configured.lanes.reduce(removeLaneByReference, configured)
    expect(getUnassignedLane(emptied).agentPrompt).toBe('Triage this.')
  })

  it('patches a normal lane in place', () => {
    const board = updateLaneInBoard(boardWithTickets(), 'prd', { agentFilePath: '/tmp/prd.md' })
    expect(board.lanes[1].agentFilePath).toBe('/tmp/prd.md')
    expect(board.unassignedLane).toBeUndefined()
  })
})

describe('currentLaneOf', () => {
  it('treats a lane id naming no lane as unassigned', () => {
    const board = { lanes: [{ id: 'prd', name: 'PRD' }], tickets: [] } as unknown as ProjectBoard
    expect(currentLaneOf(board, { laneId: 'prd' }).name).toBe('PRD')
    expect(currentLaneOf(board, { laneId: 'gone' }).id).toBe(UNASSIGNED_LANE_ID)
  })
})

describe('workflowBlockedTitle', () => {
  const reason = 'Changing workflows now would move lanes out from under them. Try again once they finish.'

  it('explains the block without a list when nothing is named', () => {
    expect(workflowBlockedTitle('Save', [])).toBe(`Save is unavailable while agents are running on this board. ${reason}`)
  })

  it('names a single running item', () => {
    expect(workflowBlockedTitle('Create', ['#12 Fix login'])).toBe(
      `Create is unavailable while agents are running on this board: #12 Fix login. ${reason}`
    )
  })

  it('lists the first five running items and counts the rest', () => {
    const runningItems = ['#1 A', '#2 B', '#3 C', '#4 D', '#5 E', '#6 F']
    expect(workflowBlockedTitle('Switching workflows', runningItems)).toBe(
      `Switching workflows is unavailable while agents are running on this board: #1 A, #2 B, #3 C, #4 D, #5 E, and 1 more. ${reason}`
    )
  })
})
