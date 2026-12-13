// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { Ticket } from '@/shared/projectTypes'
import TicketModal from './TicketModal.vue'
import { NO_NEIGHBOURS } from './neighbourIds'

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
  shallowMount(TicketModal, { props: { ticket, boardView: 'lanes', neighbours: NO_NEIGHBOURS }, global: { stubs: { FullAutoToggle: false } } })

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

  it.each([
    [false, 'is OFF', 'Full auto: Off'],
    [true, 'is ON', 'Full auto: On'],
  ])('states fullAuto=%s in label and hover, explains itself to screen readers', (fullAuto, hoverState, label) => {
    const toggle = mountTicket(ticketWith(fullAuto)).get('.full-auto-toggle')
    const explanation = toggle.get(`#${toggle.attributes('aria-describedby')}`)
    expect(toggle.text()).toContain(label)
    expect(toggle.attributes('title')).toContain(hoverState)
    expect(toggle.attributes('title')).toContain("Same as a lane's Full auto")
    expect(explanation.text()).toMatch(/^Same as a lane's Full auto/)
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

  it('keeps a left field showing its draft until its save lands, even after focusing the next field', async () => {
    let finishSave = () => {}
    updateTicket.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finishSave = () => resolve(undefined))))
    const modal = mountTicket(savedTicket)
    const title = modal.get('.ticket-title-input')
    await title.trigger('focus')
    await title.setValue('New title')
    await title.trigger('blur')

    await modal.get('textarea').trigger('focus')
    await modal.setProps({ ticket: refreshedCopyOf(savedTicket) })

    expect((title.element as HTMLInputElement).value).toBe('New title')
    finishSave()
  })

  it('keeps the draft when the window, not the field, loses focus', async () => {
    const modal = shallowMount(TicketModal, {
      props: { ticket: savedTicket, boardView: 'lanes', neighbours: NO_NEIGHBOURS },
      attachTo: document.body
    })
    const description = modal.get('textarea')
    ;(description.element as HTMLTextAreaElement).focus()
    await description.trigger('focus')
    await description.setValue('Typed before switching windows')

    await description.trigger('blur')
    await flushPromises()
    await modal.setProps({ ticket: refreshedCopyOf(savedTicket) })

    expect((description.element as HTMLTextAreaElement).value).toBe('Typed before switching windows')
    modal.unmount()
  })

  it('keeps invalid version text after moving to another field', async () => {
    const modal = mountTicket(savedTicket)
    const version = modal.get('input[placeholder="1.4.0"]')
    await version.trigger('focus')
    await version.setValue('not a version')
    await version.trigger('change')
    await version.trigger('blur')
    await flushPromises()

    await modal.get('textarea').trigger('focus')
    await modal.setProps({ ticket: refreshedCopyOf(savedTicket) })

    expect((version.element as HTMLInputElement).value).toBe('not a version')
  })
})

describe('TicketModal run controls', () => {
  const interruptedRun = {
    laneId: 'build',
    at: '2026-12-04T00:00:00.000Z',
    status: 'interrupted',
    output: '',
    sessionId: '0b6f1d2e-3c4a-4b5c-8d6e-7f8091a2b3c4'
  }
  const resumableTicket = { ...ticketWith(false), agentRun: interruptedRun } as Ticket
  const footerLabels = (ticket: Ticket) =>
    mountTicket(ticket)
      .findAll('.modal-actions > button')
      .map((button) => button.text())
      .filter(Boolean)

  beforeEach(() => {
    setActivePinia(createPinia())
    preferences.value = { hiddenModalFields: [] }
  })

  it('no longer shows the run command', () => {
    expect(mountTicket(ticketWith(false)).find('.agent-command').exists()).toBe(false)
  })

  it('puts Run and Run in after Done when the ticket cannot resume', () => {
    expect(footerLabels(ticketWith(false))).toEqual(['Cancel', 'Done', '▶ Run', '⌁ Run in Terminal'])
  })

  it('puts Resume between Run and Run in when the ticket can resume', () => {
    expect(footerLabels(resumableTicket)).toEqual(['Cancel', 'Done', '▶ Run', '⏯ Resume', '⌁ Run in Terminal'])
  })
})
