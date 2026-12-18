// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkflowPicker from '@/components/WorkflowPicker.vue'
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

const mountPickerWithAgentsRunning = () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProjectsStore()
  const board = getBoard(seed, projectPath)
  const workflows = [workflowSummary('default', 'Dev Flow'), workflowSummary('review', 'Review Pipeline')]
  store.state = { ...seed, boards: { [projectPath]: { ...board, workflows, activeWorkflowId: 'default' } } }
  const runningItems = vi.spyOn(store, 'boardRunningItems').mockReturnValue(['#7 Add the thing'])
  const switchWorkflow = vi.spyOn(store, 'switchWorkflow').mockResolvedValue(true)
  const picker = mount(WorkflowPicker, { props: { projectPath }, attachTo: document.body, global: { plugins: [pinia] } })
  return { picker, store, runningItems, switchWorkflow }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('WorkflowPicker while agents run', () => {
  it('keeps the trigger enabled with its plain title', () => {
    const { picker } = mountPickerWithAgentsRunning()
    const trigger = picker.get('button.filter-trigger')
    expect(trigger.attributes('disabled')).toBeUndefined()
    expect(trigger.attributes('title')).toBe('Workflow: Dev Flow\nSwitch swim lane workflow')
  })

  it('switches to the picked workflow', async () => {
    const { picker, switchWorkflow } = mountPickerWithAgentsRunning()
    await picker.get('button.filter-trigger').trigger('click')
    const reviewOption = picker.findAll('[role="menuitemradio"]').find((option) => option.text().includes('Review Pipeline'))!
    await reviewOption.trigger('click')
    expect(switchWorkflow).toHaveBeenCalledWith(projectPath, 'review')
  })

  it('stays open when a run starts', async () => {
    const { picker, store, runningItems } = mountPickerWithAgentsRunning()
    runningItems.mockRestore()
    await picker.get('button.filter-trigger').trigger('click')
    store.autoRunning = { ...store.autoRunning, [`${projectPath}\nidea`]: true }
    await picker.vm.$nextTick()
    expect(store.boardAgentsRunning(projectPath)).toBe(true)
    expect(picker.find('.workflow-menu').exists()).toBe(true)
  })
})
