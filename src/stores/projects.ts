import { defineStore } from 'pinia'
import { toRaw } from 'vue'

import { project999Api } from '@/services/project999Api'
import { projectFolderName } from '@/components/board/boardFormat'
import * as agentRuns from '@/stores/agentRuns'
import { ipcErrorMessage } from '@/shared/ipcError'
import * as githubSync from '@/stores/githubSync'
import {
  activeWorkflow,
  activeWorkflowId,
  boardLaneById,
  type AgentRetryEvent,
  type AutoRunLaunchEntry,
  type RemoteTarget,
  type HeadlessAutoRunEntry,
  type HeadlessOrchestratorLaunch,
  type HeadlessOrchestratorRun,
  type TabLiveness,
  boardWrites,
  changedFields,
  clearStaleLanePositions,
  compareLaneOrder,
  placeTicketsInLane,
  type LaneDropAnchor,
  completionMoves,
  fullAutoHandoffs,
  offViewMoves,
  resumeOffViewMoves,
  type OffViewMove,
  addScanDirectory,
  addTicketToBoard,
  cloneTicketOnBoard,
  createSeedState,
  getBoard,
  getBoardPreferences,
  keepParkedLaneIds,
  mergeScannedProjects,
  lanePlacementIn,
  placeLaneInBoard,
  removeLaneFromBoard,
  removeScanDirectory,
  updateLaneInBoard,
  type BoardWrite,
  type LaneMarkdownKind,
  type LeadOrchestratorSettings,
  type TerminalTab,
  type CompletionMove,
  type FullAutoHandoff,
  type BoardPreferences,
  type LanePlacement,
  type NewProjectRequest,
  type NextLaneRule,
  type ProjectBoard,
  type ProjectPriority,
  type ProjectRecord,
  type ProjectStatus,
  type Project999State,
  type LaneStoreEntry,
  type LaneStoreVersion,
  type WorkflowStoreEntry,
  type ScanProgress,
  type PublishMode,
  type SwimLane,
  type Ticket,
  UNASSIGNED_LANE_ID,
  boardLanesWithUnassigned,
  runningAgentRuns
} from '@/shared/projectTypes'

interface ProjectsStoreState {
  state: Project999State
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
  agentKilling: Record<string, boolean>
  // Keyed by lane id: a lane mid-launch can't be launched again by a second click.
  autoRunning: Record<string, boolean>
  laneStoreEntries: LaneStoreEntry[]
  workflowStoreEntries: WorkflowStoreEntry[]
  databasePath?: string
  boardsOpenedThisSession: string[]
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))]
let saveQueue = Promise.resolve()

export interface ProjectHandoffs {
  projectPath: string
  handoffs: FullAutoHandoff[]
}

const parkedOffViewMoves = new Map<string, OffViewMove[]>()

const offViewMoveKey = (move: OffViewMove) => `${move.ticketId}:${move.fromLaneId}:${move.toLaneId}`

const parkOffViewMoves = (projectPath: string, moves: OffViewMove[]) => {
  const parked = parkedOffViewMoves.get(projectPath) ?? []
  const parkedKeys = new Set(parked.map(offViewMoveKey))
  const newMoves = moves.filter((move) => !parkedKeys.has(offViewMoveKey(move)))
  if (newMoves.length > 0) parkedOffViewMoves.set(projectPath, [...parked, ...newMoves])
}

const parkOffViewMovesBetween = (before: Project999State, after: Project999State) => {
  for (const projectPath of Object.keys(after.boards ?? {})) {
    parkOffViewMoves(projectPath, offViewMoves(getBoard(before, projectPath), getBoard(after, projectPath)))
  }
}

const resumeParkedHandoffs = (state: Project999State): ProjectHandoffs[] =>
  [...parkedOffViewMoves].flatMap(([projectPath, parked]) => {
    const { handoffs, stillParked } = resumeOffViewMoves(getBoard(state, projectPath), parked)
    parkedOffViewMoves.set(projectPath, stillParked)
    return handoffs.length > 0 ? [{ projectPath, handoffs }] : []
  })

