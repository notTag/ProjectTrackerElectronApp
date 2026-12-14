// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DisplaySettings from './DisplaySettings.vue'

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: { boardRunningItems: () => [], switchWorkflow: vi.fn(), setDefaultWorkflow: vi.fn() },
    projectPath: computed(() => '/project'),
    board: computed(() => ({ lanes: [], tickets: [], workflows: [] })),
    laneColumns: computed(() => []),
    preferences: computed(() => ({ cardFields: [], hiddenLaneModalFields: [], hiddenFilterControls: [] })),
    savePreferences: vi.fn(),
    laneIsHidden: () => false,
    toggleLaneVisibility: vi.fn(),
    showsFilterControl: () => true,
    laneTicketTotal: () => 0
  })
}))

const openStates = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('details').map((section) => (section.element as HTMLDetailsElement).open)

describe('DisplaySettings sections', () => {
  beforeEach(() => localStorage.clear())

  it('starts every section collapsed with nothing stored', () => {
    const wrapper = mount(DisplaySettings)

    expect(openStates(wrapper)).toEqual([false, false, false, false])
    expect(wrapper.findAll('select')).toHaveLength(2)
  })

  it('restores each section from its own stored state', () => {
    localStorage.setItem('display-settings-open:swimlane', '1')
    localStorage.setItem('display-settings-open:laneSettings', '1')

    const wrapper = mount(DisplaySettings)

    expect(openStates(wrapper)).toEqual([false, true, false, true])
  })

  it('stores a section state when it is toggled', async () => {
    const wrapper = mount(DisplaySettings)
    const ticketCard = wrapper.findAll('details')[2]

    ;(ticketCard.element as HTMLDetailsElement).open = true
    await ticketCard.trigger('toggle')
    expect(localStorage.getItem('display-settings-open:ticketCard')).toBe('1')

    ;(ticketCard.element as HTMLDetailsElement).open = false
    await ticketCard.trigger('toggle')
    expect(localStorage.getItem('display-settings-open:ticketCard')).toBe('0')
    expect(localStorage.getItem('display-settings-open:dashboard')).toBeNull()
  })
})
