import type { ProjectTrackerState } from './projects.js'
import type { NextLaneRule, SwimLane, Ticket } from './tickets.js'

export const boardLaneById = (board: ProjectBoard, laneId: string): SwimLane | undefined =>
  laneId === UNASSIGNED_LANE_ID ? getUnassignedLane(board) : board.lanes.find((lane) => lane.id === laneId)

// A laneId naming no lane shows in the unassigned column, so it is that lane.
export const currentLaneOf = (board: ProjectBoard, ticket: Pick<Ticket, 'laneId'>): SwimLane =>
  boardLaneById(board, ticket.laneId) ?? getUnassignedLane(board)

export const unconditionalNextLaneId = (rules: NextLaneRule[] | undefined): string | undefined => {
  const isSingleRule = rules?.length === 1
  const onlyRule = isSingleRule ? rules[0] : undefined
  const hasNoCondition = onlyRule !== undefined && onlyRule.rule.trim() === ''
  return hasNoCondition ? onlyRule.laneId || undefined : undefined
}

export const effectiveNextLaneId = (
  ticket: Pick<Ticket, 'moveToLaneId' | 'laneId' | 'nextLaneRules'>,
  lane: SwimLane | undefined
): string | undefined => {
  const ticketTargets = [ticket.moveToLaneId, unconditionalNextLaneId(ticket.nextLaneRules)]
  const override = ticketTargets.find((laneId) => laneId && laneId !== ticket.laneId)
  return override ?? lane?.nextLaneId
}

const isLaneOnBoard = (board: ProjectBoard, laneId: string): boolean =>
  laneId === UNASSIGNED_LANE_ID || board.lanes.some((lane) => lane.id === laneId)

export const usableNextLaneRules = (
  rules: NextLaneRule[] | undefined,
  board: ProjectBoard,
  currentLaneId: string
): NextLaneRule[] =>
  (rules ?? []).filter(
    ({ rule, laneId }) => rule.trim() !== '' && laneId !== currentLaneId && isLaneOnBoard(board, laneId)
  )

const isPlaceholderRule = ({ rule, laneId }: NextLaneRule) => rule.trim() === '' && laneId === ''

export const meaningfulNextLaneRules = (rows: NextLaneRule[]): NextLaneRule[] =>
  rows.filter((row) => !isPlaceholderRule(row))

export const nextLaneRuleErrors = (
  rows: NextLaneRule[],
  laneName: (laneId: string) => string,
  { requiresRuleText = false }: { requiresRuleText?: boolean } = {}
): (string | undefined)[] => {
  const hasSeveralRules = meaningfulNextLaneRules(rows).length > 1
  const needsRuleText = requiresRuleText || hasSeveralRules
  const claimedLaneIds = new Set<string>()
  return rows.map((row) => {
    if (isPlaceholderRule(row)) return undefined
    if (!row.laneId) return 'Pick a Next Lane'
    if (needsRuleText && row.rule.trim() === '') return 'Add a rule, or remove this row'
    if (!hasSeveralRules) return undefined
    const laneAlreadyClaimed = claimedLaneIds.has(row.laneId)
    claimedLaneIds.add(row.laneId)
    return laneAlreadyClaimed ? `Another rule already goes to ${laneName(row.laneId)}` : undefined
  })
}

export const routedNextLaneRules = (
  ticket: Pick<Ticket, 'nextLaneRules' | 'laneId'>,
  lane: SwimLane | undefined,
  board: ProjectBoard
): NextLaneRule[] => {
  const currentLaneId = lane?.id ?? ticket.laneId
  return [
    ...usableNextLaneRules(ticket.nextLaneRules, board, currentLaneId),
    ...usableNextLaneRules(lane?.nextLaneRules, board, currentLaneId)
  ]
}

