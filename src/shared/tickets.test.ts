import { describe, expect, it } from 'vitest'

import {
  addChecklistItem,
  addExternalLink,
  agentRunBadge,
  checklistProgress,
  clearStaleLanePositions,
  compareLaneOrder,
  groupTicketsByLane,
  hasUnseenAgentResult,
  parseLabels,
  placeTicketsInLane,
  removeChecklistItem,
  removeExternalLink,
  setChecklistItemDone,
  ticketSearchText,
  type Ticket
} from './tickets'
import {
  type ProjectBoard
} from './board'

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

describe('parseLabels', () => {
  it('trims, drops empties, and dedupes', () => {
    expect(parseLabels(' bug , ui,, bug ,')).toEqual(['bug', 'ui'])
  })

  it('returns nothing for an empty input', () => {
    expect(parseLabels('   ')).toEqual([])
  })
})

describe('checklist helpers', () => {
  it('adds, toggles, and removes without mutating the original', () => {
    const original = addChecklistItem(undefined, 'write test')
    const withSecond = addChecklistItem(original, 'ship it')
    const toggled = setChecklistItemDone(withSecond, 0, true)

    expect(original).toEqual([{ text: 'write test', done: false }])
    expect(toggled.map((item) => item.done)).toEqual([true, false])
    expect(checklistProgress(toggled)).toEqual({ done: 1, total: 2 })
    expect(removeChecklistItem(toggled, 0)).toEqual([{ text: 'ship it', done: false }])
  })

  it('treats a ticket with no checklist as empty', () => {
    expect(checklistProgress(undefined)).toEqual({ done: 0, total: 0 })
  })
})

describe('external link helpers', () => {
  it('appends a trimmed http(s) link, treating no links as empty', () => {
    const first = addExternalLink(undefined, '  https://figma.com/file/1  ')
    expect(first).toEqual(['https://figma.com/file/1'])
    expect(addExternalLink(first, 'http://example.com')).toEqual(['https://figma.com/file/1', 'http://example.com'])
  })

  it('returns the same list for invalid or duplicate links', () => {
    const links = ['https://a.dev']
    for (const rejected of ['ftp://a.dev', 'javascript:alert(1)', 'a.dev', '   ', ' https://a.dev ']) {
      expect(addExternalLink(links, rejected)).toBe(links)
    }
  })

  it('removes by index and keeps the rest in order', () => {
    expect(removeExternalLink(['https://a', 'https://b', 'https://c'], 1)).toEqual(['https://a', 'https://c'])
  })
})

describe('ticketSearchText', () => {
  it('matches on number, labels, and branch as well as prose', () => {
    const ticket = {
      ...boardWithTickets().tickets[0],
      title: 'Fix drag',
      labels: ['ui'],
      branchName: 'fix/drag-drop'
    }
    const searchText = ticketSearchText(ticket)
    for (const term of ['#1', 'fix drag', 'ui', 'fix/drag-drop']) expect(searchText).toContain(term)
  })
})

