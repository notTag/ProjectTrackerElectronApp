// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { orchestratorPromptContext, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'
import TicketGraph from './TicketGraph.vue'

const emptyBoard = { lanes: [], tickets: [] }

vi.mock('@/components/board/boardContext', () => ({
  useBoardContext: () => ({
    board: computed(() => emptyBoard),
    autoRunTerminal: () => ({ id: 'terminal', label: 'Terminal' }),
    orchestratorContextFor: (terminal: { id: string; label: string }) =>
      orchestratorPromptContext(emptyBoard as ProjectBoard, '/project', terminal, '/project.sqlite')
  })
}))

const laneWith = (orchestratorFields: Partial<SwimLane>): SwimLane =>
  ({ id: 'build', name: 'Build', position: 0, agentPrompt: '', agentFilePath: '', orchestratorPrompt: '- legacy rule', ...orchestratorFields }) as SwimLane

const mountWithLaneSelected = async (lane: SwimLane) => {
  const wrapper = mount(TicketGraph, {
    props: { projectName: 'Project', lanes: [lane], boardLanes: [lane], tickets: [], ticketOpen: false }
  })
  await wrapper.get('.graph-list-item').trigger('click')
  return wrapper
}

const orchestratorSection = (wrapper: Awaited<ReturnType<typeof mountWithLaneSelected>>) =>
  wrapper.get('section[aria-label="Orchestrator prompt"]')

describe('TicketGraph orchestrator prompt', () => {
  it('shows the saved orchestrator prompt Lane Settings shows, not the legacy lane instructions', async () => {
    const wrapper = await mountWithLaneSelected(laneWith({ currentAgentOrchestratorPrompt: '- Watch {{tickets}}' }))
    const ruleTexts = orchestratorSection(wrapper).findAll('textarea').map((rule) => rule.element.value)
    expect(ruleTexts).toEqual(['Watch {{tickets}}'])
  })

  it('saves an added rule as the current orchestrator prompt', async () => {
    const lane = laneWith({ defaultAgentOrchestratorPrompt: '- Watch {{tickets}}' })
    const wrapper = await mountWithLaneSelected(lane)
    const editor = wrapper.findAllComponents({ name: 'PromptRulesEditor' })[1]
    editor.vm.$emit('save', '- Watch {{tickets}}\n- Never merge on Fridays')
    expect(wrapper.emitted('editLane')).toEqual([[lane, { currentAgentOrchestratorPrompt: '- Watch {{tickets}}\n- Never merge on Fridays' }]])
  })

  it('saves a blank current prompt when the rules match the default', async () => {
    const lane = laneWith({ defaultAgentOrchestratorPrompt: '- Watch {{tickets}}', currentAgentOrchestratorPrompt: '- Old' })
    const wrapper = await mountWithLaneSelected(lane)
    wrapper.findAllComponents({ name: 'PromptRulesEditor' })[1].vm.$emit('save', '- Watch {{tickets}}')
    expect(wrapper.emitted('editLane')).toEqual([[lane, { currentAgentOrchestratorPrompt: '' }]])
  })

  it('warns when the prompt has no ticket token, like Lane Settings', async () => {
    const wrapper = await mountWithLaneSelected(laneWith({ currentAgentOrchestratorPrompt: '- Just vibes' }))
    expect(orchestratorSection(wrapper).text()).toContain("Missing {{tickets}}, {{ticket_numbers}}: the orchestrator won't know which tickets to watch.")
  })
})
