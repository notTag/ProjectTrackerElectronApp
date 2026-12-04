import { describe, expect, it } from 'vitest'

import {
  type Ticket
} from './tickets'
import {
  UNASSIGNED_LANE_ID,
  updateLaneInBoard
} from './board'
import {
  boardWrites,
  laneTransitions
} from './boardWrites'

describe('boardWrites', () => {
  const baseLane = (id: string) => ({ id, name: id, agentPrompt: '', agentFilePath: '' })
  const baseTicket = { id: 't1', number: 1, laneId: 'a', title: 'T', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
  const board = { lanes: [baseLane('a'), baseLane('b')], tickets: [baseTicket] }

  it('emits nothing for an identical board', () => {
    expect(boardWrites(board, structuredClone(board))).toEqual([])
  })

  it('sends only the changed field of a ticket, plus its updatedAt', () => {
    const edited = { ...board, tickets: [{ ...baseTicket, title: 'T2' }] }
    expect(boardWrites(board, edited)).toStrictEqual([
      { kind: 'ticket:update', id: 't1', patch: { title: 'T2', updatedAt: undefined } }
    ])
  })

  it('never sends lane visits, which only the database writes', () => {
    const withVisits = { ...board, tickets: [{ ...baseTicket, laneVisits: [{ laneId: 'a', enteredAt: baseTicket.createdAt }] }] }
    expect(boardWrites(board, withVisits)).toEqual([])
    const movedWithVisits = { ...board, tickets: [{ ...withVisits.tickets[0], laneId: 'b' }] }
    expect(boardWrites(board, movedWithVisits)).toStrictEqual([
      { kind: 'ticket:update', id: 't1', patch: { laneId: 'b', updatedAt: undefined } }
    ])
  })

  it('keeps a cleared field as an explicit undefined', () => {
    const before = { ...board, tickets: [{ ...baseTicket, branchName: 'feat/x' }] }
    const [write] = boardWrites(before, board)
    expect(write).toStrictEqual({ kind: 'ticket:update', id: 't1', patch: { branchName: undefined, updatedAt: undefined } })
  })

  it('creates lanes before tickets and deletes last, tickets before lanes', () => {
    const after = {
      lanes: [baseLane('c'), baseLane('a')],
      tickets: [{ ...baseTicket, laneId: 'c' }, { ...baseTicket, id: 't2', number: 2, laneId: 'c' }]
    }
    const before = { ...board, tickets: [...board.tickets, { ...baseTicket, id: 't3', number: 3, laneId: 'b' }] }
    const kinds = boardWrites(before, after).map((write) => write.kind)
    expect(kinds).toEqual(['lane:create', 'ticket:create', 'ticket:update', 'lane:reorder', 'ticket:delete', 'lane:delete'])
  })

  it('skips the reorder when lanes are only appended or removed', () => {
    const after = { ...board, lanes: [baseLane('b'), baseLane('c')] }
    expect(boardWrites(board, after).map((write) => write.kind)).toEqual(['lane:create', 'lane:delete'])
  })

  it('updates the unassigned column by its own id', () => {
    const after = updateLaneInBoard(board, UNASSIGNED_LANE_ID, { agentPrompt: 'Triage.' })
    expect(boardWrites(board, after)).toEqual([
      { kind: 'lane:update', laneId: UNASSIGNED_LANE_ID, patch: { agentPrompt: 'Triage.' } }
    ])
  })
})

describe('laneTransitions', () => {
  const lane = (id: string, nextLaneId?: string) => ({ id, name: id, agentPrompt: '', agentFilePath: '', nextLaneId })
  const ticket = (id: string, laneId: string, moveToLaneId?: string) =>
    ({ id, number: 1, laneId, title: id, description: '', createdAt: '', updatedAt: '', moveToLaneId }) as Ticket

  it('draws one lane edge per Next Lane, forward and backward', () => {
    const lanes = [lane('dev', 'mr'), lane('mr', 'dev')]
    expect(laneTransitions(lanes, [])).toEqual([
      { from: 'dev', to: 'mr', kind: 'lane', ticketIds: [] },
      { from: 'mr', to: 'dev', kind: 'lane', ticketIds: [] }
    ])
  })

  it('merges ticket overrides by source and target, and skips inherit-only tickets', () => {
    const lanes = [lane('idea', 'prd'), lane('prd'), lane('dev')]
    const tickets = [ticket('a', 'idea', 'dev'), ticket('b', 'idea', 'dev'), ticket('c', 'idea'), ticket('d', 'idea', 'prd')]
    expect(laneTransitions(lanes, tickets)).toEqual([
      { from: 'idea', to: 'prd', kind: 'lane', ticketIds: [] },
      { from: 'idea', to: 'dev', kind: 'override', ticketIds: ['a', 'b'] }
    ])
  })

  it('drops targets that are hidden, missing, or the lane itself', () => {
    const lanes = [lane('idea', 'hidden'), lane('prd', 'prd')]
    const tickets = [ticket('a', 'idea', 'gone'), ticket('b', 'prd', 'prd'), ticket('c', 'hidden', 'idea')]
    expect(laneTransitions(lanes, tickets)).toEqual([])
  })

  it('treats the unassigned lane as a normal source', () => {
    const lanes = [lane(UNASSIGNED_LANE_ID, 'idea'), lane('idea')]
    const tickets = [ticket('a', UNASSIGNED_LANE_ID, UNASSIGNED_LANE_ID), ticket('b', UNASSIGNED_LANE_ID, 'idea')]
    expect(laneTransitions(lanes, tickets)).toEqual([{ from: UNASSIGNED_LANE_ID, to: 'idea', kind: 'lane', ticketIds: [] }])
  })
})