describe('lane order', () => {
  const ticket = (id: string, number: number, laneId: string, placement: Partial<Ticket> = {}) =>
    ({ id, number, laneId, ...placement }) as Ticket
  const idsOf = (tickets: Ticket[]) => tickets.map((entry) => entry.id)
  const laneIds = (tickets: Ticket[], laneId: string) =>
    idsOf(tickets.filter((entry) => entry.laneId === laneId).sort(compareLaneOrder))
  const placed = (lanePosition: number, lanePositionLaneId: string) => ({ lanePosition, lanePositionLaneId })

  it('sorts placed tickets by slot ahead of unplaced ones by number', () => {
    const tickets = [ticket('a', 1, 'dev'), ticket('b', 2, 'dev', placed(2, 'dev')), ticket('c', 3, 'dev', placed(1, 'dev'))]
    expect(idsOf([...tickets].sort(compareLaneOrder))).toEqual(['c', 'b', 'a'])
  })

  it('treats a slot from another lane as unplaced', () => {
    const tickets = [ticket('a', 2, 'dev', placed(1, 'idea')), ticket('b', 1, 'dev')]
    expect(idsOf([...tickets].sort(compareLaneOrder))).toEqual(['b', 'a'])
  })

  it('groups each lane in lane order', () => {
    const tickets = [ticket('a', 1, 'dev'), ticket('b', 2, 'dev', placed(1, 'dev'))]
    expect(idsOf(groupTicketsByLane(tickets, () => true).get('dev') ?? [])).toEqual(['b', 'a'])
  })

  const board = () => [ticket('a', 1, 'dev'), ticket('b', 2, 'dev'), ticket('c', 3, 'dev'), ticket('d', 4, 'idea'), ticket('e', 5, 'prd')]

  it('inserts a ticket at an index within its own lane, numbering the lane 1..n', () => {
    const tickets = placeTicketsInLane(board(), ['c'], 'dev', { beforeTicketId: 'a', afterTicketId: null })
    expect(laneIds(tickets, 'dev')).toEqual(['c', 'a', 'b'])
    const positions = tickets.filter((entry) => entry.laneId === 'dev').map((entry) => [entry.id, entry.lanePosition])
    expect(Object.fromEntries(positions)).toEqual({ a: 2, b: 3, c: 1 })
  })

  it('lands a ticket from another lane at the anchor', () => {
    const tickets = placeTicketsInLane(board(), ['d'], 'dev', { beforeTicketId: null, afterTicketId: 'a' })
    expect(laneIds(tickets, 'dev')).toEqual(['a', 'd', 'b', 'c'])
    expect(tickets.find((entry) => entry.id === 'd')).toMatchObject({ laneId: 'dev', lanePositionLaneId: 'dev' })
  })

  it('keeps a block from two lanes together in its carried order', () => {
    const tickets = placeTicketsInLane(board(), ['d', 'e', 'a'], 'dev', { beforeTicketId: 'c', afterTicketId: null })
    expect(laneIds(tickets, 'dev')).toEqual(['b', 'd', 'e', 'a', 'c'])
  })

  it('places relative to the visible neighbour, keeping hidden tickets in order', () => {
    const beforeVisible = placeTicketsInLane(board(), ['d'], 'dev', { beforeTicketId: 'c', afterTicketId: null })
    expect(laneIds(beforeVisible, 'dev')).toEqual(['a', 'b', 'd', 'c'])
    const afterVisible = placeTicketsInLane(board(), ['d'], 'dev', { beforeTicketId: null, afterTicketId: 'a' })
    expect(laneIds(afterVisible, 'dev')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('goes to the bottom of a visibly empty lane, or when the anchor is gone', () => {
    const emptyLane = placeTicketsInLane(board(), ['a'], 'done', { beforeTicketId: null, afterTicketId: null })
    expect(emptyLane.find((entry) => entry.id === 'a')).toMatchObject({ laneId: 'done', lanePosition: 1 })
    const goneAnchor = placeTicketsInLane(board(), ['d'], 'dev', { beforeTicketId: 'missing', afterTicketId: null })
    expect(laneIds(goneAnchor, 'dev')).toEqual(['a', 'b', 'c', 'd'])
  })

  it('returns the same ticket objects for a drop that changes nothing', () => {
    const once = placeTicketsInLane(board(), ['a'], 'dev', { beforeTicketId: 'b', afterTicketId: null })
    const twice = placeTicketsInLane(once, ['a'], 'dev', { beforeTicketId: 'b', afterTicketId: null })
    expect(twice.every((entry, index) => entry === once[index])).toBe(true)
  })

  it('clears only slots left behind in another lane', () => {
    const stale = ticket('a', 1, 'dev', placed(3, 'idea'))
    const current = ticket('b', 2, 'dev', placed(1, 'dev'))
    const cleared = clearStaleLanePositions({ lanes: [], tickets: [stale, current] })
    expect(cleared.tickets[0]).toEqual({ id: 'a', number: 1, laneId: 'dev' })
    expect(cleared.tickets[1]).toBe(current)
    const untouched = { lanes: [], tickets: [current] }
    expect(clearStaleLanePositions(untouched)).toBe(untouched)
  })
})

describe('agentRunBadge', () => {
  const ticket = (agentRun?: Ticket['agentRun']): Ticket => ({
    id: 'ticket-1',
    number: 17,
    laneId: 'dev',
    title: 'Show the run result',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    agentRun
  })
  const run = (overrides: Partial<NonNullable<Ticket['agentRun']>> = {}) => ({
    at: '2026-01-02T00:00:00.000Z',
    laneId: 'dev',
    output: 'done',
    succeeded: true,
    ...overrides
  })

  it('shows running whatever run is saved', () => {
    expect(agentRunBadge(ticket(), true)).toBe('running')
    expect(agentRunBadge(ticket(run({ succeeded: false })), true)).toBe('running')
    expect(agentRunBadge(ticket(run({ seenAt: '2026-01-03T00:00:00.000Z' })), true)).toBe('running')
  })

  it('shows nothing without a recorded result', () => {
    expect(agentRunBadge(ticket(), false)).toBeNull()
    expect(agentRunBadge(ticket(run({ succeeded: undefined })), false)).toBeNull()
  })

  it('shows nothing once seen or after the ticket left the lane', () => {
    expect(agentRunBadge(ticket(run({ seenAt: '2026-01-03T00:00:00.000Z' })), false)).toBeNull()
    expect(agentRunBadge(ticket(run({ laneId: 'prd' })), false)).toBeNull()
  })

  it('shows the unseen result from this lane', () => {
    expect(agentRunBadge(ticket(run()), false)).toBe('succeeded')
    expect(agentRunBadge(ticket(run({ succeeded: false })), false)).toBe('failed')
  })

  it('counts only unseen finished runs as unseen results', () => {
    expect(hasUnseenAgentResult(ticket(run({ succeeded: false })))).toBe(true)
    expect(hasUnseenAgentResult(ticket(run({ seenAt: '2026-01-03T00:00:00.000Z' })))).toBe(false)
    expect(hasUnseenAgentResult(ticket())).toBe(false)
  })
})
