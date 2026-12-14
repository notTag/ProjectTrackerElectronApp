import type { SwimLane, Ticket } from './tickets.js'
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

const nextLaneRulesAfterLanding = (ticket: Ticket, landedLaneId: string) =>
  unconditionalNextLaneId(ticket.nextLaneRules) === landedLaneId ? undefined : ticket.nextLaneRules

export interface CompletionMove {
  ticket: Ticket
  toLane: SwimLane
}

// Completed = the checklist gate just started passing, or the caller saw it
// finish another way (a successful ▶ Run, passed in alsoCompletedIds). A
// transition, not a state: a ticket already passing in previousBoard stays put. An unarmed
// completion is stamped as readyLaneId for the card label instead, and cleared
// once the gate stops passing. Every completed ticket with Next Lane armed is
// disarmed, even when it is already in its target lane or that lane is gone,
// so a later re-completion never moves it.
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
    const gateJustPassed = gatePassesNow && !moveGatePasses(previousTicket)
    const runCompleted = alsoCompletedIds.includes(ticket.id)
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
    if (!ticket.moveOnComplete) {
      if (ticket.readyLaneId === ticket.laneId) return ticket
      return { ...ticket, readyLaneId: ticket.laneId, updatedAt: at }
    }
    const toLaneId = effectiveNextLaneId(ticket, currentLane)
    const toLane = toLaneId ? boardLaneById(nextBoard, toLaneId) : undefined
    const movesLane = toLane !== undefined && toLane.id !== ticket.laneId
    const disarmed = { ...ticket, moveOnComplete: false, updatedAt: at }
    if (!movesLane) return disarmed
    // The override and an unconditional rule are spent once they land: from here
    // the ticket inherits its new lane's Next Lane instead of bouncing back.
    const moved = {
      ...disarmed,
      laneId: toLane.id,
      moveToLaneId: undefined,
      nextLaneRules: nextLaneRulesAfterLanding(ticket, toLane.id),
      readyLaneId: undefined
    }
    moves.push({ ticket: moved, toLane })
    return moved
  })
  const anyChanged = tickets.some((ticket, index) => ticket !== nextBoard.tickets[index])
  return { board: anyChanged ? { ...nextBoard, tickets } : nextBoard, moves }
}
