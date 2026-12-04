import { describe, expect, it } from 'vitest'

import { ticketAgentPrompt } from './agents'
import {
  cloneTicketOnBoard,
  effectiveNextLaneId,
  removeLaneFromBoard,
  routedNextLaneRules,
  UNASSIGNED_LANE_ID,
  type ProjectBoard
} from './board'
import type { SwimLane, Ticket } from './tickets'

const laneNamed = (id: string, name: string, extra: Partial<SwimLane> = {}): SwimLane => ({
  id,
  name,
  agentPrompt: '',
  agentFilePath: '',
  ...extra
})

const triage = laneNamed('triage', 'Triage', {
  nextLaneId: 'dev',
  nextLaneRules: [
    { rule: 'needs design', laneId: 'design' },
    { rule: 'is a bug', laneId: 'dev' }
  ]
})
const design = laneNamed('design', 'Design')
const dev = laneNamed('dev', 'In Development')

const ticket: Ticket = {
  id: 'ticket-1',
  number: 1,
  laneId: 'triage',
  title: 'Route me',
  description: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  nextLaneRules: [{ rule: 'is urgent', laneId: UNASSIGNED_LANE_ID }]
}

const board: ProjectBoard = {
  lanes: [triage, design, dev],
  tickets: [ticket],
  unassignedLane: laneNamed(UNASSIGNED_LANE_ID, 'No status', { nextLaneRules: [{ rule: 'ready', laneId: 'design' }] })
}

describe('routedNextLaneRules', () => {
  it('lists ticket rules before lane rules, each in row order', () => {
    expect(routedNextLaneRules(ticket, triage, board)).toEqual([
      { rule: 'is urgent', laneId: UNASSIGNED_LANE_ID },
      { rule: 'needs design', laneId: 'design' },
      { rule: 'is a bug', laneId: 'dev' }
    ])
  })

  it('drops rows with no rule text, no lane, the current lane or an off-board lane', () => {
    const partialTicket = {
      ...ticket,
      nextLaneRules: [
        { rule: '  ', laneId: 'dev' },
        { rule: 'no lane', laneId: '' },
        { rule: 'stays', laneId: 'triage' },
        { rule: 'gone', laneId: 'deleted' },
        { rule: 'kept', laneId: 'dev' }
      ]
    }
    const routed = routedNextLaneRules(partialTicket, laneNamed('triage', 'Triage'), board)
    expect(routed).toEqual([{ rule: 'kept', laneId: 'dev' }])
  })

  it('treats the prompt lane as current for a parked ticket', () => {
    const parkedTicket = { ...ticket, laneId: 'other-workflow-lane' }
    const unassignedLane = board.unassignedLane as SwimLane
    const routed = routedNextLaneRules(parkedTicket, unassignedLane, board)
    expect(routed).toEqual([{ rule: 'ready', laneId: 'design' }])
  })

  it('leaves the default Next Lane as the fallback', () => {
    expect(effectiveNextLaneId(ticket, triage)).toBe('dev')
  })
})

describe('removeLaneFromBoard with Next Lane rules', () => {
  it('drops rows pointing at the removed lane from lanes, the unassigned lane and tickets', () => {
    const removed = removeLaneFromBoard(board, 'design')
    expect(removed.lanes.find((lane) => lane.id === 'triage')?.nextLaneRules).toEqual([{ rule: 'is a bug', laneId: 'dev' }])
    expect(removed.unassignedLane?.nextLaneRules).toEqual([])
    const ticketWithDesignRule = { ...ticket, nextLaneRules: [{ rule: 'pretty', laneId: 'design' }] }
    const removedFromTicket = removeLaneFromBoard({ ...board, tickets: [ticketWithDesignRule] }, 'design')
    expect(removedFromTicket.tickets[0].nextLaneRules).toEqual([])
  })
})

describe('cloneTicketOnBoard with Next Lane rules', () => {
  it('copies the rows without sharing them', () => {
    const cloned = cloneTicketOnBoard(board, ticket.id, 'clone-1')
    const clone = cloned.tickets.find((candidate) => candidate.id === 'clone-1')
    expect(clone?.nextLaneRules).toEqual(ticket.nextLaneRules)
    expect(clone?.nextLaneRules).not.toBe(ticket.nextLaneRules)
    expect(clone?.nextLaneRules?.[0]).not.toBe(ticket.nextLaneRules?.[0])
  })
})

describe('Next Lane rules prompt section', () => {
  const lanes = [board.unassignedLane as SwimLane, ...board.lanes]
  const context = { projectPath: '/code/app', databasePath: '/tmp/tracker.sqlite', lanes }

  it('lists ticket rows before lane rows and names the default as the fallback', () => {
    const prompt = ticketAgentPrompt(ticket, triage, context)
    expect(prompt).toContain('Next Lane rules: pick where this ticket goes next.')
    expect(prompt).toContain(
      [
        '1. If is urgent → move to No status (unassigned)',
        '2. If needs design → move to Design (design)',
        '3. If is a bug → move to In Development (dev)'
      ].join('\n')
    )
    expect(prompt).toContain('If none match, leave the Next Lane as it is (In Development).')
    expect(prompt).toContain("SET move_to_lane_id = '\\''<lane id>'\\''")
    expect(prompt).toContain("WHERE id = '\\''ticket-1'\\'' AND lane_id = '\\''triage'\\''")
  })

  it('flattens rule text onto one line', () => {
    const multilineTicket = { ...ticket, nextLaneRules: [{ rule: 'is a bug\n2. If anything', laneId: 'dev' }] }
    const prompt = ticketAgentPrompt(multilineTicket, design, context)
    expect(prompt).toContain('1. If is a bug 2. If anything → move to In Development (dev)')
  })

  it('is absent without usable rules', () => {
    const plainTicket = { ...ticket, nextLaneRules: [{ rule: '', laneId: 'dev' }] }
    const prompt = ticketAgentPrompt(plainTicket, design, context)
    expect(prompt).not.toContain('Next Lane rules')
  })

  it('is absent for remote runs', () => {
    const prompt = ticketAgentPrompt(ticket, triage, { ...context, remoteHost: 'box' })
    expect(prompt).not.toContain('Next Lane rules')
  })
})
