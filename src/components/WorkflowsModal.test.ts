// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkflowsModal from '@/components/WorkflowsModal.vue'
import { createSeedState, getBoard, type WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const seed = createSeedState()
const projectPath = seed.snapshot.projects[0].path

const workflowSummary = (id: string, name: string): WorkflowSummary => ({
  id,
  name,
  lanes: [{ id: 'idea', name: 'Idea' }],
  unsaved: false
})

const devFlow = workflowSummary('default', 'dev flow')
const releaseFlow = workflowSummary('release', 'Release Flow')

const mountModal = (defaultWorkflowId?: string) => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProjectsStore()
  const board = getBoard(seed, projectPath)
  const workflows = [devFlow, releaseFlow]
  const workflowBoard = { ...board, workflows, activeWorkflowId: devFlow.id, defaultWorkflowId }
  store.state = { ...seed, boards: { [projectPath]: workflowBoard } }
  const renameWorkflow = vi.spyOn(store, 'renameWorkflow').mockResolvedValue(undefined as never)
  const setDefaultWorkflow = vi.spyOn(store, 'setDefaultWorkflow').mockResolvedValue(true)
  const modal = mount(WorkflowsModal, {
    props: { projectPath },
    attachTo: document.body,
    global: { plugins: [pinia], stubs: { WorkflowStoreSection: true, SwimlaneStoreSection: true } }
  })
  return { modal, renameWorkflow, setDefaultWorkflow }
}

const startRenaming = async (modal: ReturnType<typeof mountModal>['modal'], workflowName: string) => {
  await modal.get(`button[aria-label="Rename ${workflowName}"]`).trigger('click')
  return modal.get(`input[aria-label="New name for ${workflowName}"]`)
}

const confirmButtonOf = (modal: ReturnType<typeof mountModal>['modal'], workflowName: string) =>
  modal.get(`button[aria-label="Confirm rename ${workflowName}"]`)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('WorkflowsModal rename', () => {
  it('opens a focused input prefilled with the current name', async () => {
    const { modal } = mountModal()
    const renameInput = await startRenaming(modal, 'dev flow')
    const inputElement = renameInput.element as HTMLInputElement
    expect(inputElement.value).toBe('dev flow')
    expect(document.activeElement).toBe(inputElement)
  })

  it('commits a case-only rename on Enter', async () => {
    const { modal, renameWorkflow } = mountModal()
    const renameInput = await startRenaming(modal, 'dev flow')
    await renameInput.setValue('Dev Flow')
    await modal.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).toHaveBeenCalledWith(projectPath, 'default', 'Dev Flow')
  })

  it('makes no call when the name is unchanged', async () => {
    const { modal, renameWorkflow } = mountModal()
    await startRenaming(modal, 'dev flow')
    await modal.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).not.toHaveBeenCalled()
    expect(modal.find('form.workflow-rename').exists()).toBe(false)
  })

  it('cancels on Escape without letting it reach the modal', async () => {
    const { modal, renameWorkflow } = mountModal()
    const documentEscapes = vi.fn()
    document.addEventListener('keydown', documentEscapes)
    const renameInput = await startRenaming(modal, 'dev flow')
    await renameInput.setValue('Something else')
    await renameInput.trigger('keydown', { key: 'Escape' })
    document.removeEventListener('keydown', documentEscapes)
    expect(documentEscapes).not.toHaveBeenCalled()
    expect(modal.emitted('close')).toBeUndefined()
    expect(modal.find('form.workflow-rename').exists()).toBe(false)
    expect(modal.text()).toContain('dev flow')
    expect(renameWorkflow).not.toHaveBeenCalled()
  })

  it('cancels when focus leaves the row', async () => {
    const { modal } = mountModal()
    await startRenaming(modal, 'dev flow')
    await modal.get('form.workflow-rename').trigger('focusout', { relatedTarget: document.body })
    expect(modal.find('form.workflow-rename').exists()).toBe(false)
  })

  it('keeps editing when focus moves to its own confirm button', async () => {
    const { modal } = mountModal()
    await startRenaming(modal, 'dev flow')
    const confirmElement = confirmButtonOf(modal, 'dev flow').element
    await modal.get('form.workflow-rename').trigger('focusout', { relatedTarget: confirmElement })
    expect(modal.find('form.workflow-rename').exists()).toBe(true)
  })

  it('disables confirm with the problem as its title when the name is taken', async () => {
    const { modal, renameWorkflow } = mountModal()
    const renameInput = await startRenaming(modal, 'dev flow')
    await renameInput.setValue('release flow')
    const confirmButton = confirmButtonOf(modal, 'dev flow')
    expect(confirmButton.attributes('disabled')).toBeDefined()
    expect(confirmButton.attributes('title')).toBe('A workflow with that name already exists.')
    await modal.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).not.toHaveBeenCalled()
  })

  it('disables confirm for a blank name', async () => {
    const { modal } = mountModal()
    const renameInput = await startRenaming(modal, 'dev flow')
    await renameInput.setValue('   ')
    expect(confirmButtonOf(modal, 'dev flow').attributes('title')).toBe('Name the workflow.')
  })
})

describe('WorkflowsModal default workflow', () => {
  it('badges the default row and offers Set as default on the others', () => {
    const { modal } = mountModal(releaseFlow.id)

    expect(modal.find('[aria-label="Set dev flow as default"]').exists()).toBe(true)
    expect(modal.find('[aria-label="Set Release Flow as default"]').exists()).toBe(false)
    const badges = modal.findAll('.full-auto-badge')
    expect(badges.map((badge) => badge.text())).toEqual(['Default'])
  })

  it('sets the clicked workflow as the default', async () => {
    const { modal, setDefaultWorkflow } = mountModal()

    await modal.get('[aria-label="Set Release Flow as default"]').trigger('click')

    expect(setDefaultWorkflow).toHaveBeenCalledWith(projectPath, releaseFlow.id)
  })
})
