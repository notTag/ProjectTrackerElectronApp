import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useOpenInStore } from '@/stores/openIn'
import { useProjectsStore } from '@/stores/projects'
import { useMachinesStore } from '@/stores/machines'
import { useModelsStore } from '@/stores/models'
import type { OpenInTarget } from '@/shared/openInTargets'
import { autoRunAgentFor, autoRunTerminalFor, knownAutoRunDefaults } from '@/shared/autoRun'
import {
  availableAgents,
  boardLaneById,
  boardLaneColumns,
  currentLaneOf,
  getUnassignedLane,
  boardLanesWithUnassigned,
  orchestratorPromptContext,
  toggleHiddenLane,
  type BoardFilterControl,
  UNASSIGNED_LANE_ID,
  type Agent,
  type SwimLane,
  type Ticket,
  type User
} from '@/shared/projectTypes'

// BoardView and its children all sit on the same board route, so each reads the
// board from the route + store itself rather than having it prop-drilled down.
export const useBoardContext = () => {
  const route = useRoute()
  const store = useProjectsStore()
  const openInStore = useOpenInStore()
  const machines = useMachinesStore()
  const models = useModelsStore()
  void models.loadOnce()

  const projectPath = computed(() => decodeURIComponent(String(route.params.projectPath)))
  const project = computed(() => store.projects.find((entry) => entry.path === projectPath.value))
  const projectName = computed(() => store.projectName(projectPath.value))
  const board = computed(() => store.board(projectPath.value))

  // The unassigned column is prepended for rendering but kept out of board.lanes,
  // so it carries its own agent prompt without ever becoming deletable.
  const laneColumns = computed(() => boardLaneColumns(board.value))

  const users = computed<User[]>(() => store.state.users ?? [])
  const assigneeName = (assigneeId?: string) =>
    users.value.find((user) => user.id === assigneeId)?.name ?? 'Unassigned'

  const agents = computed<Agent[]>(() => availableAgents(store.state, models.detected))

  // Widths, hidden columns and card fields are this user's view of a shared
  // board, so they persist alongside the board rather than in component state.
  const preferences = computed(() => store.boardPreferences(projectPath.value))

  const savePreferences = (next: ReturnType<typeof store.boardPreferences>) =>
    store.saveBoardPreferences(projectPath.value, next)

  const isKnownMachine = (machineRef: string) => !machines.loaded || machines.isKnown(machineRef)
  const autoRunDefaults = computed(() =>
    knownAutoRunDefaults(preferences.value.autoRunDefaults, agents.value, isKnownMachine)
  )

  const hiddenLaneIds = computed(() => new Set(preferences.value.hiddenLaneIds))
  const laneIsHidden = (laneId: string) => hiddenLaneIds.value.has(laneId)
  const toggleLaneVisibility = (laneId: string) => savePreferences(toggleHiddenLane(preferences.value, laneId))

  const showsFilterControl = (control: BoardFilterControl) =>
    !preferences.value.hiddenFilterControls.includes(control)

  const laneTicketTotal = (laneId: string) =>
    board.value.tickets.filter((ticket) => ticket.laneId === laneId).length

  const editLane = (lane: SwimLane, patch: Partial<Omit<SwimLane, 'id'>>) => {
    void store.updateLane(projectPath.value, lane.id, patch)
  }

  const editWorkflowLane = (workflowId: string, lane: SwimLane, patch: Partial<Omit<SwimLane, 'id'>>) => {
    void store.updateWorkflowLane(projectPath.value, workflowId, lane.id, patch)
  }

  const laneName = (laneId: string) => {
    if (laneId === UNASSIGNED_LANE_ID) return getUnassignedLane(board.value).name
    return board.value.lanes.find((lane) => lane.id === laneId)?.name ?? laneId
  }

  const laneNextLaneId = (laneId: string) => boardLaneById(board.value, laneId)?.nextLaneId ?? ''

  // Next Lane targets for a ticket: No status and every lane, minus the lane the
  // ticket is in (moving to it is a no-op).
  const nextLaneOptionsFor = (currentLaneId: string) =>
    laneColumns.value.filter((lane) => lane.id !== currentLaneId)

  // A ticket's prompt is built from its own lane, so the same ticket produces a
  // different instruction once it moves column.
  const laneOfTicket = (ticket: Ticket) => currentLaneOf(board.value, ticket)

  const promptContext = (ticket: Ticket) => ({
    assigneeName: ticket.assigneeId ? assigneeName(ticket.assigneeId) : undefined,
    projectPath: projectPath.value,
    projectName: projectName.value,
    lanes: boardLanesWithUnassigned(board.value),
    globalAgentRules: board.value.globalAgentRules,
    databasePath: store.databasePath
  })

  const autoRunTerminal = (lane: SwimLane) => autoRunTerminalFor(lane, autoRunDefaults.value, openInStore.selectedId)

  const autoRunAgent = (lane: SwimLane) => autoRunAgentFor(lane, autoRunDefaults.value, agents.value)

  const orchestratorContextFor = (terminal: Pick<OpenInTarget, 'id' | 'label'>) => ({
    ...orchestratorPromptContext(board.value, projectPath.value, terminal, store.state.defaultAgentOrchestratorPrompt ?? '', store.databasePath),
    projectName: projectName.value
  })

  return {
    store,
    openInStore,
    projectPath,
    projectName,
    project,
    board,
    laneColumns,
    users,
    assigneeName,
    agents,
    preferences,
    savePreferences,
    autoRunDefaults,
    laneIsHidden,
    toggleLaneVisibility,
    showsFilterControl,
    laneTicketTotal,
    editLane,
    editWorkflowLane,
    laneName,
    laneNextLaneId,
    nextLaneOptionsFor,
    laneOfTicket,
    promptContext,
    autoRunTerminal,
    autoRunAgent,
    orchestratorContextFor
  }
}
