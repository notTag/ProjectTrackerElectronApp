// @vitest-environment happy-dom
import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { orchestratorPromptContext, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'
import LaneSettingsModal from './LaneSettingsModal.vue'

const editLane = vi.fn()
const emptyBoard = { lanes: [], tickets: [] }
const preferences = ref({ hiddenLaneModalFields: [] as string[], hiddenLaneModalFieldsByLane: {} as Record<string, string[]> })

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { projectPath: '/project' } }) }))
vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: new Proxy({}, { get: () => async () => undefined }),
    projectPath: computed(() => '/project'),
    board: computed(() => emptyBoard),
    agents: computed(() => []),
    preferences,
    savePreferences: vi.fn(),
    editLane,
    nextLaneOptionsFor: () => [],
    autoRunTerminal: () => ({ id: 'terminal', label: 'Terminal' }),
    autoRunAgent: () => ({ id: 'claude-code', name: 'Claude Code', command: 'claude' }),
    orchestratorContextFor: (terminal: { id: string; label: string }) =>
      orchestratorPromptContext(emptyBoard as ProjectBoard, '/project', terminal, '/project.sqlite')
  })
}))

const laneWith = (fullAuto: boolean): SwimLane => ({ id: 'build', name: 'Build', position: 0, agentPrompt: '', agentFilePath: '', fullAuto }) as SwimLane

const mountLane = (lane: SwimLane) =>
  shallowMount(LaneSettingsModal, { props: { lane }, global: { stubs: { FullAutoToggle: false } } })

describe('LaneSettingsModal Full auto', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    editLane.mockClear()
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: {} }
  })

  it.each([false, true])('reflects fullAuto=%s in aria-pressed', (fullAuto) => {
    const toggle = mountLane(laneWith(fullAuto)).get('.ticket-modal-header .full-auto-toggle')
    expect(toggle.attributes('aria-pressed')).toBe(String(fullAuto))
  })

  it('flips fullAuto through editLane on click', async () => {
    const lane = laneWith(false)
    await mountLane(lane).get('.full-auto-toggle').trigger('click')
    expect(editLane).toHaveBeenCalledWith(lane, { fullAuto: true })
  })

  it('explains itself on hover and to screen readers', () => {
    const toggle = mountLane(laneWith(false)).get('.full-auto-toggle')
    const explanation = toggle.get(`#${toggle.attributes('aria-describedby')}`)
    expect(toggle.attributes('title')).toContain("start the next lane's agent")
    expect(explanation.text()).toBe(toggle.attributes('title'))
  })

  it('is absent when the lane hides the field', () => {
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: { build: ['fullAuto'] } }
    expect(mountLane(laneWith(true)).find('.full-auto-toggle').exists()).toBe(false)
  })

  it('no longer has the body checkbox', () => {
    expect(mountLane(laneWith(true)).find('#lane-full-auto-label').exists()).toBe(false)
  })
})
