import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import WorkflowHistoryList from '@/components/WorkflowHistoryList.vue'
import WorkflowStoreSection from '@/components/WorkflowStoreSection.vue'
import WorkflowsSettings from '@/components/WorkflowsSettings.vue'
import { UNASSIGNED_LANE_NAME } from '@/shared/board'
import {
  createSeedState,
  getBoard,
  type WorkflowStoreEntry,
  type WorkflowStoreVersion,
  type WorkflowSummary
} from '@/shared/projectTypes'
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
  ...overrides
})

const renderWith = async (
  component: Component,
  {
    workflows,
    entries = [],
    agentRunning = false,
    extraProps = {}
  }: { workflows?: WorkflowSummary[]; entries?: WorkflowStoreEntry[]; agentRunning?: boolean; extraProps?: Record<string, unknown> }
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
  const app = createSSRApp({ render: () => h(component, { projectPath, ...extraProps }) })
  app.use(pinia)
  return renderToString(app)
}

describe('WorkflowStoreSection', () => {
  it('shows the empty state', async () => {
    const html = await renderWith(WorkflowStoreSection, {})
    expect(html).toContain('No published workflows yet. Use Publish above.')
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

describe('WorkflowsSettings publish buttons', () => {
  it('puts an accessible info tip after the title', async () => {
    const html = await renderWith(WorkflowsSettings, {})
    expect(html).toMatch(/Workflows <span class="info-tip"[^>]*><button[^>]*aria-describedby="[^"]+"/)
    expect(html).toContain('Publish shares a workflow with every project.')
  })

  const PUBLISH_TITLE = 'Publishing makes this workflow available to all projects.'
  const published = workflowSummary({ id: 'release', name: 'Release', storeEntryId: 'entry-1', publishedAt: '2026-01-02T00:00:00.000Z' })

  it('shows one Publish tile, between Create and Clone, for the active workflow', async () => {
    const html = await renderWith(WorkflowsSettings, { workflows: [workflowSummary({}), published] })
    expect(html).toMatch(new RegExp(`>\\s*Create\\s*</button>.*aria-label="Publish Development Workflow" title="${PUBLISH_TITLE}"(?! disabled)[^>]*>\\s*Publish\\s*</button>.*>\\s*Clone\\s*</button>`, 's'))
    expect(html).not.toContain('aria-label="Republish Release"')
    expect(html).not.toMatch(/>\s*Save\s*<\/button>/)
  })

  it('labels the tile Republish once the active workflow is published', async () => {
    const html = await renderWith(WorkflowsSettings, { workflows: [published] })
    expect(html).toMatch(new RegExp(`aria-label="Republish Release" title="${PUBLISH_TITLE}"(?! disabled)`))
  })

  it('disables the tile with the blocked reason as its title, and offers Get update when the store is newer', async () => {
    const empty = workflowSummary({ id: 'blank', name: 'Blank', lanes: [] })
    const behind = { ...published, updatePending: true }
    expect(await renderWith(WorkflowsSettings, { workflows: [empty] })).toMatch(/aria-label="Publish Blank" title="Add lanes before publishing" disabled/)
    const behindHtml = await renderWith(WorkflowsSettings, { workflows: [behind] })
    expect(behindHtml).toMatch(/aria-label="Republish Release" title="The store has a newer version \([^)]+\)\. Get the update first\." disabled/)
    expect(behindHtml).toMatch(/aria-label="Get update for Release" title="Replace this board&#39;s lanes and prompts[^"]*"(?! disabled)/)
  })

  it('keeps Publish enabled while agents run', async () => {
    const html = await renderWith(WorkflowsSettings, { workflows: [workflowSummary({})], agentRunning: true })
    expect(html).toMatch(new RegExp(`aria-label="Publish Development Workflow" title="${PUBLISH_TITLE}"(?! disabled)`))
  })

  it('disables History until a workflow is published (#205)', async () => {
    const fresh = workflowSummary({})
    const published = workflowSummary({ id: 'release', name: 'Release', storeEntryId: 'entry-1', publishedAt: '2026-01-02T00:00:00.000Z' })
    const html = await renderWith(WorkflowsSettings, { workflows: [fresh, published] })
    expect(html).toMatch(/aria-label="History of Development Workflow" aria-expanded="false" title="Publish this workflow to start its history" disabled/)
    expect(html).toMatch(/aria-label="History of Release" aria-expanded="false" title="Show every published version of this workflow"(?! disabled)/)
  })

  it('mentions the publish history in the store delete tooltip (#205)', async () => {
    const html = await renderWith(WorkflowStoreSection, { entries: [storeEntry('Release Flow')] })
    expect(html).toContain('title="Delete from the store and its publish history. Boards using it keep their copy."')
  })
})

describe('WorkflowHistoryList (#205)', () => {
  const linked = workflowSummary({ id: 'release', name: 'Release', storeEntryId: 'entry-1', publishedAt: '2026-01-02T00:00:00.000Z' })
  const versions: WorkflowStoreVersion[] = [
    { id: 'v2', versionNumber: 2, publishedAt: '2026-01-02T00:00:00.000Z', publishedByProjectPath: projectPath, isCurrent: true },
    { id: 'v1', versionNumber: 1, publishedAt: '2026-01-01T00:00:00.000Z', publishedByProjectPath: '/code/gone-board', isCurrent: false }
  ]
  const renderHistory = (workflow: WorkflowSummary, agentRunning = false) =>
    renderWith(WorkflowHistoryList, { workflows: [workflow], agentRunning, extraProps: { workflow, versions } })

  it('lists versions newest first with the board name and a Current marker, and no Restore on the current one', async () => {
    const html = await renderHistory(linked)
    const boardName = seed.snapshot.projects[0].name
    expect(html.indexOf('v2')).toBeLessThan(html.indexOf('v1'))
    expect(html).toContain(`· ${boardName}`)
    expect(html).toContain('· gone-board')
    expect(html).toContain('>Current</span>')
    expect(html).not.toContain('aria-label="Restore v2"')
    expect(html).toMatch(/aria-label="Restore v1" title="Make this the current store version\.[^"]*"(?! disabled)/)
    expect(html).toMatch(/aria-label="Copy v2 to this board" title="Add this version to this board as a new workflow"(?! disabled)/)
  })

  it('disables Restore while behind, and Restore and Copy while agents run', async () => {
    expect(await renderHistory({ ...linked, updatePending: true })).toMatch(/aria-label="Restore v1" title="Get the update first" disabled/)
    const running = await renderHistory(linked, true)
    expect(running).toMatch(/aria-label="Restore v1" title="Restore is unavailable while agents are running[^"]*" disabled/)
    expect(running).toMatch(/aria-label="Copy v1 to this board" title="Adding a workflow is unavailable while agents are running[^"]*" disabled/)
  })
})

describe('WorkflowsSettings delete buttons', () => {
  it('offers Delete on every workflow except the default', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release' })
    const html = await renderWith(WorkflowsSettings, { workflows: [workflowSummary({}), release] })
    expect(html).not.toContain('aria-label="Delete Development Workflow"')
    expect(html).toMatch(/aria-label="Delete Release" title="You are deleting Release\.[^"]*"(?! disabled)/)
  })

  it('says only that no tickets sit in an empty workflow', async () => {
    const empty = workflowSummary({ id: 'empty', name: 'Empty', lanes: [] })
    const html = await renderWith(WorkflowsSettings, { workflows: [workflowSummary({}), empty] })
    expect(html).toContain('aria-label="Delete Empty" title="You are deleting Empty. No tickets sit in its swimlanes."')
  })

  it('warns that deleting the active workflow reopens finished tickets in No status and falls back to the default', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release', lanes: [{ id: 'todo', name: 'Todo' }] })
    const html = await renderWith(WorkflowsSettings, { workflows: [release, workflowSummary({})] })
    expect(html).toMatch(
      new RegExp(
        'aria-label="Delete Release" title="You are deleting Release\\. 1 ticket sits in its swimlanes\\. ' +
          'Those in swimlanes no other workflow has will appear in the (&quot;|")' + UNASSIGNED_LANE_NAME + '(&quot;|") swimlane after deletion, ' +
          'and finished ones will count as open again\\. Tickets in shared swimlanes stay where they are\\. ' +
          'The board switches to Development Workflow first\\."'
      )
    )
  })

  it('disables Delete while an agent runs on the board', async () => {
    const release = workflowSummary({ id: 'release', name: 'Release' })
    const html = await renderWith(WorkflowsSettings, { workflows: [workflowSummary({}), release], agentRunning: true })
    expect(html).toMatch(/aria-label="Delete Release" title="Deleting a workflow is unavailable while agents are running on this board[^"]*" disabled/)
  })
})
