import { createSeedState, CURRENT_ORCHESTRATOR_DEFAULT_PROMPT, type Project999State, type Ticket } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'
import { api } from '@/stores/projectsApiMock'

// Per-entity calls echo what the store already holds, the way the repository
// returns the row as stored. Created tickets get a repo-side number.
export const REPO_TICKET_NUMBER = 42
const allTickets = () => Object.values(useProjectsStore().state.boards ?? {}).flatMap((board) => board.tickets)
const allLanes = () =>
  Object.values(useProjectsStore().state.boards ?? {}).flatMap((board) => [
    ...board.lanes,
    ...(board.unassignedLane ? [board.unassignedLane] : [])
  ])
export const mockEntityWrites = () => {
  api.createTicket.mockImplementation(async (_path: string, ticket: Ticket) => ({ ...ticket, number: REPO_TICKET_NUMBER }))
  api.updateTicket.mockImplementation(async (id: string, patch: Partial<Ticket>) => ({
    ...allTickets().find((ticket) => ticket.id === id),
    ...patch
  }))
  api.createLane.mockImplementation(async (_path: string, lane: unknown) => lane)
  api.updateLane.mockImplementation(async (_path: string, laneId: string, patch: object) => ({
    ...allLanes().find((lane) => lane.id === laneId),
    ...patch
  }))
  api.reorderLanes.mockResolvedValue(undefined)
  api.deleteLane.mockResolvedValue(undefined)
  api.deleteTicket.mockResolvedValue(undefined)
  api.updateProject.mockImplementation(async (path: string, patch: object) => ({
    ...useProjectsStore().state.snapshot.projects.find((project) => project.path === path),
    ...patch
  }))
}

export const PROJECT_PATH = '/code/app'

export const stateWithTicketIn = (laneId: string): Project999State => {
  const ticket: Ticket = {
    id: 'ticket-1',
    number: 7,
    laneId,
    title: 'Add the thing',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    fullAuto: true
  }
  return {
    ...createSeedState(),
    defaultAgentOrchestratorPrompt: CURRENT_ORCHESTRATOR_DEFAULT_PROMPT,
    boards: {
      [PROJECT_PATH]: {
        lanes: [
          { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '', fullAuto: true },
          { id: 'prd', name: 'PRD', agentPrompt: 'Write a PRD.', agentFilePath: '', fullAuto: true },
          { id: 'dev', name: 'In Development', agentPrompt: 'Build it.', agentFilePath: '', autoRunTerminalId: 'iterm2' }
        ],
        tickets: [ticket]
      }
    }
  }
}

export const flushLaunches = () => new Promise((resolve) => setTimeout(resolve, 0))

export const openedInProject = async (_path: string, _targetId: string, launches: unknown[]) => ({
  runDirectories: launches.map(() => PROJECT_PATH)
})
