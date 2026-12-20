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
  lanes: [{ id: 'idea', name: 'Idea' }]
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

describe('WorkflowsSettings create and clone while agents run', () => {
  const mountWithAgents = (runningItems: string[]) => {
    const mounted = mountSettings()
    const store = useProjectsStore()
    vi.spyOn(store, 'boardRunningItems').mockReturnValue(runningItems)
    const addHotfix = async () => {
      const board = store.board(projectPath)
      const workflows = [...(board.workflows ?? []), workflowSummary('hotfix', 'Hotfix')]
      store.state = { ...store.state, boards: { [projectPath]: { ...board, workflows } } }
      return true
    }
    const cloneWorkflow = vi.spyOn(store, 'cloneWorkflow').mockImplementation(addHotfix as never)
    const createEmptyWorkflow = vi.spyOn(store, 'createEmptyWorkflow').mockImplementation(addHotfix as never)
    return { ...mounted, cloneWorkflow, createEmptyWorkflow }
  }
  const mountWithAgentsRunning = () => mountWithAgents(['#7 Add the thing'])

  const addHotfixVia = async (settings: ReturnType<typeof mountSettings>['settings'], label: string) => {
    await tileNamed(settings, label).trigger('click')
    await settings.get('form.workflow-create input').setValue('Hotfix')
    await settings.get('form.workflow-create').trigger('submit')
    await vi.waitFor(() => expect(settings.find('.new-workflow').exists()).toBe(true))
  }

  const tileNamed = (settings: ReturnType<typeof mountSettings>['settings'], label: string) =>
    settings.findAll('.create-tile').find((tile) => tile.text() === label)!

  it.each([
    ['Create', 'Make a new workflow with no lanes, without switching to it'],
    ['Clone', 'Copy the current lanes into a new workflow, without switching to it']
  ])('keeps %s enabled with its plain title', async (label, title) => {
    const { settings } = mountWithAgentsRunning()
    await settings.vm.$nextTick()
    const tile = tileNamed(settings, label)
    expect(tile.attributes('disabled')).toBeUndefined()
    expect(tile.attributes('title')).toBe(title)
  })

  it.each([
    ['Clone', 'cloneWorkflow'],
    ['Create', 'createEmptyWorkflow']
  ] as const)('%s adds the workflow and focuses its new row, no switch-later hint', async (label, action) => {
    const mounted = mountWithAgentsRunning()
    const { settings } = mounted
    await addHotfixVia(settings, label)

    expect(mounted[action]).toHaveBeenCalledWith(projectPath, 'Hotfix')
    const newRow = settings.get('.new-workflow')
    expect(newRow.text()).toContain('Hotfix')
    expect(newRow.find('.new-workflow-pill').text()).toBe('New')
    expect(document.activeElement).toBe(newRow.element)
    expect(settings.text()).not.toContain('Switch to it once agents finish')
  })

  it('keeps Switch enabled and switches while agents run', async () => {
    const { settings } = mountWithAgentsRunning()
    const store = useProjectsStore()
    const switchWorkflow = vi.spyOn(store, 'switchWorkflow').mockResolvedValue(true)
    const releaseRow = settings.findAll('.theme-option').find((row) => row.text().includes('Release Flow'))!

    expect(releaseRow.attributes('disabled')).toBeUndefined()
    expect(releaseRow.attributes('title')).toBe('Switch to this workflow')
    await releaseRow.trigger('click')
    expect(switchWorkflow).toHaveBeenCalledWith(projectPath, releaseFlow.id)
  })
})

describe('WorkflowsSettings republish choice', () => {
  const mountWithReleasePublished = async () => {
    const mounted = mountSettings()
    const store = useProjectsStore()
    const board = store.board(projectPath)
    const linkedRelease = { ...releaseFlow, storeEntryId: 'entry-1', publishedAt: '2026-12-01T00:00:00.000Z' }
    store.state = { ...store.state, boards: { [projectPath]: { ...board, workflows: [devFlow, linkedRelease], activeWorkflowId: linkedRelease.id } } }
    const publishWorkflow = vi.spyOn(store, 'publishWorkflow').mockResolvedValue(true)
    await mounted.settings.vm.$nextTick()
    return { ...mounted, publishWorkflow }
  }

  const dialogOf = () => document.querySelector<HTMLElement>('.republish-choice')

  const optionNamed = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.republish-option')].find((option) =>
      option.textContent?.includes(label)
    )!

  it.each([
    ['Overwrite existing workflow?', 'overwrite'],
    ['Publish as a new workflow', 'new']
  ] as const)('Republish → "%s" publishes with mode %s', async (label, mode) => {
    const { settings, publishWorkflow } = await mountWithReleasePublished()
    await settings.get('button[aria-label="Republish Release Flow"]').trigger('click')
    expect(publishWorkflow).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(optionNamed('Overwrite existing workflow?'))

    optionNamed(label).click()
    await vi.waitFor(() => expect(publishWorkflow).toHaveBeenCalledWith(projectPath, releaseFlow.id, mode))
    expect(dialogOf()).toBeNull()
  })

  it('Esc closes the dialog without publishing or reaching the settings panel', async () => {
    const { settings, publishWorkflow } = await mountWithReleasePublished()
    const settingsPanelEscapes = vi.fn()
    document.addEventListener('keydown', settingsPanelEscapes)
    await settings.get('button[aria-label="Republish Release Flow"]').trigger('click')

    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settings.vm.$nextTick()
    document.removeEventListener('keydown', settingsPanelEscapes)

    expect(settingsPanelEscapes).not.toHaveBeenCalled()
    expect(dialogOf()).toBeNull()
    expect(publishWorkflow).not.toHaveBeenCalled()
  })
})

describe('WorkflowsSettings publish tile', () => {
  it('publishes the active, unlinked workflow straight away, with no Save step or republish choice', async () => {
    const { settings } = mountSettings()
    const publishWorkflow = vi.spyOn(useProjectsStore(), 'publishWorkflow').mockResolvedValue(true as never)

    await settings.get('button[aria-label="Publish dev flow"]').trigger('click')

    expect(document.querySelector('.republish-choice')).toBeNull()
    expect(publishWorkflow).toHaveBeenCalledWith(projectPath, devFlow.id, 'overwrite')
    expect(settings.find('button[aria-label="Publish Release Flow"]').exists()).toBe(false)
  })
})
