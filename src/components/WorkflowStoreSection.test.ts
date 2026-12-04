import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import WorkflowStoreSection from '@/components/WorkflowStoreSection.vue'
import WorkflowsModal from '@/components/WorkflowsModal.vue'
import { createSeedState, getBoard, type WorkflowStoreEntry, type WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const seed = createSeedState()
const projectPath = seed.snapshot.projects[0].path

const storeEntry = (name: string): WorkflowStoreEntry => ({
  id: `entry-${name}`,
  workflowId: 'workflow-1',
  originProjectPath: '/code/origin-board',
  name,
  laneCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z'
})

const workflowSummary = (overrides: Partial<WorkflowSummary>): WorkflowSummary => ({
  id: 'default',
  name: 'Development Workflow',
  lanes: [{ id: 'idea', name: 'Idea' }],
  unsaved: false,
  ...overrides
})

const renderWith = async (
  component: typeof WorkflowStoreSection | typeof WorkflowsModal,
  { workflows, entries = [], agentRunning = false }: { workflows?: WorkflowSummary[]; entries?: WorkflowStoreEntry[]; agentRunning?: boolean }
) => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProjectsStore()
  const board = getBoard(seed, projectPath)
  const ticket = { id: 't1', number: 1, laneId: board.lanes[0].id, title: 'T', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
  const activeWorkflowId = workflows?.[0]?.id
  store.state = { ...seed, boards: { [projectPath]: { ...board, tickets: [ticket], workflows, activeWorkflowId } } }
  if (agentRunning) store.agentRunning = { t1: true }
  store.workflowStoreEntries = entries
  const app = createSSRApp({ render: () => h(component, { projectPath }) })
  app.use(pinia)
  return renderToString(app)
}

describe('WorkflowStoreSection', () => {
  it('shows the empty state', async () => {
    const html = await renderWith(WorkflowStoreSection, {})
    expect(html).toContain('No published workflows yet. Use Publish next to a workflow.')
  })

  it('lists each entry with its origin and lane count, and enables + for a free name', async () => {
    const html = await renderWith(WorkflowStoreSection, { entries: [storeEntry('Release Flow')] })
    expect(html).toContain('origin-board · 3 lanes · updated')
    expect(html).toContain('aria-label="Delete Release Flow from the store"')
    expect(html).toMatch(/aria-label="Add Release Flow to this board" title="Add to this board"(?! disabled)/)
  })

  it('disables + when the name is taken on this board', async () => {
    const html = await renderWith(WorkflowStoreSection, { entries: [storeEntry('development workflow')] })
    expect(html).toMatch(/aria-label="Add development workflow to this board" title="A workflow with that name already exists\." disabled/)
  })

  it('disables + while an agent runs on the board', async () => {
    const html = await renderWith(WorkflowStoreSection, { entries: [storeEntry('Release Flow')], agentRunning: true })
    expect(html).toMatch(/aria-label="Add Release Flow to this board" title="Adding a workflow is unavailable while agents are running on this board: #1 T.[^"]*" disabled/)
  })

  it('disables + when a workflow here is already linked to the entry', async () => {
    const linked = workflowSummary({ id: 'mine', name: 'My Release', storeEntryId: 'entry-Release Flow', publishedAt: '2026-01-02T00:00:00.000Z' })
    const html = await renderWith(WorkflowStoreSection, { workflows: [linked], entries: [storeEntry('Release Flow')] })
    expect(html).toMatch(/title="Already on this board as My Release" disabled/)
  })
})

describe('WorkflowsModal publish buttons', () => {
  it('puts an accessible info tip after the title', async () => {
    const html = await renderWith(WorkflowsModal, {})
    expect(html).toMatch(/Workflows <span class="info-tip"[^>]*><button[^>]*aria-describedby="[^"]+"/)
    expect(html).toContain('Publish shares a workflow with every project.')
  })

  it('shows Publish on a never-published workflow and Republish with its time once published', async () => {
    const fresh = workflowSummary({})
    const published = workflowSummary({ id: 'release', name: 'Release', storeEntryId: 'entry-1', publishedAt: '2026-01-02T00:00:00.000Z' })
    const html = await renderWith(WorkflowsModal, { workflows: [fresh, published] })
    expect(html).toMatch(/aria-label="Publish Development Workflow" title="Copy this workflow to the Workflow Store"(?! disabled)/)
    expect(html).toMatch(/aria-label="Republish Release" title="Published [^"]+\. Publish again to update the store copy\."(?! disabled)/)
  })

  it('disables Publish while unsaved or empty, and offers Get update when the store is newer', async () => {
    const unsaved = workflowSummary({ unsaved: true })
    const empty = workflowSummary({ id: 'blank', name: 'Blank', lanes: [] })
    const behind = workflowSummary({ id: 'release', name: 'Release', storeEntryId: 'entry-1', publishedAt: '2026-01-02T00:00:00.000Z', updatePending: true })
    const html = await renderWith(WorkflowsModal, { workflows: [unsaved, empty, behind] })
    expect(html).toMatch(/aria-label="Publish Development Workflow" title="Save this workflow&#39;s lane edits first" disabled/)
    expect(html).toMatch(/aria-label="Publish Blank" title="Add lanes before publishing" disabled/)
    expect(html).toMatch(/aria-label="Republish Release" title="The store has a newer version \([^)]+\)\. Get the update first\." disabled/)
    expect(html).toMatch(/aria-label="Get update for Release" title="Replace this board&#39;s lanes and prompts[^"]*"(?! disabled)/)
  })
})

describe('WorkflowsModal delete buttons', () => {
  it('offers Delete on every workflow except the default', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release' })
    const html = await renderWith(WorkflowsModal, { workflows: [workflowSummary({}), release] })
    expect(html).not.toContain('aria-label="Delete Development Workflow"')
    expect(html).toMatch(/aria-label="Delete Release" title="Delete Release\?[^"]*"(?! disabled)/)
  })

  it('warns that deleting the active workflow falls back to the default', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release', lanes: [{ id: 'todo', name: 'Todo' }] })
    const html = await renderWith(WorkflowsModal, { workflows: [release, workflowSummary({})] })
    expect(html).toMatch(/aria-label="Delete Release" title="Delete Release\? 1 ticket sits in its lanes; [^"]*The board switches to Development Workflow first\."/)
  })

  it('disables Delete while an agent runs on the board', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release' })
    const html = await renderWith(WorkflowsModal, { workflows: [workflowSummary({}), release], agentRunning: true })
    expect(html).toMatch(/aria-label="Delete Release" title="Deleting a workflow is unavailable while agents are running on this board[^"]*" disabled/)
  })
})
