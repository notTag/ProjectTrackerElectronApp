// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultBoardPreferences, type BoardPreferences } from '@/shared/preferences'
import { createSeedState } from '@/shared/projects'
import type { ProjectBoard, SwimLane, Ticket } from '@/shared/projectTypes'
import { useModelsStore } from '@/stores/models'
import { useProjectsStore } from '@/stores/projects'
import BoardFilters from './BoardFilters.vue'

const PROJECT_PATH = '/project'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { projectPath: '/project' } }) }))

const lane = (id: string, name: string) => ({ id, name, agentPrompt: '', agentFilePath: '' }) as SwimLane
const lanes = [lane('github-issues', 'GitHub Issues'), lane('idea', 'Idea'), lane('prd', 'PRD'), lane('qa', 'In QA')]
const ticketInPrd = { id: 'ticket-1', number: 1, title: 'One', laneId: 'prd', labels: [] } as unknown as Ticket

const mountFilters = (preferences: Partial<BoardPreferences>) => {
  const store = useProjectsStore()
  store.state = {
    ...createSeedState(),
    boards: { [PROJECT_PATH]: { lanes, tickets: [ticketInPrd] } as unknown as ProjectBoard },
    boardPreferences: { [PROJECT_PATH]: { ...createDefaultBoardPreferences(), ...preferences } }
  }
  vi.spyOn(store, 'saveBoardPreferences').mockImplementation(async (projectPath, nextPreferences) => {
    store.state = { ...store.state, boardPreferences: { [projectPath]: nextPreferences } }
  })
  return mount(BoardFilters, {
    props: {
      shownLanes: lanes,
      activeFilterLaneIds: [],
      laneFilterNarrows: false,
      visibleTicketCount: 1,
      filtersActive: false,
      boardView: 'lanes',
      query: '',
      onlyMine: false,
      filterLaneIds: []
    }
  })
}

const chips = (wrapper: ReturnType<typeof mountFilters>) =>
  wrapper.findAll('button.secondary').filter((button) => button.find('.lane-chip-name').exists())
const chipLabels = (wrapper: ReturnType<typeof mountFilters>) => chips(wrapper).map((chip) => chip.text())

describe('BoardFilters lane chips', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.spyOn(useModelsStore(), 'loadOnce').mockResolvedValue(undefined)
  })

  it('shows only No status and GitHub Issues by default', () => {
    expect(chipLabels(mountFilters({}))).toEqual(['No status (0)', 'GitHub Issues (0)'])
  })

  it('adds picked lanes in workflow order and skips unknown ids', () => {
    const wrapper = mountFilters({ laneFilterChipIds: ['qa', 'deleted-lane', 'prd'] })

    expect(chipLabels(wrapper)).toEqual(['No status (0)', 'GitHub Issues (0)', 'PRD (1)', 'In QA (0)'])
  })

  it('hides and shows the column of the clicked lane', async () => {
    const wrapper = mountFilters({ laneFilterChipIds: ['prd'] })
    const prdChip = chips(wrapper)[2]
    expect(prdChip.classes()).toContain('active')
    expect(prdChip.attributes('title')).toBe('Hide the PRD column')

    await prdChip.trigger('click')
    expect(useProjectsStore().boardPreferences(PROJECT_PATH).hiddenLaneIds).toEqual(['prd'])
    expect(prdChip.classes()).not.toContain('active')
    expect(prdChip.attributes('title')).toBe('Show the PRD column')

    await prdChip.trigger('click')
    expect(useProjectsStore().boardPreferences(PROJECT_PATH).hiddenLaneIds).toEqual([])
  })

  it('keeps lane chips when the built-in chips are hidden', () => {
    const wrapper = mountFilters({
      laneFilterChipIds: ['prd'],
      hiddenFilterControls: ['noStatus', 'githubIssues']
    })

    expect(chipLabels(wrapper)).toEqual(['PRD (1)'])
  })
})
