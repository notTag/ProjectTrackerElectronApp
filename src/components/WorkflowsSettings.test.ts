// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkflowsSettings from '@/components/WorkflowsSettings.vue'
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

const mountSettings = (defaultWorkflowId?: string) => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProjectsStore()
  const board = getBoard(seed, projectPath)
  const workflows = [devFlow, releaseFlow]
  const workflowBoard = { ...board, workflows, activeWorkflowId: devFlow.id, defaultWorkflowId }
  store.state = { ...seed, boards: { [projectPath]: workflowBoard } }
  const renameWorkflow = vi.spyOn(store, 'renameWorkflow').mockResolvedValue(undefined as never)
  const setDefaultWorkflow = vi.spyOn(store, 'setDefaultWorkflow').mockResolvedValue(true)
  const settings = mount(WorkflowsSettings, {
    props: { projectPath },
    attachTo: document.body,
    global: { plugins: [pinia], stubs: { WorkflowStoreSection: true, SwimlaneStoreSection: true } }
  })
  return { settings, renameWorkflow, setDefaultWorkflow }
}

const startRenaming = async (settings: ReturnType<typeof mountSettings>['settings'], workflowName: string) => {
  await settings.get(`button[aria-label="Rename ${workflowName}"]`).trigger('click')
  return settings.get(`input[aria-label="New name for ${workflowName}"]`)
}

const confirmButtonOf = (settings: ReturnType<typeof mountSettings>['settings'], workflowName: string) =>
  settings.get(`button[aria-label="Confirm rename ${workflowName}"]`)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('WorkflowsSettings rename', () => {
  it('opens a focused input prefilled with the current name', async () => {
    const { settings } = mountSettings()
    const renameInput = await startRenaming(settings, 'dev flow')
    const inputElement = renameInput.element as HTMLInputElement
    expect(inputElement.value).toBe('dev flow')
    expect(document.activeElement).toBe(inputElement)
  })

  it('commits a case-only rename on Enter', async () => {
    const { settings, renameWorkflow } = mountSettings()
    const renameInput = await startRenaming(settings, 'dev flow')
    await renameInput.setValue('Dev Flow')
    await settings.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).toHaveBeenCalledWith(projectPath, 'default', 'Dev Flow')
  })

  it('makes no call when the name is unchanged', async () => {
    const { settings, renameWorkflow } = mountSettings()
    await startRenaming(settings, 'dev flow')
    await settings.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).not.toHaveBeenCalled()
    expect(settings.find('form.workflow-rename').exists()).toBe(false)
  })

  it('cancels on Escape without letting it reach the settings panel', async () => {
    const { settings, renameWorkflow } = mountSettings()
    const documentEscapes = vi.fn()
    document.addEventListener('keydown', documentEscapes)
    const renameInput = await startRenaming(settings, 'dev flow')
    await renameInput.setValue('Something else')
    await renameInput.trigger('keydown', { key: 'Escape' })
    document.removeEventListener('keydown', documentEscapes)
    expect(documentEscapes).not.toHaveBeenCalled()
    expect(settings.find('form.workflow-rename').exists()).toBe(false)
    expect(settings.text()).toContain('dev flow')
    expect(renameWorkflow).not.toHaveBeenCalled()
  })

  it('cancels when focus leaves the row', async () => {
    const { settings } = mountSettings()
    await startRenaming(settings, 'dev flow')
    await settings.get('form.workflow-rename').trigger('focusout', { relatedTarget: document.body })
    expect(settings.find('form.workflow-rename').exists()).toBe(false)
  })

  it('keeps editing when focus moves to its own confirm button', async () => {
    const { settings } = mountSettings()
    await startRenaming(settings, 'dev flow')
    const confirmElement = confirmButtonOf(settings, 'dev flow').element
    await settings.get('form.workflow-rename').trigger('focusout', { relatedTarget: confirmElement })
    expect(settings.find('form.workflow-rename').exists()).toBe(true)
  })

  it('disables confirm with the problem as its title when the name is taken', async () => {
    const { settings, renameWorkflow } = mountSettings()
    const renameInput = await startRenaming(settings, 'dev flow')
    await renameInput.setValue('release flow')
    const confirmButton = confirmButtonOf(settings, 'dev flow')
    expect(confirmButton.attributes('disabled')).toBeDefined()
    expect(confirmButton.attributes('title')).toBe('A workflow with that name already exists.')
    await settings.get('form.workflow-rename').trigger('submit')
    expect(renameWorkflow).not.toHaveBeenCalled()
  })

  it('disables confirm for a blank name', async () => {
    const { settings } = mountSettings()
    const renameInput = await startRenaming(settings, 'dev flow')
    await renameInput.setValue('   ')
    expect(confirmButtonOf(settings, 'dev flow').attributes('title')).toBe('Name the workflow.')
  })
})

describe('WorkflowsSettings default workflow', () => {
  it('stars the default row solid and every other row hollow', () => {
    const { settings } = mountSettings(releaseFlow.id)

    const defaultToggle = settings.get('[aria-label="Clear default (Release Flow)"]')
    const otherToggle = settings.get('[aria-label="Set dev flow as default"]')
    expect(defaultToggle.attributes('aria-pressed')).toBe('true')
    expect(otherToggle.attributes('aria-pressed')).toBe('false')
    expect(settings.findAll('.default-workflow-star.filled')).toHaveLength(1)
    expect(defaultToggle.find('.default-workflow-star.filled').exists()).toBe(true)
    expect(otherToggle.find('.default-workflow-star.filled').exists()).toBe(false)
  })

  it('shows no Default badge or Set as default button', () => {
    const { settings } = mountSettings(releaseFlow.id)

    expect(settings.find('.full-auto-badge').exists()).toBe(false)
    expect(settings.text()).not.toContain('Set as default')
  })

  it('stars every row hollow when no default is set', () => {
    const { settings } = mountSettings()

    expect(settings.findAll('.default-workflow-star')).toHaveLength(2)
    expect(settings.findAll('.default-workflow-star.filled')).toHaveLength(0)
  })

  it('sets the default when a hollow star is clicked', async () => {
    const { settings, setDefaultWorkflow } = mountSettings()

    await settings.get('[aria-label="Set Release Flow as default"]').trigger('click')

    expect(setDefaultWorkflow).toHaveBeenCalledWith(projectPath, releaseFlow.id)
  })

  it('clears the default when its solid star is clicked', async () => {
    const { settings, setDefaultWorkflow } = mountSettings(releaseFlow.id)

    await settings.get('[aria-label="Clear default (Release Flow)"]').trigger('click')

    expect(setDefaultWorkflow).toHaveBeenCalledWith(projectPath, null)
  })
})
