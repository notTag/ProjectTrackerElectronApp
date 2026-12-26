// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DisplaySettings from './DisplaySettings.vue'

const context = vi.hoisted(() => ({
  optionalChipLanes: [] as { id: string; name: string }[],
  savePreferences: vi.fn()
}))

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    laneColumns: computed(() => []),
    optionalChipLanes: computed(() => context.optionalChipLanes),
    preferences: computed(() => ({ cardFields: [], hiddenLaneModalFields: [], hiddenFilterControls: [], laneFilterChipIds: [] })),
    savePreferences: context.savePreferences,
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
    expect(wrapper.findAll('select')).toHaveLength(0)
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

describe('Swim lane chips', () => {
  const chipList = (wrapper: ReturnType<typeof mount>) => wrapper.find('[aria-labelledby="lane-chips-heading"]')

  beforeEach(() => {
    context.savePreferences.mockClear()
    context.optionalChipLanes = [
      { id: 'idea', name: 'Idea' },
      { id: 'prd', name: 'PRD' }
    ]
  })

  it('lists the lanes in order, all unchecked', () => {
    const rows = chipList(mount(DisplaySettings)).findAll('li')
    const checkedStates = rows.map((row) => row.find('input').element.checked)

    expect(rows.map((row) => row.text())).toEqual(['Idea', 'PRD'])
    expect(checkedStates).toEqual([false, false])
  })

  it('saves the id of a checked lane', async () => {
    const prdCheckbox = chipList(mount(DisplaySettings)).findAll('input')[1]

    await prdCheckbox.trigger('change')

    expect(context.savePreferences).toHaveBeenCalledWith(expect.objectContaining({ laneFilterChipIds: ['prd'] }))
  })

  it('shows no heading or list without lanes', () => {
    context.optionalChipLanes = []
    const wrapper = mount(DisplaySettings)

    expect(chipList(wrapper).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Swim lane chips')
  })
})
