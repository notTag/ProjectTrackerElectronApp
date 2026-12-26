// @vitest-environment happy-dom
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { Ticket } from '@/shared/projectTypes'
import TicketModal from './TicketModal.vue'
import { NO_NEIGHBOURS } from './neighbourIds'
import { project999Api } from '@/services/project999Api'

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
    expect(toggle.text()).not.toMatch(/[●○]/)
    expect(toggle.attributes('title')).toContain(hoverState)
    expect(toggle.attributes('title')).toContain("When an agent moves this ticket on, the next lane's agent starts on it.")
    expect(explanation.text()).toBe(
      "When an agent moves this ticket on, the next lane's agent starts on it. Applies in every lane, whatever the lane's own Full auto says."
    )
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

  it('shows only Cancel and Done in the footer when the ticket cannot resume', () => {
    expect(footerLabels(ticketWith(false))).toEqual(['Cancel', 'Done'])
  })

  it('puts Resume after Done when the ticket can resume', () => {
    expect(footerLabels(resumableTicket)).toEqual(['Cancel', 'Done', '⏯ Resume'])
  })

  it('closes on Done and keeps edits, sending no revert', async () => {
    updateTicket.mockClear()
    const modal = mountTicket(ticketWith(false))
    await modal.get('.ticket-title-input').setValue('Edited')
    await modal.get('.ticket-done').trigger('click')
    expect(modal.emitted('close')).toHaveLength(1)
    expect(updateTicket.mock.calls).toEqual([['/project', 't1', { title: 'Edited' }]])
  })

  it('closes on Done from the graph-view side panel', async () => {
    const panel = shallowMount(TicketModal, { props: { ticket: ticketWith(false), boardView: 'graph', neighbours: NO_NEIGHBOURS } })
    await panel.get('.ticket-done').trigger('click')
    expect(panel.emitted('close')).toHaveLength(1)
  })

  it('keeps Done secondary and enabled while an agent runs', () => {
    storeStub.agentRunning = { t1: true }
    const modal = mountTicket(ticketWith(false))
    delete storeStub.agentRunning
    const done = modal.get('.ticket-done')
    expect(modal.get('.ticket-modal-header-group.is-actions').text()).toContain('Running…')
    expect(done.classes()).toContain('secondary')
    expect(done.attributes('disabled')).toBeUndefined()
  })

  it('asks the board to open Auto Run for this ticket on Run', async () => {
    const modal = mountTicket(ticketWith(false))
    const runButton = modal.findAll('.ticket-modal-header-group.is-actions > button').find((button) => button.text() === '▶ Run')
    await runButton!.trigger('click')
    expect(modal.emitted('autoRun')).toEqual([[ticketWith(false)]])
  })
})

describe('TicketModal header actions', () => {
  const tabRun = { laneId: 'build', at: '2026-12-04T00:00:00.000Z', status: 'running', output: '', mode: 'terminal', terminalId: 'iterm2', tabTitle: 'Ticket 1' }
  const ticketWithTab = { ...ticketWith(false), agentRun: tabRun } as Ticket
  const labelsIn = (modal: ReturnType<typeof mountTicket>, selector: string) =>
    modal.findAll(`${selector} button`).map((button) => button.attributes('aria-label') ?? button.text())

  beforeEach(() => {
    setActivePinia(createPinia())
    preferences.value = { hiddenModalFields: [] }
    vi.spyOn(project999Api, 'canFocusTerminalTab').mockReturnValue(true)
  })

  it('groups Run and Go to tab on the right and Delete ticket top left, once each, with no footer copies', () => {
    const modal = mountTicket(ticketWithTab)
    expect(labelsIn(modal, '.ticket-modal-header-group.is-actions')).toEqual(['▶ Run', '↗ Go to tab'])
    expect(labelsIn(modal, '.ticket-modal-header-group:not(.is-actions)')[0]).toBe('Delete ticket')
    expect(modal.findAll('[aria-label="Delete ticket"]')).toHaveLength(1)
    const footer = labelsIn(modal, '.modal-actions')
    expect(footer).not.toContain('▶ Run')
    expect(footer).not.toContain('↗ Go to tab')
    expect(footer).not.toContain('Delete ticket')
  })

  it('emits delete from the header trash button', async () => {
    const modal = mountTicket(ticketWith(false))
    await modal.get('.ticket-modal-header .ticket-delete').trigger('click')
    expect(modal.emitted('delete')).toEqual([[ticketWith(false)]])
  })

  it('emits autoRun from the header Run button', async () => {
    const modal = mountTicket(ticketWith(false))
    await modal.get('.ticket-modal-actions-header .is-actions button').trigger('click')
    expect(modal.emitted('autoRun')).toEqual([[ticketWith(false)]])
  })

  it('puts Delete ticket, Clone ticket, Ticket fields, the number and Full auto on the left', () => {
    const left = mountTicket(ticketWith(false)).get('.ticket-modal-header-group:not(.is-actions)')
    expect(left.find('[aria-label="Clone ticket"]').exists()).toBe(true)
    expect(left.find('[aria-label="Ticket fields"]').exists()).toBe(true)
    expect(left.find('.full-auto-toggle').exists()).toBe(true)
    expect(left.get('.eyebrow').text()).toBe('#1')
  })

  it('leaves the fullscreen toggle out of the graph view', () => {
    const lanes = mountTicket(ticketWith(false))
    const graph = shallowMount(TicketModal, { props: { ticket: ticketWith(false), boardView: 'graph', neighbours: NO_NEIGHBOURS } })
    expect(lanes.find('.ticket-modal-header-group expand-toggle-stub').exists()).toBe(true)
    expect(graph.find('.ticket-modal-header-group expand-toggle-stub').exists()).toBe(false)
  })

  it('shows a Go to tab failure inside the header, after its controls', async () => {
    vi.spyOn(project999Api, 'focusTerminalTab').mockResolvedValue('missing' as never)
    const modal = mountTicket(ticketWithTab)
    const goToTab = modal.findAll('.is-actions button').find((button) => button.text() === '↗ Go to tab')
    await goToTab!.trigger('click')
    await flushPromises()
    const error = modal.get('.ticket-modal-actions-header > .go-to-tab-error:last-child')
    expect(error.text()).toContain("Couldn't find that tab")
  })
})

