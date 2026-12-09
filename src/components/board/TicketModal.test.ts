// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { Ticket } from '@/shared/projectTypes'
import TicketModal from './TicketModal.vue'

const updateTicket = vi.fn(async () => undefined)
const preferences = ref({ hiddenModalFields: [] as string[] })
const buildLane = { id: 'build', name: 'Build', position: 0, agentPrompt: '' }
const board = { lanes: [buildLane], tickets: [] }
const storeStub = new Proxy({ updateTicket } as Record<string, unknown>, {
  get: (target, key: string) => target[key] ?? (async () => undefined)
})

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { projectPath: '/project' } }) }))
vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: storeStub,
    openInStore: { selectedId: 'terminal', selectedTarget: { id: 'terminal', label: 'Terminal' } },
    projectPath: computed(() => '/project'),
    project: computed(() => undefined),
    board: computed(() => board),
    users: computed(() => []),
    agents: computed(() => []),
    preferences,
    savePreferences: vi.fn(),
    laneName: () => 'Build',
    laneNextLaneId: () => undefined,
    nextLaneOptionsFor: () => [],
    laneOfTicket: () => buildLane,
    promptContext: () => ({ lanes: board.lanes })
  })
}))

const ticketWith = (fullAuto: boolean): Ticket =>
  ({ id: 't1', number: 1, title: 'Ticket', description: '', laneId: 'build', createdAt: '2026-12-04T00:00:00.000Z', fullAuto }) as Ticket

const mountTicket = (ticket: Ticket) =>
  shallowMount(TicketModal, { props: { ticket, boardView: 'lanes' }, global: { stubs: { FullAutoToggle: false } } })

describe('TicketModal Full auto', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    updateTicket.mockClear()
    preferences.value = { hiddenModalFields: [] }
  })

  it.each([false, true])('reflects fullAuto=%s in aria-pressed', (fullAuto) => {
    const toggle = mountTicket(ticketWith(fullAuto)).get('.ticket-modal-header .full-auto-toggle')
    expect(toggle.attributes('aria-pressed')).toBe(String(fullAuto))
  })

  it('flips fullAuto through editTicket on click', async () => {
    await mountTicket(ticketWith(true)).get('.full-auto-toggle').trigger('click')
    expect(updateTicket).toHaveBeenCalledWith('/project', 't1', { fullAuto: false })
  })

  it('explains itself on hover and to screen readers', () => {
    const toggle = mountTicket(ticketWith(false)).get('.full-auto-toggle')
    const explanation = toggle.get(`#${toggle.attributes('aria-describedby')}`)
    expect(toggle.attributes('title')).toContain("Same as a lane's Full auto")
    expect(explanation.text()).toBe(toggle.attributes('title'))
  })

  it('is absent when the field is hidden', () => {
    preferences.value = { hiddenModalFields: ['fullAuto'] }
    expect(mountTicket(ticketWith(true)).find('.full-auto-toggle').exists()).toBe(false)
  })

  it('no longer has the body checkbox', () => {
    expect(mountTicket(ticketWith(true)).find('#ticket-full-auto-label').exists()).toBe(false)
  })
})

describe('TicketModal text fields while a refresh lands', () => {
  const savedTicket = { ...ticketWith(false), description: 'Saved description', title: 'Saved title' }
  const refreshedCopyOf = (ticket: Ticket, changes: Partial<Ticket> = {}) => ({ ...ticket, ...changes })

  beforeEach(() => {
    setActivePinia(createPinia())
    updateTicket.mockClear()
    preferences.value = { hiddenModalFields: [] }
  })

  it('keeps the typed description when the ticket refreshes mid-typing, then saves it', async () => {
    const modal = mountTicket(savedTicket)
    const description = modal.get('textarea')
    await description.trigger('focus')
    await description.setValue('Typed but not saved')

    await modal.setProps({ ticket: refreshedCopyOf(savedTicket) })

    expect((description.element as HTMLTextAreaElement).value).toBe('Typed but not saved')
    await description.trigger('change')
    expect(updateTicket).toHaveBeenCalledWith('/project', 't1', { description: 'Typed but not saved' })
  })

  it('keeps the typed draft over an outside write to the same field', async () => {
    const modal = mountTicket(savedTicket)
    const title = modal.get('.ticket-title-input')
    await title.trigger('focus')
    await title.setValue('My new title')

    await modal.setProps({ ticket: refreshedCopyOf(savedTicket, { title: 'Agent title' }) })

    expect((title.element as HTMLInputElement).value).toBe('My new title')
  })

  it('shows outside writes live in fields the user is not editing', async () => {
    const modal = mountTicket(savedTicket)
    await modal.get('.ticket-title-input').trigger('focus')

    await modal.setProps({ ticket: refreshedCopyOf(savedTicket, { description: 'Agent description' }) })

    expect((modal.get('textarea').element as HTMLTextAreaElement).value).toBe('Agent description')
  })

  it('shows the stored value again once the field is left without a change', async () => {
    const modal = mountTicket(savedTicket)
    const description = modal.get('textarea')
    await description.trigger('focus')
    await description.setValue('Abandoned draft')
    await modal.setProps({ ticket: refreshedCopyOf(savedTicket, { description: 'Agent description' }) })

    await description.trigger('blur')
    await flushPromises()

    expect((description.element as HTMLTextAreaElement).value).toBe('Agent description')
  })
})
