// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { orchestratorPromptContext, UNASSIGNED_LANE_ID, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'
import { lanePromptView } from '@/modalWidth'
import PromptRulesEditor from '@/components/PromptRulesEditor.vue'
import LaneSettingsModal from './LaneSettingsModal.vue'
import { NO_NEIGHBOURS } from './neighbourIds'
import NextLaneRulesTable from './NextLaneRulesTable.vue'

const editLane = vi.fn()
const updateWorkflowLane = vi.fn()
const shownProjectPath = ref('/project')
const saveDefaultOrchestratorPrompt = vi.fn(async () => true)
const publishLane = vi.fn(async () => true)
const getLaneUpdate = vi.fn(async () => true)
const APP_DEFAULT = 'App default {{tickets}} {{ticket_numbers}}'
const emptyBoard = { lanes: [], tickets: [] }
const shownBoard = ref<ProjectBoard>(emptyBoard)
const preferences = ref({ hiddenLaneModalFields: [] as string[], hiddenLaneModalFieldsByLane: {} as Record<string, string[]> })

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { projectPath: '/project' } }) }))
vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: new Proxy({ getLaneUpdate, publishLane, saveDefaultOrchestratorPrompt, updateWorkflowLane }, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => undefined) }),
    projectPath: shownProjectPath,
    board: shownBoard,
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

const mountLane = (lane: SwimLane, attachTo?: HTMLElement) =>
  shallowMount(LaneSettingsModal, { attachTo, props: { lane, neighbours: NO_NEIGHBOURS }, global: { stubs: { FullAutoToggle: false } } })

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
    expect(toggle.attributes('title')).toContain('new tickets created in this lane start with Full auto on')
    expect(explanation.text()).toBe(
      'Full auto: new tickets created in this lane start with Full auto on. Tickets already on the board keep their own setting. Next Lane rules (and their Otherwise lane) set where a ticket moves when its checklist is done.'
    )
  })

  it('is absent when the lane hides the field', () => {
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: { build: ['fullAuto'] } }
    expect(mountLane(laneWith(true)).find('.full-auto-toggle').exists()).toBe(false)
  })

  it('no longer has the body checkbox', () => {
    expect(mountLane(laneWith(true)).find('#lane-full-auto-label').exists()).toBe(false)
  })
})

describe('LaneSettingsModal header actions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    shownBoard.value = emptyBoard
  })

  const headerButtonLabels = (lane: SwimLane) =>
    mountLane(lane).findAll('.ticket-modal-header .lane-modal-actions button').map((button) => button.text())

  it('renders Delete lane first and Done last inside the header, with no footer', () => {
    expect(headerButtonLabels(laneWith(false))).toEqual(['Delete lane', 'Publish', 'Done'])
    expect(mountLane(laneWith(false)).find('.modal-actions').exists()).toBe(false)
  })

  it('shows the hint and only Done on the No status lane', () => {
    const unassignedLane = { ...laneWith(false), id: UNASSIGNED_LANE_ID }
    expect(headerButtonLabels(unassignedLane)).toEqual(['Done'])
    expect(mountLane(unassignedLane).get('.ticket-modal-header .lane-modal-status').text()).toContain('This column always exists')
  })

  it('focuses the ✓ so Escape cancels Get update without reaching the modal', async () => {
    const pendingLink = { storeEntryId: 'entry', publishedAt: '', updatePending: true }
    shownBoard.value = { ...emptyBoard, laneStoreLinks: { build: pendingLink } }
    const modal = mountLane(laneWith(false), document.body)
    await modal.get('[aria-label="Get update for Build"]').trigger('click')
    const confirm = modal.get('[aria-label="Confirm get update for Build"]')
    expect(document.activeElement).toBe(confirm.element)
    await confirm.trigger('keydown', { key: 'Escape' })
    expect(modal.find('[aria-label="Get update for Build"]').exists()).toBe(true)
    modal.unmount()
  })

  it('confirms Get update only on a deliberate click', async () => {
    const pendingLink = { storeEntryId: 'entry', publishedAt: '', updatePending: true }
    shownBoard.value = { ...emptyBoard, laneStoreLinks: { build: pendingLink } }
    const modal = mountLane(laneWith(false))
    await modal.get('[aria-label="Get update for Build"]').trigger('click')
    const confirm = modal.get('[aria-label="Confirm get update for Build"]')
    const heldEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true })
    confirm.element.dispatchEvent(heldEnter)
    expect(heldEnter.defaultPrevented).toBe(true)
    await confirm.trigger('click', { detail: 2 })
    expect(getLaneUpdate).not.toHaveBeenCalled()
    await confirm.trigger('click', { detail: 1 })
    expect(getLaneUpdate).toHaveBeenCalledOnce()
  })

  it('shows the status line only once there is a store message', async () => {
    const modal = mountLane(laneWith(false))
    expect(modal.find('.lane-modal-status').exists()).toBe(false)
    await modal.get('[aria-label="Publish Build"]').trigger('click')
    await flushPromises()
    expect(modal.find('.ticket-modal-header .lane-modal-status').exists()).toBe(true)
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
    updateWorkflowLane.mockClear()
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
    expect(updateWorkflowLane).toHaveBeenCalledWith('/project', 'default', lane.id, { currentAgentOrchestratorPrompt: '' })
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
    expect(updateWorkflowLane).toHaveBeenCalledWith('/project', 'default', lane.id, { currentAgentOrchestratorPrompt: '' })
  })

  it('Save as app default keeps the lane prompt when the save fails', async () => {
    saveDefaultOrchestratorPrompt.mockResolvedValueOnce(false)
    const lane = ownPromptLane()
    await mountLane(lane).get('.lane-prompt-save-default').trigger('click')
    await Promise.resolve()
    expect(updateWorkflowLane).not.toHaveBeenCalled()
  })
})