describe('TicketModal timestamps', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    preferences.value = { hiddenModalFields: [] }
  })

  const timestampLines = (ticket: Ticket) => mountTicket(ticket).findAll('.ticket-timestamps')

  it('shows Created and Updated once, last in the modal, outside every section', () => {
    const updated = { ...ticketWith(false), updatedAt: '2026-12-05T13:42:00.000Z' } as Ticket
    const modal = mountTicket(updated)
    const lines = modal.findAll('.ticket-timestamps')
    expect(lines).toHaveLength(1)
    expect(lines[0].element.closest('details')).toBeNull()
    expect(lines[0].element.previousElementSibling?.classList.contains('modal-actions')).toBe(true)
    expect(lines[0].text()).toMatch(/^Created .+ · Updated .+/)
    expect(modal.get('.ticket-modal-header').text()).not.toContain('Created')
  })

  it('omits Updated and its separator when the ticket has none', () => {
    const [line] = timestampLines(ticketWith(false))
    expect(line.text()).toMatch(/^Created [^·]+$/)
  })
})

describe('TicketModal sections', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    preferences.value = { hiddenModalFields: [] }
  })

  const summaries = (ticket: Ticket) =>
    mountTicket(ticket)
      .findAll('summary')
      .map((summary) => summary.text())

  it('shows the Action Item List only once the ticket has an item', () => {
    expect(summaries(ticketWith(false)).some((text) => text.startsWith('Action Item List'))).toBe(false)
    const withItem = { ...ticketWith(false), checklist: [{ text: 'ship it', done: false }] } as Ticket
    expect(summaries(withItem)).toContain('Action Item List 0/1')
  })

  it('routes only through Next Lane rules: no Next Lane select and no Move rules', () => {
    const modal = mountTicket(ticketWith(false))
    expect(modal.find('#ticket-next-lane-select').exists()).toBe(false)
    expect(modal.text()).not.toContain('Move rules')
    expect(modal.findComponent({ name: 'NextLaneRulesTable' }).exists()).toBe(true)
  })

  describe('When it\'s done hint', () => {
    const routedWith = (fullAuto: boolean) =>
      ({ ...ticketWith(fullAuto), nextLaneRules: [{ rule: '', laneId: 'qa' }] }) as Ticket
    const hintOf = (ticket: Ticket) => mountTicket(ticket).find('.next-lane-hint')

    it('has no Move to Next Lane checkbox', () => {
      const modal = mountTicket(routedWith(false))
      expect(modal.text()).not.toContain('Move to Next Lane')
      expect(modal.find('.checkbox-label input[type="checkbox"]').exists()).toBe(false)
    })

    it('says the ticket moves when the ticket\'s Full auto is on', () => {
      expect(hintOf(routedWith(true)).text()).toMatch(/^Full auto is on: moves to Build when the checklist completes\.$/)
    })

    it('says the ticket stays when only the lane\'s Full auto is on', () => {
      Object.assign(buildLane, { fullAuto: true })
      try {
        expect(hintOf(routedWith(false)).text()).toMatch(/^Full auto is off/)
      } finally {
        Object.assign(buildLane, { fullAuto: undefined })
      }
    })

    it('says the ticket stays and shows ready when Full auto is off', () => {
      expect(hintOf(routedWith(false)).text()).toMatch(/^Full auto is off: .* stays here and shows ready → Build\.$/)
    })

    it('is absent without a Next Lane', () => {
      expect(hintOf(ticketWith(true)).exists()).toBe(false)
    })
  })
})
