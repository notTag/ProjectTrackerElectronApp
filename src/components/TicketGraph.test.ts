// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { orchestratorPromptContext, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'
import TicketGraph from './TicketGraph.vue'

const emptyBoard = { lanes: [], tickets: [] }
const appDefaultPrompt = '- Watch {{tickets}}'

vi.mock('@/components/board/boardContext', () => ({
  useBoardContext: () => ({
    board: computed(() => emptyBoard),
    autoRunTerminal: () => ({ id: 'terminal', label: 'Terminal' }),
    orchestratorContextFor: (terminal: { id: string; label: string }) =>
      orchestratorPromptContext(emptyBoard as ProjectBoard, '/project', terminal, appDefaultPrompt, '/project.sqlite')
  })
}))

const laneWith = (orchestratorFields: Partial<SwimLane>): SwimLane =>
  ({ id: 'build', name: 'Build', position: 0, agentPrompt: '', agentFilePath: '', orchestratorPrompt: '', ...orchestratorFields }) as SwimLane

const mountWithLaneSelected = async (lane: SwimLane) => {
  const wrapper = mount(TicketGraph, {
    props: { projectName: 'Project', lanes: [lane], boardLanes: [lane], tickets: [], ticketOpen: false }
  })
  await wrapper.get('.graph-list-item').trigger('click')
  return wrapper
}

type GraphWrapper = Awaited<ReturnType<typeof mountWithLaneSelected>>

const orchestratorSection = (wrapper: GraphWrapper) => wrapper.get('section[aria-label="Orchestrator prompt"]')
const saveOrchestratorRules = (wrapper: GraphWrapper, prompt: string) =>
  wrapper.findAllComponents({ name: 'PromptRulesEditor' })[1].vm.$emit('save', prompt)

describe('TicketGraph orchestrator prompt', () => {
  it('shows the prompt Lane Settings shows: the lane prompt, else the app default', async () => {
    const ownPrompt = await mountWithLaneSelected(laneWith({ currentAgentOrchestratorPrompt: '- Mine {{tickets}}' }))
    expect(orchestratorSection(ownPrompt).findAll('textarea').map((rule) => rule.element.value)).toEqual(['Mine {{tickets}}'])
    const appDefault = await mountWithLaneSelected(laneWith({}))
    expect(orchestratorSection(appDefault).findAll('textarea').map((rule) => rule.element.value)).toEqual(['Watch {{tickets}}'])
  })

  it('shows rules saved by older graph versions so they can be edited', async () => {
    const wrapper = await mountWithLaneSelected(laneWith({ orchestratorPrompt: '- Never merge on Fridays' }))
    const ruleTexts = orchestratorSection(wrapper).findAll('textarea').map((rule) => rule.element.value)
    expect(ruleTexts).toContain('Never merge on Fridays')
  })

  it('saves an added rule as the lane prompt', async () => {
    const lane = laneWith({})
    const wrapper = await mountWithLaneSelected(lane)
    saveOrchestratorRules(wrapper, '- Watch {{tickets}}\n- Never merge on Fridays')
    expect(wrapper.emitted('editLane')).toEqual([
      [lane, { currentAgentOrchestratorPrompt: '- Watch {{tickets}}\n- Never merge on Fridays', orchestratorPrompt: '' }]
    ])
  })

  it('drops the lane prompt when the rules match the app default', async () => {
    const lane = laneWith({ currentAgentOrchestratorPrompt: '- Old' })
    const wrapper = await mountWithLaneSelected(lane)
    saveOrchestratorRules(wrapper, appDefaultPrompt)
    expect(wrapper.emitted('editLane')).toEqual([[lane, { currentAgentOrchestratorPrompt: '', orchestratorPrompt: '' }]])
  })

  it('warns when the prompt has no ticket token, like Lane Settings', async () => {
    const wrapper = await mountWithLaneSelected(laneWith({ currentAgentOrchestratorPrompt: '- Just vibes' }))
    expect(orchestratorSection(wrapper).text()).toContain("Missing {{tickets}}, {{ticket_numbers}}: the orchestrator won't know which tickets to watch.")
  })
})
