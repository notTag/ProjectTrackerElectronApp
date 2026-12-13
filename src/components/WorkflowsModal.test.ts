// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'

import WorkflowsModal from '@/components/WorkflowsModal.vue'
import { createSeedState, getBoard, type WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const seed = createSeedState()
const projectPath = seed.snapshot.projects[0].path

const workflow = (id: string, name: string): WorkflowSummary => ({ id, name, lanes: [], unsaved: false })

const mountModal = (defaultWorkflowId?: string) => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProjectsStore()
  const workflows = [workflow('default', 'Development Workflow'), workflow('release', 'Release')]
  const board = { ...getBoard(seed, projectPath), workflows, activeWorkflowId: 'default', defaultWorkflowId }
  store.state = { ...seed, boards: { [projectPath]: board } }
  store.setDefaultWorkflow = vi.fn(async () => true)
  const wrapper = mount(WorkflowsModal, { props: { projectPath }, global: { plugins: [pinia] } })
  return { store, wrapper }
}

describe('WorkflowsModal default workflow', () => {
  it('badges the default row and offers Set as default on the others', () => {
    const { wrapper } = mountModal('release')

    expect(wrapper.find('[aria-label="Set Development Workflow as default"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Set Release as default"]').exists()).toBe(false)
    const badges = wrapper.findAll('.full-auto-badge')
    expect(badges.map((badge) => badge.text())).toEqual(['Default'])
  })

  it('sets the clicked workflow as the default', async () => {
    const { store, wrapper } = mountModal()

    await wrapper.find('[aria-label="Set Release as default"]').trigger('click')

    expect(store.setDefaultWorkflow).toHaveBeenCalledWith(projectPath, 'release')
  })
})