const NEXT_LANE_REPORT_PATTERN = /^[\W_]*(?:\d+\.[\W_]*)?NEXT LANE:(.*)$/i
const LANE_ID_SEPARATOR = /[^\w-]+/
const EDGE_UNDERSCORES = /^_+|_+$/g

const isFenceLine = (line: string): boolean => line.trim().startsWith('```')

const laneIdCandidates = (reportText: string): string[] =>
  reportText.split(LANE_ID_SEPARATOR).map((word) => word.replace(EDGE_UNDERSCORES, ''))

export const reportedNextLaneId = (output: string, allowedLaneIds: string[]): string | undefined => {
  const reportLines = output.split('\n').filter((line) => !isFenceLine(line))
  const reportTexts = reportLines.flatMap((line) => line.match(NEXT_LANE_REPORT_PATTERN)?.[1] ?? [])
  const lastReportText = reportTexts.at(-1) ?? ''
  return laneIdCandidates(lastReportText).find((candidate) => allowedLaneIds.includes(candidate))
}

const withoutRulesToLane = <T extends { nextLaneRules?: NextLaneRule[] }>(owner: T, laneId: string): T => {
  if (!owner.nextLaneRules) return owner
  const keptRules = owner.nextLaneRules.filter((row) => row.laneId !== laneId)
  return { ...owner, nextLaneRules: keptRules }
}

export interface ProjectBoard {
  lanes: SwimLane[]
  tickets: Ticket[]
  // The unassigned column's own config. Held apart from `lanes` so the column
  // can carry an agent prompt like any other lane while staying undeletable —
  // it is the fallback every orphaned ticket lands in.
  unassignedLane?: SwimLane
  // Read-only here: written only through the workflow:* channels, never diffed.
  workflows?: WorkflowSummary[]
  activeWorkflowId?: string
  defaultWorkflowId?: string
  globalAgentRules?: string[]
  globalOrchestratorRules?: string[]
  laneStoreLinks?: Record<string, LaneStoreLink>
}

export interface LaneStoreLink {
  storeEntryId: string
  publishedAt: string
  updatePending: boolean
}

export interface WorkflowLane {
  id: string
  name: string
}

export interface WorkflowSummary {
  id: string
  name: string
  lanes: WorkflowLane[]
  unsaved: boolean
  storeEntryId?: string
  publishedAt?: string
  updatePending?: boolean
}

export interface WorkflowStoreEntry {
  id: string
  workflowId: string
  originProjectPath: string
  name: string
  laneCount: number
  createdAt: string
  updatedAt: string
}

export interface WorkflowStoreVersion {
  id: string
  versionNumber: number
  publishedAt: string
  publishedByProjectPath: string
  isCurrent: boolean
}

export interface LaneStoreEntry {
  id: string
  laneId: string
  originProjectPath: string
  name: string
  createdAt: string
  updatedAt: string
  linkedBoardCount: number
}

export interface LaneStoreVersion {
  id: string
  entryId: string
  publishedAt: string
  publishedByProjectPath: string
  publishedByName: string
  isCurrent: boolean
}

// A board that never swapped or created a workflow has no workflow rows; it is
// shown as this one, and the first swap or create stores it under this id.
export const DEFAULT_WORKFLOW_ID = 'default'

export const DEFAULT_WORKFLOW_NAME = 'Development Workflow'

export type WorkflowAction =
  | 'Create'
  | 'Save'
  | 'Clone'
  | 'Get update'
  | 'Adding a workflow'
  | 'Adding a lane'
  | 'Deleting a workflow'
  | 'Restore'

export type PublishMode = 'overwrite' | 'new'

export const isPublishMode = (value: unknown): value is PublishMode => value === 'overwrite' || value === 'new'

const LISTED_RUNNING_ITEMS_LIMIT = 5

