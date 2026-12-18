import type { SwimLane, Ticket } from './tickets.js'
import type { LaneMarkdownKind } from './agents.js'
import { type ProjectBoard, boardLaneById, effectiveNextLaneId, unconditionalNextLaneId, UNASSIGNED_LANE_ID } from './board.js'

// Either toggle is enough: the lane's covers every ticket it runs, the
// ticket's covers that ticket wherever it runs.
export const isFullAuto = (ticket: Ticket, lane: SwimLane): boolean => Boolean(lane.fullAuto || ticket.fullAuto)

// Only unindented markers start a rule: indented sub-bullets and sub-steps stay
// inside their parent rule, indentation intact.
const BULLET_RULE = /^[-*]\s+(.*)$/

// Numbered rules keep their number in the text: prompts refer back to "steps 1-5".
const NUMBERED_RULE = /^\d+[.)]\s/

// A lane prompt read as a list of rules: a bullet or numbered line starts a rule,
// other lines continue the one before. Text above the first bullet is a rule too.
export const promptRules = (prompt: string): string[] => {
  const rules: string[] = []
  for (const rawLine of prompt.split('\n')) {
    const line = rawLine.trimEnd()
    if (!line.trim()) continue
    const bulletText = BULLET_RULE.exec(line)?.[1]
    const startsRule = bulletText !== undefined || NUMBERED_RULE.test(line) || rules.length === 0
    if (startsRule) rules.push(bulletText ?? line.trim())
    else rules[rules.length - 1] += `\n${line}`
  }
  return rules
}

export const rulesToPrompt = (rules: string[]): string =>
  rules.map((rule) => (NUMBERED_RULE.test(rule) ? rule : `- ${rule}`)).join('\n')

export const withGlobalRules = (globalRules: string[] | undefined, prompt: string): string => {
  const globalPrompt = rulesToPrompt(globalRules ?? [])
  return [globalPrompt, prompt.trim()].filter(Boolean).join('\n')
}

export const GLOBAL_RULES_FIELD = { agent: 'globalAgentRules', orchestrator: 'globalOrchestratorRules' } as const

export const boardGlobalRules = (board: ProjectBoard, kind: LaneMarkdownKind): string[] => board[GLOBAL_RULES_FIELD[kind]] ?? []

export interface ScopedRules {
  globalRules: string[]
  laneRules: string[]
}

const withoutIndex = (rules: string[], index: number) => rules.filter((_, ruleIndex) => ruleIndex !== index)

export const makeRuleGlobal = ({ globalRules, laneRules }: ScopedRules, laneIndex: number): ScopedRules => ({
  globalRules: [...globalRules, laneRules[laneIndex]],
  laneRules: withoutIndex(laneRules, laneIndex)
})

export const makeRuleLaneOnly = ({ globalRules, laneRules }: ScopedRules, globalIndex: number): ScopedRules => ({
  globalRules: withoutIndex(globalRules, globalIndex),
  laneRules: [globalRules[globalIndex], ...laneRules]
})

export const rulesEditRewritesPrompt = (prompt: string): boolean => {
  const rewrittenPrompt = rulesToPrompt(promptRules(prompt))
  const lines = prompt.split(/\r?\n/)
  const normalizedPrompt = lines.map((line) => line.trimEnd()).join('\n').trim()
  return rewrittenPrompt !== normalizedPrompt
}

export const moveRule = (rules: string[], fromIndex: number, toIndex: number): string[] => {
  const movedRules = [...rules]
  const isInRange = (index: number) => index >= 0 && index < rules.length
  if (!isInRange(fromIndex) || !isInRange(toIndex)) return movedRules
  const [rule] = movedRules.splice(fromIndex, 1)
  movedRules.splice(toIndex, 0, rule)
  return movedRules
}

export const laneHasAgentWork = (lane: SwimLane, agentFileHasText = false): boolean =>
  Boolean(lane.agentPrompt.trim()) || agentFileHasText

export const laneMayHaveAgentWork = (lane: SwimLane): boolean =>
  Boolean(lane.agentPrompt.trim() || lane.agentFilePath.trim())

export interface FullAutoHandoff {
  ticket: Ticket
  fromLane: SwimLane
  toLane: SwimLane
}

// The lane a ticket LEFT decides: its agent did the work and moved the ticket.
// Tickets new in nextBoard have no previous lane, so they never hand off.
export const fullAutoHandoffs = (previousBoard: ProjectBoard, nextBoard: ProjectBoard): FullAutoHandoff[] => {
  const previousLaneIdByTicketId = new Map(previousBoard.tickets.map((ticket) => [ticket.id, ticket.laneId]))
  const handoffs: FullAutoHandoff[] = []
  for (const ticket of nextBoard.tickets) {
    const previousLaneId = previousLaneIdByTicketId.get(ticket.id)
    if (previousLaneId === undefined || previousLaneId === ticket.laneId) continue
    if (ticket.laneId === UNASSIGNED_LANE_ID) continue
    const fromLane = boardLaneById(previousBoard, previousLaneId)
    const toLane = boardLaneById(nextBoard, ticket.laneId)
    if (!fromLane || !toLane) continue
    if (!isFullAuto(ticket, fromLane) || !laneMayHaveAgentWork(toLane)) continue
    handoffs.push({ ticket, fromLane, toLane })
  }
  return handoffs
}

export interface OffViewMove {
  ticketId: string
  fromLaneId: string
  toLaneId: string
}

const isLaneLive = (board: ProjectBoard, laneId: string) => boardLaneById(board, laneId) !== undefined

