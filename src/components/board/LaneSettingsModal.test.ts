// @vitest-environment happy-dom
import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { orchestratorPromptContext, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'
import LaneSettingsModal from './LaneSettingsModal.vue'
import { NO_NEIGHBOURS } from './neighbourIds'
import NextLaneRulesTable from './NextLaneRulesTable.vue'

const editLane = vi.fn()
const saveDefaultOrchestratorPrompt = vi.fn(async () => true)
const APP_DEFAULT = 'App default {{tickets}} {{ticket_numbers}}'
const emptyBoard = { lanes: [], tickets: [] }
const preferences = ref({ hiddenLaneModalFields: [] as string[], hiddenLaneModalFieldsByLane: {} as Record<string, string[]> })

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { projectPath: '/project' } }) }))
vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: new Proxy({ saveDefaultOrchestratorPrompt }, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => undefined) }),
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
      orchestratorPromptContext(emptyBoard as ProjectBoard, '/project', terminal, APP_DEFAULT, '/project.sqlite')
  })
}))

const laneWith = (fullAuto: boolean): SwimLane => ({ id: 'build', name: 'Build', position: 0, agentPrompt: '', agentFilePath: '', fullAuto }) as SwimLane

const mountLane = (lane: SwimLane) =>
  shallowMount(LaneSettingsModal, { props: { lane, neighbours: NO_NEIGHBOURS }, global: { stubs: { FullAutoToggle: false } } })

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

  it.each([
    [false, 'is OFF', 'Full auto: Off'],
    [true, 'is ON', 'Full auto: On'],
  ])('states fullAuto=%s in label and hover, explains itself to screen readers', (fullAuto, hoverState, label) => {
    const toggle = mountLane(laneWith(fullAuto)).get('.full-auto-toggle')
    const explanation = toggle.get(`#${toggle.attributes('aria-describedby')}`)
    expect(toggle.text()).toContain(label)
    expect(toggle.text()).not.toMatch(/[●○]/)
    expect(toggle.attributes('title')).toContain(hoverState)
    expect(toggle.attributes('title')).toContain("start the next lane's agent")
    expect(explanation.text()).toMatch(/^Full auto: start the next lane's agent/)
  })

  it('is absent when the lane hides the field', () => {
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: { build: ['fullAuto'] } }
    expect(mountLane(laneWith(true)).find('.full-auto-toggle').exists()).toBe(false)
  })

  it('no longer has the body checkbox', () => {
    expect(mountLane(laneWith(true)).find('#lane-full-auto-label').exists()).toBe(false)
  })
})

describe('LaneSettingsModal Next Lane routing', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    editLane.mockClear()
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: {} }
  })

  const laneWithNextLane = (): SwimLane => ({ ...laneWith(false), nextLaneId: 'review' })
  const rulesTable = (wrapper: ReturnType<typeof mountLane>) => wrapper.findComponent(NextLaneRulesTable)

  it('has no standalone Next Lane select', () => {
    const wrapper = mountLane(laneWithNextLane())
    expect(wrapper.findAll('label').some((label) => label.text().startsWith('Next Lane'))).toBe(false)
    expect(wrapper.find('hr').exists()).toBe(false)
  })

  it("shows the lane's Next Lane as the rules table's Otherwise lane", () => {
    const table = rulesTable(mountLane(laneWithNextLane()))
    expect(table.props('hasOtherwise')).toBe(true)
    expect(table.props('otherwiseLaneId')).toBe('review')
  })

  it.each([['qa'], [undefined]])('saves Otherwise=%s as the lane Next Lane', (laneId) => {
    const lane = laneWithNextLane()
    rulesTable(mountLane(lane)).vm.$emit('update:otherwiseLaneId', laneId)
    expect(editLane).toHaveBeenCalledWith(lane, { nextLaneId: laneId })
  })

  it('hides the rules table with the Next Lane field', () => {
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: { build: ['nextLane'] } }
    expect(rulesTable(mountLane(laneWithNextLane())).exists()).toBe(false)
  })
})

describe('LaneSettingsModal orchestrator prompt source', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    editLane.mockClear()
    saveDefaultOrchestratorPrompt.mockClear()
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: {} }
  })

  const ownPromptLane = (): SwimLane => ({ ...laneWith(false), currentAgentOrchestratorPrompt: 'Mine {{tickets}} {{ticket_numbers}}' })
  const buttonLabels = (wrapper: ReturnType<typeof mountLane>) => wrapper.findAll('.lane-prompt-actions button').map((button) => button.text())

  it('says a lane without its own prompt uses the app default, and shows it', () => {
    const wrapper = mountLane(laneWith(false))
    expect(wrapper.get('.lane-prompt-source').text()).toBe('Uses the app default')
    expect((wrapper.get('#lane-orchestrator-prompt').element as HTMLTextAreaElement).value).toBe(APP_DEFAULT)
    expect(wrapper.find('.lane-prompt-actions').exists()).toBe(false)
  })

  it('shows older lane instructions on top of the app default without offering to make them app-wide', () => {
    const wrapper = mountLane({ ...laneWith(false), orchestratorPrompt: '- Always ping QA' })
    expect((wrapper.get('#lane-orchestrator-prompt').element as HTMLTextAreaElement).value).toContain('- Always ping QA')
    expect(wrapper.find('.lane-prompt-actions').exists()).toBe(false)
  })

  it("says a lane with its own prompt runs it, and offers only Restore app default", () => {
    const wrapper = mountLane(ownPromptLane())
    expect(wrapper.get('.lane-prompt-source').text()).toBe("This lane's own prompt")
    expect(buttonLabels(wrapper)).toEqual(['Save as app default', 'Restore app default'])
    expect(wrapper.text()).not.toContain('Reset to default')
  })

  it('Restore app default clears only the lane prompt', async () => {
    const lane = ownPromptLane()
    await mountLane(lane).get('.lane-prompt-restore-app-default').trigger('click')
    expect(editLane).toHaveBeenCalledWith(lane, { currentAgentOrchestratorPrompt: '' })
    expect(saveDefaultOrchestratorPrompt).not.toHaveBeenCalled()
  })

  it('Save as app default writes the typed text app-wide and clears the lane prompt', async () => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const typedPrompt = 'New default {{tickets}} {{ticket_numbers}}'
    await wrapper.get('#lane-orchestrator-prompt').setValue(typedPrompt)
    await wrapper.get('.lane-prompt-save-default').trigger('click')
    await Promise.resolve()
    expect(saveDefaultOrchestratorPrompt).toHaveBeenCalledWith(typedPrompt)
    expect(editLane).toHaveBeenCalledWith(lane, { currentAgentOrchestratorPrompt: '' })
  })

  it('Save as app default keeps the lane prompt when the save fails', async () => {
    saveDefaultOrchestratorPrompt.mockResolvedValueOnce(false)
    const lane = ownPromptLane()
    await mountLane(lane).get('.lane-prompt-save-default').trigger('click')
    await Promise.resolve()
    expect(editLane).not.toHaveBeenCalled()
  })
})
