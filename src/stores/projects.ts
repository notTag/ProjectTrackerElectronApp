import { defineStore } from 'pinia'
import { toRaw } from 'vue'

import { projectTrackerApi } from '@/services/projectTrackerApi'
import { resolveAutoRunTerminal } from '@/shared/openInTargets'
import { useOpenInStore } from '@/stores/openIn'
import {
  githubSyncChangeCount,
  githubSyncNotice,
  oldestImportedCreatedAt,
  productionLane,
  syncGithubIssuesToBoard,
  agentResumeCommand,
  autoRunUsesWorktrees,
  boardLaneById,
  currentLaneOf,
  canResume,
  isFullAuto,
  newAgentSessionId,
  RESUME_PROMPT,
  runningAgentRuns,
  runsToInterrupt,
  splitRunnable,
  skippedRunsNotice,
  joinNotices,
  laneHasAgentWork,
  ticketTabTitle,
  type AgentRetryEvent,
  type AutoRunLaunchEntry,
  type HeadlessAutoRunEntry,
  type TabLiveness,
  type TicketAgentRun,
  availableAgents,
  boardWrites,
  changedFields,
  clearStaleLanePositions,
  compareLaneOrder,
  placeTicketsInLane,
  type LaneDropAnchor,
  buildAutoRunLaunch,
  buildOrchestratorLaunch,
  orchestratorAgentChoice,
  orchestratorPromptContext,
  completionMoves,
  findAgent,
  finishedRunStatus,
  fullAutoHandoffs,
  addScanDirectory,
  addTicketToBoard,
  cloneTicketOnBoard,
  createSeedState,
  getBoard,
  getBoardPreferences,
  githubErrorMessage,
  isGithubUnreachableError,
  isPullRequestSettled,
  keepParkedLaneIds,
  mergeScannedProjects,
  lanePlacementIn,
  placeLaneInBoard,
  removeLaneFromBoard,
  removeScanDirectory,
  ticketBranchName,
  updateLaneInBoard,
  type BoardWrite,
  type LaneMarkdownKind,
  type TerminalTab,
  type CompletionMove,
  type FullAutoHandoff,
  type BoardPreferences,
  type LanePlacement,
  type ProjectBoard,
  type ProjectPriority,
  type ProjectRecord,
  type ProjectStatus,
  type ProjectTrackerState,
  type LaneStoreEntry,
  type ScanProgress,
  type SwimLane,
  type Ticket,
  UNASSIGNED_LANE_ID,
  boardLanesWithUnassigned
} from '@/shared/projectTypes'

interface ProjectsStoreState {
  state: ProjectTrackerState
  // False while `state` is still the seed: saving then would write seed state over the DB.
  loaded: boolean
  loading: boolean
  scanning: boolean
  // Null until the first progress event of a scan arrives.
  scanProgress: ScanProgress | null
  scanCancelRequested: boolean
  saving: boolean
  error: string | null
  notice: string | null
  readmes: Record<string, { loading: boolean; content: string | null; fileName: string | null; error: string | null }>
  githubLoading: Record<string, boolean>
  // Keyed by ticket id. Lives in the store, not the board view, so a run keeps
  // showing as running after the user leaves the board and comes back.
  agentRunning: Record<string, boolean>
  // Keyed by lane id: a lane mid-launch can't be launched again by a second click.
  autoRunning: Record<string, boolean>
  laneStoreEntries: LaneStoreEntry[]
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))]
let saveQueue = Promise.resolve()

interface ProjectHandoffs {
  projectPath: string
  handoffs: FullAutoHandoff[]
}

// A ticket whose lane differs between what this window last held (or just
// wrote) and a fresh read was moved by someone else: an agent writing to the
// DB. Moves made in this window are already in `before`, so they never count.
const handoffsBetween = (before: ProjectTrackerState, after: ProjectTrackerState): ProjectHandoffs[] => {
  // A workflow swap by another writer reshuffles which tickets sit in real
  // lanes; that is not a move, so it must not start Full auto lanes.
  const sameWorkflow = (projectPath: string) =>
    before.boards?.[projectPath]?.activeWorkflowId === after.boards?.[projectPath]?.activeWorkflowId
  const projectPaths = Object.keys(after.boards ?? {}).filter(sameWorkflow)
  const perProject = projectPaths.map((projectPath) => ({
    projectPath,
    handoffs: fullAutoHandoffs(getBoard(before, projectPath), getBoard(after, projectPath))
  }))
  return perProject.filter((entry) => entry.handoffs.length > 0)
}

interface ProjectCompletionMoves {
  projectPath: string
  moves: CompletionMove[]
}

// Returns `after` itself when no ticket completed with Move to armed, so
// callers can tell whether there is anything extra to write.
const withCompletionMoves = (
  before: ProjectTrackerState,
  after: ProjectTrackerState,
  alsoCompletedIds: string[] = []
): { state: ProjectTrackerState; moved: ProjectCompletionMoves[] } => {
  let state = after
  const moved: ProjectCompletionMoves[] = []
  for (const projectPath of Object.keys(after.boards ?? {})) {
    const nextBoard = getBoard(after, projectPath)
    const result = completionMoves(getBoard(before, projectPath), nextBoard, alsoCompletedIds)
    if (result.board === nextBoard) continue
    const movedBoard = keepParkedLaneIds(after.boards?.[projectPath], result.board)
    state = { ...state, boards: { ...state.boards, [projectPath]: movedBoard } }
    if (result.moves.length > 0) moved.push({ projectPath, moves: result.moves })
  }
  return { state, moved }
}

const completionMovesNotice = (moved: ProjectCompletionMoves[]): string | null => {
  const allMoves = moved.flatMap((entry) => entry.moves)
  if (allMoves.length === 0) return null
  return allMoves.map(({ ticket, toLane }) => `Moved #${ticket.number} to ${toLane.name}.`).join(' ')
}

// One autoRunLane call per lane and worktree choice, so a lane with worktrees
// off only creates worktrees for tickets that already have one.
const groupByLaunch = (toLaneHandoffs: FullAutoHandoff[]): FullAutoHandoff[][] => {
  const groups = new Map<string, FullAutoHandoff[]>()
  for (const handoff of toLaneHandoffs) {
    const useWorktrees = autoRunUsesWorktrees(handoff.toLane, handoff.ticket)
    const groupKey = `${handoff.toLane.id}:${useWorktrees}`
    const group = groups.get(groupKey) ?? []
    group.push(handoff)
    groups.set(groupKey, group)
  }
  return [...groups.values()]
}

// Lane ids repeat across projects (every board has `in-pr`), so a run is keyed by both.
const autoRunKey = (projectPath: string, laneId: string) => `${projectPath}\n${laneId}`

// Handoffs that arrived while their lane was launching. The move is already in
// state, so no later diff would see it again: they run when the lane frees up.
const deferredHandoffs = new Map<string, ProjectHandoffs>()

const deferHandoffs = (projectPath: string, handoffs: FullAutoHandoff[]) => {
  const runKey = autoRunKey(projectPath, handoffs[0].toLane.id)
  const deferred = deferredHandoffs.get(runKey) ?? { projectPath, handoffs: [] }
  deferred.handoffs.push(...handoffs)
  deferredHandoffs.set(runKey, deferred)
}

const takeDeferredHandoffs = (runKey: string): ProjectHandoffs | undefined => {
  const deferred = deferredHandoffs.get(runKey)
  deferredHandoffs.delete(runKey)
  return deferred
}

const agentRunsUpdate =
  (runByTicketId: Map<string, TicketAgentRun>) =>
  (board: ProjectBoard): ProjectBoard => ({
    ...board,
    tickets: board.tickets.map((ticket) => {
      const agentRun = runByTicketId.get(ticket.id)
      return agentRun ? { ...ticket, agentRun } : ticket
    })
  })

type WorktreePlacement = Pick<Ticket, 'branchName' | 'worktreePath'>

const withWorktreePlacement = (ticket: Ticket, placement: WorktreePlacement, updatedAt: string): Ticket => {
  const isUnchanged = ticket.branchName === placement.branchName && ticket.worktreePath === placement.worktreePath
  return isUnchanged ? ticket : { ...ticket, ...placement, updatedAt }
}

