import type { SwimLane, Ticket, TicketAgentRun } from './tickets.js'
import { type Agent, type TicketPromptContext, newAgentSessionId, singleLineText, ticketAgentPrompt, ticketSessionName, ticketShellCommand } from './agents.js'
import { isRemoteMachine } from './machines.js'
import { type ProjectBoard, type WorkflowSummary, workflowMoveBlock } from './board.js'

// Long enough for a real terminal run to be well under way; past it, a tab
// nobody can see is presumed gone.
export const STALE_RUN_MS = 45 * 60 * 1000

export type TabLiveness = 'alive' | 'gone' | 'unknown'

// Sent by main when a headless run hit a transient failure and is about to retry.
export interface AgentRetryEvent {
  sessionId?: string
  attempt: number
  of: number
  delayMs: number
}

export const runningAgentRuns = (tickets: Ticket[]): Ticket[] =>
  tickets.filter((ticket) => ticket.agentRun?.status === 'running' && ticket.agentRun.laneId === ticket.laneId)

export const isAgentRunningOn = (agentRunning: Record<string, boolean>, ticket: Ticket): boolean =>
  Boolean(agentRunning[ticket.id]) || runningAgentRuns([ticket]).length > 0

export type WorkflowMoveSkipReason = 'holdsTicketLane' | 'agentRunning'

export interface WorkflowMoveSplit {
  movable: Ticket[]
  skipped: { ticket: Ticket; reason: WorkflowMoveSkipReason }[]
}

export const workflowMoveSplit = (
  board: ProjectBoard,
  workflow: WorkflowSummary,
  tickets: Ticket[],
  isRunning: (ticket: Ticket) => boolean
): WorkflowMoveSplit => {
  const split: WorkflowMoveSplit = { movable: [], skipped: [] }
  for (const ticket of tickets) {
    const alreadyInWorkflow = workflowMoveBlock(board, workflow, ticket) === 'holdsTicketLane'
    if (alreadyInWorkflow) split.skipped.push({ ticket, reason: 'holdsTicketLane' })
    else if (isRunning(ticket)) split.skipped.push({ ticket, reason: 'agentRunning' })
    else split.movable.push(ticket)
  }
  return split
}

// A headless run lives in the main process, so one started before this app
// launch died with the old process. A tab outlives the app, so only its
// absence (or age, when it can't be looked for) says the run is over.
// A tab that died this session is left to the stale threshold: it may still
// be opening.
const runIsOver = (
  ticket: Ticket,
  livenessByTicketId: Record<string, TabLiveness>,
  now: number,
  appStartedAt: number
): boolean => {
  const run = ticket.agentRun as TicketAgentRun
  const startedAt = Date.parse(run.startedAt ?? run.at)
  const startedBeforeApp = startedAt < appStartedAt
  const isStale = now - startedAt > STALE_RUN_MS
  if (run.mode !== 'terminal') return startedBeforeApp
  const liveness = livenessByTicketId[ticket.id] ?? 'unknown'
  if (liveness === 'alive') return false
  if (liveness === 'gone') return startedBeforeApp || isStale
  return isStale
}

export const runsToInterrupt = (
  tickets: Ticket[],
  livenessByTicketId: Record<string, TabLiveness>,
  now: number,
  appStartedAt: number
): Ticket[] => runningAgentRuns(tickets).filter((ticket) => runIsOver(ticket, livenessByTicketId, now, appStartedAt))

export const leftLaneAgentRuns = (tickets: Ticket[]): Ticket[] =>
  tickets.filter((ticket) => ticket.agentRun?.status === 'running' && ticket.agentRun.laneId !== ticket.laneId)

export const runsToCloseOut = (
  tickets: Ticket[],
  livenessByTicketId: Record<string, TabLiveness>,
  now: number,
  appStartedAt: number
): Ticket[] => leftLaneAgentRuns(tickets).filter((ticket) => runIsOver(ticket, livenessByTicketId, now, appStartedAt))

// Enough of the title to recognise the ticket; the number already identifies it.
const BRANCH_SLUG_WORD_COUNT = 3

