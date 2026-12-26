// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'

import { useRowConfirm } from '@/components/rowConfirm'
import SwimlaneStoreSection from '@/components/SwimlaneStoreSection.vue'
import { createSeedState, getBoard } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

describe('useRowConfirm', () => {
  it('swaps one row at a time into a confirm state, and reverts on cancel', () => {
    const { start, cancel, pendingActionOf } = useRowConfirm()
    expect(pendingActionOf('a')).toBeNull()

    start('a', 'delete')
    expect(pendingActionOf('a')).toBe('delete')

    start('b', 'add')
    expect(pendingActionOf('a')).toBeNull()
    expect(pendingActionOf('b')).toBe('add')

    cancel()
    expect(pendingActionOf('b')).toBeNull()
  })
})

describe('SwimlaneStoreSection', () => {
  const seed = createSeedState()
  const projectPath = seed.snapshot.projects[0].path
  const seededBoard = getBoard(seed, projectPath)
  const onBoardLane = seededBoard.lanes[0]

  const seedStore = (laneIds: string[], options: { agentRunning?: boolean; linkedLaneId?: string } = {}) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useProjectsStore()
    const ticket = { id: 't1', number: 1, laneId: onBoardLane.id, title: 'T', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
    const laneStoreLinks = options.linkedLaneId
      ? { [options.linkedLaneId]: { storeEntryId: 'entry-fresh-lane', publishedAt: '2026-01-02T00:00:00.000Z', updatePending: false } }
      : undefined
    store.state = { ...seed, boards: { [projectPath]: { ...seededBoard, tickets: [ticket], laneStoreLinks } } }
    if (options.agentRunning) store.agentRunning = { t1: true }
    store.laneStoreEntries = laneIds.map((laneId) => ({
      id: `entry-${laneId}`,
      laneId,
      originProjectPath: '/code/origin-board',
      name: `Lane ${laneId}`,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      linkedBoardCount: 2
    }))
    store.loadLaneStore = async () => undefined
    return { pinia, store }
  }

  const render = async (laneIds: string[], options: { agentRunning?: boolean; linkedLaneId?: string } = {}) => {
    const { pinia } = seedStore(laneIds, options)
    const app = createSSRApp({ render: () => h(SwimlaneStoreSection, { projectPath }) })
    app.use(pinia)
    return renderToString(app)
  }

  it('shows the empty state and the heading InfoTip', async () => {
    const html = await render([])
    expect(html).toContain('No published swimlanes yet.')
    expect(html).toMatch(/<h3 id="swimlane-store-title">Swimlane Store .*aria-describedby=.*History keeps every published version\.<\/span>/s)
  })

  it('gives each entry History, - and +, disabling + for a lane id already on the board', async () => {
    const html = await render([onBoardLane.id, 'fresh-lane'])
    expect(html).toContain(`aria-label="History of Lane ${onBoardLane.id}"`)
    expect(html).toContain(`aria-label="Delete Lane ${onBoardLane.id} from the store"`)
    expect(html).toMatch(new RegExp(`aria-label="Add Lane ${onBoardLane.id} to this workflow" title="Already in this workflow" disabled`))
    expect(html).toMatch(/aria-label="Add Lane fresh-lane to this workflow" title="Add to this workflow"(?! disabled)/)
  })

  it('disables + for an entry already linked on this board', async () => {
    const html = await render(['fresh-lane'], { linkedLaneId: onBoardLane.id })
    expect(html).toContain(`title="Already on this board as ${onBoardLane.name}" disabled`)
  })

  it('keeps + enabled while an agent runs on the board', async () => {
    const html = await render(['fresh-lane'], { agentRunning: true })
    expect(html).toMatch(/aria-label="Add Lane fresh-lane to this workflow" title="Add to this workflow"(?! disabled)/)
  })

  it('shows where each entry came from, its linked boards and when it was last published', async () => {
    const html = await render(['fresh-lane'])
    expect(html).toContain('origin-board · linked to 2 boards · published')
    expect(html).toContain('From: /code/origin-board')
    expect(html).toContain('title="Delete from the store and its history. Linked lanes keep their settings and prompts."')
  })

  describe('history', () => {
    const versions = [
      { id: 'v2', entryId: 'entry-fresh-lane', publishedAt: '2026-01-02T00:00:00.000Z', publishedByProjectPath: '/b', publishedByName: 'Board B', isCurrent: true },
      { id: 'v1', entryId: 'entry-fresh-lane', publishedAt: '2026-01-01T00:00:00.000Z', publishedByProjectPath: '/a', publishedByName: 'Board A', isCurrent: false }
    ]

    const openHistory = async (agentRunning = false) => {
      const { pinia, store } = seedStore(['fresh-lane'], { agentRunning })
      store.laneStoreHistory = async () => versions
      const wrapper = mount(SwimlaneStoreSection, { props: { projectPath }, global: { plugins: [pinia] }, attachTo: document.body })
      await wrapper.get('[aria-label="History of Lane fresh-lane"]').trigger('click')
      await flushPromises()
      return wrapper
    }

    it('lists versions newest first, marks the current one, and offers Restore only on older ones', async () => {
      const wrapper = await openHistory()
      const items = wrapper.findAll('.swimlane-store-history > li')
      expect(items.map((item) => item.text())).toEqual([
        expect.stringMatching(/Board B\s*Current/),
        expect.stringContaining('Board A')
      ])
      expect(items[0].find('button[aria-label^="Restore"]').exists()).toBe(false)
      expect(items[1].get('button[aria-label^="Restore"]').attributes('disabled')).toBeUndefined()
      wrapper.unmount()
    })

    it('disables Restore while agents are running', async () => {
      const wrapper = await openHistory(true)
      const restore = wrapper.get('.swimlane-store-history button[aria-label^="Restore"]')
      expect(restore.attributes('disabled')).toBeDefined()
      expect(restore.attributes('title')).toContain('Restore is unavailable while agents are running')
      wrapper.unmount()
    })

    it('adds a version as a new lane while agents are running', async () => {
      const wrapper = await openHistory(true)
      const addLaneFromStore = vi.spyOn(useProjectsStore(), 'addLaneFromStore').mockResolvedValue(true)
      await wrapper.get('.swimlane-store-history button[aria-label^="Add version"]').trigger('click')
      await wrapper.get('[aria-label="Confirm add as new lane"]').trigger('click')
      expect(addLaneFromStore).toHaveBeenCalledWith(projectPath, 'entry-fresh-lane', 'v2')
      wrapper.unmount()
    })
  })
})