// Only touches a run that is still the one the caller saw: a run restarted or
// resumed in between keeps its own record.
const isSameRun = (ticket: Ticket, run: TicketAgentRun) =>
  ticket.agentRun?.startedAt === run.startedAt && ticket.agentRun?.sessionId === run.sessionId

const INTERRUPTED_OUTPUT = 'The agent session ended before the run finished. Resume picks it back up; Run starts over.'

const interruptedRun = (run: TicketAgentRun, at: string): TicketAgentRun => ({
  ...run,
  at,
  status: 'interrupted',
  succeeded: false,
  seenAt: undefined,
  output: run.output || INTERRUPTED_OUTPUT
})

// Fetched once: main's start time never changes while the renderer lives.
let appStartedAtPromise: Promise<number> | undefined
const appStartedAt = () => {
  // A failed fetch is forgotten, or one early IPC error would stop every later reconcile.
  appStartedAtPromise ??= projectTrackerApi
    .appStartedAt()
    .then((startedAt) => Date.parse(startedAt))
    .catch((error: unknown) => {
      appStartedAtPromise = undefined
      throw error
    })
  return appStartedAtPromise
}

// Outside Pinia state so it is never persisted: a fresh app launch pulls again.
const autoPulledProjects = new Set<string>()

type StateUpdate = (currentState: ProjectTrackerState) => ProjectTrackerState

const boardUpdate =
  (projectPath: string, mutate: (board: ProjectBoard) => ProjectBoard): StateUpdate =>
  (currentState) => {
    const editedBoard = mutate(getBoard(currentState, projectPath))
    const nextBoard = keepParkedLaneIds(currentState.boards?.[projectPath], editedBoard)
    return { ...currentState, boards: { ...currentState.boards, [projectPath]: nextBoard } }
  }

const laneOrderIds = (tickets: Ticket[], laneId: string) => {
  const laneTickets = tickets.filter((ticket) => ticket.laneId === laneId)
  const laneOrder = laneTickets.sort(compareLaneOrder)
  return laneOrder.map((ticket) => ticket.id).join(',')
}

const withoutStaleLanePositions =(state: ProjectTrackerState, projectPath: string): ProjectTrackerState => {
  const board = state.boards?.[projectPath]
  if (!board) return state
  const clearedBoard = clearStaleLanePositions(board)
  if (clearedBoard === board) return state
  return { ...state, boards: { ...state.boards, [projectPath]: clearedBoard } }
}

// The board as stored, not getBoard's normalized default: a board that was
// never saved diffs as empty, so its default lanes are written on first edit.
const storedBoard = (state: ProjectTrackerState, projectPath: string): ProjectBoard =>
  state.boards?.[projectPath] ?? { lanes: [], tickets: [] }

type WrittenEntity = Ticket | SwimLane | void

const sendBoardWrite = (projectPath: string, write: BoardWrite): Promise<WrittenEntity> => {
  switch (write.kind) {
    case 'lane:create':
      return projectTrackerApi.createLane(projectPath, write.lane)
    case 'lane:update':
      return projectTrackerApi.updateLane(projectPath, write.laneId, write.patch)
    case 'ticket:create':
      return projectTrackerApi.createTicket(projectPath, write.ticket)
    case 'ticket:update':
      return projectTrackerApi.updateTicket(write.id, write.patch)
    case 'lane:reorder':
      return projectTrackerApi.reorderLanes(projectPath, write.laneIds)
    case 'ticket:delete':
      return projectTrackerApi.deleteTicket(write.id)
    case 'lane:delete':
      return projectTrackerApi.deleteLane(projectPath, write.laneId)
  }
}

const replaceById = <T extends { id: string }>(entries: T[], written: T) => {
  const exists = entries.some((entry) => entry.id === written.id)
  return exists ? entries.map((entry) => (entry.id === written.id ? written : entry)) : [...entries, written]
}

const withWrittenLane = (board: ProjectBoard, lane: SwimLane): ProjectBoard => {
  if (lane.id === UNASSIGNED_LANE_ID) return { ...board, unassignedLane: lane }
  return { ...board, lanes: replaceById(board.lanes, lane) }
}

const patchTicketInPlace = (board: ProjectBoard, written: Ticket) => {
  const row = board.tickets.find((ticket) => ticket.id === written.id)
  if (!row) {
    board.tickets.push(written)
    return
  }
  const changed = changedFields(written, row)
  Object.assign(row, changed)
}

const onlyTicketsDiffer = (current: ProjectTrackerState, next: ProjectTrackerState, projectPath: string) => {
  const currentBoard = current.boards?.[projectPath]
  const nextBoard = next.boards?.[projectPath]
  if (!currentBoard || !nextBoard) return false
  const keysOfEither = (first: object, second: object) => new Set([...Object.keys(first), ...Object.keys(second)])
  const sameOtherState = [...keysOfEither(current, next)].every(
    (key) => key === 'boards' || next[key as keyof ProjectTrackerState] === current[key as keyof ProjectTrackerState]
  )
  const sameOtherBoards = [...keysOfEither(current.boards!, next.boards!)].every(
    (path) => path === projectPath || next.boards?.[path] === current.boards?.[path]
  )
  const sameBoardFields = [...keysOfEither(currentBoard, nextBoard)].every(
    (key) => key === 'tickets' || nextBoard[key as keyof ProjectBoard] === currentBoard[key as keyof ProjectBoard]
  )
  return sameOtherState && sameOtherBoards && sameBoardFields
}

const applyTicketWritesInPlace = (
  current: ProjectTrackerState,
  next: ProjectTrackerState,
  projectPath: string,
  writes: BoardWrite[]
) => {
  const ticketWritesOnly = writes.every((write) => write.kind.startsWith('ticket:'))
  if (!ticketWritesOnly || !onlyTicketsDiffer(toRaw(current), next, projectPath)) return false
  const board = current.boards![projectPath]
  const rowById = new Map(board.tickets.map((ticket) => [ticket.id, ticket]))
  for (const write of writes) {
    switch (write.kind) {
      case 'ticket:create':
        board.tickets.push(write.ticket)
        break
      case 'ticket:update': {
        const updatedRow = rowById.get(write.id)
        if (updatedRow) Object.assign(updatedRow, write.patch)
        break
      }
      case 'ticket:delete': {
        const index = board.tickets.findIndex((ticket) => ticket.id === write.id)
        if (index >= 0) board.tickets.splice(index, 1)
        break
      }
    }
  }
  return true
}