const hasSameWorkflow = (before: Project999State, after: Project999State, projectPath: string) =>
  before.boards?.[projectPath]?.activeWorkflowId === after.boards?.[projectPath]?.activeWorkflowId

const storedLaneChanges = (before: Project999State, after: Project999State, projectPath: string): Set<string> => {
  const ticketsBefore = before.boards?.[projectPath]?.tickets ?? []
  const ticketsAfter = after.boards?.[projectPath]?.tickets ?? []
  const laneIdBefore = new Map(ticketsBefore.map((ticket) => [ticket.id, ticket.laneId]))
  const movedTickets = ticketsAfter.filter((ticket) => laneIdBefore.get(ticket.id) !== ticket.laneId)
  return new Set(movedTickets.map((ticket) => ticket.id))
}

// A ticket whose lane differs between what this window last held (or just
// wrote) and a fresh read was moved by someone else: an agent writing to the
// DB. Moves made in this window are already in `before`, so they never count.
const handoffsBetween = (before: Project999State, after: Project999State): ProjectHandoffs[] => {
  parkOffViewMovesBetween(before, after)
  const projectPaths = Object.keys(after.boards ?? {}).filter((path) => hasSameWorkflow(before, after, path))
  const perProject = projectPaths.map((projectPath) => {
    const movedTicketIds = storedLaneChanges(before, after, projectPath)
    const handoffs = fullAutoHandoffs(getBoard(before, projectPath), getBoard(after, projectPath))
    return { projectPath, handoffs: handoffs.filter(({ ticket }) => movedTicketIds.has(ticket.id)) }
  })
  return perProject.filter((entry) => entry.handoffs.length > 0)
}

interface ProjectCompletionMoves {
  projectPath: string
  moves: CompletionMove[]
}