const listRunningItems = (runningItems: string[]): string => {
  const listedItems = runningItems.slice(0, LISTED_RUNNING_ITEMS_LIMIT).join(', ')
  const unlistedCount = runningItems.length - LISTED_RUNNING_ITEMS_LIMIT
  if (unlistedCount <= 0) return listedItems
  return `${listedItems}, and ${unlistedCount} more`
}

export const workflowBlockedTitle = (action: WorkflowAction, runningItems: string[]): string => {
  const runningSummary = runningItems.length > 0 ? `: ${listRunningItems(runningItems)}` : ''
  return (
    `${action} is unavailable while agents are running on this board${runningSummary}. ` +
    'Changing workflows now would move lanes out from under them. Try again once they finish.'
  )
}

export const workflowNameProblem = (name: string, existing: Pick<WorkflowSummary, 'name'>[]): string => {
  const trimmedName = name.trim()
  if (!trimmedName) return 'Name the workflow.'
  const lowerName = trimmedName.toLowerCase()
  const nameTaken = existing.some((workflow) => workflow.name.toLowerCase() === lowerName)
  if (nameTaken) return 'A workflow with that name already exists.'
  return ''
}

const liveWorkflowLanes = (board: ProjectBoard): WorkflowLane[] =>
  board.lanes.map((lane) => ({ id: lane.id, name: lane.name }))

export const boardWorkflows = (board: ProjectBoard): WorkflowSummary[] => {
  if (board.workflows?.length) return board.workflows
  return [{ id: DEFAULT_WORKFLOW_ID, name: DEFAULT_WORKFLOW_NAME, lanes: liveWorkflowLanes(board), unsaved: false }]
}

export const activeWorkflow = (board: ProjectBoard): WorkflowSummary => {
  const workflows = boardWorkflows(board)
  const activeId = board.activeWorkflowId ?? DEFAULT_WORKFLOW_ID
  return workflows.find((workflow) => workflow.id === activeId) ?? workflows[0]
}

export const workflowLanes = (board: ProjectBoard, workflow: WorkflowSummary): WorkflowLane[] =>
  workflow.id === activeWorkflow(board).id ? liveWorkflowLanes(board) : workflow.lanes

const workflowHasLane = (board: ProjectBoard, workflow: WorkflowSummary, laneId: string) =>
  workflowLanes(board, workflow).some((lane) => lane.id === laneId)

const lanesOnlyInInactiveWorkflows = (board: ProjectBoard): Set<string> => {
  const activeId = activeWorkflow(board).id
  const inactiveWorkflows = boardWorkflows(board).filter((workflow) => workflow.id !== activeId)
  const inactiveLaneIds = inactiveWorkflows.flatMap((workflow) => workflow.lanes.map((lane) => lane.id))
  const liveLaneIds = new Set(board.lanes.map((lane) => lane.id))
  return new Set(inactiveLaneIds.filter((laneId) => !liveLaneIds.has(laneId)))
}

export const isTicketOnActiveWorkflow = (board: ProjectBoard, ticket: Pick<Ticket, 'laneId'>): boolean =>
  ticket.laneId === UNASSIGNED_LANE_ID || board.lanes.some((lane) => lane.id === ticket.laneId)

export const activeWorkflowTickets = (board: ProjectBoard): Ticket[] =>
  board.tickets.filter((ticket) => isTicketOnActiveWorkflow(board, ticket))

export const workflowTicketCount = (board: ProjectBoard, workflow: WorkflowSummary): number => {
  const laneIds = new Set(workflowLanes(board, workflow).map((lane) => lane.id))
  return board.tickets.filter((ticket) => laneIds.has(ticket.laneId)).length
}

export const workflowOfTicket = (board: ProjectBoard, ticket: Pick<Ticket, 'laneId'>): WorkflowSummary | undefined => {
  const active = activeWorkflow(board)
  if (workflowHasLane(board, active, ticket.laneId)) return active
  return boardWorkflows(board).find((workflow) => workflowHasLane(board, workflow, ticket.laneId))
}

