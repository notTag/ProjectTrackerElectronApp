// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { BoardAutoRunDefaults } from '@/shared/autoRun'
import type { LeadOrchestratorSettings } from '@/shared/projectTypes'
import LeadOrchestratorLaunchSettings from './LeadOrchestratorLaunchSettings.vue'

const PROJECT_PATH = '/code/app'
const saved = ref<LeadOrchestratorSettings>({})
const boardDefaults = ref<BoardAutoRunDefaults>({})
const updateLeadOrchestratorSettings = vi.fn(
  async (_projectPath: string, patchFor: (settings: LeadOrchestratorSettings) => LeadOrchestratorSettings | undefined) => {
    saved.value = { ...saved.value, ...patchFor(saved.value) }
  }
)

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    agents: computed(() => [
      { id: 'claude-code', name: 'Claude Code', command: 'claude', modelArgs: ['--model'], models: ['opus'] },
      { id: 'codex', name: 'Codex', command: 'codex', modelArgs: ['-m'], models: ['gpt-5'] }
    ]),
    autoRunDefaults: boardDefaults,
    board: computed(() => ({ leadOrchestratorSettings: saved.value })),
    projectPath: computed(() => PROJECT_PATH),
    store: { updateLeadOrchestratorSettings }
  })
}))

const mountPanel = () => mount(LeadOrchestratorLaunchSettings)
const agentSelect = (wrapper: ReturnType<typeof mountPanel>) => wrapper.findAll('select')[0]
const modelSelect = (wrapper: ReturnType<typeof mountPanel>) => wrapper.findAll('select')[1]

describe('LeadOrchestratorLaunchSettings', () => {
  beforeEach(() => {
    saved.value = {}
    boardDefaults.value = {}
    updateLeadOrchestratorSettings.mockClear()
  })

  it('shows the lane defaults for a board that saved nothing', () => {
    const wrapper = mountPanel()

    expect(wrapper.find<HTMLInputElement>('#lead-orchestrator-file').element.value).toBe('')
    expect(wrapper.find<HTMLInputElement>('#lead-orchestrator-poll-minutes').element.value).toBe('2')
    expect((agentSelect(wrapper).element as HTMLSelectElement).selectedOptions[0].textContent).toBe('Same as ticket agent')
    expect((modelSelect(wrapper).element as HTMLSelectElement).selectedOptions[0].textContent).toBe('Same as ticket model')
  })

  it('saves the file path and announces a wrong file type', async () => {
    const wrapper = mountPanel()
    const fileInput = wrapper.find('#lead-orchestrator-file')
    await fileInput.setValue('docs/lead.pdf')
    await fileInput.trigger('change')

    expect(saved.value.orchestratorFilePath).toBe('docs/lead.pdf')
    expect(fileInput.attributes('aria-invalid')).toBe('true')
    const errorId = fileInput.attributes('aria-describedby')
    expect(wrapper.find(`#${errorId}`).text()).toBe('Must end in .md or .txt, or it is skipped at launch.')
  })

  it('steps below 1 to never polling and back up to 1', async () => {
    saved.value = { orchestratorPollMinutes: 1 }
    const wrapper = mountPanel()
    await wrapper.find('[aria-label="Decrease Lead orchestrator poll"]').trigger('click')

    expect(wrapper.find('[aria-label="Lead orchestrator never polls"]').text()).toBe('∞')
    expect(wrapper.find('.poll-stepper').attributes('title')).toContain('never polls')

    await wrapper.find('[aria-label="Increase Lead orchestrator poll"]').trigger('click')
    expect(saved.value).toMatchObject({ orchestratorPollActive: true, orchestratorPollMinutes: 1 })
  })

  it.each(['0', '1.5', ''])('restores the saved minutes when %j is typed', async (typed) => {
    saved.value = { orchestratorPollMinutes: 4 }
    const minutesInput = mountPanel().find<HTMLInputElement>('#lead-orchestrator-poll-minutes')
    minutesInput.element.value = typed
    await minutesInput.trigger('change')

    expect(minutesInput.element.value).toBe('4')
    expect(updateLeadOrchestratorSettings).not.toHaveBeenCalled()
  })

  it('clears the model when the agent changes', async () => {
    saved.value = { orchestratorAgentId: 'claude-code', orchestratorModel: 'opus' }
    await agentSelect(mountPanel()).setValue('codex')

    expect(saved.value).toMatchObject({ orchestratorAgentId: 'codex', orchestratorModel: '' })
  })

  it("offers the board's orchestrator agent's models and pins that agent with the picked model", async () => {
    boardDefaults.value = { agentId: 'claude-code', orchestratorAgentId: 'codex' }
    await modelSelect(mountPanel()).setValue('gpt-5')

    expect(saved.value).toEqual({ orchestratorAgentId: 'codex', orchestratorModel: 'gpt-5' })
  })
})
