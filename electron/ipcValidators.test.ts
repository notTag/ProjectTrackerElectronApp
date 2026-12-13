import { describe, expect, it } from 'vitest'

import {
  LANE_PATCH_KEYS,
  TICKET_PATCH_KEYS,
  invalidPatchError,
  isAutoRunTicketLaunch,
  isProjectPatch,
  isProjectTrackerState,
  isSwimLane,
  isTicket,
  isTicketWorktreeRequest,
  patchRejection
} from './ipcValidators.js'
import { createSeedState } from '../src/shared/projectTypes.js'
import { cloneTicketOnBoard } from '../src/shared/board.js'
import { boardWrites } from '../src/shared/boardWrites.js'

describe('isProjectTrackerState', () => {
  const seed = createSeedState()

  it('accepts the seed state', () => {
    expect(isProjectTrackerState(seed)).toBe(true)
  })

  it('rejects a state without snapshot projects', () => {
    expect(isProjectTrackerState({ ...seed, snapshot: {} })).toBe(false)
  })

  it('rejects non-string hidden paths', () => {
    expect(isProjectTrackerState({ ...seed, hiddenPaths: [1] })).toBe(false)
  })
})

describe('patchRejection', () => {
  it('accepts a known key', () => {
    expect(patchRejection(TICKET_PATCH_KEYS, { title: 'x' })).toBeUndefined()
  })

  it('rejects non-objects and arrays', () => {
    expect(patchRejection(TICKET_PATCH_KEYS, 'x')).toBe('patch must be an object')
    expect(patchRejection(TICKET_PATCH_KEYS, [])).toBe('patch must be an object')
  })

  it('names an unknown key', () => {
    expect(patchRejection(TICKET_PATCH_KEYS, { bogus: 1 })).toBe('rejected key "bogus"')
  })

  it('truncates a long rejected key to 64 characters', () => {
    const longKey = 'k'.repeat(100)
    const truncatedKey = 'k'.repeat(64)
    expect(patchRejection(TICKET_PATCH_KEYS, { [longKey]: 1 })).toBe(`rejected key "${truncatedKey}"`)
  })

  it('never clears required text', () => {
    expect(patchRejection(TICKET_PATCH_KEYS, { title: null })).toBe('rejected key "title"')
  })

  it('lets optional lane text be null', () => {
    expect(patchRejection(LANE_PATCH_KEYS, { outputTarget: null })).toBeUndefined()
  })

  it('checks graph positions', () => {
    expect(patchRejection(LANE_PATCH_KEYS, { graphPosition: { x: 1, y: 2 } })).toBeUndefined()
    expect(patchRejection(LANE_PATCH_KEYS, { graphPosition: null })).toBeUndefined()
    expect(patchRejection(LANE_PATCH_KEYS, { graphPosition: { x: 'a', y: 2 } })).toBe('rejected key "graphPosition"')
  })
})

describe('isTicket', () => {
  const ticket = { id: 't', createdAt: 'now', laneId: 'l', title: 'T', description: '' }

  it('accepts the required fields and ignores number', () => {
    expect(isTicket(ticket)).toBe(true)
    expect(isTicket({ ...ticket, number: 'any' })).toBe(true)
  })

  it('rejects a missing required field', () => {
    const { title: _title, ...untitled } = ticket
    expect(isTicket(untitled)).toBe(false)
  })

  it('rejects an unknown key', () => {
    expect(isTicket({ ...ticket, bogus: 1 })).toBe(false)
  })
})

describe('isSwimLane', () => {
  const lane = { id: 'l', name: 'N', agentPrompt: '', agentFilePath: '' }

  it('accepts the required fields', () => {
    expect(isSwimLane(lane)).toBe(true)
  })

  it('rejects a missing agent file path', () => {
    const { agentFilePath: _agentFilePath, ...incomplete } = lane
    expect(isSwimLane(incomplete)).toBe(false)
  })
})

describe('isProjectPatch', () => {
  it('accepts notes, priority and status', () => {
    expect(isProjectPatch({ notes: 'n', priority: 'high', status: 'active' })).toBe(true)
  })

  it('rejects a bad enum or an extra key', () => {
    expect(isProjectPatch({ priority: 'urgent' })).toBe(false)
    expect(isProjectPatch({ status: 'done' })).toBe(false)
    expect(isProjectPatch({ name: 'x' })).toBe(false)
  })
})

describe('ticket launch payloads', () => {
  const request = { number: 1, branchName: 'b' }

  it('requires an integer number and a branch name', () => {
    expect(isTicketWorktreeRequest(request)).toBe(true)
    expect(isTicketWorktreeRequest({ ...request, number: 1.5 })).toBe(false)
    expect(isTicketWorktreeRequest({ number: 1 })).toBe(false)
  })

  it('needs a command and allows only a string title', () => {
    const launch = { ...request, command: 'c' }
    expect(isAutoRunTicketLaunch(launch)).toBe(true)
    expect(isAutoRunTicketLaunch({ ...launch, title: 'T' })).toBe(true)
    expect(isAutoRunTicketLaunch({ ...launch, title: 1 })).toBe(false)
    expect(isAutoRunTicketLaunch(request)).toBe(false)
  })
})

describe('invalidPatchError', () => {
  it('wraps the rejection in the payload message', () => {
    expect(invalidPatchError('ticket', 'r').message).toBe('Invalid ticket update payload: r.')
  })
})

describe('nextLaneRules patches', () => {
  const rows = [{ rule: 'is a bug', laneId: 'dev' }]

  it('accepts rule rows and a clear on tickets and lanes', () => {
    expect(patchRejection(TICKET_PATCH_KEYS, { nextLaneRules: rows })).toBeUndefined()
    expect(patchRejection(LANE_PATCH_KEYS, { nextLaneRules: rows })).toBeUndefined()
    expect(patchRejection(LANE_PATCH_KEYS, { nextLaneRules: null })).toBeUndefined()
  })

  it('rejects a non-array and malformed rows', () => {
    const rejection = 'rejected key "nextLaneRules"'
    expect(patchRejection(TICKET_PATCH_KEYS, { nextLaneRules: 'is a bug' })).toBe(rejection)
    expect(patchRejection(TICKET_PATCH_KEYS, { nextLaneRules: [{ rule: 'x' }] })).toBe(rejection)
    expect(patchRejection(LANE_PATCH_KEYS, { nextLaneRules: [{ rule: 1, laneId: 'dev' }] })).toBe(rejection)
    expect(patchRejection(LANE_PATCH_KEYS, { nextLaneRules: [null] })).toBe(rejection)
  })
})

describe('ticket:create from a clone', () => {
  const visitedTicket = {
    id: 'source',
    number: 1,
    laneId: 'dev',
    title: 'Visited',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    laneVisits: [{ laneId: 'dev', enteredAt: '2026-01-01T00:00:00.000Z' }]
  }
  const board = { lanes: [{ id: 'dev', name: 'Dev', agentPrompt: '', agentFilePath: '' }], tickets: [visitedTicket] }

  it('sends a valid ticket without lane visits', () => {
    const [write] = boardWrites(board, cloneTicketOnBoard(board, 'source', 'clone'))
    expect(write.kind).toBe('ticket:create')
    const createdTicket = write.kind === 'ticket:create' ? write.ticket : undefined
    expect(createdTicket).not.toHaveProperty('laneVisits')
    expect(isTicket(createdTicket)).toBe(true)
  })
})