export type WorkflowMoveBlock = 'holdsTicketLane' | 'hasNoLanes' | undefined

export const workflowMoveBlock = (
  board: ProjectBoard,
  workflow: WorkflowSummary,
  ticket: Pick<Ticket, 'laneId'>
): WorkflowMoveBlock => {
  if (workflowHasLane(board, workflow, ticket.laneId)) return 'holdsTicketLane'
  if (workflowLanes(board, workflow).length === 0) return 'hasNoLanes'
  return undefined
}

const DEFAULT_LANE_NAMES = ['Idea', 'PRD', 'In Development', 'In PR', 'In Dev', 'In QA', 'In Production']

const laneIdFromName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

// Every lane after the merge to main counts as closed. QA sits between In Dev
// and In Production, so leaving it out would reopen each ticket on its way to ship.
// New boards get these flags; the storage migration seeds the same ids once.
const CLOSING_LANE_NAMES = ['In Dev', 'In QA', 'In Production']

export const SEEDED_CLOSING_LANE_IDS = CLOSING_LANE_NAMES.map(laneIdFromName)

// Tickets with no status live under a lane id that is never stored in
// board.lanes — the board renders it as a virtual column, so it cannot be
// renamed, configured or deleted out from under its tickets.
export const UNASSIGNED_LANE_ID = 'unassigned'

export const UNASSIGNED_LANE_NAME = 'No status'

// Ids are derived from the lane name, never random: a board that has not been
// saved yet is rebuilt on every read, and random ids would hand out a different
// id each time — tickets written against one read would point at lanes that no
// longer exist by the next read.
export const createUnassignedLane = (): SwimLane => ({
  id: UNASSIGNED_LANE_ID,
  name: UNASSIGNED_LANE_NAME,
  agentPrompt: '',
  agentFilePath: ''
})

export const getUnassignedLane = (board: ProjectBoard): SwimLane =>
  board.unassignedLane ?? createUnassignedLane()

// Every column the board renders, in render order: No status is stored apart
// from `lanes` but always shows first.
export const boardLaneColumns = (board: ProjectBoard): SwimLane[] => [getUnassignedLane(board), ...board.lanes]

// Routes a lane edit to wherever that lane lives: the unassigned column is
// stored on its own field, every other lane in `lanes`.
export const updateLaneInBoard = (
  board: ProjectBoard,
  laneId: string,
  patch: Partial<Omit<SwimLane, 'id'>>
): ProjectBoard => {
  if (laneId === UNASSIGNED_LANE_ID) {
    return { ...board, unassignedLane: { ...getUnassignedLane(board), ...patch } }
  }
  return {
    ...board,
    lanes: board.lanes.map((lane) => (lane.id === laneId ? { ...lane, ...patch } : lane))
  }
}

export type LanePlacement =
  | { kind: 'column'; beforeLaneId: string | null }
  | { kind: 'stack'; anchorLaneId: string; side: 'above' | 'below' }

export const laneColumns = (lanes: SwimLane[]): SwimLane[][] => {
  const columns: SwimLane[][] = []
  for (const lane of lanes) {
    const currentColumn = columns.at(-1)
    if (currentColumn && lane.stacksBelowPrevious) currentColumn.push(lane)
    else columns.push([lane])
  }
  return columns
}

const withStackFlag = (lane: SwimLane, stacksBelowPrevious: boolean): SwimLane =>
  Boolean(lane.stacksBelowPrevious) === stacksBelowPrevious ? lane : { ...lane, stacksBelowPrevious }

const isStackedAt = (lanes: SwimLane[], index: number) => index > 0 && Boolean(lanes[index].stacksBelowPrevious)

const lanesWithout = (lanes: SwimLane[], laneId: string): SwimLane[] => {
  const index = lanes.findIndex((lane) => lane.id === laneId)
  const remaining = lanes.filter((lane) => lane.id !== laneId)
  const leavesAsColumnTop = !isStackedAt(lanes, index)
  const successor = remaining[index]
  if (leavesAsColumnTop && successor) remaining[index] = withStackFlag(successor, false)
  return remaining
}

