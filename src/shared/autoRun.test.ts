import { describe, expect, it } from 'vitest'

import {
  type Ticket
} from './tickets'
import {
  type ProjectBoard,
  type WorkflowSummary,
  UNASSIGNED_LANE_ID
} from './board'
import {
  carriedTicketIds,
  joinNotices,
  skippedRunsNotice,
  splitRunnable,
  ticketsToRun,
  ticketTabTitle,
  workflowMoveSplit
} from './autoRun'

describe('ticketsToRun', () => {
  const tickets = [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as Ticket[]

  it('runs only the checked tickets', () => {
    const ticketsRun = ticketsToRun(tickets, new Set(['a', 'c']))
    const runIds = ticketsRun.map((ticket) => ticket.id)
    expect(runIds).toEqual(['a', 'c'])
  })

  it('runs every ticket when none are checked', () => {
    expect(ticketsToRun(tickets, new Set())).toEqual(tickets)
  })

  it('runs every ticket when the only checks are in another lane', () => {
    expect(ticketsToRun(tickets, new Set(['z']))).toEqual(tickets)
  })
})

describe('splitRunnable', () => {
  const runIn = (id: string, laneId: string, status: string) =>
    ({ id, number: id.length, agentRun: { laneId, status } }) as unknown as Ticket
  const idsOf = (tickets: Ticket[]) => tickets.map((ticket) => ticket.id)

  it('skips a ticket whose agent is already running in this lane', () => {
    const { runnable, skipped } = splitRunnable([runIn('a', 'in-pr', 'running'), { id: 'b' } as Ticket], 'in-pr')
    expect(idsOf(skipped)).toEqual(['a'])
    expect(idsOf(runnable)).toEqual(['b'])
  })

  it('runs a checked ticket even when its agent shows running', () => {
    const { runnable, skipped } = splitRunnable([runIn('a', 'in-pr', 'running')], 'in-pr', new Set(['a']))
    expect(idsOf(runnable)).toEqual(['a'])
    expect(skipped).toEqual([])
  })

  it('runs a ticket whose running agent belongs to another lane', () => {
    const { runnable } = splitRunnable([runIn('a', 'in-dev', 'running')], 'in-pr')
    expect(idsOf(runnable)).toEqual(['a'])
  })

  it('runs tickets whose agent run has ended', () => {
    const ended = ['done', 'failed', 'interrupted'].map((status) => runIn(status, 'in-pr', status))
    const { runnable } = splitRunnable(ended, 'in-pr')
    expect(idsOf(runnable)).toEqual(['done', 'failed', 'interrupted'])
  })

  it('names every skipped ticket in the notice', () => {
    const skipped = [{ number: 102 }, { number: 106 }] as Ticket[]
    expect(skippedRunsNotice(skipped, 'Merge Request')).toBe('Skipped #102, #106: agent already running in Merge Request')
  })

  it('has no notice when nothing was skipped', () => {
    expect(skippedRunsNotice([], 'Merge Request')).toBeNull()
  })

  it('joins only the notices that are set', () => {
    expect(joinNotices(null, 'Skipped #102')).toBe('Skipped #102')
    expect(joinNotices('Auto Run opened 2 tabs.', 'Skipped #102')).toBe('Auto Run opened 2 tabs. Skipped #102')
    expect(joinNotices(null, null)).toBeNull()
  })
})

describe('carriedTicketIds', () => {
  const tickets = [
    { id: 'a', laneId: 'idea' },
    { id: 'b', laneId: 'prd' },
    { id: 'c', laneId: 'idea' },
    { id: 'd', laneId: 'dev' }
  ] as Ticket[]

  it('carries only the dragged card when it is unchecked', () => {
    expect(carriedTicketIds('a', new Set(['b', 'c']), tickets)).toEqual(['a'])
  })

  it('carries every checked visible ticket when the dragged card is checked', () => {
    expect(carriedTicketIds('a', new Set(['a', 'b', 'c']), tickets)).toEqual(['a', 'b', 'c'])
  })

  it('leaves out a checked ticket that is not visible', () => {
    const visibleTickets = tickets.filter((ticket) => ticket.id !== 'b')
    expect(carriedTicketIds('a', new Set(['a', 'b']), visibleTickets)).toEqual(['a'])
  })

  it('keeps tickets in every lane, since the target is unknown at dragstart', () => {
    expect(carriedTicketIds('a', new Set(['a', 'c', 'd']), tickets)).toEqual(['a', 'c', 'd'])
  })
})

describe('ticketTabTitle', () => {
  const sessionId = '1234abcd-0000-4000-8000-000000000000'

  // #124: two runs of one ticket in one lane must not share a title.
  it('appends the first 8 chars of the session id, outside the title budget', () => {
    const lane = { id: 'prd', name: 'PRD' }
    expect(ticketTabTitle({ number: 33, title: 'Short title' }, lane, sessionId)).toBe('33-PRD-Short title · 1234abcd')
    const longTitle = ticketTabTitle({ number: 33, title: 'Auto-run should attempt to set a title per new tab created.' }, lane)
    const longWithSession = ticketTabTitle({ number: 33, title: 'Auto-run should attempt to set a title per new tab created.' }, lane, sessionId)
    expect(longWithSession).toBe(`${longTitle} · 1234abcd`)
    const emojiTicket = { number: 1, title: `${'a'.repeat(33)}🚀tail` }
    const emojiAtCut = ticketTabTitle(emojiTicket, lane)
    const emojiAtCutWithSession = ticketTabTitle(emojiTicket, lane, sessionId)
    expect(emojiAtCutWithSession).toBe(`${emojiAtCut} · 1234abcd`)
  })

  it('keeps the old title without a session id', () => {
    const lane = { id: 'prd', name: 'PRD' }
    expect(ticketTabTitle({ number: 33, title: 'Short title' }, lane, undefined)).toBe('33-PRD-Short title')
    expect(ticketTabTitle({ number: 33, title: 'Short title' }, lane, '')).toBe('33-PRD-Short title')
  })

  const prd = { id: 'prd', name: 'PRD' }

  it('leads with the ticket number and lane', () => {
    expect(ticketTabTitle({ number: 33, title: 'Short title' }, prd)).toBe('33-PRD-Short title')
  })

  it('cuts only the title, keeping the whole within 40 code points plus an ellipsis', () => {
    const title = ticketTabTitle({ number: 33, title: 'Auto-run should attempt to set a title per new tab created.' }, prd)
    expect(title).toBe('33-PRD-Auto-run should attempt to set a…')
    expect(Array.from(title).length).toBeLessThanOrEqual(41)
  })

  it('never splits an emoji at the cut', () => {
    const title = ticketTabTitle({ number: 1, title: `${'a'.repeat(34)}🚀🚀` }, prd)
    expect(title).toBe(`1-PRD-${'a'.repeat(34)}…`)
    const atCut = ticketTabTitle({ number: 1, title: `${'a'.repeat(33)}🚀tail` }, prd)
    expect(atCut).toBe(`1-PRD-${'a'.repeat(33)}🚀…`)
  })

  it('strips newlines and terminal control characters', () => {
    expect(ticketTabTitle({ number: 7, title: 'one\n two\u001b]0;pwn\u0007\tend' }, prd)).toBe('7-PRD-one two ]0;pwn end')
  })

  it('dashes a multi-word lane name and keeps its case', () => {
    expect(ticketTabTitle({ number: 5, title: 'Fix' }, { id: 'in-pr', name: 'Merge  Request' })).toBe('5-Merge-Request-Fix')
  })

  it('names the unassigned lane Unassigned whatever it is called', () => {
    expect(ticketTabTitle({ number: 5, title: 'Fix' }, { id: UNASSIGNED_LANE_ID, name: 'No status' })).toBe('5-Unassigned-Fix')
  })

  it('has no trailing dash for an empty title', () => {
    expect(ticketTabTitle({ number: 5, title: ' \n ' }, prd)).toBe('5-PRD')
  })

  it('drops the title when the prefix fills the budget', () => {
    expect(ticketTabTitle({ number: 5, title: 'Fix' }, { id: 'x', name: 'L'.repeat(40) })).toBe(`5-${'L'.repeat(40)}`)
  })
})

describe('workflowMoveSplit', () => {
  const lane = (id: string) => ({ id, name: id, position: 0, agentPrompt: '' })
  const ship: WorkflowSummary = { id: 'ship', name: 'Ship', lanes: [lane('qa'), lane('prod')], unsaved: false }
  const build: WorkflowSummary = { id: 'build', name: 'Build', lanes: [lane('idea'), lane('dev')], unsaved: false }
  const board = {
    lanes: build.lanes,
    tickets: [],
    workflows: [build, ship],
    activeWorkflowId: 'build'
  } as unknown as ProjectBoard
  const ticketIn = (id: string, laneId: string) => ({ id, laneId }) as Ticket
  const idle = () => false
  const idsOf = (tickets: Ticket[]) => tickets.map((ticket) => ticket.id)

  it('moves every ticket that is outside the workflow and idle', () => {
    const tickets = [ticketIn('a', 'idea'), ticketIn('b', 'dev')]
    const split = workflowMoveSplit(board, ship, tickets, idle)
    expect(idsOf(split.movable)).toEqual(['a', 'b'])
    expect(split.skipped).toEqual([])
  })

  it('skips a ticket whose lane is already in the workflow', () => {
    const tickets = [ticketIn('a', 'idea'), ticketIn('b', 'qa')]
    const split = workflowMoveSplit(board, ship, tickets, idle)
    expect(idsOf(split.movable)).toEqual(['a'])
    expect(split.skipped).toEqual([{ ticket: tickets[1], reason: 'holdsTicketLane' }])
  })

  it('skips a ticket with a running agent', () => {
    const tickets = [ticketIn('a', 'idea'), ticketIn('b', 'dev')]
    const split = workflowMoveSplit(board, ship, tickets, (ticket) => ticket.id === 'b')
    expect(idsOf(split.movable)).toEqual(['a'])
    expect(split.skipped).toEqual([{ ticket: tickets[1], reason: 'agentRunning' }])
  })

  it('skips every ticket when none can move', () => {
    const tickets = [ticketIn('a', 'idea'), ticketIn('b', 'dev')]
    const split = workflowMoveSplit(board, build, tickets, idle)
    expect(split.movable).toEqual([])
    expect(split.skipped.map((skip) => skip.reason)).toEqual(['holdsTicketLane', 'holdsTicketLane'])
  })
})
