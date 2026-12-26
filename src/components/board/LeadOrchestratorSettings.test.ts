// @vitest-environment happy-dom
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { leadPromptView } from '@/modalWidth'
import { DEFAULT_AGENT } from '@/shared/projectTypes'
import LeadOrchestratorSettings from './LeadOrchestratorSettings.vue'

const PROJECT_PATH = '/code/app'
const board = ref({ leadOrchestratorPrompt: '- Saved.' })
const setLeadOrchestratorPrompt = vi.fn(async (_projectPath: string, prompt: string) => {
  board.value = { leadOrchestratorPrompt: prompt }
})

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    board,
    projectPath: computed(() => PROJECT_PATH),
    agents: computed(() => [DEFAULT_AGENT]),
    autoRunDefaults: computed(() => ({})),
    store: { setLeadOrchestratorPrompt, headlessOrchestratorRun: () => undefined }
  })
}))

let wrapper: VueWrapper

const EXISTING_RULE = 'textarea[aria-label="Lead orchestrator prompt rule 1"]'
const NEW_RULE = 'textarea[aria-label="New Lead orchestrator prompt rule"]'

const inputInto = async (selector: string, keystrokes: string[]) => {
  for (const text of keystrokes) {
    const input = wrapper.find<HTMLTextAreaElement>(selector)
    input.element.value = text
    await input.trigger('input')
  }
}

beforeEach(() => {
  board.value = { leadOrchestratorPrompt: '- Saved.' }
  setLeadOrchestratorPrompt.mockClear()
})

afterEach(() => {
  wrapper.unmount()
  leadPromptView.value = 'text'
})

describe('LeadOrchestratorSettings (#254)', () => {
  it('saves a Text-view edit when Settings closes with the textarea still focused', async () => {
    wrapper = mount(LeadOrchestratorSettings)
    await inputInto('textarea', ['- Edited.'])

    wrapper.unmount()

    expect(setLeadOrchestratorPrompt).toHaveBeenCalledWith(PROJECT_PATH, '- Edited.')
  })
})

describe('LeadOrchestratorSettings Rules view (#305)', () => {
  beforeEach(() => {
    leadPromptView.value = 'rules'
    wrapper = mount(LeadOrchestratorSettings, { attachTo: document.body })
  })

  it('keeps the same focused input while a rule is typed', async () => {
    const ruleInput = wrapper.find<HTMLTextAreaElement>(EXISTING_RULE).element
    ruleInput.focus()

    await inputInto(EXISTING_RULE, ['Saved.a', 'Saved.ab', 'Saved.abc'])

    expect(wrapper.find(EXISTING_RULE).element).toBe(ruleInput)
    expect(document.activeElement).toBe(ruleInput)
    expect(ruleInput.value).toBe('Saved.abc')
    expect(setLeadOrchestratorPrompt).not.toHaveBeenCalled()
  })

  it('adds exactly one rule for one typed rule', async () => {
    await wrapper.find('.graph-rule-add').trigger('click')
    const newRuleInput = wrapper.find(NEW_RULE).element
    await inputInto(NEW_RULE, ['a', 'ab', 'abc'])
    expect(document.activeElement).toBe(newRuleInput)

    await wrapper.find(NEW_RULE).trigger('blur')

    expect(board.value.leadOrchestratorPrompt).toBe('- Saved.\n- abc')
  })

  it('saves an unsaved rule edit on unmount', async () => {
    await inputInto(EXISTING_RULE, ['E', 'Edited.'])

    wrapper.unmount()

    expect(board.value.leadOrchestratorPrompt).toBe('- Edited.')
  })

  it('saves an unsaved new rule once on unmount', async () => {
    await wrapper.find('.graph-rule-add').trigger('click')
    await inputInto(NEW_RULE, ['a', 'ab', 'abc'])

    wrapper.unmount()

    expect(board.value.leadOrchestratorPrompt).toBe('- Saved.\n- abc')
  })

  it('saves an unsaved rule edit and shows it when switching to Text', async () => {
    await inputInto(EXISTING_RULE, ['Edited.'])

    const textButton = wrapper.findAll('button').find(button => button.text() === 'Text')
    await textButton!.trigger('click')

    expect(board.value.leadOrchestratorPrompt).toBe('- Edited.')
    expect(wrapper.find<HTMLTextAreaElement>('textarea.agent-prompt').element.value).toBe('- Edited.')
  })

  it('does not write an older draft after Reset to default', async () => {
    await inputInto(EXISTING_RULE, ['Edited.'])
    const resetButton = wrapper.findAll('button').find(button => button.text() === 'Reset to default')
    await resetButton!.trigger('click')

    wrapper.unmount()

    expect(setLeadOrchestratorPrompt.mock.calls).toEqual([[PROJECT_PATH, '']])
  })

  it('keeps a rule being typed while the previous save is still landing', async () => {
    setLeadOrchestratorPrompt.mockImplementationOnce(async () => undefined)
    await inputInto(EXISTING_RULE, ['Edited.'])
    await wrapper.find(EXISTING_RULE).trigger('change')
    await wrapper.find('.graph-rule-add').trigger('click')
    await inputInto(NEW_RULE, ['a', 'ab', 'abc'])
    board.value = { leadOrchestratorPrompt: '- Edited.' }
    await nextTick()

    wrapper.unmount()

    expect(board.value.leadOrchestratorPrompt).toBe('- Edited.\n- abc')
  })

  it('does not overwrite a prompt changed elsewhere with an older draft', async () => {
    await inputInto(EXISTING_RULE, ['Edited.'])
    board.value = { leadOrchestratorPrompt: '- Changed elsewhere.' }
    await nextTick()

    wrapper.unmount()

    expect(setLeadOrchestratorPrompt).not.toHaveBeenCalled()
  })
})
