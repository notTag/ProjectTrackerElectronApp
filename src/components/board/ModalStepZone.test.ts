// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ModalStepZone from './ModalStepZone.vue'
import { neighbourIds } from './neighbourIds'

describe('neighbourIds', () => {
  const laneIds = ['backlog', 'ready', 'done']

  it('returns the ids either side of the current one', () => {
    expect(neighbourIds(laneIds, 'ready')).toEqual({ previousId: 'backlog', nextId: 'done' })
  })

  it('does not wrap around at either end', () => {
    expect(neighbourIds(laneIds, 'backlog')).toEqual({ previousId: null, nextId: 'ready' })
    expect(neighbourIds(laneIds, 'done')).toEqual({ previousId: 'ready', nextId: null })
  })

  it('has no neighbours when alone, missing or nothing is open', () => {
    const noNeighbours = { previousId: null, nextId: null }
    expect(neighbourIds(['only'], 'only')).toEqual(noNeighbours)
    expect(neighbourIds(laneIds, 'filtered-out')).toEqual(noNeighbours)
    expect(neighbourIds(laneIds, null)).toEqual(noNeighbours)
  })
})

describe('ModalStepZone', () => {
  it('labels its button and steps to the target', async () => {
    const wrapper = mount(ModalStepZone, { props: { side: 'next', label: 'Next ticket', targetId: 't2' } })
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Next ticket')
    expect(button.attributes('title')).toBe('Next ticket')
    await button.trigger('click')
    expect(wrapper.emitted('step')).toEqual([['t2']])
  })

  it('hides the button without a target but keeps the zone for layout', () => {
    const wrapper = mount(ModalStepZone, { props: { side: 'previous', label: 'Previous lane', targetId: null } })
    expect(wrapper.find('.modal-step-zone').exists()).toBe(true)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('reveals on hover', async () => {
    const wrapper = mount(ModalStepZone, { props: { side: 'previous', label: 'Previous lane', targetId: 'a' } })
    await wrapper.trigger('mouseenter')
    expect(wrapper.classes()).toContain('shown')
  })
})