// Returns `after` itself when no ticket completed with Move to armed, so
// callers can tell whether there is anything extra to write.
const withCompletionMoves = (
  before: Project999State,
  after: Project999State,
  alsoCompletedIds: string[] = []
): { state: Project999State; moved: ProjectCompletionMoves[] } => {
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

type StateUpdate = (currentState: Project999State) => Project999State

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

const withoutStaleLanePositions =(state: Project999State, projectPath: string): Project999State => {
  const board = state.boards?.[projectPath]
  if (!board) return state
  const clearedBoard = clearStaleLanePositions(board)
  if (clearedBoard === board) return state
  return { ...state, boards: { ...state.boards, [projectPath]: clearedBoard } }
}

// The board as stored, not getBoard's normalized default: a board that was
// never saved diffs as empty, so its default lanes are written on first edit.
const storedBoard = (state: Project999State, projectPath: string): ProjectBoard =>
  state.boards?.[projectPath] ?? { lanes: [], tickets: [] }

type WrittenEntity = Ticket | SwimLane | null | void

const sendBoardWrite = (projectPath: string, write: BoardWrite): Promise<WrittenEntity> => {
  switch (write.kind) {
    case 'lane:create':
      return project999Api.createLane(projectPath, write.lane)
    case 'lane:update':
      return project999Api.updateLane(projectPath, write.laneId, write.patch)
    case 'ticket:create':
      return project999Api.createTicket(projectPath, write.ticket)
    case 'ticket:update':
      return project999Api.updateTicket(write.id, write.patch)
    case 'lane:reorder':
      return project999Api.reorderLanes(projectPath, write.laneIds)
    case 'ticket:delete':
      return project999Api.deleteTicket(write.id)
    case 'lane:delete':
      return project999Api.deleteLane(projectPath, write.laneId)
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

const onlyTicketsDiffer = (current: Project999State, next: Project999State, projectPath: string) => {
  const currentBoard = current.boards?.[projectPath]
  const nextBoard = next.boards?.[projectPath]
  if (!currentBoard || !nextBoard) return false
  const keysOfEither = (first: object, second: object) => new Set([...Object.keys(first), ...Object.keys(second)])
  const sameOtherState = [...keysOfEither(current, next)].every(
    (key) => key === 'boards' || next[key as keyof Project999State] === current[key as keyof Project999State]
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
  current: Project999State,
  next: Project999State,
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

const withoutTrailingPeriods = (text: string) => {
  const trimmedText = text.trim()
  return trimmedText.replace(/\.+$/, '') || trimmedText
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
    agentKilling: {},
    autoRunning: {},
    laneStoreEntries: [],
    workflowStoreEntries: [],
    boardsOpenedThisSession: []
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

    headlessOrchestratorRun(projectPath: string, laneId: string): HeadlessOrchestratorRun | undefined {
      return this.boardPreferences(projectPath).headlessOrchestrators?.[laneId]
    },

    async saveHeadlessOrchestratorRun(projectPath: string, laneId: string, run: HeadlessOrchestratorRun | undefined) {
      await this.save((currentState) => {
        const preferences = getBoardPreferences(currentState, projectPath)
        const { [laneId]: _replaced, ...otherLaneRuns } = preferences.headlessOrchestrators ?? {}
        const headlessOrchestrators = run ? { ...otherLaneRuns, [laneId]: run } : otherLaneRuns
        const nextPreferences = { ...preferences, headlessOrchestrators }
        return { ...currentState, boardPreferences: { ...currentState.boardPreferences, [projectPath]: nextPreferences } }
      })
    },

    stopHeadlessOrchestrator(projectPath: string, laneId: string): Promise<void> {
      return agentRuns.stopHeadlessOrchestrator(this, projectPath, laneId)
    },

    async saveThemeId(themeId: string) {
      await this.save((currentState) => ({ ...currentState, themeId }))
    },

    async saveDefaultOrchestratorPrompt(defaultAgentOrchestratorPrompt: string) {
      return this.save((currentState) => ({ ...currentState, defaultAgentOrchestratorPrompt }))
    },

    async addLane(projectPath: string, name: string, fields: Partial<Omit<SwimLane, 'id' | 'name'>> = {}) {
      const lane: SwimLane = { id: crypto.randomUUID(), name, agentPrompt: '', agentFilePath: '', ...fields }
      await this.updateBoard(projectPath, (board) => ({ ...board, lanes: [...board.lanes, lane] }))
    },

    async updateLane(projectPath: string, laneId: string, patch: Partial<Omit<SwimLane, 'id'>>) {
      return this.updateBoard(projectPath, (board) => updateLaneInBoard(board, laneId, patch))
    },

    async updateWorkflowLane(
      projectPath: string,
      workflowId: string,
      laneId: string,
      patch: Partial<Omit<SwimLane, 'id'>>
    ) {
      return this.persist(async () => {
        let handoffs: ProjectHandoffs[] = []
        saveQueue = saveQueue
          .catch(() => undefined)
          .then(async () => {
            try {
              const writtenLane = await project999Api.updateLane(projectPath, laneId, patch, workflowId)
              const wroteLiveLane = writtenLane !== null
              const isWorkflowShown = activeWorkflowId(this.board(projectPath)) === workflowId
              if (wroteLiveLane !== isWorkflowShown) {
                const freshState = await project999Api.getProjectState()
                if (freshState) handoffs = await this.adoptFreshState(freshState)
                return
              }
              if (!writtenLane) return
              const board = withWrittenLane(storedBoard(this.state, projectPath), writtenLane)
              this.state = { ...this.state, boards: { ...this.state.boards, [projectPath]: board } }
            } catch (error) {
              await this.reloadAfterFailedWrite()
              throw error
            }
          })
        await saveQueue
        return handoffs
      })
    },

    async readLeadMarkdownContext(projectPath: string) {
      const orchestratorFilePath = this.board(projectPath).leadOrchestratorSettings?.orchestratorFilePath?.trim()
      if (!orchestratorFilePath) return undefined
      return this.readLaneMarkdownContext(projectPath, { name: '', agentFilePath: '', orchestratorFilePath }, 'orchestrator')
    },

    async readLaneMarkdownContext(
      projectPath: string,
      lane: Pick<SwimLane, 'name' | 'agentFilePath' | 'orchestratorFilePath'>,
      kind: LaneMarkdownKind
    ) {
      try {
        const filePath = kind === 'agent' ? lane.agentFilePath : (lane.orchestratorFilePath ?? '')
        const markdownContext = await project999Api.readLaneMarkdownContext(kind, projectPath, lane.name, filePath)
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
        const writtenLane = await project999Api.ensureLaneMarkdownFiles(projectPath, laneId)
        const currentBoard = storedBoard(this.state, projectPath)
        const currentLane = boardLaneById(currentBoard, laneId)
        if (!writtenLane || !currentLane) return
        const { agentFilePath, orchestratorFilePath } = writtenLane
        const board = withWrittenLane(currentBoard, { ...currentLane, agentFilePath, orchestratorFilePath })
        this.state = { ...this.state, boards: { ...this.state.boards, [projectPath]: board } }
        await this.refreshWorkflowSummaries(projectPath)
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

    boardRunningItems(projectPath: string): string[] {
      const board = getBoard(this.state, projectPath)
      const runKeyPrefix = `${projectPath}\n`
      const launchingLaneIds = Object.entries(this.autoRunning)
        .filter(([runKey, running]) => running && runKey.startsWith(runKeyPrefix))
        .map(([runKey]) => runKey.slice(runKeyPrefix.length))
      const laneLabels = launchingLaneIds.map((laneId) => {
        const laneName = board.lanes.find((lane) => lane.id === laneId)?.name ?? laneId
        return `${laneName} lane (starting)`
      })
      const agentRunTicketIds = new Set(runningAgentRuns(board.tickets).map((ticket) => ticket.id))
      const ticketLabels = board.tickets
        .filter((ticket) => this.agentRunning[ticket.id] || agentRunTicketIds.has(ticket.id))
        .map((ticket) => `#${ticket.number} ${withoutTrailingPeriods(ticket.title)}`)
      return [...laneLabels, ...ticketLabels]
    },

    boardAgentsRunning(projectPath: string): boolean {
      return this.boardRunningItems(projectPath).length > 0
    },

    markBoardOpened(projectPath: string) {
      if (!this.boardsOpenedThisSession.includes(projectPath)) this.boardsOpenedThisSession.push(projectPath)
    },

    async switchWorkflow(projectPath: string, workflowId: string) {
      this.markBoardOpened(projectPath)
      if (workflowId === activeWorkflow(this.board(projectPath)).id) return false
      await saveQueue.catch(() => undefined)
      return this.writeWorkflow(projectPath, () => project999Api.activateWorkflow(projectPath, workflowId))
    },

    async setDefaultWorkflow(projectPath: string, workflowId: string | null) {
      return this.writeWorkflow(projectPath, () => project999Api.setDefaultWorkflow(projectPath, workflowId))
    },

    async setGlobalRules(projectPath: string, kind: LaneMarkdownKind, rules: string[]) {
      return this.writeWorkflow(projectPath, () => project999Api.setGlobalRules(projectPath, kind, rules))
    },

    async setLeadOrchestratorPrompt(projectPath: string, prompt: string) {
      return this.writeWorkflow(projectPath, () => project999Api.setLeadOrchestratorPrompt(projectPath, prompt))
    },

    async updateLeadOrchestratorSettings(
      projectPath: string,
      patchFor: (saved: LeadOrchestratorSettings) => LeadOrchestratorSettings | undefined
    ) {
      return this.writeWorkflow(projectPath, async () => {
        const patch = patchFor(this.board(projectPath).leadOrchestratorSettings ?? {})
        return patch ? project999Api.updateLeadOrchestratorSettings(projectPath, patch) : this.state
      })
    },

    async openOnDefaultWorkflow(projectPath: string) {
      this.markBoardOpened(projectPath)
      const defaultId = this.state.boards?.[projectPath]?.defaultWorkflowId
      const openedOnId = activeWorkflow(this.board(projectPath)).id
      const canSwitch = () =>
        activeWorkflow(this.board(projectPath)).id === openedOnId && !this.boardAgentsRunning(projectPath)
      if (!defaultId || defaultId === openedOnId || !canSwitch()) return false
      await saveQueue.catch(() => undefined)
      if (!canSwitch()) return false
      return this.writeWorkflow(projectPath, () => project999Api.activateWorkflow(projectPath, defaultId))
    },

    async openAllOnDefaultWorkflow() {
      const projectPaths = Object.keys(this.state.boards ?? {})
      const unopenedPaths = projectPaths.filter((projectPath) => !this.boardsOpenedThisSession.includes(projectPath))
      for (const projectPath of unopenedPaths) await this.openOnDefaultWorkflow(projectPath)
    },

    async createEmptyWorkflow(projectPath: string, name: string) {
      return this.addWorkflow(projectPath, `Created “${name}”`, () => project999Api.createEmptyWorkflow(projectPath, name))
    },

    async cloneWorkflow(projectPath: string, name: string) {
      return this.addWorkflow(projectPath, `Cloned “${name}”`, () => project999Api.cloneWorkflow(projectPath, name))
    },

    async addWorkflow(projectPath: string, doneMessage: string, send: () => Promise<Project999State>) {
      const added = await this.writeWorkflow(projectPath, send)
      if (added) this.notice = `${doneMessage}. Board stays on ${activeWorkflow(this.board(projectPath)).name}.`
      return added
    },

    async refreshWorkflowSummaries(projectPath: string) {
      if (!this.state.boards?.[projectPath]?.workflows?.length) return
      const workflows = await project999Api.workflowSummaries(projectPath)
      const board = { ...storedBoard(this.state, projectPath), workflows }
      this.state = { ...this.state, boards: { ...this.state.boards, [projectPath]: board } }
    },

    async publishLane(projectPath: string, laneId: string) {
      return this.writeLaneStore(projectPath, () => project999Api.publishLane(projectPath, laneId))
    },

    async loadLaneStore() {
      this.laneStoreEntries = await project999Api.listLaneStore()
    },

    async deleteLaneStoreEntry(projectPath: string, entryId: string) {
      return this.writeLaneStore(projectPath, () => project999Api.deleteLaneStoreEntry(entryId))
    },

    async addLaneFromStore(projectPath: string, entryId: string, versionId?: string) {
      return this.writeLaneStore(projectPath, () => project999Api.addLaneFromStore(projectPath, entryId, versionId))
    },

    async laneStoreHistory(entryId: string): Promise<LaneStoreVersion[]> {
      return project999Api.laneStoreHistory(entryId)
    },

    async restoreLaneStoreVersion(projectPath: string, entryId: string, versionId: string) {
      return this.writeLaneStore(projectPath, () => project999Api.restoreLaneStoreVersion(projectPath, entryId, versionId))
    },

    async getLaneUpdate(projectPath: string, laneId: string) {
      return this.writeLaneStore(projectPath, () => project999Api.getLaneUpdate(projectPath, laneId))
    },

    async writeLaneStore(projectPath: string, send: () => Promise<Project999State>) {
      const written = await this.writeWorkflow(projectPath, send)
      await this.loadLaneStore()
      return written
    },

    async loadWorkflowStore() {
      this.workflowStoreEntries = await project999Api.listWorkflowStore()
    },

    async publishWorkflow(projectPath: string, workflowId: string, mode: PublishMode = 'overwrite') {
      const published = await this.writeWorkflow(projectPath, () =>
        project999Api.publishWorkflow(projectPath, workflowId, mode)
      )
      await this.loadWorkflowStore()
      return published
    },

    async deleteWorkflowStoreEntry(projectPath: string, entryId: string) {
      const deleted = await this.writeWorkflow(projectPath, () => project999Api.deleteWorkflowStoreEntry(entryId))
      await this.loadWorkflowStore()
      return deleted
    },

    async addWorkflowFromStore(projectPath: string, entryId: string, versionId?: string) {
      return this.writeWorkflow(projectPath, () => project999Api.addWorkflowFromStore(projectPath, entryId, versionId))
    },

    async listWorkflowStoreHistory(entryId: string) {
      return project999Api.listWorkflowStoreHistory(entryId)
    },

    async restoreWorkflowStoreVersion(projectPath: string, workflowId: string, versionId: string) {
      const restored = await this.writeWorkflow(projectPath, () =>
        project999Api.restoreWorkflowStoreVersion(projectPath, workflowId, versionId)
      )
      await this.loadWorkflowStore()
      return restored
    },

    async getWorkflowUpdate(projectPath: string, workflowId: string) {
      return this.writeWorkflow(projectPath, () => project999Api.getWorkflowUpdate(projectPath, workflowId))
    },

    async deleteWorkflow(projectPath: string, workflowId: string) {
      return this.writeWorkflow(projectPath, () => project999Api.deleteWorkflow(projectPath, workflowId))
    },

    async renameWorkflow(projectPath: string, workflowId: string, name: string) {
      return this.writeWorkflow(projectPath, () => project999Api.renameWorkflow(projectPath, workflowId, name))
    },

    // The identity board write first stores a never-saved board's default
    // lanes, so the workflow snapshot has lanes to copy. The swap returns a
    // fresh read, which main also took as its diff baseline.
    async writeWorkflow(projectPath: string, send: () => Promise<Project999State>) {
      return this.persist(async () => {
        let handoffs: ProjectHandoffs[] = []
        await this.writeBoard(projectPath, boardUpdate(projectPath, (board) => board))
        saveQueue = saveQueue
          .catch(() => undefined)
          .then(async () => {
            try {
              const writtenState = await send()
              if (hasSameWorkflow(this.state, writtenState, projectPath)) {
                handoffs = await this.adoptFreshState(writtenState)
                return
              }
              handoffs = handoffsBetween(this.state, writtenState)
              this.state = writtenState
            } catch (error) {
              await this.reloadAfterFailedWrite()
              throw error
            }
          })
        await saveQueue
        return handoffs
      })
    },

    async addTicket(
      projectPath: string,
      laneId: string,
      title: string,
      description = '',
      completion: { nextLaneRules?: NextLaneRule[] } = {}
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

    pullGithubIssues(projectPath: string, { quiet = false } = {}): Promise<'offline' | undefined> {
      return githubSync.pullGithubIssues(this, projectPath, { quiet })
    },

    refreshPullRequest(projectPath: string, ticket: Ticket): Promise<void> {
      return githubSync.refreshPullRequest(this, projectPath, ticket)
    },

    refreshBoardPullRequests(projectPath: string): Promise<void> {
      return githubSync.refreshBoardPullRequests(this, projectPath)
    },

    autoPullGithubIssues(projectPath: string): Promise<void> {
      return githubSync.autoPullGithubIssues(this, projectPath)
    },

    async removeTicket(projectPath: string, ticketId: string) {
      await this.updateBoard(projectPath, (board) => ({
        ...board,
        tickets: board.tickets.filter((ticket) => ticket.id !== ticketId)
      }))
    },

    async ensureDatabasePath() {
      this.databasePath ??= await project999Api.getDatabasePath().catch(() => undefined)
    },

    async load() {
      this.loading = true
      this.error = null
      try {
        const [state] = await Promise.all([project999Api.getProjectState(), this.ensureDatabasePath()])
        this.state = state
        this.loaded = true
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      } finally {
        this.loading = false
      }
      void this.reconcileAgentRuns()
        .catch(() => undefined)
        .then(() => this.openAllOnDefaultWorkflow())
        .catch(() => undefined)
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
          const freshState = await project999Api.refreshProjectState()
          if (!freshState) return
          await this.ensureDatabasePath()
          handoffs = await this.adoptFreshState(freshState)
        })
      try {
        await saveQueue
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      }
      void this.startFullAutoHandoffs(handoffs)
    },

    async adoptFreshState(freshState: Project999State): Promise<ProjectHandoffs[]> {
      const previousState = this.state
      const { state: settledState, moved } = withCompletionMoves(previousState, freshState)
      const outsideHandoffs = handoffsBetween(previousState, freshState)
      this.state = freshState
      this.loaded = true
      if (settledState === freshState) return outsideHandoffs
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
        this.error = ipcErrorMessage(error)
        return outsideHandoffs
      }
      this.notice = completionMovesNotice(moved) ?? this.notice
      return handoffsBetween(previousState, this.state)
    },

    startFullAutoHandoffs(projectHandoffs: ProjectHandoffs[]): Promise<void> {
      const resumedHandoffs = resumeParkedHandoffs(this.state)
      return agentRuns.startFullAutoHandoffs(this, [...projectHandoffs, ...resumedHandoffs])
    },

    promptContextFor(ticket: Ticket, projectPath: string) {
      const assignee = this.state.users.find((user) => user.id === ticket.assigneeId)
      const board = this.board(projectPath)
      const lanes = boardLanesWithUnassigned(board)
      const globalAgentRules = board.globalAgentRules
      const projectName = this.projectName(projectPath)
      return { assigneeName: assignee?.name, projectPath, projectName, lanes, globalAgentRules, databasePath: this.databasePath }
    },

    projectName(projectPath: string): string {
      const project = this.projects.find((candidate) => candidate.path === projectPath)
      return project?.name || projectFolderName(projectPath)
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
      const lanesChanged = writes.some((write) => write.kind.startsWith('lane:'))
      if (lanesChanged) await this.refreshWorkflowSummaries(projectPath)
    },

    // Renderer state and main's baseline both reset to the DB, so neither can
    // drift after a write that half landed.
    async reloadAfterFailedWrite(undo?: StateUpdate) {
      if (undo) this.state = undo(this.state)
      try {
        const freshState = await project999Api.getProjectState()
        if (freshState) this.state = freshState
      } catch {
        // The failed write's error is the one worth showing.
      }
    },

    // Board edits go out as per-entity writes. `undo` marks an edit that was
    // already applied optimistically: the stored board is the state with it
    // taken back, and that is what the edit is diffed against. Completion
    // moves and full-auto handoffs come from the locally patched state.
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
            updated = await project999Api.updateProject(path, patch)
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
      nextState?: Project999State | StateUpdate,
      undo?: StateUpdate,
      alsoCompletedIds: string[] = []
    ): Promise<ProjectHandoffs[]> {
      let handoffs: ProjectHandoffs[] = []
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          const candidate = typeof nextState === 'function' ? nextState(this.state) : nextState ?? this.state
          const ownMoves = withCompletionMoves(this.state, candidate, alsoCompletedIds)
          let savedState: Project999State
          try {
            savedState = await project999Api.saveProjectState(ownMoves.state)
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
          const settledState = await project999Api.saveProjectState(outsideMoves.state)
          handoffs = handoffsBetween(candidate, settledState)
          this.state = settledState
          this.notice = completionMovesNotice([...ownMoves.moved, ...outsideMoves.moved]) ?? this.notice
        })
      await saveQueue
      return handoffs
    },

    async save(nextState?: Project999State | StateUpdate, undo?: StateUpdate, alsoCompletedIds: string[] = []) {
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
        this.error = ipcErrorMessage(error)
        return false
      } finally {
        this.saving = false
        void this.startFullAutoHandoffs(handoffs)
      }
    },

    async pickDirectory() {
      try {
        return await project999Api.pickScanDirectory()
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
        return null
      }
    },

    async createProject(request: NewProjectRequest) {
      const created = await project999Api.createProject(request)
      const rescanned = await this.scan()
      if (!rescanned) this.notice = `Created ${created.path}. Run Scan to show it.`
      return created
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
      const unsubscribeProgress = project999Api.onScanProgress((progress) => {
        this.scanProgress = progress
      })
      const markScanCancelled = () => {
        this.error = null
        this.notice = 'Scan cancelled.'
        return false
      }
      const scanDirectories = unique(extraDirectory ? [...this.state.scanDirectories, extraDirectory] : this.state.scanDirectories)

      try {
        const result = await project999Api.scanProjectDirectories(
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
      await project999Api.cancelScan()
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

    async openIn(path: string, targetId: string, command?: string, title?: string, remote?: RemoteTarget): Promise<boolean> {
      // Clear before awaiting so a repeat of the same text still restarts
      // MessageBanners' auto-dismiss timer (its watch skips same-value writes).
      this.notice = null
      try {
        const result = await project999Api.openProjectIn(path, targetId, command, title, remote)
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

    autoRunLane(
      path: string,
      laneId: string,
      targetId: string,
      terminalLabel: string,
      launches: AutoRunLaunchEntry[],
      useWorktrees: boolean,
      orchestrator?: TerminalTab | Promise<TerminalTab>,
      orchestratorMachine?: string,
      remotePaths?: Record<string, string>,
      leadOrchestrator?: TerminalTab
    ): Promise<boolean> {
      return agentRuns.autoRunLane(
        this,
        path,
        laneId,
        targetId,
        terminalLabel,
        launches,
        useWorktrees,
        orchestrator,
        orchestratorMachine,
        remotePaths,
        leadOrchestrator
      )
    },

    autoRunLaneHeadless(
      path: string,
      laneId: string,
      agentId: string,
      model: string,
      entries: HeadlessAutoRunEntry[],
      useWorktrees: boolean,
      orchestrator?: HeadlessOrchestratorLaunch,
      leadOrchestrator?: HeadlessOrchestratorLaunch
    ): Promise<boolean> {
      return agentRuns.autoRunLaneHeadless(this, path, laneId, agentId, model, entries, useWorktrees, orchestrator, leadOrchestrator)
    },

    isLeadOrchestratorRunning(path: string): Promise<boolean> {
      return agentRuns.isLeadOrchestratorRunning(this, path)
    },

    placeInTicketWorktrees(path: string, entries: HeadlessAutoRunEntry[], remote?: RemoteTarget): Promise<string[]> {
      return agentRuns.placeInTicketWorktrees(this, path, entries, remote)
    },

    startDeferredHandoffs(runKey: string): void {
      agentRuns.startDeferredHandoffs(this, runKey)
    },

    runTicketAgent(
      projectPath: string,
      ticket: Ticket,
      agentId: string,
      prompt: string,
      { model = ticket.model, cwd, remote, sessionName, spaceId }: agentRuns.TicketAgentRunOptions = {}
    ): Promise<void> {
      return agentRuns.runTicketAgent(this, projectPath, ticket, agentId, prompt, { model, cwd, remote, sessionName, spaceId })
    },

    noteAgentRetry(retry: AgentRetryEvent): void {
      agentRuns.noteAgentRetry(this, retry)
    },

    tabLivenessFor(board: ProjectBoard, candidates: Ticket[]): Promise<Record<string, TabLiveness>> {
      return agentRuns.tabLivenessFor(board, candidates)
    },

    reconcileAgentRuns(): Promise<void> {
      return agentRuns.reconcileAgentRuns(this)
    },

    resumeTicketAgent(projectPath: string, ticket: Ticket): Promise<void> {
      return agentRuns.resumeTicketAgent(this, projectPath, ticket)
    },

    killTicketAgentRun(projectPath: string, ticket: Ticket): Promise<void> {
      return agentRuns.killTicketAgentRun(this, projectPath, ticket)
    },

    fetchGithub(path: string): Promise<void> {
      return githubSync.fetchGithub(this, path)
    },

    async loadReadme(path: string) {
      if (this.readmes[path]?.content || this.readmes[path]?.loading) return
      this.readmes[path] = { loading: true, content: null, fileName: null, error: null }
      try {
        this.readmes[path] = { loading: false, error: null, ...(await project999Api.readProjectReadme(path)) }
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

export type ProjectsStore = ReturnType<typeof useProjectsStore>