const sameSlot = (placed: SwimLane[], original: SwimLane[], index: number) =>
  placed[index].id === original[index]?.id && isStackedAt(placed, index) === isStackedAt(original, index)

const columnTopIndex = (lanes: SwimLane[], index: number) => {
  let topIndex = index
  while (isStackedAt(lanes, topIndex)) topIndex--
  return topIndex
}

export const insertForPlacement = (lanes: SwimLane[], movingLane: SwimLane, placement: LanePlacement): SwimLane[] | null => {
  if (placement.kind === 'column') {
    const anchorIndex = lanes.findIndex((lane) => lane.id === placement.beforeLaneId)
    let insertAt = anchorIndex === -1 ? lanes.length : columnTopIndex(lanes, anchorIndex)
    if (placement.beforeLaneId === UNASSIGNED_LANE_ID) insertAt = 0
    const columnLane = withStackFlag(movingLane, false)
    const displacedColumnTop = lanes[insertAt] && withStackFlag(lanes[insertAt], false)
    const lanesAfter = displacedColumnTop ? [displacedColumnTop, ...lanes.slice(insertAt + 1)] : []
    return [...lanes.slice(0, insertAt), columnLane, ...lanesAfter]
  }
  const anchorIndex = lanes.findIndex((lane) => lane.id === placement.anchorLaneId)
  if (anchorIndex === -1) return null
  if (placement.side === 'below') {
    const stackedLane = withStackFlag(movingLane, true)
    return [...lanes.slice(0, anchorIndex + 1), stackedLane, ...lanes.slice(anchorIndex + 1)]
  }
  const takesAnchorSlot = withStackFlag(movingLane, isStackedAt(lanes, anchorIndex))
  const anchorBelow = withStackFlag(lanes[anchorIndex], true)
  return [...lanes.slice(0, anchorIndex), takesAnchorSlot, anchorBelow, ...lanes.slice(anchorIndex + 1)]
}

// Anchored on a lane id rather than an index: the board view only sees its
// visible lanes, and a hidden lane (e.g. GitHub Issues) would shift any index
// it handed over. An anchor id lands in the same place whatever is hidden.
// Returns the original board when nothing would move, so callers can skip the
// save. No status lives outside `lanes`, so it can neither move nor be passed:
// dropping before it means "first".
export const placeLaneInBoard = (board: ProjectBoard, laneId: string, placement: LanePlacement): ProjectBoard => {
  const movingLane = board.lanes.find((lane) => lane.id === laneId)
  const anchorIsMovingLane = placement.kind === 'stack' && placement.anchorLaneId === laneId
  if (!movingLane || anchorIsMovingLane) return board
  if (placement.kind === 'column' && placement.beforeLaneId === laneId) return board

  const remaining = lanesWithout(board.lanes, laneId)
  const placed = insertForPlacement(remaining, movingLane, placement)
  if (!placed) return board
  const [firstLane] = placed
  if (firstLane) placed[0] = withStackFlag(firstLane, false)

  const unchanged = placed.every((_, index) => sameSlot(placed, board.lanes, index))
  return unchanged ? board : { ...board, lanes: placed }
}

export const lanePlacementIn = (lanes: SwimLane[], laneId: string): LanePlacement => {
  const index = lanes.findIndex((lane) => lane.id === laneId)
  const nextLane = lanes[index + 1]
  if (isStackedAt(lanes, index)) return { kind: 'stack', anchorLaneId: lanes[index - 1].id, side: 'below' }
  if (nextLane?.stacksBelowPrevious) return { kind: 'stack', anchorLaneId: nextLane.id, side: 'above' }
  return { kind: 'column', beforeLaneId: nextLane?.id ?? null }
}

