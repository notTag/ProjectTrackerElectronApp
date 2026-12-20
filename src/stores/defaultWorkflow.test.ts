import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProjectTrackerState, WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'
import { api } from '@/stores/projectsApiMock'
import { mockEntityWrites, PROJECT_PATH, stateWithTicketIn } from '@/stores/projectsStoreHarness'

vi.mock('@/services/projectTrackerApi', async () => ({
  projectTrackerApi: (await import('@/stores/projectsApiMock')).api
}))

const workflow = (id: string): WorkflowSummary => ({ id, name: id, lanes: [] })

const boardState = (options: { defaultWorkflowId?: string }): ProjectTrackerState => {
  const state = stateWithTicketIn('idea')
  const board = state.boards![PROJECT_PATH]
  const workflows = [workflow('default'), workflow('hotfix')]
  const workflowBoard = { ...board, workflows, activeWorkflowId: 'default', defaultWorkflowId: options.defaultWorkflowId }
  return { ...state, boards: { [PROJECT_PATH]: workflowBoard } }
}

const switchedTo = (state: ProjectTrackerState, workflowId: string): ProjectTrackerState => {
  const board = state.boards![PROJECT_PATH]
  return { ...state, boards: { [PROJECT_PATH]: { ...board, activeWorkflowId: workflowId } } }
}

describe('openOnDefaultWorkflow', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  const seedStore = (options: { defaultWorkflowId?: string }) => {
    const store = useProjectsStore()
    store.state = boardState(options)
    api.activateWorkflow.mockImplementation(async (_path: string, workflowId: string) => switchedTo(store.state, workflowId))
    return store
  }

  it('switches the board to its default workflow', async () => {
    const store = seedStore({ defaultWorkflowId: 'hotfix' })

    await store.openOnDefaultWorkflow(PROJECT_PATH)

    expect(api.activateWorkflow).toHaveBeenCalledWith(PROJECT_PATH, 'hotfix')
    expect(store.state.boards?.[PROJECT_PATH].activeWorkflowId).toBe('hotfix')
  })

  it('does nothing without a default, or when the default is already active', async () => {
    await seedStore({}).openOnDefaultWorkflow(PROJECT_PATH)
    await seedStore({ defaultWorkflowId: 'default' }).openOnDefaultWorkflow(PROJECT_PATH)

    expect(api.activateWorkflow).not.toHaveBeenCalled()
  })

  it('stays put while agents run on the board', async () => {
    const store = seedStore({ defaultWorkflowId: 'hotfix' })
    store.agentRunning = { 'ticket-1': true }

    await store.openOnDefaultWorkflow(PROJECT_PATH)

    expect(api.activateWorkflow).not.toHaveBeenCalled()
    expect(store.error).toBeNull()
  })

  it('keeps a workflow the user picked before the startup pass reaches the board', async () => {
    const store = seedStore({ defaultWorkflowId: 'hotfix' })

    store.markBoardOpened(PROJECT_PATH)
    await store.openAllOnDefaultWorkflow()

    expect(api.activateWorkflow).not.toHaveBeenCalled()
  })
})
