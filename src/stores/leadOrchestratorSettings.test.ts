import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { steppedOrchestratorPoll, type LeadOrchestratorSettings, type Project999State } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'
import { api } from '@/stores/projectsApiMock'
import { mockEntityWrites, PROJECT_PATH, stateWithTicketIn } from '@/stores/projectsStoreHarness'

vi.mock('@/services/project999Api', async () => ({
  project999Api: (await import('@/stores/projectsApiMock')).api
}))

const seedStore = (settings: LeadOrchestratorSettings) => {
  const store = useProjectsStore()
  const state = stateWithTicketIn('idea')
  const withSettings = (leadOrchestratorSettings: LeadOrchestratorSettings): Project999State => ({
    ...state,
    boards: { [PROJECT_PATH]: { ...state.boards![PROJECT_PATH], leadOrchestratorSettings } }
  })
  store.state = withSettings(settings)
  api.updateLeadOrchestratorSettings.mockImplementation(async (_path: string, patch: LeadOrchestratorSettings) =>
    withSettings({ ...store.board(PROJECT_PATH).leadOrchestratorSettings, ...patch })
  )
  return store
}

describe('Lead orchestrator settings', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.saveProjectState.mockImplementation(async (state: Project999State) => state)
    mockEntityWrites()
  })

  it('counts every fast poll click', async () => {
    const store = seedStore({ orchestratorPollMinutes: 2 })
    const clickPlus = () => store.updateLeadOrchestratorSettings(PROJECT_PATH, (saved) => steppedOrchestratorPoll(saved, 1))

    await Promise.all([clickPlus(), clickPlus(), clickPlus()])

    expect(store.board(PROJECT_PATH).leadOrchestratorSettings?.orchestratorPollMinutes).toBe(5)
  })

  it('writes nothing for a step that changes nothing', async () => {
    const store = seedStore({ orchestratorPollActive: false })

    await store.updateLeadOrchestratorSettings(PROJECT_PATH, (saved) => steppedOrchestratorPoll(saved, -1))

    expect(api.updateLeadOrchestratorSettings).not.toHaveBeenCalled()
  })

  it('reads the Lead markdown file, and no file at all for a blank path', async () => {
    const context = { filePath: '/code/app/docs/lead.md', content: 'Lead notes.' }
    api.readLaneMarkdownContext.mockResolvedValue(context)

    expect(await seedStore({ orchestratorFilePath: '  ' }).readLeadMarkdownContext(PROJECT_PATH)).toBeUndefined()
    expect(api.readLaneMarkdownContext).not.toHaveBeenCalled()

    expect(await seedStore({ orchestratorFilePath: 'docs/lead.md' }).readLeadMarkdownContext(PROJECT_PATH)).toEqual(context)
    expect(api.readLaneMarkdownContext).toHaveBeenCalledWith('orchestrator', PROJECT_PATH, '', 'docs/lead.md')
  })
})
