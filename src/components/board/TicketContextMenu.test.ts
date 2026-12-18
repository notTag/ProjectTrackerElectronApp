// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import type { Ticket } from '@/shared/projectTypes'
import TicketContextMenu from './TicketContextMenu.vue'

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    store: { agentRunning: {} },
    board: computed(() => ({ lanes: [], tickets: [], workflows: [] })),
    laneColumns: computed(() => [])
  })
}))

const ticket = { id: 't1', number: 1, title: 'Card', laneId: 'todo' } as Ticket

const mountMenu = () => {
  const laneBody = document.createElement('div')
  document.body.appendChild(laneBody)
  const wrapper = mount(TicketContextMenu, {
    props: { tickets: [ticket], position: { x: 10, y: 10 } },
    attachTo: document.body
  })
  return { wrapper, laneBody }
}

const closeCount = (wrapper: ReturnType<typeof mountMenu>['wrapper']) => wrapper.emitted('close')?.length ?? 0

describe('TicketContextMenu outside scrolling', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('stays open when a lane scrolls from a layout change', () => {
    const { wrapper, laneBody } = mountMenu()
    laneBody.dispatchEvent(new Event('scroll'))
    expect(closeCount(wrapper)).toBe(0)
    wrapper.unmount()
  })

  it('closes on a wheel outside the menu', () => {
    const { wrapper, laneBody } = mountMenu()
    laneBody.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
    expect(closeCount(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('stays open on a wheel inside the menu', () => {
    const { wrapper } = mountMenu()
    wrapper.element.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
    expect(closeCount(wrapper)).toBe(0)
    wrapper.unmount()
  })
})
