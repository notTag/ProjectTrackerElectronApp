// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { selectedSettingsSection } from '@/uiDemo'
import UiSettingsPanel from './UiSettingsPanel.vue'

const mountPanel = (slots: Record<string, string> = {}) =>
  mount(UiSettingsPanel, { slots, global: { stubs: { MachineSettings: true } } })

const groupHeadings = (wrapper: ReturnType<typeof mountPanel>) =>
  wrapper.findAll('.settings-sidebar-group-heading').map((heading) => heading.text())

const selectedItem = (wrapper: ReturnType<typeof mountPanel>) => wrapper.find('.settings-sidebar-item.selected').text()

describe('UiSettingsPanel', () => {
  afterEach(() => {
    selectedSettingsSection.value = 'display'
  })

  it('hides Board Settings and falls back to UI Settings without board slots, keeping the shared selection', () => {
    selectedSettingsSection.value = 'display'
    const wrapper = mountPanel()

    expect(groupHeadings(wrapper)).toEqual(['UI Settings', 'App Settings'])
    expect(selectedItem(wrapper)).toContain('UI Settings')
    expect(wrapper.find('.ui-demo-row').exists()).toBe(true)
    expect(selectedSettingsSection.value).toBe('display')
  })

  it('shows all three groups and the board selection when board slots are passed', () => {
    selectedSettingsSection.value = 'metrics'
    const wrapper = mountPanel({ display: '<p>display</p>', metrics: '<p class="metrics-slot">metrics</p>', autoRun: '<p>auto</p>' })

    expect(groupHeadings(wrapper)).toEqual(['Board Settings', 'UI Settings', 'App Settings'])
    expect(selectedItem(wrapper)).toContain('Metrics')
    expect(wrapper.find('.metrics-slot').exists()).toBe(true)
  })

  it('reopens at the stored size, clamped to the viewport', async () => {
    localStorage.setItem('ui-settings-panel-size', JSON.stringify({ width: 520, height: 99999 }))
    const wrapper = mountPanel()
    await flushPromises()

    const panelStyle = (wrapper.element as HTMLElement).style
    expect(panelStyle.width).toBe('520px')
    expect(panelStyle.height).toBe(`${window.innerHeight}px`)
    localStorage.clear()
  })

  it('keeps the CSS default size when nothing usable is stored', async () => {
    localStorage.setItem('ui-settings-panel-size', 'not json')
    const wrapper = mountPanel()
    await flushPromises()

    expect((wrapper.element as HTMLElement).style.width).toBe('')
    localStorage.clear()
  })

  it('renders a resize handle on every edge and corner', () => {
    const wrapper = mountPanel()

    expect(wrapper.findAll('.panel-resize-handle')).toHaveLength(8)
  })

  it('stops a top-left drag at the window edge and stores the new size', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    const handle = wrapper.find('.resize-nw')

    await handle.trigger('pointerdown', { button: 0, clientX: 500, clientY: 300, pointerId: 1 })
    await handle.trigger('pointermove', { clientX: -5000, clientY: -5000, pointerId: 1 })
    await handle.trigger('pointerup', { pointerId: 1 })

    const panelStyle = (wrapper.element as HTMLElement).style
    expect(panelStyle.left).toBe('0px')
    expect(panelStyle.top).toBe('0px')
    const storedSize = JSON.parse(localStorage.getItem('ui-settings-panel-size') ?? 'null')
    expect(storedSize).toEqual({ width: parseFloat(panelStyle.width), height: parseFloat(panelStyle.height) })
    localStorage.clear()
  })
})
