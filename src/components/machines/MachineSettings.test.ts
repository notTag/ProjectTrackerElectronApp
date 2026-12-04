// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import MachineSettings from '@/components/machines/MachineSettings.vue'
import { savedMachineRef, type MachineSettings as MachineSettingsData, type MachineTestResult } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import { api } from '@/stores/projectsApiMock'

vi.mock('@/services/projectTrackerApi', async () => ({
  projectTrackerApi: (await import('@/stores/projectsApiMock')).api
}))

const SAVED_BOX = { id: 'box-1', name: 'Build box', host: '203.0.113.7' }
const SETTINGS: MachineSettingsData = {
  machines: [SAVED_BOX],
  sshConfigPath: '',
  configHosts: ['pc', 'px9'],
  remoteRepoPaths: {}
}
const EMPTY_SETTINGS: MachineSettingsData = { machines: [], sshConfigPath: '', configHosts: [], remoteRepoPaths: {} }

const mountWith = async (settings: MachineSettingsData) => {
  api.listMachines.mockResolvedValueOnce(settings)
  const wrapper = mount(MachineSettings)
  await flushPromises()
  return wrapper
}

const deferredTest = () => {
  let finish: (result: MachineTestResult) => void = () => undefined
  const pending = new Promise<MachineTestResult>((resolve) => {
    finish = resolve
  })
  api.testMachine.mockReturnValueOnce(pending)
  return finish
}

const testButtonOf = (wrapper: Awaited<ReturnType<typeof mountWith>>) =>
  wrapper.findAll('button').filter((button) => button.text() === 'Test connection')

describe('MachineSettings test connection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    api.testMachine.mockReset()
  })

  it('lists saved machines then config hosts, with the first selected', async () => {
    const wrapper = await mountWith(SETTINGS)
    const optionTexts = wrapper.findAll('select option').map((option) => option.text())
    const select = wrapper.find('select').element as HTMLSelectElement

    expect(optionTexts).toEqual(['Build box', 'pc', 'px9'])
    expect(select.value).toBe(savedMachineRef(SAVED_BOX.id))
  })

  it('has a single Test connection button and no per-row ones', async () => {
    const wrapper = await mountWith(SETTINGS)
    expect(testButtonOf(wrapper)).toHaveLength(1)
  })

  it('tests the selected machine and disables the button while it runs', async () => {
    const wrapper = await mountWith(SETTINGS)
    await wrapper.find('select').setValue('px9')
    const finishTest = deferredTest()

    await testButtonOf(wrapper)[0].trigger('click')
    expect(api.testMachine).toHaveBeenCalledWith('px9')
    expect(testButtonOf(wrapper)[0].attributes('disabled')).toBeDefined()
    expect(wrapper.find('pre').text()).toBe('Testing px9…')

    finishTest({ ok: true, message: 'Connected.' })
    await flushPromises()
    expect(testButtonOf(wrapper)[0].attributes('disabled')).toBeUndefined()
    expect(wrapper.find('pre').text()).toBe('Success!')
  })

  it('shows Err: with the result message on failure', async () => {
    api.testMachine.mockResolvedValueOnce({ ok: false, message: 'Permission denied' })
    const wrapper = await mountWith(SETTINGS)

    await testButtonOf(wrapper)[0].trigger('click')
    await flushPromises()

    expect(wrapper.find('pre').text()).toBe('Err: Permission denied')
  })

  it('shows Err: with the thrown error message', async () => {
    api.testMachine.mockRejectedValueOnce(new Error('ipc down'))
    const wrapper = await mountWith(SETTINGS)

    await testButtonOf(wrapper)[0].trigger('click')
    await flushPromises()

    expect(wrapper.find('pre').text()).toBe('Err: ipc down')
  })

  it('clears the console when the selection changes', async () => {
    api.testMachine.mockResolvedValueOnce({ ok: true, message: 'Connected.' })
    const wrapper = await mountWith(SETTINGS)
    await testButtonOf(wrapper)[0].trigger('click')
    await flushPromises()

    await wrapper.find('select').setValue('pc')

    expect(wrapper.find('pre').text()).toBe('')
  })

  it('drops a result that returns after the selection changed', async () => {
    const wrapper = await mountWith(SETTINGS)
    const finishTest = deferredTest()
    await testButtonOf(wrapper)[0].trigger('click')

    await wrapper.find('select').setValue('pc')
    finishTest({ ok: true, message: 'Connected.' })
    await flushPromises()

    expect(wrapper.find('pre').text()).toBe('')
  })

  it('clears the console and drops an in-flight result when the selected machine is edited', async () => {
    const wrapper = await mountWith(SETTINGS)
    const finishTest = deferredTest()
    await testButtonOf(wrapper)[0].trigger('click')

    useMachinesStore().settings = { ...SETTINGS, machines: [{ ...SAVED_BOX, host: '198.51.100.9' }] }
    finishTest({ ok: true, message: 'Connected.' })
    await flushPromises()

    expect(wrapper.find('pre').text()).toBe('')
  })

  it('disables the select and says so when there are no machines', async () => {
    const wrapper = await mountWith(EMPTY_SETTINGS)

    expect(wrapper.find('select').attributes('disabled')).toBeDefined()
    expect(testButtonOf(wrapper)[0].attributes('disabled')).toBeDefined()
    expect(wrapper.find('pre').exists()).toBe(false)
    expect(wrapper.text()).toContain('No machines yet.')
  })
})
