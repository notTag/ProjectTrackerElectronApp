// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { DEFAULT_AGENT } from '@/shared/projectTypes'
import LeadOrchestratorSettings from './LeadOrchestratorSettings.vue'

const PROJECT_PATH = '/code/app'
const setLeadOrchestratorPrompt = vi.fn(async () => undefined)

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    board: ref({ leadOrchestratorPrompt: '- Saved.' }),
    projectPath: computed(() => PROJECT_PATH),
    agents: computed(() => [DEFAULT_AGENT]),
    autoRunDefaults: computed(() => ({})),
    store: { setLeadOrchestratorPrompt, headlessOrchestratorRun: () => undefined }
  })
}))

describe('LeadOrchestratorSettings (#254)', () => {
  it('saves a Text-view edit when Settings closes with the textarea still focused', async () => {
    const wrapper = mount(LeadOrchestratorSettings)
    await wrapper.find('textarea').setValue('- Edited.')

    wrapper.unmount()

    expect(setLeadOrchestratorPrompt).toHaveBeenCalledWith(PROJECT_PATH, '- Edited.')
  })
})