export const createDefaultBoard = (): ProjectBoard => ({
  lanes: DEFAULT_LANE_NAMES.map((name) => ({
    id: laneIdFromName(name),
    name,
    agentPrompt: '',
    agentFilePath: '',
    closesTicket: SEEDED_CLOSING_LANE_IDS.includes(laneIdFromName(name))
  })),
  tickets: []
})

// Comparing against undefined yields false, so tickets saved before numbering
// existed are simply skipped rather than poisoning the result with NaN.
const highestTicketNumber = (tickets: Ticket[]) =>
  tickets.reduce((highest, ticket) => (ticket.number > highest ? ticket.number : highest), 0)

export const nextTicketNumber = (board: ProjectBoard) => highestTicketNumber(board.tickets) + 1

// Repairs a board on read: tickets whose lane is in no workflow fall back to the
// unassigned column rather than rendering nowhere, and tickets saved before
// numbers existed are backfilled. A ticket whose lane only an inactive workflow
// holds keeps its lane and so renders in no column: it is hidden, not orphaned.
// Saving afterwards persists the number repair; the lane fallback is
// display-only (see keepParkedLaneIds).
export const normalizeBoard = (board: ProjectBoard): ProjectBoard => {
  const knownLaneIds = new Set([...board.lanes.map((lane) => lane.id), UNASSIGNED_LANE_ID])
  for (const hiddenLaneId of lanesOnlyInInactiveWorkflows(board)) knownLaneIds.add(hiddenLaneId)
  const hasOrphans = board.tickets.some((ticket) => !knownLaneIds.has(ticket.laneId))
  const hasUnnumbered = board.tickets.some((ticket) => !(ticket.number > 0))
  if (!hasOrphans && !hasUnnumbered) return board

  let numberToAssign = nextTicketNumber(board)
  const tickets = board.tickets.map((ticket) => {
    const laneId = knownLaneIds.has(ticket.laneId) ? ticket.laneId : UNASSIGNED_LANE_ID
    const number = ticket.number > 0 ? ticket.number : numberToAssign++
    if (laneId === ticket.laneId && number === ticket.number) return ticket
    return { ...ticket, laneId, number }
  })
  return { ...board, tickets }
}

// A ticket whose lane is in no stored workflow is parked: it shows in No status,
// but keeps its stored lane so a later swap or save that brings the lane back
// puts it where it was. Undoes normalizeBoard's fallback on an edited board
// before it is written, for every ticket the edit itself left in No status.
export const keepParkedLaneIds = (stored: ProjectBoard | undefined, edited: ProjectBoard): ProjectBoard => {
  if (!stored) return edited
  const storedLaneIds = new Set([...stored.lanes.map((lane) => lane.id), UNASSIGNED_LANE_ID])
  const parkedTickets = stored.tickets.filter((ticket) => !storedLaneIds.has(ticket.laneId))
  const parkedLaneById = new Map(parkedTickets.map((ticket) => [ticket.id, ticket.laneId]))
  if (parkedLaneById.size === 0) return edited
  const tickets = edited.tickets.map((ticket) => {
    const parkedLaneId = parkedLaneById.get(ticket.id)
    const isStillParked = parkedLaneId !== undefined && ticket.laneId === UNASSIGNED_LANE_ID
    return isStillParked ? { ...ticket, laneId: parkedLaneId } : ticket
  })
  return { ...edited, tickets }
}

export const addTicketToBoard = (
  board: ProjectBoard,
  input: {
    id?: string
    laneId: string
    title: string
    description: string
    nextLaneRules?: NextLaneRule[]
    moveOnComplete?: boolean
  }
): ProjectBoard => {
  const { id = crypto.randomUUID(), ...fields } = input
  const ticket = { id, number: nextTicketNumber(board), createdAt: new Date().toISOString(), ...fields }
  return { ...board, tickets: [...board.tickets, ticket] }
}