// A ticket's own branch wins; otherwise one is derived from its number and
// title, so a re-run of the same ticket lands on the same branch.
export const ticketBranchName = (ticket: Ticket): string => {
  const ownBranch = ticket.branchName?.trim()
  if (ownBranch) return ownBranch
  const titleWords = ticket.title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const titleSlug = titleWords.slice(0, BRANCH_SLUG_WORD_COUNT).join('-')
  const ticketPrefix = `t${ticket.number}`
  return titleSlug ? `${ticketPrefix}-${titleSlug}` : ticketPrefix
}

// Long enough to tell tickets apart; the terminal truncates tabs further anyway,
// which is why the number leads.
const TAB_TITLE_MAX_CODE_POINTS = 40

const TAB_SESSION_SUFFIX_LENGTH = 8

export const tabSessionSuffix = (sessionId: string): string => sessionId.slice(0, TAB_SESSION_SUFFIX_LENGTH)

// Counting code points rather than UTF-16 units keeps an emoji's surrogate pair
// whole at the cut. Only the ticket title is cut: the number-lane prefix and
// the session suffix are what tell tabs apart. The suffix makes two runs of one
// ticket in one lane distinguishable, so the orchestrator closes the right one (#124).
export const ticketTabTitle = (
  ticket: Pick<Ticket, 'number' | 'title'>,
  lane: Pick<SwimLane, 'id' | 'name'>,
  sessionId?: string
): string => {
  const baseTitle = ticketTabTitleWithoutSession(ticket, lane)
  if (!sessionId) return baseTitle
  return `${baseTitle} · ${tabSessionSuffix(sessionId)}`
}

const ticketTabTitleWithoutSession = (
  ticket: Pick<Ticket, 'number' | 'title'>,
  lane: Pick<SwimLane, 'id' | 'name'>
): string => {
  const prefix = ticketSessionName(ticket, lane)
  const titleCodePoints = Array.from(singleLineText(ticket.title))
  if (titleCodePoints.length === 0) return prefix
  const titleBudget = TAB_TITLE_MAX_CODE_POINTS - Array.from(prefix).length - 1
  if (titleCodePoints.length <= titleBudget) return `${prefix}-${titleCodePoints.join('')}`
  const keptTitleCodePoints = titleCodePoints.slice(0, Math.max(titleBudget, 0))
  const keptTitle = keptTitleCodePoints.join('').trimEnd()
  return keptTitle ? `${prefix}-${keptTitle}…` : prefix
}

// One tab of a terminal launch. No title leaves the terminal's own.
export interface TerminalTab {
  title?: string
  command: string
}

export const homeRelativeRemotePath = (remotePath: string) => (remotePath.startsWith('~/') ? remotePath.slice(2) || '.' : remotePath)

// One ticket of an Auto Run as it crosses IPC. With worktrees on, main makes
// the ticket's worktree on branchName and runs the command inside it.
export interface AutoRunTicketLaunch {
  number: number
  branchName: string
  command: string
  title?: string
  machine?: string
}

export type TicketWorktreeRequest = Pick<AutoRunTicketLaunch, 'number' | 'branchName'>

export interface HeadlessAutoRunEntry {
  ticket: Ticket
  prompt: string
  branchName: string
  machine?: string
}

export interface AutoRunLaunchEntry {
  ticket: Ticket
  launch: AutoRunTicketLaunch
  agentId?: string
  sessionId?: string
}

// With worktrees on, the branch goes into the ticket before its prompt is
// built, so the agent is told which branch it is working on. Any older
// worktree path is dropped from the prompt: the tab runs in the one main
// returns, which for a ticket that already has one is the same path.
const ticketAsAutoRun = (ticket: Ticket, useWorktrees: boolean) => {
  const branchName = ticketBranchName(ticket)
  const ticketAsRun = useWorktrees ? { ...ticket, branchName, worktreePath: undefined } : ticket
  return { branchName, ticketAsRun }
}

export const buildHeadlessAutoRunEntry = (
  ticket: Ticket,
  lane: SwimLane,
  context: TicketPromptContext,
  useWorktrees: boolean
): HeadlessAutoRunEntry => {
  const { branchName, ticketAsRun } = ticketAsAutoRun(ticket, useWorktrees)
  const prompt = ticketAgentPrompt(ticketAsRun, lane, context)
  return { ticket, prompt, branchName }
}

