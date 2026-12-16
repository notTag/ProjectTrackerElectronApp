// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { UI_DEMO_CONTROLS, defaultUiDemoValues, selectedSettingsSection, uiDemoValues } from '@/uiDemo'
import UiSettingsPanel from './UiSettingsPanel.vue'

const mountPanel = (slots: Record<string, string> = {}) =>
  mount(UiSettingsPanel, { slots, global: { stubs: { MachineSettings: true } } })

const groupHeadings = (wrapper: ReturnType<typeof mountPanel>) =>
  wrapper.findAll('.settings-sidebar-group-heading').map((heading) => heading.text())

const controlLabels = (wrapper: ReturnType<typeof mountPanel>) =>
  wrapper.findAll('.ui-demo-row > span').map((label) => label.text())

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
    expect(controlLabels(wrapper)).toEqual(['Modal radius', 'Button radius', 'Modal opacity %'])
    expect(selectedSettingsSection.value).toBe('display')
  })

  it('preserves board values when resetting the dashboard and resets everything on the board', async () => {
    selectedSettingsSection.value = 'ui'
    const slots = { display: '<p>display</p>' }
    const board = mountPanel(slots)
    expect(controlLabels(board)).toEqual(UI_DEMO_CONTROLS.map((control) => control.label))
    await board.get('[aria-label="Swimlane radius value"]').setValue('15')
    await board.get('[aria-label="Button radius value"]').setValue('12')
    board.unmount()

    const dashboard = mountPanel()
    expect(uiDemoValues.buttonRadius).toBe(12)
    await dashboard.get('.ui-demo-body button.secondary').trigger('click')
    const stored = JSON.parse(localStorage.getItem('project-tracker-ui-demo') ?? '{}')
    expect(stored.values).toEqual({ ...defaultUiDemoValues(), laneRadius: 15 })
    dashboard.unmount()

    const reopened = mountPanel(slots)
    expect(uiDemoValues.laneRadius).toBe(15)
    await reopened.get('.ui-demo-body button.secondary').trigger('click')
    expect(uiDemoValues).toEqual(defaultUiDemoValues())
    reopened.unmount()
    localStorage.clear()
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

  it('keeps the minimum height when growing the bottom edge with little room below', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    const titlebar = wrapper.find('.ui-demo-titlebar')
    const nearBottom = window.innerHeight - 100
    await titlebar.trigger('pointerdown', { button: 0, clientX: 0, clientY: 0, pointerId: 1 })
    await titlebar.trigger('pointermove', { clientX: 0, clientY: nearBottom, pointerId: 1 })
    await titlebar.trigger('pointerup', { pointerId: 1 })
    const handle = wrapper.find('.resize-s')

    await handle.trigger('pointerdown', { button: 0, clientX: 500, clientY: 300, pointerId: 2 })
    await handle.trigger('pointermove', { clientX: 500, clientY: 310, pointerId: 2 })
    await handle.trigger('pointerup', { pointerId: 2 })

    const panelStyle = (wrapper.element as HTMLElement).style
    expect(parseFloat(panelStyle.height)).toBeGreaterThanOrEqual(280)
    expect(parseFloat(panelStyle.top) + parseFloat(panelStyle.height)).toBeLessThanOrEqual(window.innerHeight)
    localStorage.clear()
  })

  it('restores the stored size after the window shrinks and grows back', async () => {
    const storedSize = { width: 600, height: 400 }
    localStorage.setItem('ui-settings-panel-size', JSON.stringify(storedSize))
    const wrapper = mountPanel()
    await flushPromises()
    const originalWidth = window.innerWidth

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    const panelStyle = (wrapper.element as HTMLElement).style
    expect(panelStyle.width).toBe('500px')

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(panelStyle.width).toBe('600px')
    localStorage.clear()
  })
})