describe('LaneSettingsModal text held across a workflow switch (#308)', () => {
  const workflows = ['default', 'copy'].map((id) => ({ id, name: id, lanes: [] }))
  const showWorkflow = (activeWorkflowId: string) => {
    shownBoard.value = { ...emptyBoard, workflows, activeWorkflowId }
  }
  const PROMPT_VIEWS = { agent: 'text', orchestrator: 'text' } as const

  beforeEach(() => {
    setActivePinia(createPinia())
    updateWorkflowLane.mockClear()
    preferences.value = { hiddenLaneModalFields: [], hiddenLaneModalFieldsByLane: {} }
    Object.assign(lanePromptView, PROMPT_VIEWS)
    showWorkflow('default')
  })
  afterEach(() => {
    Object.assign(lanePromptView, PROMPT_VIEWS)
    shownBoard.value = emptyBoard
  })

  const textFields = [
    ['#lane-agent-prompt', { agentPrompt: 'typed' }],
    ['#lane-orchestrator-prompt', { currentAgentOrchestratorPrompt: 'typed', orchestratorPrompt: '' }],
    ['#lane-agent-file', { agentFilePath: 'typed' }],
    ['#lane-orchestrator-file', { orchestratorFilePath: 'typed' }]
  ] as const
  const typeWithoutBlur = async (wrapper: ReturnType<typeof mountLane>, selector: string) => {
    const field = wrapper.get(selector)
    const element = field.element as HTMLTextAreaElement
    element.value = 'typed'
    await field.trigger('input')
    return element
  }

  it.each(textFields)('saves %s to its own workflow and shows the other one\'s text', async (selector, patch) => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const element = wrapper.get(selector).element as HTMLTextAreaElement
    const savedText = element.value
    await typeWithoutBlur(wrapper, selector)
    expect(updateWorkflowLane).not.toHaveBeenCalled()

    showWorkflow('copy')
    await wrapper.vm.$nextTick()

    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, patch]])
    expect(element.value).toBe(savedText)
  })

  it.each(textFields)('saves %s to its own workflow when the switch closes the modal', async (selector, patch) => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    await typeWithoutBlur(wrapper, selector)
    showWorkflow('copy')
    wrapper.unmount()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, patch]])
  })

  it('saves a Rules draft to its own workflow', async () => {
    lanePromptView.agent = 'rules'
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    wrapper.getComponent(PromptRulesEditor).vm.$emit('draft', '- typed')
    showWorkflow('copy')
    await wrapper.vm.$nextTick()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { agentPrompt: '- typed' }]])
  })

  it('ignores what a replaced Rules editor emits while it is removed', async () => {
    lanePromptView.agent = 'rules'
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const replacedEditor = wrapper.getComponent(PromptRulesEditor)
    const { onSave, onDraft } = replacedEditor.vm.$.vnode.props as Record<string, (text: string) => void>
    replacedEditor.vm.$emit('draft', '- typed')
    showWorkflow('copy')
    await wrapper.vm.$nextTick()
    onDraft('- typed')
    onSave('- typed')
    wrapper.unmount()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { agentPrompt: '- typed' }]])
  })

  it('keeps Save as app default on the workflow it was clicked in', async () => {
    let finishSave = (_saved: boolean) => undefined as void
    saveDefaultOrchestratorPrompt.mockImplementationOnce(() => new Promise<boolean>((resolve) => (finishSave = resolve)))
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    await typeWithoutBlur(wrapper, '#lane-orchestrator-prompt')
    await wrapper.get('.lane-prompt-save-default').trigger('click')
    showWorkflow('copy')
    finishSave(true)
    await wrapper.vm.$nextTick()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { currentAgentOrchestratorPrompt: '' }]])
  })

  it('keeps typed text on screen when the saved text changes underneath it', async () => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const element = await typeWithoutBlur(wrapper, '#lane-agent-file')
    await wrapper.setProps({ lane: { ...lane, agentFilePath: '/generated/AgentPrompt.md' } })
    expect(element.value).toBe('typed')
    wrapper.unmount()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { agentFilePath: 'typed' }]])
  })

  it('names the active workflow even when its row is missing from the list', async () => {
    showWorkflow('removed elsewhere')
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    await typeWithoutBlur(wrapper, '#lane-agent-prompt')
    wrapper.unmount()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'removed elsewhere', lane.id, { agentPrompt: 'typed' }]])
  })

  it('saves to the project it was typed in when the route changes first', async () => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    await typeWithoutBlur(wrapper, '#lane-agent-file')
    shownProjectPath.value = '/other-project'
    await wrapper.vm.$nextTick()
    shownProjectPath.value = '/project'
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { agentFilePath: 'typed' }]])
  })

  it('drops typing that was undone and shows what was saved meanwhile', async () => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const element = await typeWithoutBlur(wrapper, '#lane-agent-file')
    await wrapper.setProps({ lane: { ...lane, agentFilePath: '/generated/AgentPrompt.md' } })
    element.value = ''
    await wrapper.get('#lane-agent-file').trigger('input')
    expect(element.value).toBe('/generated/AgentPrompt.md')
    wrapper.unmount()
    expect(updateWorkflowLane).not.toHaveBeenCalled()
  })

  it('keeps a revert typed while the earlier save is still in flight', async () => {
    let finishSave = () => undefined as void
    updateWorkflowLane.mockImplementationOnce(() => new Promise<void>((resolve) => (finishSave = resolve)))
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    const element = await typeWithoutBlur(wrapper, '#lane-agent-file')
    const field = wrapper.get('#lane-agent-file')
    await field.trigger('change')
    element.value = ''
    await field.trigger('input')
    finishSave()
    await wrapper.setProps({ lane: { ...lane, agentFilePath: 'typed' } })
    await field.trigger('input')
    await field.trigger('change')
    expect(updateWorkflowLane.mock.calls.map((call) => call[3])).toEqual([{ agentFilePath: 'typed' }, { agentFilePath: '' }])
  })

  it('drops a Rules draft that was undone', async () => {
    lanePromptView.agent = 'rules'
    const lane = { ...laneWith(false), agentPrompt: 'Free text prompt.' }
    const wrapper = mountLane(lane)
    const editor = wrapper.getComponent(PromptRulesEditor)
    editor.vm.$emit('draft', '- Free text prompt.\n- x')
    editor.vm.$emit('draft', '- Free text prompt.')
    wrapper.unmount()
    expect(updateWorkflowLane).not.toHaveBeenCalled()
  })

  it('saves once on blur', async () => {
    const lane = laneWith(false)
    const wrapper = mountLane(lane)
    await typeWithoutBlur(wrapper, '#lane-agent-file')
    await wrapper.get('#lane-agent-file').trigger('change')
    wrapper.unmount()
    expect(updateWorkflowLane.mock.calls).toEqual([['/project', 'default', lane.id, { agentFilePath: 'typed' }]])
  })
})
