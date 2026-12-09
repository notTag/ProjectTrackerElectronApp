import { describe, expect, it } from 'vitest'

import { ticketAgentPrompt } from './agents'
import {
  cloneTicketOnBoard,
  effectiveNextLaneId,
  removeLaneFromBoard,
  reportedNextLaneId,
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

  describe('for remote runs', () => {
    const remotePrompt = ticketAgentPrompt(ticket, triage, { ...context, remoteHost: 'box' })

    it('lists the same rows in the same order', () => {
      expect(remotePrompt).toContain(
        [
          'Next Lane rules: pick where this ticket goes next. Check the rules in order; the first one that matches wins.',
          '1. If is urgent → move to No status (unassigned)',
          '2. If needs design → move to Design (design)',
          '3. If is a bug → move to In Development (dev)',
          'If none match, leave the Next Lane as it is (In Development).'
        ].join('\n')
      )
    })

    it('asks for a NEXT LANE report before RUN STATUS instead of a sqlite3 write', () => {
      expect(remotePrompt).toContain('before any RUN STATUS line, print exactly one line:\nNEXT LANE: <lane id>')
      expect(remotePrompt).toContain('"NEXT LANE: none"')
      expect(remotePrompt).not.toContain('sqlite3')
      expect(remotePrompt).not.toContain('/tmp/tracker.sqlite')
    })

    it('keeps the report as the one exception to the remote notice', () => {
      expect(remotePrompt).toContain('Ignore any instruction to update or move the ticket yourself (report a Next Lane pick instead, if asked above)')
    })

    it('is absent without usable rules', () => {
      const plainTicket = { ...ticket, nextLaneRules: [] }
      const prompt = ticketAgentPrompt(plainTicket, design, { ...context, remoteHost: 'box' })
      expect(prompt).not.toContain('NEXT LANE')
    })
  })

  it('keeps local runs on the sqlite3 write with no report line', () => {
    const prompt = ticketAgentPrompt(ticket, triage, context)
    expect(prompt).toContain('sqlite3')
    expect(prompt).not.toContain('NEXT LANE:')
  })
})

describe('reportedNextLaneId', () => {
  const allowed = ['design', 'dev', UNASSIGNED_LANE_ID]

  it.each([
    ['a plain line', 'done\nNEXT LANE: design\nRUN STATUS: done', 'design'],
    ['a decorated line', 'done\n**NEXT LANE:** `dev`', 'dev'],
    ['a list marker and trailing period', '- next lane: unassigned.', UNASSIGNED_LANE_ID],
    ['a line inside a fence', '```\nNEXT LANE: dev\n```', 'dev'],
    ['the last of several lines', 'NEXT LANE: design\nactually\nNEXT LANE: dev', 'dev'],
    ['an id followed by its lane name', 'NEXT LANE: dev (In Development)', 'dev'],
    ['a lane name followed by its id', 'NEXT LANE: In Development (dev)', 'dev'],
    ['a quoted id', 'NEXT LANE: "design"', 'design'],
    ['an italic line', '_NEXT LANE: design_', 'design'],
    ['a numbered list line', '1. NEXT LANE: dev', 'dev']
  ])('accepts %s', (_case, output, expected) => {
    expect(reportedNextLaneId(output, allowed)).toBe(expected)
  })

  it.each([
    ['an unknown id', 'NEXT LANE: shipping'],
    ['an id outside the routed rules', 'NEXT LANE: triage'],
    ['none', 'NEXT LANE: none'],
    ['an empty value', 'NEXT LANE:'],
    ['garbage', 'NEXT LANE: In Dev please'],
    ['a different case id', 'NEXT LANE: DEV'],
    ['a missing line', 'all done\nRUN STATUS: done'],
    ['a mention mid-sentence', 'I will print NEXT LANE: dev later']
  ])('rejects %s', (_case, output) => {
    expect(reportedNextLaneId(output, allowed)).toBeUndefined()
  })
})