export const offViewMoves = (previousBoard: ProjectBoard, nextBoard: ProjectBoard): OffViewMove[] => {
  const previousLaneIdByTicketId = new Map(previousBoard.tickets.map((ticket) => [ticket.id, ticket.laneId]))
  return nextBoard.tickets.flatMap((ticket) => {
    const fromLaneId = previousLaneIdByTicketId.get(ticket.id)
    if (fromLaneId === undefined || fromLaneId === ticket.laneId) return []
    if (ticket.laneId === UNASSIGNED_LANE_ID) return []
    const bothLanesLive = isLaneLive(previousBoard, fromLaneId) && isLaneLive(nextBoard, ticket.laneId)
    return bothLanesLive ? [] : [{ ticketId: ticket.id, fromLaneId, toLaneId: ticket.laneId }]
  })
}

export const resumeOffViewMoves = (
  board: ProjectBoard,
  parkedMoves: OffViewMove[]
): { handoffs: FullAutoHandoff[]; stillParked: OffViewMove[] } => {
  const handoffs: FullAutoHandoff[] = []
  const stillParked: OffViewMove[] = []
  for (const move of parkedMoves) {
    const ticket = board.tickets.find((candidate) => candidate.id === move.ticketId)
    if (ticket?.laneId !== move.toLaneId) continue
    const fromLane = boardLaneById(board, move.fromLaneId)
    const toLane = boardLaneById(board, move.toLaneId)
    if (!fromLane || !toLane) stillParked.push(move)
    else if (isFullAuto(ticket, fromLane) && laneMayHaveAgentWork(toLane)) handoffs.push({ ticket, fromLane, toLane })
  }
  return { handoffs, stillParked }
}

export const moveGatePasses = (ticket: Ticket | undefined): boolean => {
  const checklist = ticket?.checklist ?? []
  return checklist.length > 0 && checklist.every((item) => item.done)
}

export const isReadyToMove = (ticket: Ticket, board: ProjectBoard): string | undefined => {
  const currentLane = boardLaneById(board, ticket.laneId)
  const targetLaneId = effectiveNextLaneId(ticket, currentLane)
  if (!targetLaneId || targetLaneId === ticket.laneId) return undefined
  if (!boardLaneById(board, targetLaneId)) return undefined
  return ticket.readyLaneId === ticket.laneId ? targetLaneId : undefined
}

const withoutStaleConfirmations = (ticket: Ticket, previousTicket: Ticket | undefined): Ticket => {
  const laneChanged = previousTicket !== undefined && previousTicket.laneId !== ticket.laneId
  if (!laneChanged || ticket.readyLaneId === undefined) return ticket
  return { ...ticket, readyLaneId: undefined }
}

const nextLaneRulesAfterLanding = (ticket: Ticket) =>
  unconditionalNextLaneId(ticket.nextLaneRules) ? undefined : ticket.nextLaneRules

export interface CompletionMove {
  ticket: Ticket
  toLane: SwimLane
}

export const completionMoves = (
  previousBoard: ProjectBoard,
  nextBoard: ProjectBoard,
  alsoCompletedIds: string[] = [],
  at = new Date().toISOString()
): { board: ProjectBoard; moves: CompletionMove[] } => {
  const previousTicketById = new Map(previousBoard.tickets.map((ticket) => [ticket.id, ticket]))
  const isJustCompleted = (ticket: Ticket) => {
    const previousTicket = previousTicketById.get(ticket.id)
    const gatePassesNow = moveGatePasses(ticket)
    const stayedInLane = previousTicket === undefined || previousTicket.laneId === ticket.laneId
    const gateJustPassed = stayedInLane && gatePassesNow && !moveGatePasses(previousTicket)
    const runLaneId = ticket.agentRun?.laneId ?? ticket.laneId
    const runCompleted = alsoCompletedIds.includes(ticket.id) && runLaneId === ticket.laneId
    return gateJustPassed || runCompleted
  }
  const gateJustFailed = (ticket: Ticket) =>
    !moveGatePasses(ticket) && moveGatePasses(previousTicketById.get(ticket.id))

  const moves: CompletionMove[] = []
  const tickets = nextBoard.tickets.map((incomingTicket) => {
    const previousTicket = previousTicketById.get(incomingTicket.id)
    let ticket = withoutStaleConfirmations(incomingTicket, previousTicket)
    if (ticket.readyLaneId && gateJustFailed(ticket)) ticket = { ...ticket, readyLaneId: undefined }
    if (ticket !== incomingTicket) ticket = { ...ticket, updatedAt: at }
    const currentLane = boardLaneById(nextBoard, ticket.laneId)
    const hiddenByWorkflow = currentLane === undefined
    if (hiddenByWorkflow || !isJustCompleted(ticket)) return ticket
    if (!isFullAuto(ticket, currentLane)) {
      if (ticket.readyLaneId === ticket.laneId) return ticket
      return { ...ticket, readyLaneId: ticket.laneId, updatedAt: at }
    }
    const toLaneId = effectiveNextLaneId(ticket, currentLane)
    const toLane = toLaneId ? boardLaneById(nextBoard, toLaneId) : undefined
    const movesLane = toLane !== undefined && toLane.id !== ticket.laneId
    if (!movesLane) return ticket
    const moved = {
      ...ticket,
      updatedAt: at,
      laneId: toLane.id,
      moveToLaneId: undefined,
      nextLaneRules: nextLaneRulesAfterLanding(ticket),
      readyLaneId: undefined
    }
    moves.push({ ticket: moved, toLane })
    return moved
  })
  const anyChanged = tickets.some((ticket, index) => ticket !== nextBoard.tickets[index])
  return { board: anyChanged ? { ...nextBoard, tickets } : nextBoard, moves }
}
