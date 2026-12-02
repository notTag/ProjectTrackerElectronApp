import type { SwimLane, Ticket } from './tickets.js'
import { type ProjectBoard, boardLaneById, effectiveNextLaneId, UNASSIGNED_LANE_ID } from './board.js'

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

export const moveRulesList = (ticket: Pick<Ticket, 'moveRules'>): string[] => promptRules(ticket.moveRules ?? '')

// Checklist AND rules. An empty checklist passes only alongside rules, so a
// bare ticket keeps completing the old way: only a successful ▶ Run does it.
export const moveGatePasses = (ticket: Ticket | undefined): boolean => {
  if (!ticket) return false
  const hasRules = moveRulesList(ticket).length > 0
  const checklist = ticket.checklist ?? []
  const allItemsDone = checklist.every((item) => item.done)
  const checklistPasses = allItemsDone && (checklist.length > 0 || hasRules)
  return checklistPasses && moveRulesPass(ticket)
}

const moveRulesPass = (ticket: Ticket): boolean => {
  const hasRules = moveRulesList(ticket).length > 0
  return !hasRules || ticket.moveRulesPassedLaneId === ticket.laneId
}

// The lane a ticket is ready to move to, for the card label. With rules the gate
// is read live: the pass is lane-scoped so it can't go stale, and an agent's
// sqlite3 confirm shows after the poll. Without rules the checklist alone stays
// all-done after a move, so only a completion stamped in this lane counts.
export const isReadyToMove = (ticket: Ticket, board: ProjectBoard): string | undefined => {
  const currentLane = boardLaneById(board, ticket.laneId)
  const targetLaneId = effectiveNextLaneId(ticket, currentLane)
  if (!targetLaneId || targetLaneId === ticket.laneId) return undefined
  if (!boardLaneById(board, targetLaneId)) return undefined
  const hasRules = moveRulesList(ticket).length > 0
  const ready = hasRules ? moveGatePasses(ticket) : ticket.readyLaneId === ticket.laneId
  return ready ? targetLaneId : undefined
}

// A rules pass vouches for one lane and one set of rules, and a ready stamp for
// one lane. Any lane change (drag, outside write) or rules edit voids them, so
// dragging a ticket back can't revive a pass nobody re-checked.
const withoutStaleConfirmations = (ticket: Ticket, previousTicket: Ticket | undefined): Ticket => {
  if (!previousTicket) return ticket
  const laneChanged = previousTicket.laneId !== ticket.laneId
  const rulesChanged = (previousTicket.moveRules ?? '') !== (ticket.moveRules ?? '')
  const clearsPass = (laneChanged || rulesChanged) && ticket.moveRulesPassedLaneId !== undefined
  const clearsStamp = laneChanged && ticket.readyLaneId !== undefined
  if (!clearsPass && !clearsStamp) return ticket
  const cleared = { ...ticket }
  if (clearsPass) cleared.moveRulesPassedLaneId = undefined
  if (clearsStamp) cleared.readyLaneId = undefined
  return cleared
}

export interface CompletionMove {
  ticket: Ticket
  toLane: SwimLane
}

// Completed = the move gate (checklist + rules) just started passing, or the
// caller saw it finish another way (a successful ▶ Run, passed in
// alsoCompletedIds; with rules, only while they pass). A transition, not a
// state: a ticket already passing in previousBoard stays put. An unarmed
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
    const hasRules = moveRulesList(ticket).length > 0
    const runCompleted = alsoCompletedIds.includes(ticket.id) && (!hasRules || gatePassesNow)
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
    // The override is spent once it lands: from here the ticket inherits its new
    // lane's Next Lane instead of pointing at the lane it already sits in.
    const moved = {
      ...disarmed,
      laneId: toLane.id,
      moveToLaneId: undefined,
      moveRulesPassedLaneId: undefined,
      readyLaneId: undefined
    }
    moves.push({ ticket: moved, toLane })
    return moved
  })
  const anyChanged = tickets.some((ticket, index) => ticket !== nextBoard.tickets[index])
  return { board: anyChanged ? { ...nextBoard, tickets } : nextBoard, moves }
}