export const useProjectsStore = defineStore('projects', {
  state: (): ProjectsStoreState => ({
    state: createSeedState(),
    loaded: false,
    loading: false,
    scanning: false,
    scanProgress: null,
    scanCancelRequested: false,
    saving: false,
    error: null,
    notice: null,
    readmes: {},
    githubLoading: {},
    agentRunning: {},
    autoRunning: {},
    laneStoreEntries: []
  }),

  getters: {
    // Archived projects stay in state so their rows survive saves, but no view
    // ever lists them.
    projects: (store) => store.state.snapshot.projects.filter((project) => !project.archived),
    isFirstLaunch: (store) =>
      store.state.scanDirectories.length === 0 &&
      !store.state.snapshot.scannedAt &&
      store.state.snapshot.projects.length <= 1
  },

  actions: {
    board(projectPath: string): ProjectBoard {
      return getBoard(this.state, projectPath)
    },

    async updateBoard(
      projectPath: string,
      mutate: (board: ProjectBoard) => ProjectBoard,
      alsoCompletedIds: string[] = []
    ) {
      return this.persist(() => this.writeBoard(projectPath, boardUpdate(projectPath, mutate), undefined, alsoCompletedIds))
    },

    boardPreferences(projectPath: string): BoardPreferences {
      return getBoardPreferences(this.state, projectPath)
    },

    // Takes the whole next preferences object rather than a patch: callers build
    // it with the toggle/setLaneWidth helpers, which already read the current
    // value, so a patch would just be a second way to say the same thing.
    async saveBoardPreferences(projectPath: string, preferences: BoardPreferences) {
      await this.save((currentState) => ({
        ...currentState,
        boardPreferences: { ...currentState.boardPreferences, [projectPath]: preferences }
      }))
    },

    async saveThemeId(themeId: string) {
      await this.save((currentState) => ({ ...currentState, themeId }))
    },

    async addLane(projectPath: string, name: string, fields: Partial<Omit<SwimLane, 'id' | 'name'>> = {}) {
      const lane: SwimLane = { id: crypto.randomUUID(), name, agentPrompt: '', agentFilePath: '', ...fields }
      await this.updateBoard(projectPath, (board) => ({ ...board, lanes: [...board.lanes, lane] }))
    },

    async updateLane(projectPath: string, laneId: string, patch: Partial<Omit<SwimLane, 'id'>>) {
      return this.updateBoard(projectPath, (board) => updateLaneInBoard(board, laneId, patch))
    },

    async readLaneMarkdownContext(projectPath: string, lane: SwimLane, kind: LaneMarkdownKind) {
      try {
        const filePath = kind === 'agent' ? lane.agentFilePath : (lane.orchestratorFilePath ?? '')
        const markdownContext = await projectTrackerApi.readLaneMarkdownContext(kind, projectPath, lane.name, filePath)
        return markdownContext ?? undefined
      } catch {
        return undefined
      }
    },

    async lanesWithAgentFileText(projectPath: string, lanes: SwimLane[]) {
      const contexts = await Promise.all(lanes.map((lane) => this.readLaneMarkdownContext(projectPath, lane, 'agent')))
      return lanes.filter((_lane, index) => contexts[index] !== undefined).map((lane) => lane.id)
    },

    async ensureLaneMarkdownFiles(projectPath: string, laneId: string) {
      const boardIsStored = this.state.boards?.[projectPath] !== undefined
      if (!boardIsStored) await this.updateBoard(projectPath, (board) => board)
      const laneBefore = boardLaneById(storedBoard(this.state, projectPath), laneId)
      const hasBothPaths = Boolean(laneBefore?.agentFilePath.trim() && laneBefore.orchestratorFilePath?.trim())
      if (!laneBefore || hasBothPaths) return
      try {
        const writtenLane = await projectTrackerApi.ensureLaneMarkdownFiles(projectPath, laneId)
        const currentBoard = storedBoard(this.state, projectPath)
        const currentLane = boardLaneById(currentBoard, laneId)
        if (!writtenLane || !currentLane) return
        const { agentFilePath, orchestratorFilePath } = writtenLane
        const board = withWrittenLane(currentBoard, { ...currentLane, agentFilePath, orchestratorFilePath })
        this.state = { ...this.state, boards: { ...this.state.boards, [projectPath]: board } }
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      }
    },

    // Optimistic: the lane lands in its new slot on drop rather than after the
    // IPC round trip. A failed write moves it back to where it was.
    async placeLane(projectPath: string, laneId: string, placement: LanePlacement) {
      const boardBeforeMove = getBoard(this.state, projectPath)
      const movedBoard = placeLaneInBoard(boardBeforeMove, laneId, placement)
      if (movedBoard === boardBeforeMove) return

      const originalPlacement = lanePlacementIn(boardBeforeMove.lanes, laneId)
      const placeAt = (target: LanePlacement) =>
        boardUpdate(projectPath, (board) => placeLaneInBoard(board, laneId, target))

      const boardNeverSaved = !this.state.boards?.[projectPath]
      if (boardNeverSaved) {
        await this.persist(() => this.writeBoard(projectPath, placeAt(placement)))
        return
      }

      this.state = placeAt(placement)(this.state)
      // The move is re-applied to whatever state the queue hands over, so a
      // save that finished in between can't drop it. The undo is anchored on
      // the old neighbour rather than restoring the old lane array, so any
      // other lane edit that landed meanwhile survives.
      await this.persist(() => this.writeBoard(projectPath, placeAt(placement), placeAt(originalPlacement)))
    },

    async removeLane(projectPath: string, laneId: string) {
      await this.updateBoard(projectPath, (board) => removeLaneFromBoard(board, laneId))
    },

    // True while anything launched from this board is still running: a lane
    // mid-launch, or a ticket agent (which an orchestrator dispatches). A swap
    // then would pull lanes out from under it.
    boardAgentsRunning(projectPath: string): boolean {
      const laneLaunching = Object.entries(this.autoRunning).some(
        ([runKey, running]) => running && runKey.startsWith(`${projectPath}\n`)
      )
      if (laneLaunching) return true
      const tickets = getBoard(this.state, projectPath).tickets
      return tickets.some((ticket) => this.agentRunning[ticket.id] || ticket.agentRun?.status === 'running')
    },

    async activateWorkflow(projectPath: string, workflowId: string) {
      return this.writeWorkflow(projectPath, () => projectTrackerApi.activateWorkflow(projectPath, workflowId))
    },

    async createWorkflow(projectPath: string, name: string) {
      return this.writeWorkflow(projectPath, () => projectTrackerApi.createWorkflow(projectPath, name))
    },

    async saveLaneToStore(projectPath: string, laneId: string): Promise<LaneStoreEntry> {
      await this.writeBoard(projectPath, boardUpdate(projectPath, (board) => board))
      const queueSettled = saveQueue.catch(() => undefined)
      const saved = queueSettled.then(() => projectTrackerApi.saveLaneToStore(projectPath, laneId))
      saveQueue = saved.then(
        () => undefined,
        () => undefined
      )
      const entry = await saved
      await this.loadLaneStore()
      return entry
    },

    async loadLaneStore() {
      this.laneStoreEntries = await projectTrackerApi.listLaneStore()
    },

    async deleteLaneStoreEntry(entryId: string) {
      return this.persist(async () => {
        await projectTrackerApi.deleteLaneStoreEntry(entryId)
        this.laneStoreEntries = this.laneStoreEntries.filter((entry) => entry.id !== entryId)
        return []
      })
    },

    async addLaneFromStore(projectPath: string, entryId: string) {
      return this.writeWorkflow(projectPath, () => projectTrackerApi.addLaneFromStore(projectPath, entryId))
    },

    // The identity board write first stores a never-saved board's default
    // lanes, so the workflow snapshot has lanes to copy. The swap returns a
    // fresh read, which main also took as its diff baseline.
    async writeWorkflow(projectPath: string, send: () => Promise<ProjectTrackerState>) {
      return this.persist(async () => {
        await this.writeBoard(projectPath, boardUpdate(projectPath, (board) => board))
        saveQueue = saveQueue
          .catch(() => undefined)
          .then(async () => {
            try {
              this.state = await send()
            } catch (error) {
              await this.reloadAfterFailedWrite()
              throw error
            }
          })
        await saveQueue
        return []
      })
    },

    async addTicket(
      projectPath: string,
      laneId: string,
      title: string,
      description = '',
      completion: { moveToLaneId?: string; moveOnComplete?: boolean } = {}
    ): Promise<string | null> {
      const ticketId = crypto.randomUUID()
      // Built inside the mutate callback so the ticket number is derived from the
      // same board revision it is appended to.
      const saved = await this.updateBoard(projectPath, (board) =>
        addTicketToBoard(board, { id: ticketId, laneId, title, description, ...completion })
      )
      return saved ? ticketId : null
    },

    async cloneTicket(projectPath: string, sourceId: string): Promise<string | null> {
      const cloneId = crypto.randomUUID()
      let cloned = false
      const saved = await this.updateBoard(projectPath, (board) => {
        const storedSource = storedBoard(this.state, projectPath).tickets.find((ticket) => ticket.id === sourceId)
        const clonedBoard = cloneTicketOnBoard(board, sourceId, cloneId, storedSource?.laneId)
        cloned = clonedBoard !== board
        return clonedBoard
      })
      return saved && cloned ? cloneId : null
    },

    // Every single-ticket edit funnels through here — modal fields and checklist
    // toggles alike — so this is the only place that has to stamp updatedAt for
    // them. Lane drags go through dropTickets.
    async updateTicket(
      projectPath: string,
      ticketId: string,
      patch: Partial<Omit<Ticket, 'id' | 'createdAt' | 'updatedAt'>>,
      completesTicket = false
    ) {
      const updatedAt = new Date().toISOString()
      const alsoCompletedIds = completesTicket ? [ticketId] : []
      await this.updateBoard(
        projectPath,
        (board) => ({
          ...board,
          tickets: board.tickets.map((ticket) =>
            ticket.id === ticketId ? { ...ticket, ...patch, updatedAt } : ticket
          )
        }),
        alsoCompletedIds
      )
    },

    async dropTickets(projectPath: string, ticketIds: string[], laneId: string, anchor: LaneDropAnchor) {
      const ticketsBeforeDrop = getBoard(this.state, projectPath).tickets
      const placedTickets = placeTicketsInLane(ticketsBeforeDrop, ticketIds, laneId, anchor)
      const orderBeforeDrop = laneOrderIds(ticketsBeforeDrop, laneId)
      const orderAfterDrop = laneOrderIds(placedTickets, laneId)
      if (orderAfterDrop === orderBeforeDrop) return
      const updatedAt = new Date().toISOString()
      await this.updateBoard(projectPath, (board) => {
        const placed = placeTicketsInLane(board.tickets, ticketIds, laneId, anchor)
        const stampLaneChange = (ticket: Ticket, index: number) =>
          ticket.laneId === board.tickets[index].laneId ? ticket : { ...ticket, updatedAt }
        return { ...board, tickets: placed.map(stampLaneChange) }
      })
    },

    // Matched against the run saved at write time, not the one the caller saw:
    // a run that finished in between keeps its result and stays unseen.
    // Skips the updatedAt stamp, because looking at a ticket is not editing it.
    async markAgentRunSeen(projectPath: string, ticketId: string, runAt: string) {
      const seenAt = new Date().toISOString()
      const markSeen = (ticket: Ticket): Ticket => {
        const savedRun = ticket.agentRun
        const isUnseenRun = ticket.id === ticketId && savedRun?.at === runAt && savedRun.seenAt === undefined
        return isUnseenRun ? { ...ticket, agentRun: { ...savedRun, seenAt } } : ticket
      }
      await this.updateBoard(projectPath, (board) => ({ ...board, tickets: board.tickets.map(markSeen) }))
    },

    // Imports open GitHub issues into the board's dedicated import lane and
    // syncs already-imported tickets with GitHub's closed state (see
    // syncGithubIssuesToBoard). Safe to re-run.
    // Quiet is the automatic pull on board open: no banner for a project without
    // a repo, and no notice when nothing changed. Errors still show.
    async pullGithubIssues(projectPath: string, { quiet = false } = {}) {
      const project = this.projects.find((entry) => entry.path === projectPath)
      if (!project?.githubUrl) {
        if (!quiet) {
          this.error = project
            ? `${project.name} has no linked GitHub repository.`
            : 'This project has no linked GitHub repository.'
        }
        return
      }
      this.githubLoading[projectPath] = true
      if (!quiet) {
        this.error = null
        this.notice = null
      }
      try {
        const boardBeforeSync = getBoard(this.state, projectPath)
        const since = oldestImportedCreatedAt(boardBeforeSync)
        const issues = await projectTrackerApi.fetchProjectGithubIssues(project.githubUrl, since)
        // Nothing changed → no write: saving would clear whatever banner is showing.
        let result = syncGithubIssuesToBoard(boardBeforeSync, issues)
        if (githubSyncChangeCount(result) > 0) {
          const saved = await this.updateBoard(projectPath, (board) => {
            result = syncGithubIssuesToBoard(board, issues)
            return result.board
          })
          if (!saved) {
            // The save set this.error; name the project so it reads right on any board.
            // A later write may have cleared it during the await, so never print "null".
            if (this.error) this.error = `${project.name}: ${this.error}`
            return
          }
        }
        if (quiet && githubSyncChangeCount(result) === 0) return
        this.notice = githubSyncNotice(result, {
          openCount: issues.open.length,
          productionLaneName: productionLane(result.board)?.name ?? 'production',
          projectName: project.name
        })
      } catch (error) {
        // A background pull while offline is not worth a banner; the caller retries later.
        const isQuietOfflinePull = quiet && isGithubUnreachableError(error)
        if (isQuietOfflinePull) return 'offline'
        this.error = `${project.name}: ${githubErrorMessage(error)}`
      } finally {
        this.githubLoading[projectPath] = false
      }
    },

    // Errors propagate so the ticket modal can show them; a project with no
    // linked repo has nothing to ask GitHub, so that is a quiet no-op.
    async refreshPullRequest(projectPath: string, ticket: Ticket) {
      const githubUrl = this.projects.find((entry) => entry.path === projectPath)?.githubUrl
      if (!githubUrl) return
      const status = await projectTrackerApi.fetchTicketPullRequest(
        githubUrl,
        ticketBranchName(ticket),
        ticket.pullRequestUrl
      )
      if (!status) return
      // The user may have pasted a different URL (or deleted the ticket) while
      // the request was in flight; GitHub's answer is about the old URL then.
      const askedAbout = (savedTicket: Ticket | undefined) => savedTicket?.pullRequestUrl === ticket.pullRequestUrl
      const currentTicket = this.board(projectPath).tickets.find((entry) => entry.id === ticket.id)
      if (!currentTicket || !askedAbout(currentTicket)) return
      const unchanged =
        status.url === currentTicket.pullRequestUrl &&
        status.state === currentTicket.pullRequestState &&
        status.mergedAt === currentTicket.pullRequestMergedAt
      // Skipped so a refresh that learns nothing does not trigger a no-op save.
      if (unchanged) return
      const pullRequestPatch = {
        pullRequestUrl: status.url,
        pullRequestState: status.state,
        pullRequestMergedAt: status.mergedAt
      }
      // Skips the updatedAt stamp, because a background PR sync is not a user edit.
      // Re-checked against the ticket saved at write time: a queued save ahead of
      // this one may have changed the URL, and other fields edited meanwhile are kept.
      const applyPullRequest = (savedTicket: Ticket): Ticket =>
        savedTicket.id === ticket.id && askedAbout(savedTicket) ? { ...savedTicket, ...pullRequestPatch } : savedTicket
      await this.updateBoard(projectPath, (board) => ({ ...board, tickets: board.tickets.map(applyPullRequest) }))
    },

    // ponytail: sequential, one request per ticket. Fine for a board's worth of
    // in-flight tickets against the 5000/h authed limit; batch via GraphQL if
    // boards grow into the hundreds.
    async refreshBoardPullRequests(projectPath: string) {
      const ticketsToCheck = this.board(projectPath).tickets.filter(
        (ticket) => (ticket.branchName || ticket.pullRequestUrl) && !isPullRequestSettled(ticket.pullRequestState)
      )
      for (const ticket of ticketsToCheck) {
        try {
          await this.refreshPullRequest(projectPath, ticket)
        } catch (error) {
          // A board load never surfaces GitHub errors; the modal does, on open.
          // One bad ticket skips only itself; a rate limit would fail every one after it.
          // Being offline fails every one after it too.
          const isRateLimited = error instanceof Error && error.message.includes('rate limit')
          if (isRateLimited || isGithubUnreachableError(error)) return
        }
      }
    },

    // At most once per project per app launch. Marked before the await so two
    // overlapping calls can't both fetch, and a failure isn't retried: the
    // manual button is the retry. Being offline is the exception: it's unmarked
    // so the next board open after reconnecting pulls. A project without a repo
    // isn't marked, so it still pulls if its data was just not loaded yet.
    async autoPullGithubIssues(projectPath: string) {
      if (autoPulledProjects.has(projectPath)) return
      const project = this.projects.find((entry) => entry.path === projectPath)
      if (!project?.githubUrl) return
      autoPulledProjects.add(projectPath)
      const outcome = await this.pullGithubIssues(projectPath, { quiet: true })
      if (outcome === 'offline') autoPulledProjects.delete(projectPath)
    },

    async removeTicket(projectPath: string, ticketId: string) {
      await this.updateBoard(projectPath, (board) => ({
        ...board,
        tickets: board.tickets.filter((ticket) => ticket.id !== ticketId)
      }))
    },

    async load() {
      this.loading = true
      this.error = null
      try {
        this.state = await projectTrackerApi.getProjectState()
        this.loaded = true
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      } finally {
        this.loading = false
      }
      void this.reconcileAgentRuns().catch(() => undefined)
    },

    // Picks up writes from other processes. Queued behind pending saves so the
    // fresh read never lands between a save's mutate and its write, which keeps
    // the main process's diff baseline equal to the state the renderer holds.
    // The previous state is read inside the queued callback, not before it is
    // queued, so each outside move shows up in exactly one diff.
    async refresh() {
      let handoffs: ProjectHandoffs[] = []
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          const freshState = await projectTrackerApi.refreshProjectState()
          if (!freshState) return
          const previousState = this.state
          const { state: settledState, moved } = withCompletionMoves(previousState, freshState)
          // Take the fresh read first: main already diffs against it, so a
          // failed completion-move write must not leave this window behind.
          handoffs = handoffsBetween(previousState, freshState)
          this.state = freshState
          this.loaded = true
          if (settledState === freshState) return
          // ticket:update carries the disarmed Move to along with the new lane.
          this.state = settledState
          try {
            for (const projectPath of Object.keys(settledState.boards ?? {})) {
              const freshBoard = storedBoard(freshState, projectPath)
              const settledBoard = storedBoard(settledState, projectPath)
              if (settledBoard === freshBoard) continue
              await this.dispatchBoardWrites(projectPath, boardWrites(freshBoard, settledBoard))
            }
          } catch (error) {
            await this.reloadAfterFailedWrite()
            throw error
          }
          handoffs = handoffsBetween(previousState, this.state)
          this.notice = completionMovesNotice(moved) ?? this.notice
        })
      try {
        await saveQueue
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      }
      void this.startFullAutoHandoffs(handoffs)
    },

    // Launched after the queue settles rather than inside it, so a slow
    // worktree fetch never holds up saves.
    async startFullAutoHandoffs(projectHandoffs: ProjectHandoffs[]) {
      if (projectHandoffs.length === 0) return
      const agents = availableAgents(this.state)
      const pickerTargetId = useOpenInStore().selectedId
      for (const { projectPath, handoffs } of projectHandoffs) {
        for (const groupedHandoffs of groupByLaunch(handoffs)) {
          const toLane = groupedHandoffs[0].toLane
          const agentFileContext = await this.readLaneMarkdownContext(projectPath, toLane, 'agent')
          const groupTickets = groupedHandoffs.map(({ ticket }) => ticket)
          const { skipped } = splitRunnable(groupTickets, toLane.id)
          const skippedIds = new Set(skipped.map((ticket) => ticket.id))
          // Dropped, not deferred: the running agent owns the ticket.
          const laneHandoffs = groupedHandoffs.filter(({ ticket }) => !skippedIds.has(ticket.id))
          const skippedNotice = skippedRunsNotice(skipped, toLane.name)
          if (laneHandoffs.length === 0) {
            this.notice = skippedNotice
            continue
          }
          if (!laneHasAgentWork(toLane, agentFileContext !== undefined)) continue
          const ticketNumbers = laneHandoffs.map(({ ticket }) => `#${ticket.number}`).join(', ')
          if (this.autoRunning[autoRunKey(projectPath, toLane.id)]) {
            deferHandoffs(projectPath, laneHandoffs)
            const queuedNotice = `Full auto queued ${ticketNumbers}: ${toLane.name} Auto Run already running`
            this.notice = joinNotices(queuedNotice, skippedNotice)
            continue
          }
          const agent = findAgent(agents, toLane.autoRunAgentId)
          const terminal = resolveAutoRunTerminal(toLane.autoRunTerminalId, pickerTargetId)
          const useWorktrees = autoRunUsesWorktrees(toLane, laneHandoffs[0].ticket)
          const launches = laneHandoffs.map(({ ticket }) => {
            const promptContext = { ...this.promptContextFor(ticket, projectPath), agentFileContext }
            return buildAutoRunLaunch(ticket, toLane, agent, promptContext, useWorktrees, toLane.autoRunModel)
          })
          const generatedContext = orchestratorPromptContext(this.board(projectPath), projectPath, terminal)
          const orchestratorChoice = orchestratorAgentChoice(toLane, { agent, model: toLane.autoRunModel }, agents)
          const orchestratorFileReads = Promise.all([
            this.readLaneMarkdownContext(projectPath, toLane, 'orchestrator'),
            this.lanesWithAgentFileText(projectPath, generatedContext.lanes)
          ])
          const orchestrator = orchestratorFileReads.then(([additionalContext, lanesWithAgentFileText]) =>
            buildOrchestratorLaunch(
              toLane,
              launches,
              orchestratorChoice.agent,
              { ...generatedContext, additionalContext, lanesWithAgentFileText },
              orchestratorChoice.model
            )
          )
          const launch = this.autoRunLane(
            projectPath,
            toLane.id,
            terminal.id,
            terminal.label,
            launches,
            useWorktrees,
            orchestrator
          )
          void launch.then((launched) => {
            if (launched) this.notice = joinNotices(`Full auto: ${ticketNumbers} → ${toLane.name}`, skippedNotice)
          })
        }
      }
    },

    promptContextFor(ticket: Ticket, projectPath: string) {
      const assignee = this.state.users.find((user) => user.id === ticket.assigneeId)
      const lanes = boardLanesWithUnassigned(this.board(projectPath))
      return { assigneeName: assignee?.name, projectPath, lanes }
    },

    // ponytail: one IPC call per entity, no transaction across them. A failed
    // call reloads, so a multi-entity edit (GitHub import, worktree placement,
    // completion moves) can land partly; imports dedupe on externalId and
    // placements re-run. Add a board:apply batch channel if that bites.
    async dispatchBoardWrites(projectPath: string, writes: BoardWrite[]) {
      for (const write of writes) {
        const written = await sendBoardWrite(projectPath, write)
        if (!written) continue
        if (write.kind.startsWith('ticket:')) {
          const stored = this.state.boards?.[projectPath]
          if (stored) patchTicketInPlace(stored, written as Ticket)
          continue
        }
        const board = withWrittenLane(storedBoard(this.state, projectPath), written as SwimLane)
        this.state = { ...this.state, boards: { ...this.state.boards, [projectPath]: board } }
      }
    },

    // Renderer state and main's baseline both reset to the DB, so neither can
    // drift after a write that half landed.
    async reloadAfterFailedWrite(undo?: StateUpdate) {
      if (undo) this.state = undo(this.state)
      try {
        const freshState = await projectTrackerApi.getProjectState()
        if (freshState) this.state = freshState
      } catch {
        // The failed write's error is the one worth showing.
      }
    },

    // Board edits go out as per-entity writes. `undo` marks an edit that was
    // already applied optimistically: the stored board is the state with it
    // taken back, and that is what the edit is diffed against. Completion
    // moves and full-auto handoffs come from the locally patched state; only
    // refresh() looks for moves made elsewhere.
    async writeBoard(
      projectPath: string,
      update: StateUpdate,
      undo?: StateUpdate,
      alsoCompletedIds: string[] = []
    ): Promise<ProjectHandoffs[]> {
      let handoffs: ProjectHandoffs[] = []
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          const rawState = toRaw(this.state)
          const persistedState = undo ? undo(rawState) : rawState
          const candidate = update(rawState)
          const ownMoves = withCompletionMoves(rawState, candidate, alsoCompletedIds)
          const nextState = withoutStaleLanePositions(ownMoves.state, projectPath)
          const writes = boardWrites(storedBoard(persistedState, projectPath), storedBoard(nextState, projectPath))
          const handoffsBeforePatch = handoffsBetween(candidate, nextState)
          const appliedInPlace = !undo && applyTicketWritesInPlace(this.state, nextState, projectPath, writes)
          if (!appliedInPlace) this.state = nextState
          try {
            await this.dispatchBoardWrites(projectPath, writes)
          } catch (error) {
            await this.reloadAfterFailedWrite(undo)
            throw error
          }
          handoffs = handoffsBeforePatch
          this.notice = completionMovesNotice(ownMoves.moved) ?? this.notice
        })
      await saveQueue
      return handoffs
    },

    async writeProject(path: string, patch: Partial<Pick<ProjectRecord, 'notes' | 'priority' | 'status'>>) {
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          let updated: ProjectRecord
          try {
            updated = await projectTrackerApi.updateProject(path, patch)
          } catch (error) {
            await this.reloadAfterFailedWrite()
            throw error
          }
          const projects = this.state.snapshot.projects.map((project) => (project.path === path ? updated : project))
          this.state = { ...this.state, snapshot: { ...this.state.snapshot, projects } }
        })
      await saveQueue
      return []
    },

    // Whole-state save, kept for edits that span settings and rows: the seed,
    // scan merges, GitHub data, scan-directory / hidden / third-party paths and
    // board preferences. Throws on failure, unlike save(). `undo` reverts an
    // optimistic edit inside the same queue link.
    // A save also returns a fresh read, so an agent's move can arrive here
    // instead of through refresh. Diffing against the candidate keeps this
    // save's own edits out of it — but not Move to's moves, which are applied
    // after the candidate is built, so full auto treats them like any move.
    // A checklist an agent completed in that fresh read gets one more write.
    async writeState(
      nextState?: ProjectTrackerState | StateUpdate,
      undo?: StateUpdate,
      alsoCompletedIds: string[] = []
    ): Promise<ProjectHandoffs[]> {
      let handoffs: ProjectHandoffs[] = []
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          const candidate = typeof nextState === 'function' ? nextState(this.state) : nextState ?? this.state
          const ownMoves = withCompletionMoves(this.state, candidate, alsoCompletedIds)
          let savedState: ProjectTrackerState
          try {
            savedState = await projectTrackerApi.saveProjectState(ownMoves.state)
          } catch (error) {
            if (undo) this.state = undo(this.state)
            throw error
          }
          handoffs = handoffsBetween(candidate, savedState)
          this.state = savedState
          this.notice = completionMovesNotice(ownMoves.moved) ?? this.notice

          // The edit is in the DB now, so a failed follow-up write must not undo it.
          const outsideMoves = withCompletionMoves(ownMoves.state, savedState)
          if (outsideMoves.state === savedState) return
          const settledState = await projectTrackerApi.saveProjectState(outsideMoves.state)
          handoffs = handoffsBetween(candidate, settledState)
          this.state = settledState
          this.notice = completionMovesNotice([...ownMoves.moved, ...outsideMoves.moved]) ?? this.notice
        })
      await saveQueue
      return handoffs
    },

    async save(nextState?: ProjectTrackerState | StateUpdate, undo?: StateUpdate, alsoCompletedIds: string[] = []) {
      return this.persist(() => this.writeState(nextState, undo, alsoCompletedIds))
    },

    // Shared by every write path: the saving flag, the error banner and the
    // full-auto launches, and a boolean callers check with `if (!saved)`.
    async persist(write: () => Promise<ProjectHandoffs[]>) {
      this.saving = true
      this.error = null
      let handoffs: ProjectHandoffs[] = []
      try {
        handoffs = await write()
        return true
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
        return false
      } finally {
        this.saving = false
        void this.startFullAutoHandoffs(handoffs)
      }
    },

    async pickDirectory() {
      try {
        return await projectTrackerApi.pickScanDirectory()
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
        return null
      }
    },

    async addScanDirectory(directory: string) {
      await this.save((currentState) => addScanDirectory(currentState, directory))
    },

    async removeScanDirectory(directory: string) {
      await this.save((currentState) => removeScanDirectory(currentState, directory))
    },

    async scan(extraDirectory?: string, options?: { requireProjects?: boolean }) {
      if (this.scanning) return false
      this.scanning = true
      this.scanCancelRequested = false
      this.error = null
      this.notice = null
      const unsubscribeProgress = projectTrackerApi.onScanProgress((progress) => {
        this.scanProgress = progress
      })
      const markScanCancelled = () => {
        this.error = null
        this.notice = 'Scan cancelled.'
        return false
      }
      const scanDirectories = unique(extraDirectory ? [...this.state.scanDirectories, extraDirectory] : this.state.scanDirectories)

      try {
        const result = await projectTrackerApi.scanProjectDirectories(
          scanDirectories,
          this.state.hiddenPaths,
          this.state.thirdPartyPaths
        )
        if (this.scanCancelRequested) return markScanCancelled()
        if (options?.requireProjects && result.snapshot.projects.length === 0 && result.failures.length > 0) {
          this.error = `Scan failed for ${result.failures[0].path}: ${result.failures[0].message}`
          return false
        }
        await this.save((currentState) => mergeScannedProjects(
          { ...currentState, scanDirectories },
          result.snapshot.projects,
          result.failures
        ))
        this.notice =
          result.failures.length > 0
            ? `Scan finished with ${result.failures.length} issue${result.failures.length === 1 ? '' : 's'}.`
            : `Scan found ${result.snapshot.projects.length} project${result.snapshot.projects.length === 1 ? '' : 's'}.`
        return true
      } catch (error) {
        if (this.scanCancelRequested) return markScanCancelled()
        this.error = error instanceof Error ? error.message : String(error)
        return false
      } finally {
        unsubscribeProgress()
        this.scanning = false
        this.scanProgress = null
        this.scanCancelRequested = false
      }
    },

    // Cancel keeps nothing: scan() skips its save, so stored state is untouched.
    async cancelScan() {
      if (!this.scanning) return
      this.scanCancelRequested = true
      await projectTrackerApi.cancelScan()
    },

    async updateProject(path: string, patch: Partial<Pick<ProjectRecord, 'notes' | 'priority' | 'status'>>) {
      await this.persist(() => this.writeProject(path, patch))
    },

    async setPriority(path: string, priority: ProjectPriority) {
      await this.updateProject(path, { priority })
    },

    async setStatus(path: string, status: ProjectStatus) {
      await this.save((currentState) => {
        const hiddenPaths =
          status === 'hidden'
            ? unique([...currentState.hiddenPaths, path])
            : currentState.hiddenPaths.filter((entry) => entry !== path)
        return {
          ...currentState,
          hiddenPaths,
          snapshot: {
            ...currentState.snapshot,
            projects: currentState.snapshot.projects.map((project) =>
              project.path === path ? { ...project, status } : project
            )
          }
        }
      })
    },

    async setNotes(path: string, notes: string) {
      await this.updateProject(path, { notes })
    },

    async toggleHidden(path: string) {
      await this.save((currentState) => {
        const project = currentState.snapshot.projects.find((entry) => entry.path === path)
        const hiddenPaths = currentState.hiddenPaths.includes(path)
          ? currentState.hiddenPaths.filter((entry) => entry !== path)
          : [...currentState.hiddenPaths, path]
        const status: ProjectStatus = project?.status === 'hidden' ? 'unknown' : 'hidden'
        return {
          ...currentState,
          hiddenPaths,
          snapshot: {
            ...currentState.snapshot,
            projects: currentState.snapshot.projects.map((entry) =>
              entry.path === path ? { ...entry, status } : entry
            )
          }
        }
      })
    },

    async toggleThirdParty(path: string) {
      await this.save((currentState) => {
        const thirdPartyPaths = currentState.thirdPartyPaths.includes(path)
          ? currentState.thirdPartyPaths.filter((entry) => entry !== path)
          : [...currentState.thirdPartyPaths, path]
        return { ...currentState, thirdPartyPaths }
      })
    },

    async openIn(path: string, targetId: string, command?: string, title?: string): Promise<boolean> {
      // Clear before awaiting so a repeat of the same text still restarts
      // MessageBanners' auto-dismiss timer (its watch skips same-value writes).
      this.notice = null
      try {
        const result = await projectTrackerApi.openProjectIn(path, targetId, command, title)
        if (result.fallbackCommand) {
          this.notice = `${result.appLabel} could not be opened. Copied ${result.fallbackCommand} to the clipboard.`
          return false
        }
        if (result.ranCommand) {
          this.notice = `Running the agent command in ${result.appLabel}.`
          return true
        }
        this.notice = result.copiedCommand
          ? `Opening in ${result.appLabel}. The agent command is on your clipboard — paste it to run.`
          : `Opening in ${result.appLabel}.`
        return false
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
        return false
      }
    },

    // With worktrees on, each ticket records the branch and worktree it now
    // lives on, so its card and later prompts point at where the work is.
    async autoRunLane(
      path: string,
      laneId: string,
      targetId: string,
      terminalLabel: string,
      launches: AutoRunLaunchEntry[],
      useWorktrees: boolean,
      orchestrator?: TerminalTab | Promise<TerminalTab>
    ): Promise<boolean> {
      const runKey = autoRunKey(path, laneId)
      if (this.autoRunning[runKey]) return false
      this.autoRunning[runKey] = true
      // Recorded before any tab opens, so a session that dies straight away
      // still leaves its id behind to resume from.
      const startedAt = new Date().toISOString()
      const runByTicketId = new Map(
        launches.map(({ ticket, launch, agentId, sessionId }) => {
          const cwd = useWorktrees ? ticket.worktreePath ?? path : path
          const agentRun: TicketAgentRun = {
            at: startedAt,
            startedAt,
            laneId,
            output: '',
            status: 'running',
            mode: 'terminal',
            sessionId,
            cwd,
            agentId,
            terminalId: targetId,
            tabTitle: launch.title
          }
          return [ticket.id, agentRun]
        })
      )
      try {
        if (runByTicketId.size > 0) await this.updateBoard(path, agentRunsUpdate(runByTicketId))
        const ticketLaunches = launches.map((entry) => entry.launch)
        const orchestratorLaunch = await orchestrator
        const { worktreePaths } = await projectTrackerApi.autoRunLane(
          path,
          targetId,
          ticketLaunches,
          useWorktrees,
          orchestratorLaunch
        )
        const tabWord = launches.length === 1 ? 'tab' : 'tabs'
        const worktreeNote = useWorktrees ? ', one worktree each' : ''
        const orchestratorNote = orchestratorLaunch ? ' plus an orchestrator tab' : ''
        this.notice = `Auto Run opened ${launches.length} ${tabWord}${orchestratorNote} in ${terminalLabel}${worktreeNote}.`
        if (worktreePaths.length === 0) return true
        const updatedAt = new Date().toISOString()
        const placementByTicketId = new Map(
          launches.map(({ ticket, launch }, index) => [
            ticket.id,
            { branchName: launch.branchName, worktreePath: worktreePaths[index] }
          ])
        )
        // The session started inside the worktree, which is where Resume must run.
        const withRunInWorktree = (ticket: Ticket, worktreePath: string): Ticket => {
          const launchedRun = runByTicketId.get(ticket.id)
          const runIsOurs = launchedRun !== undefined && isSameRun(ticket, launchedRun)
          if (!runIsOurs || !ticket.agentRun) return ticket
          return { ...ticket, agentRun: { ...ticket.agentRun, cwd: worktreePath } }
        }
        await this.updateBoard(path, (board) => ({
          ...board,
          tickets: board.tickets.map((ticket) => {
            const placement = placementByTicketId.get(ticket.id)
            if (!placement) return ticket
            const placed = withWorktreePlacement(ticket, placement, updatedAt)
            return withRunInWorktree(placed, placement.worktreePath)
          })
        }))
        return true
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.error = message
        // An earlier lane's success line would read as this lane's result.
        this.notice = null
        // No tab ever ran, so there is no session to resume.
        const at = new Date().toISOString()
        await this.updateBoard(path, (board) => ({
          ...board,
          tickets: board.tickets.map((ticket) => {
            const launchedRun = runByTicketId.get(ticket.id)
            if (!launchedRun || !isSameRun(ticket, launchedRun)) return ticket
            const failedRun: TicketAgentRun = {
              ...launchedRun,
              at,
              status: 'failed',
              succeeded: false,
              sessionId: undefined,
              output: message
            }
            return { ...ticket, agentRun: failedRun }
          })
        }))
        return false
      } finally {
        this.autoRunning[runKey] = false
        this.startDeferredHandoffs(runKey)
      }
    },

    async autoRunLaneHeadless(
      path: string,
      laneId: string,
      agentId: string,
      model: string,
      entries: HeadlessAutoRunEntry[],
      useWorktrees: boolean
    ): Promise<boolean> {
      const runKey = autoRunKey(path, laneId)
      if (this.autoRunning[runKey]) return false
      this.autoRunning[runKey] = true
      const alreadyRunning = entries.filter(({ ticket }) => this.agentRunning[ticket.id]).map(({ ticket }) => ticket)
      const startable = entries.filter(({ ticket }) => !this.agentRunning[ticket.id])
      const laneName = this.board(path).lanes.find((lane) => lane.id === laneId)?.name ?? laneId
      const skippedNotice = skippedRunsNotice(alreadyRunning, laneName)
      try {
        if (startable.length === 0) {
          this.notice = skippedNotice
          return false
        }
        const worktreePaths = useWorktrees ? await this.placeInTicketWorktrees(path, startable) : []
        for (const [index, { ticket, prompt }] of startable.entries()) {
          const cwd = worktreePaths[index]
          void this.runTicketAgent(path, ticket, agentId, prompt, { model, cwd })
        }
        const runWord = startable.length === 1 ? 'run' : 'runs'
        const worktreeNote = useWorktrees ? ', one worktree each' : ''
        const startedNotice = `Auto Run started ${startable.length} headless ${runWord}${worktreeNote}.`
        this.notice = joinNotices(startedNotice, skippedNotice)
        return true
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
        this.notice = null
        return false
      } finally {
        this.autoRunning[runKey] = false
        this.startDeferredHandoffs(runKey)
      }
    },

    async placeInTicketWorktrees(path: string, entries: HeadlessAutoRunEntry[]): Promise<string[]> {
      const requests = entries.map(({ ticket, branchName }) => ({ number: ticket.number, branchName }))
      const { worktreePaths } = await projectTrackerApi.prepareTicketWorktrees(path, requests)
      const updatedAt = new Date().toISOString()
      const placementEntries = entries.map(({ ticket, branchName }, index) => {
        const placement = { branchName, worktreePath: worktreePaths[index] }
        return [ticket.id, placement] as const
      })
      const placementByTicketId = new Map(placementEntries)
      await this.updateBoard(path, (board) => ({
        ...board,
        tickets: board.tickets.map((ticket) => {
          const placement = placementByTicketId.get(ticket.id)
          return placement ? withWorktreePlacement(ticket, placement, updatedAt) : ticket
        })
      }))
      return worktreePaths
    },

    // A queued ticket may have moved on (or been dragged away) while it waited;
    // only the ones still in the destination lane launch, as they are now.
    startDeferredHandoffs(runKey: string) {
      const deferred = takeDeferredHandoffs(runKey)
      if (!deferred) return
      const board = getBoard(this.state, deferred.projectPath)
      const stillWaiting = deferred.handoffs.flatMap((handoff) => {
        const currentTicket = board.tickets.find((ticket) => ticket.id === handoff.ticket.id)
        const isStillInLane = currentTicket?.laneId === handoff.toLane.id
        return isStillInLane ? [{ ...handoff, ticket: currentTicket }] : []
      })
      if (stillWaiting.length === 0) return
      void this.startFullAutoHandoffs([{ projectPath: deferred.projectPath, handoffs: stillWaiting }])
    },

    // The lane is captured at start, not read back at the end: the ticket may be
    // dragged to another column mid-run, and the record should say which lane's
    // prompt actually produced the output. Run always starts a fresh session.
    async runTicketAgent(
      projectPath: string,
      ticket: Ticket,
      agentId: string,
      prompt: string,
      { model = ticket.model, cwd }: { model?: string; cwd?: string } = {}
    ) {
      if (this.agentRunning[ticket.id]) return
      const board = this.board(projectPath)
      const currentTicket = board.tickets.find((entry) => entry.id === ticket.id) ?? ticket
      const { skipped } = splitRunnable([currentTicket], currentTicket.laneId)
      if (skipped.length > 0) {
        const laneName = board.lanes.find((lane) => lane.id === currentTicket.laneId)?.name ?? currentTicket.laneId
        this.notice = skippedRunsNotice(skipped, laneName)
        return
      }
      this.agentRunning[ticket.id] = true
      this.error = null
      this.notice = `Agent running on #${ticket.number}…`
      const agent = findAgent(availableAgents(this.state), agentId)
      const startedAt = new Date().toISOString()
      const runningRecord: TicketAgentRun = {
        at: startedAt,
        startedAt,
        laneId: currentTicket.laneId,
        output: '',
        status: 'running',
        mode: 'headless',
        sessionId: newAgentSessionId(agent),
        cwd: cwd ?? projectPath,
        agentId: agent.id,
        attempts: 1
      }
      try {
        await this.updateTicket(projectPath, ticket.id, { agentRun: runningRecord })
        // A run that throws is still recorded as a failed run, so an older
        // success in this lane stops showing its checkmark.
        const result = await projectTrackerApi
          .runTicketAgent(projectPath, agentId, prompt, model, runningRecord.sessionId, cwd)
          .catch((error: unknown) => ({
            output: error instanceof Error ? error.message : String(error),
            succeeded: false,
            blocked: false,
            attempts: 1,
            neverStarted: true
          }))
        // A rejected call never launched the agent, so no session exists to resume.
        const sessionId = 'neverStarted' in result ? undefined : runningRecord.sessionId
        const agentRun: TicketAgentRun = {
          ...runningRecord,
          sessionId,
          at: new Date().toISOString(),
          output: result.output,
          succeeded: result.succeeded,
          status: finishedRunStatus(result),
          attempts: result.attempts ?? 1
        }
        const storedTicket = () => this.board(projectPath).tickets.find((entry) => entry.id === ticket.id)
        const laneBeforeSave = storedTicket()?.laneId
        await this.updateTicket(projectPath, ticket.id, { agentRun }, result.succeeded)
        if (result.blocked) {
          this.error = `Agent on #${ticket.number} is blocked — see the ticket's last run.`
          return
        }
        if (!result.succeeded) {
          this.error = `Agent run on #${ticket.number} failed — see the ticket's last run.`
          return
        }
        // A Move to notice from that save is newer news than "finished".
        const movedOnCompletion = storedTicket()?.laneId !== laneBeforeSave
        if (!movedOnCompletion) this.notice = `Agent finished #${ticket.number}.`
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      } finally {
        this.agentRunning[ticket.id] = false
      }
    },

    noteAgentRetry(retry: AgentRetryEvent) {
      const boards = Object.values(this.state.boards ?? {})
      const tickets = boards.flatMap((board) => board.tickets)
      const ticket = tickets.find((entry) => retry.sessionId && entry.agentRun?.sessionId === retry.sessionId)
      const ticketLabel = ticket ? `#${ticket.number}` : 'a ticket'
      const delaySeconds = Math.round(retry.delayMs / 1000)
      const delayLabel = delaySeconds >= 60 ? `${Math.round(delaySeconds / 60)} min` : `${delaySeconds} s`
      this.notice = `Agent on ${ticketLabel} interrupted — retrying in ${delayLabel} (${retry.attempt}/${retry.of})`
    },

    // Asks each terminal once for all its candidate tabs. A terminal that
    // can't answer leaves its runs to the stale threshold.
    async tabLivenessFor(board: ProjectBoard, candidates: Ticket[]): Promise<Record<string, TabLiveness>> {
      const terminalCandidates = candidates.filter((ticket) => ticket.agentRun?.mode === 'terminal')
      const ticketsByTerminal = new Map<string, Ticket[]>()
      for (const ticket of terminalCandidates) {
        const terminalId = ticket.agentRun?.terminalId ?? ''
        const group = ticketsByTerminal.get(terminalId) ?? []
        group.push(ticket)
        ticketsByTerminal.set(terminalId, group)
      }
      const livenessByTicketId: Record<string, TabLiveness> = {}
      for (const [terminalId, tickets] of ticketsByTerminal) {
        // The title the tab opened with: a ticket renamed since would match nothing.
        // Only runs from before tabTitle was stored fall back, and their tabs never had a session suffix.
        const titles = tickets.map((ticket) => {
          const run = ticket.agentRun
          if (run?.tabTitle) return run.tabTitle
          // The lane the run launched for, not where the ticket sits now.
          const runLane = currentLaneOf(board, run ?? ticket)
          return ticketTabTitle(ticket, runLane)
        })
        const liveness = await projectTrackerApi
          .terminalTabsAlive(terminalId, titles)
          .catch((): TabLiveness[] => titles.map(() => 'unknown'))
        tickets.forEach((ticket, index) => {
          livenessByTicketId[ticket.id] = liveness[index] ?? 'unknown'
        })
      }
      return livenessByTicketId
    },

    // On app start, then on a timer: a run still marked running whose process
    // or tab is gone becomes interrupted. Full auto needs nothing else to
    // pause — a dead agent never moves its ticket, so no handoff fires — only
    // the notice saying why the chain stopped.
    async reconcileAgentRuns() {
      const startedAt = await appStartedAt()
      for (const projectPath of Object.keys(this.state.boards ?? {})) {
        const board = getBoard(this.state, projectPath)
        const candidates = runningAgentRuns(board.tickets).filter((ticket) => !this.agentRunning[ticket.id])
        if (candidates.length === 0) continue
        const livenessByTicketId = await this.tabLivenessFor(board, candidates)
        const toInterrupt = runsToInterrupt(candidates, livenessByTicketId, Date.now(), startedAt)
        if (toInterrupt.length === 0) continue

        const at = new Date().toISOString()
        const seenRunByTicketId = new Map(toInterrupt.map((ticket) => [ticket.id, ticket.agentRun as TicketAgentRun]))
        await this.updateBoard(projectPath, (currentBoard) => ({
          ...currentBoard,
          tickets: currentBoard.tickets.map((ticket) => {
            const seenRun = seenRunByTicketId.get(ticket.id)
            const stillRunning = seenRun && isSameRun(ticket, seenRun) && ticket.agentRun?.status === 'running'
            return stillRunning ? { ...ticket, agentRun: interruptedRun(seenRun, at) } : ticket
          })
        }))
        const pausedNumbers = toInterrupt
          .filter((ticket) => {
            const lane = boardLaneById(board, ticket.laneId)
            return lane !== undefined && isFullAuto(ticket, lane)
          })
          .map((ticket) => `#${ticket.number}`)
        if (pausedNumbers.length > 0) this.notice = `Full auto paused on ${pausedNumbers.join(', ')}: agent interrupted`
      }
    },

    // Same session, same directory, in a tab someone can watch: the agent picks
    // up its own transcript and checks git for what already landed.
    async resumeTicketAgent(projectPath: string, ticket: Ticket) {
      const run = ticket.agentRun
      const agent = findAgent(availableAgents(this.state), run?.agentId ?? ticket.agentId)
      // Held across the openIn await (and disables Resume): a double click would
      // otherwise open two tabs resuming the same session.
      if (!run || !canResume(ticket, agent) || this.agentRunning[ticket.id]) return
      this.agentRunning[ticket.id] = true
      try {
        const command = agentResumeCommand(agent, run, RESUME_PROMPT)
        const terminal = resolveAutoRunTerminal(run.terminalId, useOpenInStore().selectedId)
        const ticketLane = currentLaneOf(getBoard(this.state, projectPath), ticket)
        const tabTitle = ticketTabTitle(ticket, ticketLane, run.sessionId)
        const ranInTab = await this.openIn(projectPath, terminal.id, command, tabTitle)
        if (!ranInTab) return
        const startedAt = new Date().toISOString()
        const resumedRun: TicketAgentRun = {
          ...run,
          at: startedAt,
          startedAt,
          status: 'running',
          mode: 'terminal',
          succeeded: undefined,
          seenAt: undefined,
          terminalId: terminal.id,
          tabTitle
        }
        await this.updateTicket(projectPath, ticket.id, { agentRun: resumedRun })
      } finally {
        this.agentRunning[ticket.id] = false
      }
    },

    async fetchGithub(path: string) {
      const project = this.projects.find((entry) => entry.path === path)
      if (!project?.githubUrl) {
        this.error = 'This project has no linked GitHub repository.'
        return
      }
      this.githubLoading[path] = true
      this.error = null
      this.notice = null
      try {
        const github = await projectTrackerApi.fetchProjectGithub(project.githubUrl)
        await this.save((currentState) => ({
          ...currentState,
          snapshot: {
            ...currentState.snapshot,
            projects: currentState.snapshot.projects.map((entry) =>
              entry.path === path ? { ...entry, github } : entry
            )
          }
        }))
        this.notice = `Updated GitHub data for ${project.name}.`
      } catch (error) {
        this.error = githubErrorMessage(error)
      } finally {
        this.githubLoading[path] = false
      }
    },

    async loadReadme(path: string) {
      if (this.readmes[path]?.content || this.readmes[path]?.loading) return
      this.readmes[path] = { loading: true, content: null, fileName: null, error: null }
      try {
        this.readmes[path] = { loading: false, error: null, ...(await projectTrackerApi.readProjectReadme(path)) }
      } catch (error) {
        this.readmes[path] = {
          loading: false,
          content: null,
          fileName: null,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    }
  }
})
