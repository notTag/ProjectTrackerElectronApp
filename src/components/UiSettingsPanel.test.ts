// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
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
})