const cloneTitleOf = (ticket: Pick<Ticket, 'number' | 'title'>) => `CLONE OF T#${ticket.number} ${ticket.title.trim()}`

export const cloneTicketOnBoard = (
  board: ProjectBoard,
  sourceId: string,
  cloneId: string,
  storedLaneId?: string
): ProjectBoard => {
  const source = board.tickets.find((ticket) => ticket.id === sourceId)
  if (!source) return board
  const {
    updatedAt,
    branchName,
    worktreePath,
    pullRequestUrl,
    pullRequestState,
    pullRequestMergedAt,
    agentRun,
    externalId,
    images,
    moveRulesPassedLaneId,
    readyLaneId,
    laneVisits,
    ...copiedFields
  } = source
  const clone: Ticket = {
    ...copiedFields,
    ...(copiedFields.labels && { labels: [...copiedFields.labels] }),
    ...(copiedFields.checklist && { checklist: copiedFields.checklist.map((item) => ({ ...item })) }),
    ...(copiedFields.externalLinks && { externalLinks: [...copiedFields.externalLinks] }),
    ...(copiedFields.nextLaneRules && { nextLaneRules: copiedFields.nextLaneRules.map((row) => ({ ...row })) }),
    id: cloneId,
    laneId: storedLaneId ?? source.laneId,
    number: nextTicketNumber(board),
    createdAt: new Date().toISOString(),
    title: cloneTitleOf(source),
    moveOnComplete: false
  }
  return { ...board, tickets: [...board.tickets, clone] }
}

export const getBoard = (state: ProjectTrackerState, projectPath: string): ProjectBoard =>
  normalizeBoard(state.boards?.[projectPath] ?? createDefaultBoard())

// Deleting a lane never deletes work: its tickets move to the unassigned column,
// which always exists, so this holds even when the last lane is removed.
// Tickets and lanes whose Next Lane was the deleted lane lose that target. A
// ticket whose resolved Next Lane changes is disarmed: it never starts moving
// to a lane the user didn't pick (e.g. the No status lane's default).
const withoutLane = (ticket: Ticket, laneId: string): Ticket => {
  const laneFixed = ticket.laneId === laneId ? { ...ticket, laneId: UNASSIGNED_LANE_ID } : ticket
  const rulesFixed = withoutRulesToLane(laneFixed, laneId)
  if (ticket.moveToLaneId !== laneId) return rulesFixed
  return { ...rulesFixed, moveToLaneId: undefined }
}

const withoutLaneReferences = (lane: SwimLane, laneId: string): SwimLane => {
  const rulesFixed = withoutRulesToLane(lane, laneId)
  return lane.nextLaneId === laneId ? { ...rulesFixed, nextLaneId: undefined } : rulesFixed
}

export const removeLaneFromBoard = (board: ProjectBoard, laneId: string): ProjectBoard => {
  const lanes = lanesWithout(board.lanes, laneId).map((lane) => withoutLaneReferences(lane, laneId))
  const laneBoard: ProjectBoard = {
    ...board,
    lanes,
    ...(board.unassignedLane && { unassignedLane: withoutLaneReferences(board.unassignedLane, laneId) })
  }
  // Another workflow may still hold this lane, so with several workflows its
  // tickets are parked like on a swap: No status now, back in it on swap back.
  const parksTickets = boardWorkflows(board).length > 1
  const tickets = board.tickets.map((ticket) => {
    const targetBefore = effectiveNextLaneId(ticket, boardLaneById(board, ticket.laneId))
    const fixed = parksTickets ? ticket : withoutLane(ticket, laneId)
    const targetAfter = effectiveNextLaneId(fixed, boardLaneById(laneBoard, fixed.laneId))
    return targetAfter === targetBefore ? fixed : { ...fixed, moveOnComplete: false }
  })
  return { ...laneBoard, tickets }
}
