import { describe, expect, it } from 'vitest'

import {
  type SwimLane,
  type Ticket
} from './tickets'
import {
  createUnassignedLane,
  effectiveNextLaneId,
  removeLaneFromBoard,
  UNASSIGNED_LANE_ID,
  type ProjectBoard
} from './board'
import {
  completionMoves,
  fullAutoHandoffs,
  isFullAuto,
  isReadyToMove,
  makeRuleGlobal,
  makeRuleLaneOnly,
  moveRule,
  offViewMoves,
  resumeOffViewMoves,
  promptRules,
  withGlobalRules,
  rulesEditRewritesPrompt,
  rulesToPrompt
} from './moveRules'
import {
  DEFAULT_AGENT,
  ticketAgentPrompt
} from './agents'
import {
  autoRunUsesWorktrees,
  buildAutoRunLaunch
} from './autoRun'

describe('full auto', () => {
  const lane = (id: string, overrides: Partial<SwimLane> = {}): SwimLane => ({
    id,
    name: id.toUpperCase(),
    agentPrompt: `Do the ${id} work.`,
    agentFilePath: '',
    ...overrides
  })

  const ticket = (overrides: Partial<Ticket> = {}): Ticket => ({
    id: 'ticket-1',
    number: 7,
    laneId: 'prd',
    title: 'Add the thing',
    description: 'Make it work.',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  })

  const FULL_AUTO_SECTION = 'Full auto is on.'

  it('follows the ticket value, off when absent', () => {
    expect(isFullAuto(ticket())).toBe(false)
    expect(isFullAuto(ticket({ fullAuto: false }))).toBe(false)
    expect(isFullAuto(ticket({ fullAuto: true }))).toBe(true)
  })

  it.each([
    { laneFullAuto: true, ticketFullAuto: false },
    { laneFullAuto: false, ticketFullAuto: true },
    { laneFullAuto: true, ticketFullAuto: true },
    { laneFullAuto: false, ticketFullAuto: false }
  ])('prompts by the ticket: lane $laneFullAuto, ticket $ticketFullAuto', ({ laneFullAuto, ticketFullAuto }) => {
    const prompt = ticketAgentPrompt(ticket({ fullAuto: ticketFullAuto }), lane('prd', { fullAuto: laneFullAuto }))
    expect(prompt.includes(FULL_AUTO_SECTION)).toBe(ticketFullAuto)
  })

  it('adds the full auto section before the output only when on, and leaves the off prompt unchanged', () => {
    const outputLane = lane('prd', { outputTarget: 'docs/prd/' })
    const offPrompt = ticketAgentPrompt(ticket(), outputLane)
    expect(offPrompt).not.toContain(FULL_AUTO_SECTION)
    expect(ticketAgentPrompt(ticket({ fullAuto: false }), outputLane)).toBe(offPrompt)

    const onPrompt = ticketAgentPrompt(ticket({ fullAuto: true }), outputLane)
    const sections = onPrompt.split('\n\n')
    expect(sections.at(-2)).toMatch(/^Full auto is on\. /)
    expect(sections.at(-1)).toMatch(/^Output: docs\/prd\//)
    const onPromptWithoutSection = sections.filter((section) => !section.startsWith(FULL_AUTO_SECTION)).join('\n\n')
    expect(onPromptWithoutSection).toBe(offPrompt)
  })

  it('never lets a full auto agent end itself, and keeps open questions on screen', () => {
    const outputLane = lane('prd', { outputTarget: 'docs/prd/' })
    const onPrompt = ticketAgentPrompt(ticket({ fullAuto: true }), outputLane)
    const fullAutoSection = onPrompt.split('\n\n').at(-2)
    expect(fullAutoSection).toContain(
      'Never exit, kill your own process or close your tab, even with zero open questions: only the orchestrator closes tabs. With open questions, stop with them as the last thing on screen.'
    )
    expect(fullAutoSection).not.toMatch(/exit only|kill \$PPID/i)
  })

  // #106: a done message sent before the move lets the orchestrator close the
  // tab while the ticket is still in this lane, which marks the run interrupted.
  it('makes messaging the orchestrator the last step, after the move and the footer', () => {
    const agentPrompt = ticketAgentPrompt(ticket({ fullAuto: true }), lane('prd'))
    const fullAutoSection = agentPrompt.split('\n\n').at(-1) ?? ''
    const moveAt = fullAutoSection.indexOf('Finish in this order: move the ticket')
    const footerAt = fullAutoSection.indexOf('print your final footer', moveAt)
    const messageAt = fullAutoSection.indexOf('then message the orchestrator, if one is watching this lane, as your very last action', footerAt)
    expect(moveAt).toBeGreaterThan(-1)
    expect(footerAt).toBeGreaterThan(moveAt)
    expect(messageAt).toBeGreaterThan(footerAt)
    expect(fullAutoSection).toMatch(/Nothing comes after that message\.$/)
  })

  const boardWith = (tickets: Ticket[], prdOverrides: Partial<SwimLane> = {}): ProjectBoard => ({
    lanes: [lane('prd', prdOverrides), lane('dev'), lane('empty', { agentPrompt: '  ' })],
    tickets
  })

  const handoffTicketNumbers = (before: ProjectBoard, after: ProjectBoard) =>
    fullAutoHandoffs(before, after).map((handoff) => `${handoff.ticket.number}:${handoff.fromLane.id}->${handoff.toLane.id}`)

  it('does not hand off a ticket with Full auto off moved out of a full auto lane', () => {
    const before = boardWith([ticket({ fullAuto: false })], { fullAuto: true })
    const after = boardWith([ticket({ fullAuto: false, laneId: 'dev' })], { fullAuto: true })
    expect(handoffTicketNumbers(before, after)).toEqual([])
  })

  it('hands off a full auto ticket moved out of any lane', () => {
    const before = boardWith([ticket({ fullAuto: true })])
    const after = boardWith([ticket({ fullAuto: true, laneId: 'dev' })])
    const [handoff] = fullAutoHandoffs(before, after)
    expect(handoff.ticket).toBe(after.tickets[0])
    expect(handoff.toLane.name).toBe('DEV')
  })

  it('does not hand off when full auto is off, the target has no prompt, or the target is unassigned', () => {
    const offBefore = boardWith([ticket()])
    const offAfter = boardWith([ticket({ laneId: 'dev' })])
    expect(handoffTicketNumbers(offBefore, offAfter)).toEqual([])

    const onBefore = boardWith([ticket({ fullAuto: true })])
    expect(handoffTicketNumbers(onBefore, boardWith([ticket({ fullAuto: true, laneId: 'empty' })]))).toEqual([])
    const toUnassigned = boardWith([ticket({ fullAuto: true, laneId: UNASSIGNED_LANE_ID })])
    toUnassigned.unassignedLane = lane(UNASSIGNED_LANE_ID)
    expect(handoffTicketNumbers(onBefore, toUnassigned)).toEqual([])
  })

  it('does not hand off an unmoved ticket or one new in the next board', () => {
    const before = boardWith([ticket({ fullAuto: true })])
    expect(handoffTicketNumbers(before, boardWith([ticket({ fullAuto: true, title: 'Renamed' })]))).toEqual([])
    const newTicket = ticket({ id: 'new', number: 8, fullAuto: true, laneId: 'dev' })
    expect(handoffTicketNumbers(before, boardWith([ticket({ fullAuto: true }), newTicket]))).toEqual([])
  })

  describe('off-view handoffs', () => {
    const viewingOtherWorkflow = (tickets: Ticket[]): ProjectBoard => ({ lanes: [lane('hotfix')], tickets })

    it('parks a move between lanes the board does not show, and only those', () => {
      const before = viewingOtherWorkflow([ticket({ fullAuto: true }), ticket({ id: 'still', laneId: 'prd' })])
      const after = viewingOtherWorkflow([ticket({ fullAuto: true, laneId: 'dev' }), ticket({ id: 'still', laneId: 'prd' })])
      expect(offViewMoves(before, after)).toEqual([{ ticketId: 'ticket-1', fromLaneId: 'prd', toLaneId: 'dev' }])
      expect(offViewMoves(boardWith([ticket()]), boardWith([ticket({ laneId: 'dev' })]))).toEqual([])
    })

    it('hands off a parked move once its workflow is active again', () => {
      const parked = [{ ticketId: 'ticket-1', fromLaneId: 'prd', toLaneId: 'dev' }]
      const switchedBack = boardWith([ticket({ fullAuto: true, laneId: 'dev' })])
      const { handoffs, stillParked } = resumeOffViewMoves(switchedBack, parked)
      expect(handoffs.map(({ ticket: movedTicket, fromLane, toLane }) => `${movedTicket.number}:${fromLane.id}->${toLane.id}`)).toEqual([
        '7:prd->dev'
      ])
      expect(stillParked).toEqual([])
    })

    it('keeps a move parked while its lanes stay hidden, and drops it once the ticket moved on', () => {
      const parked = [{ ticketId: 'ticket-1', fromLaneId: 'prd', toLaneId: 'dev' }]
      const stillHidden = resumeOffViewMoves(viewingOtherWorkflow([ticket({ fullAuto: true, laneId: 'dev' })]), parked)
      expect(stillHidden).toEqual({ handoffs: [], stillParked: parked })

      const movedAgain = resumeOffViewMoves(boardWith([ticket({ fullAuto: true, laneId: 'empty' })]), parked)
      expect(movedAgain).toEqual({ handoffs: [], stillParked: [] })
    })

    it('resumes nothing when Full auto is off', () => {
      const parked = [{ ticketId: 'ticket-1', fromLaneId: 'prd', toLaneId: 'dev' }]
      const movedTicket = ticket({ fullAuto: false, laneId: 'dev' })
      expect(resumeOffViewMoves(boardWith([movedTicket], { fullAuto: true }), parked)).toEqual({ handoffs: [], stillParked: [] })
    })
  })

  describe('completionMoves', () => {
    const steps = (...done: boolean[]) => done.map((isDone, index) => ({ text: `step ${index}`, done: isDone }))
    const armed = (overrides: Partial<Ticket> = {}) =>
      ticket({ moveToLaneId: 'dev', fullAuto: true, checklist: steps(true, false), ...overrides })
    const completed = (overrides: Partial<Ticket> = {}) => armed({ checklist: steps(true, true), ...overrides })
    const movesBetween = (before: Ticket, after: Ticket, alsoCompletedIds: string[] = [], at?: string) =>
      completionMoves(boardWith([before]), boardWith([after]), alsoCompletedIds, at)

    it('moves a ticket whose checklist just went all-done and clears the spent override, keeping Full auto on', () => {
      const { board, moves } = movesBetween(armed(), completed(), [], '2026-02-02T00:00:00.000Z')
      expect(moves.map((move) => `${move.ticket.number}->${move.toLane.name}`)).toEqual(['7->DEV'])
      expect(board.tickets[0]).toMatchObject({
        laneId: 'dev',
        moveToLaneId: undefined,
        fullAuto: true,
        updatedAt: '2026-02-02T00:00:00.000Z'
      })
    })

    it('moves on a completion the caller reports, with no checklist at all', () => {
      const noChecklist = armed({ checklist: undefined })
      expect(movesBetween(noChecklist, noChecklist, ['ticket-1']).moves).toHaveLength(1)
      expect(movesBetween(noChecklist, noChecklist).moves).toEqual([])
    })

    it('does not move a ticket already all-done before, or one with Full auto off', () => {
      const alreadyDone = movesBetween(completed(), completed({ title: 'Renamed' }))
      expect(alreadyDone.moves).toEqual([])
      expect(alreadyDone.board.tickets[0].laneId).toBe('prd')

      const manual = movesBetween(armed({ fullAuto: false }), completed({ fullAuto: false }))
      expect(manual.moves).toEqual([])
      expect(manual.board.tickets[0].laneId).toBe('prd')
    })

    it('does not move or change the ticket when the target lane is gone or is the current lane', () => {
      const deletedTargetAfter = completed({ moveToLaneId: 'gone' })
      const deletedTarget = movesBetween(armed({ moveToLaneId: 'gone' }), deletedTargetAfter)
      expect(deletedTarget.moves).toEqual([])
      expect(deletedTarget.board.tickets[0]).toBe(deletedTargetAfter)

      const sameLaneAfter = completed({ moveToLaneId: 'prd' })
      const sameLane = movesBetween(armed({ moveToLaneId: 'prd' }), sameLaneAfter)
      expect(sameLane.moves).toEqual([])
      expect(sameLane.board.tickets[0]).toBe(sameLaneAfter)
    })

    it('ignores PR state: completion alone moves an armed ticket', () => {
      const openInPr = { pullRequestState: 'open' as const, laneId: 'in-pr' }
      const inPrBoard = (entry: Ticket): ProjectBoard => ({ lanes: [lane('in-pr'), lane('dev')], tickets: [entry] })
      const completedMoves = completionMoves(inPrBoard(armed(openInPr)), inPrBoard(completed(openInPr)), [])
      expect(completedMoves.moves).toHaveLength(1)
      const mergedOnlyMoves = completionMoves(inPrBoard(armed(openInPr)), inPrBoard(armed({ ...openInPr, pullRequestState: 'merged' })), [])
      expect(mergedOnlyMoves.moves).toEqual([])
    })

    it('never moves a ticket again that already left the lane it completed in', () => {
    const prdRun = { at: '2026-02-02T00:00:00.000Z', laneId: 'prd', output: '' }
    const movedByAgent = completed({ laneId: 'dev', moveToLaneId: 'empty', agentRun: prdRun })
    const before = armed({ laneId: 'prd', agentRun: prdRun })
    expect(movesBetween(before, movedByAgent, [movedByAgent.id]).moves).toEqual([])
    expect(movesBetween(before, movedByAgent).moves).toEqual([])
  })

  it('returns the next board itself when nothing completed', () => {
      const after = boardWith([armed({ title: 'Renamed' })])
      expect(completionMoves(boardWith([armed()]), after).board).toBe(after)
    })

    it('can move to the No status column', () => {
      const toUnassigned = { moveToLaneId: UNASSIGNED_LANE_ID }
      const { moves } = movesBetween(armed(toUnassigned), completed(toUnassigned))
      expect(moves[0].toLane.id).toBe(UNASSIGNED_LANE_ID)
    })

    it('clears Move to on tickets targeting a deleted lane', () => {
      const board = removeLaneFromBoard(boardWith([armed()]), 'dev')
      expect(board.tickets[0]).toMatchObject({ moveToLaneId: undefined, fullAuto: true, laneId: 'prd' })
    })

    it('moves an armed ticket with no override to its lane\'s Next Lane; an override wins', () => {
      const inheriting = { moveToLaneId: undefined }
      const before = completionMoves(
        boardWith([armed(inheriting)], { nextLaneId: 'empty' }),
        boardWith([completed(inheriting)], { nextLaneId: 'empty' })
      )
      expect(before.moves.map((move) => move.toLane.id)).toEqual(['empty'])

      const overridden = completionMoves(
        boardWith([armed()], { nextLaneId: 'empty' }),
        boardWith([completed()], { nextLaneId: 'empty' })
      )
      expect(overridden.moves.map((move) => move.toLane.id)).toEqual(['dev'])
    })

    it('keeps a completed ticket with Full auto off in its Full auto lane, ready to move', () => {
      const ticketOff = { moveToLaneId: undefined, fullAuto: false }
      const { board, moves } = completionMoves(
        boardWith([armed(ticketOff)], { nextLaneId: 'dev', fullAuto: true }),
        boardWith([completed(ticketOff)], { nextLaneId: 'dev', fullAuto: true })
      )
      expect(moves).toEqual([])
      expect(board.tickets[0]).toMatchObject({ laneId: 'prd', readyLaneId: 'prd', fullAuto: false })
    })

    it('does not move a ticket without Full auto even when its lane has a Next Lane', () => {
      const unarmed = { moveToLaneId: undefined, fullAuto: false }
      const { moves } = completionMoves(
        boardWith([armed(unarmed)], { nextLaneId: 'dev' }),
        boardWith([completed(unarmed)], { nextLaneId: 'dev' })
      )
      expect(moves).toEqual([])
    })

    describe('ready to move', () => {
      const unarmed = { moveToLaneId: undefined, fullAuto: false }
      const nextLane = { nextLaneId: 'dev' }

      it('stamps an unarmed completion and labels it with the target lane', () => {
        const { board } = completionMoves(
          boardWith([armed(unarmed)], nextLane),
          boardWith([completed(unarmed)], nextLane)
        )
        expect(board.tickets[0].readyLaneId).toBe('prd')
        expect(isReadyToMove(board.tickets[0], board)).toBe('dev')
      })

      it('clears the stamp once the gate stops passing', () => {
        const stamped = completed({ ...unarmed, readyLaneId: 'prd' })
        const reopened = armed({ ...unarmed, readyLaneId: 'prd' })
        const previousBoard = boardWith([stamped], nextLane)
        const nextBoard = boardWith([reopened], nextLane)
        const { board } = completionMoves(previousBoard, nextBoard)
        expect(board.tickets[0].readyLaneId).toBeUndefined()
      })

      it('has no label without a resolvable next lane, or once the ticket left the stamped lane', () => {
        const stamped = completed({ ...unarmed, readyLaneId: 'prd' })
        expect(isReadyToMove(stamped, boardWith([stamped]))).toBeUndefined()
        const movedOn = { ...stamped, laneId: 'dev', moveToLaneId: 'empty' }
        expect(isReadyToMove(movedOn, boardWith([movedOn]))).toBeUndefined()
        expect(isReadyToMove({ ...movedOn, readyLaneId: 'dev' }, boardWith([movedOn]))).toBe('empty')
      })

    })

    describe('unconditional Next Lane rule', () => {
      const alwaysToDev = { moveToLaneId: undefined, nextLaneRules: [{ rule: '', laneId: 'dev' }] }

      it('moves to its lane and is spent on landing', () => {
        const { board, moves } = movesBetween(armed(alwaysToDev), completed(alwaysToDev))
        expect(moves.map((move) => move.toLane.id)).toEqual(['dev'])
        expect(board.tickets[0]).toMatchObject({ laneId: 'dev', nextLaneRules: undefined })
      })

      it('is spent when an agent-picked Next Lane sends the ticket elsewhere', () => {
        const agentPicked = { ...alwaysToDev, moveToLaneId: 'empty' }
        const { board, moves } = movesBetween(armed(agentPicked), completed(agentPicked))
        expect(moves.map((move) => move.toLane.id)).toEqual(['empty'])
        expect(board.tickets[0]).toMatchObject({ laneId: 'empty', nextLaneRules: undefined })
      })

      it('keeps conditional rules after a move', () => {
        const conditional = { moveToLaneId: 'dev', nextLaneRules: [{ rule: 'it is a bug', laneId: 'empty' }] }
        const { board } = movesBetween(armed(conditional), completed(conditional))
        expect(board.tickets[0].nextLaneRules).toEqual(conditional.nextLaneRules)
      })
    })
  })

  it('ticketAgentPrompt never adds a Move rules section', () => {
    expect(ticketAgentPrompt(ticket({ moveRules: '- PR merged' }), lane('prd'))).not.toContain('Move rules')
  })

  describe('effectiveNextLaneId', () => {
    const inPrd = { laneId: 'prd' }
    it('prefers the ticket, falls back to the lane, else undefined', () => {
      expect(effectiveNextLaneId({ ...inPrd, moveToLaneId: 'dev' }, lane('prd', { nextLaneId: 'qa' }))).toBe('dev')
      expect(effectiveNextLaneId(inPrd, lane('prd', { nextLaneId: 'qa' }))).toBe('qa')
      expect(effectiveNextLaneId(inPrd, lane('prd'))).toBeUndefined()
      expect(effectiveNextLaneId(inPrd, undefined)).toBeUndefined()
      const unassigned = { ...createUnassignedLane(), nextLaneId: 'idea' }
      expect(effectiveNextLaneId({ laneId: UNASSIGNED_LANE_ID }, unassigned)).toBe('idea')
    })

    it('treats an override naming the ticket\'s own lane as stale and inherits', () => {
      expect(effectiveNextLaneId({ ...inPrd, moveToLaneId: 'prd' }, lane('prd', { nextLaneId: 'dev' }))).toBe('dev')
    })

    it('resolves a single rule with no text as the ticket\'s Next Lane', () => {
      const prdLane = lane('prd', { nextLaneId: 'qa' })
      const always = (laneId: string) => ({ ...inPrd, nextLaneRules: [{ rule: '', laneId }] })
      expect(effectiveNextLaneId(always('dev'), prdLane)).toBe('dev')
      expect(effectiveNextLaneId(always('prd'), prdLane)).toBe('qa')
      expect(effectiveNextLaneId({ ...always('dev'), moveToLaneId: 'empty' }, prdLane)).toBe('empty')
      const conditional = { ...inPrd, nextLaneRules: [{ rule: 'it is a bug', laneId: 'dev' }] }
      expect(effectiveNextLaneId(conditional, prdLane)).toBe('qa')
    })
  })

  it('removeLaneFromBoard clears lane Next Lane pointers, the unassigned lane\'s included', () => {
    const board: ProjectBoard = {
      ...boardWith([], { nextLaneId: 'dev' }),
      unassignedLane: { ...createUnassignedLane(), nextLaneId: 'dev' }
    }
    const removed = removeLaneFromBoard(board, 'dev')
    expect(removed.lanes.map((each) => each.nextLaneId)).toEqual([undefined, undefined])
    expect(removed.unassignedLane?.nextLaneId).toBeUndefined()
  })

  it('removeLaneFromBoard never turns Full auto on or off', () => {
    const manual = ticket({ id: 'a', laneId: 'prd' })
    const fullAuto = ticket({ id: 'b', laneId: 'prd', moveToLaneId: 'dev', fullAuto: true })
    const removed = removeLaneFromBoard(boardWith([manual, fullAuto], { nextLaneId: 'dev' }), 'prd')
    expect(removed.tickets.map((each) => Boolean(each.fullAuto))).toEqual([false, true])
  })

  it('keeps a ticket on its existing branch and drops its worktree path from the prompt when worktrees are on', () => {
    const placedTicket = ticket({ branchName: 't7-existing', worktreePath: '/code/.worktrees/t7' })
    const { launch } = buildAutoRunLaunch(placedTicket, lane('dev'), DEFAULT_AGENT, {}, true)
    expect(launch.branchName).toBe('t7-existing')
    expect(launch.command).toContain('Branch: t7-existing')
    expect(launch.command).not.toContain('Worktree:')
    expect(launch.title).toMatch(/^7-DEV-Add the thing · [0-9a-f]{8}$/)

    const inPlace = buildAutoRunLaunch(placedTicket, lane('dev'), DEFAULT_AGENT, {}, false)
    expect(inPlace.launch.command).toContain('Worktree: /code/.worktrees/t7')
  })

  // #124
  it('titles each launch with its own session id and tells the agent both', () => {
    const orchestrated = { orchestratorName: 'AUTORUN-ORCHESTRATOR-DEV · app#1a2b3c' }
    const first = buildAutoRunLaunch(ticket(), lane('dev'), DEFAULT_AGENT, orchestrated, true)
    const second = buildAutoRunLaunch(ticket(), lane('dev'), DEFAULT_AGENT, orchestrated, true)
    expect(first.launch.title).not.toBe(second.launch.title)
    expect(first.launch.title?.endsWith(` · ${first.sessionId?.slice(0, 8)}`)).toBe(true)
    expect(first.launch.command).toContain(`Your session id is ${first.sessionId}; your tab is`)
    expect(first.launch.command).toContain('in every message to the orchestrator.')
  })

  it('keeps the plain title and no session line for an agent that cannot resume', () => {
    const noResume = { ...DEFAULT_AGENT, sessionArgs: undefined, resumeArgs: undefined }
    const { launch, sessionId } = buildAutoRunLaunch(ticket(), lane('dev'), noResume, {}, true)
    expect(sessionId).toBeUndefined()
    expect(launch.title).toBe('7-DEV-Add the thing')
    expect(launch.command).not.toContain('Your session id')
  })

  it('keeps worktrees on for a ticket that already has one, even when the lane has them off', () => {
    const worktreesOff = lane('dev', { autoRunWorktrees: false })
    expect(autoRunUsesWorktrees(worktreesOff)).toBe(false)
    expect(autoRunUsesWorktrees(worktreesOff, ticket({ worktreePath: '/code/.worktrees/t7' }))).toBe(true)
    expect(autoRunUsesWorktrees(lane('dev'), ticket())).toBe(true)
  })
})

describe('promptRules / rulesToPrompt', () => {
  const bulletPrompt = [
    '- Fill out the missing details for the ticket in the project tracker. ',
    "- If there are no open questions move the ticket, update the ticket status to 'PRD'. ",
    '',
    '- As soon as you are done, send a message to the Orchestrator agent.'
  ].join('\n')
  const numberedPrompt = [
    '1. Verify if there is an existing worktree. 2. Use the /worktree skill for all work in this lane. ',
    '3. Upon completion of work, verify all original tasks have been completed. ',
    '5. Upon completion of steps 1-5, move the ticket.',
    '- As soon as you are done, send a message to the Orchestrator agent.'
  ].join('\n')

  it('splits bullets into rules, dropping markers, blank lines and trailing spaces', () => {
    expect(promptRules(bulletPrompt)).toEqual([
      'Fill out the missing details for the ticket in the project tracker.',
      "If there are no open questions move the ticket, update the ticket status to 'PRD'.",
      'As soon as you are done, send a message to the Orchestrator agent.'
    ])
  })

  it('keeps numbered lines as their own rules with the number intact', () => {
    const rules = promptRules(numberedPrompt)
    expect(rules).toHaveLength(4)
    expect(rules[2]).toBe('5. Upon completion of steps 1-5, move the ticket.')
    expect(rulesToPrompt(rules)).toBe(numberedPrompt.split('\n').map(line => line.trimEnd()).join('\n'))
  })

  it('joins continuation lines and treats text before the first bullet as a rule', () => {
    expect(promptRules('Intro line\n- first\n  more of first\n* second')).toEqual(['Intro line', 'first\n  more of first', 'second'])
  })

  it('round-trips through rulesToPrompt', () => {
    for (const prompt of [bulletPrompt, numberedPrompt, 'Intro\n- a\n  b\n- - dash']) {
      const rules = promptRules(prompt)
      expect(promptRules(rulesToPrompt(rules))).toEqual(rules)
    }
    expect(rulesToPrompt(promptRules(bulletPrompt))).toBe(promptRules(bulletPrompt).map(rule => `- ${rule}`).join('\n'))
  })

  it('keeps indented sub-bullets and sub-steps inside their parent rule', () => {
    const nestedPrompt = '1. Open the PR.\n   - TOF body:\n     - tabs for nesting\n   2) sub-step\n- Post the link.'
    const rules = promptRules(nestedPrompt)
    expect(rules).toEqual(['1. Open the PR.\n   - TOF body:\n     - tabs for nesting\n   2) sub-step', 'Post the link.'])
    expect(rulesToPrompt(rules)).toBe(nestedPrompt)
  })

  it('maps an empty prompt to no rules and back', () => {
    expect(promptRules('  \n\n')).toEqual([])
    expect(rulesToPrompt([])).toBe('')
  })
})

describe('moveRule', () => {
  const rules = ['a', 'b', 'c', 'd']

  it('moves the first rule to last', () => {
    expect(moveRule(rules, 0, 3)).toEqual(['b', 'c', 'd', 'a'])
  })

  it('moves the last rule to first', () => {
    expect(moveRule(rules, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
  })

  it('moves a middle rule', () => {
    expect(moveRule(rules, 1, 2)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('returns an unchanged copy for the same or an out-of-range index', () => {
    expect(moveRule(rules, 2, 2)).toEqual(rules)
    expect(moveRule(rules, 0, -1)).toEqual(rules)
    expect(moveRule(rules, 4, 0)).toEqual(rules)
    expect(moveRule(rules, 2, 2)).not.toBe(rules)
    expect(moveRule(rules, 4, 0)).not.toBe(rules)
    expect(rules).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('rulesEditRewritesPrompt', () => {
  it('is false for a prompt that is already a rules list', () => {
    expect(rulesEditRewritesPrompt('- first\n- second\n1. numbered')).toBe(false)
    expect(rulesEditRewritesPrompt('')).toBe(false)
    expect(rulesEditRewritesPrompt('- a  \r\n- b')).toBe(false)
  })

  it('is true when headings, blank lines or prose would collapse into bullets', () => {
    expect(rulesEditRewritesPrompt('## Heading\n- rule')).toBe(true)
    expect(rulesEditRewritesPrompt('- one\n\n- two')).toBe(true)
    expect(rulesEditRewritesPrompt('Just a paragraph.')).toBe(true)
  })
})

describe('global rules', () => {
  const scoped = { globalRules: ['Log DB queries.'], laneRules: ['Write a PRD.', 'Attach it.'] }

  it('moves a lane rule to the end of the board list when made global', () => {
    expect(makeRuleGlobal(scoped, 1)).toEqual({ globalRules: ['Log DB queries.', 'Attach it.'], laneRules: ['Write a PRD.'] })
  })

  it('moves a global rule to the top of this lane when made lane-only', () => {
    expect(makeRuleLaneOnly(scoped, 0)).toEqual({ globalRules: [], laneRules: ['Log DB queries.', 'Write a PRD.', 'Attach it.'] })
  })

  it('puts globals ahead of the lane prompt and leaves a prose prompt untouched', () => {
    expect(withGlobalRules(['Log DB queries.'], 'Write a PRD.\nKeep it short.')).toBe('- Log DB queries.\nWrite a PRD.\nKeep it short.')
    expect(withGlobalRules(undefined, '  Write a PRD.  ')).toBe('Write a PRD.')
    expect(withGlobalRules(['Log DB queries.'], '')).toBe('- Log DB queries.')
  })

  it('gives every lane, including one added later, the same agent globals', () => {
    const ticket: Ticket = { id: 't', number: 1, laneId: 'new', title: 'T', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
    const newLane: SwimLane = { id: 'new', name: 'New', agentPrompt: '', agentFilePath: '' }
    const prompt = ticketAgentPrompt(ticket, newLane, { globalAgentRules: ['Log DB queries.'] })
    expect(prompt.split('\n')).toContain('- Log DB queries.')
  })
})
