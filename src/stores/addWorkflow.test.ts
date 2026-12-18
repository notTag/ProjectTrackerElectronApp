import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProjectTrackerState, WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'
import { api } from '@/stores/projectsApiMock'
import { mockEntityWrites, PROJECT_PATH, stateWithTicketIn } from '@/stores/projectsStoreHarness'

vi.mock('@/services/projectTrackerApi', async () => ({
  projectTrackerApi: (await import('@/stores/projectsApiMock')).api
}))

const workflow = (id: string, name: string, unsaved = false): WorkflowSummary => ({ id, name, lanes: [], unsaved })

const boardWith = (workflows: WorkflowSummary[]): ProjectTrackerState => {
  const state = stateWithTicketIn('idea')
  const board = state.boards![PROJECT_PATH]
  return { ...state, boards: { [PROJECT_PATH]: { ...board, workflows, activeWorkflowId: 'default' } } }
}

describe('adding a workflow', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: ProjectTrackerState) => state)
    mockEntityWrites()
  })

  const seededStore = () => {
    const store = useProjectsStore()
    const activeWithUnsavedEdits = workflow('default', 'Dev Flow', true)
    store.state = boardWith([activeWithUnsavedEdits])
    const added = boardWith([activeWithUnsavedEdits, workflow('hotfix', 'Hotfix')])
    api.createEmptyWorkflow.mockResolvedValue(added)
    api.cloneWorkflow.mockResolvedValue(added)
    store.agentRunning = { 'ticket-1': true }
    return store
  }

  it.each([
    ['createEmptyWorkflow', 'Created'],
    ['cloneWorkflow', 'Cloned']
  ] as const)('%s adds it while agents run, without the unsaved-lanes prompt, and says the board stays put', async (action, verb) => {
    const store = seededStore()

    await store[action](PROJECT_PATH, 'Hotfix')

    expect(api[action]).toHaveBeenCalledWith(PROJECT_PATH, 'Hotfix')
    expect(store.pendingWorkflowChange).toBeNull()
    expect(store.state.boards?.[PROJECT_PATH].activeWorkflowId).toBe('default')
    expect(store.notice).toBe(`${verb} “Hotfix”. Board stays on Dev Flow.`)
  })
})