export const buildAutoRunLaunch = (
  ticket: Ticket,
  lane: SwimLane,
  agent: Agent,
  context: TicketPromptContext,
  useWorktrees: boolean,
  model?: string
): AutoRunLaunchEntry => {
  const { branchName, ticketAsRun } = ticketAsAutoRun(ticket, useWorktrees)
  // Fresh per launch: the CLI refuses a session id that is already in use.
  const sessionId = newAgentSessionId(agent)
  const title = ticketTabTitle(ticket, lane, sessionId)
  const contextWithSession = { ...context, sessionId, tabTitle: title }
  const command = ticketShellCommand(ticketAsRun, lane, agent, contextWithSession, model, sessionId)
  const launch = { number: ticket.number, branchName, command, title }
  return { ticket, launch, agentId: agent.id, sessionId }
}

export const launchOnMachine = (entry: AutoRunLaunchEntry, machineRef: string): AutoRunLaunchEntry =>
  isRemoteMachine(machineRef) ? { ...entry, launch: { ...entry.launch, machine: machineRef } } : entry

// A ticket that already has a worktree keeps working in it even when the next
// lane has worktrees off, so a handoff never loses the previous lane's work.
export const autoRunUsesWorktrees = (lane: SwimLane, ticket?: Ticket): boolean =>
  lane.autoRunWorktrees !== false || Boolean(ticket?.worktreePath)

// Each lane decides on its own: checked tickets in this set narrow the run to
// just those; with none checked here the whole set runs, whatever is checked
// in other lanes.
export const ticketsToRun = (tickets: Ticket[], selectedTicketIds: ReadonlySet<string>): Ticket[] => {
  const selectedTickets = tickets.filter((ticket) => selectedTicketIds.has(ticket.id))
  const nothingSelectedHere = selectedTickets.length === 0
  return nothingSelectedHere ? tickets : selectedTickets
}

// Two agents on one ticket race each other (#121: one merged while the
// other's review ran). A checked ticket still runs: that is how a stale
// `running` record from a closed tab gets overridden.
export const splitRunnable = (
  tickets: Ticket[],
  laneId: string,
  checkedTicketIds: ReadonlySet<string> = new Set()
): { runnable: Ticket[]; skipped: Ticket[] } => {
  const isAlreadyRunningHere = (ticket: Ticket) =>
    ticket.agentRun?.status === 'running' && ticket.agentRun.laneId === laneId && !checkedTicketIds.has(ticket.id)
  const skipped = tickets.filter(isAlreadyRunningHere)
  const runnable = tickets.filter((ticket) => !isAlreadyRunningHere(ticket))
  return { runnable, skipped }
}

export const skippedRunsNotice = (skipped: Ticket[], laneName: string): string | null => {
  if (skipped.length === 0) return null
  const ticketNumbers = skipped.map((ticket) => `#${ticket.number}`).join(', ')
  return `Skipped ${ticketNumbers}: agent already running in ${laneName}`
}

export const joinNotices = (...notices: (string | null)[]): string | null => {
  const shown = notices.filter((notice): notice is string => Boolean(notice))
  return shown.length > 0 ? shown.join(' ') : null
}

// Dragging a checked card carries every checked ticket the user can see;
// dragging an unchecked one carries just that card.
export const carriedTickets = (
  draggedTicketId: string,
  selectedTicketIds: ReadonlySet<string>,
  visibleTickets: Ticket[]
): Ticket[] => {
  const draggedIsSelected = selectedTicketIds.has(draggedTicketId)
  const isCarried = (ticket: Ticket) =>
    draggedIsSelected ? selectedTicketIds.has(ticket.id) : ticket.id === draggedTicketId
  return visibleTickets.filter(isCarried)
}

export const carriedTicketIds = (
  draggedTicketId: string,
  selectedTicketIds: ReadonlySet<string>,
  visibleTickets: Ticket[]
): string[] => carriedTickets(draggedTicketId, selectedTicketIds, visibleTickets).map((ticket) => ticket.id)
