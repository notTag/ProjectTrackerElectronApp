// @vitest-environment happy-dom
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import TitleTooltip from './TitleTooltip.vue'

let wrapper: VueWrapper
let button: HTMLButtonElement
let elsewhere: HTMLDivElement

const bubble = () => document.querySelector<HTMLElement>('[role="tooltip"]')!
const openPopovers = new Set<Element>()
const bubbleShowing = () => openPopovers.has(bubble())

HTMLElement.prototype.togglePopover = function (this: HTMLElement, force?: boolean) {
  const open = force ?? !openPopovers.has(this)
  if (open) openPopovers.add(this)
  else openPopovers.delete(this)
  return open
}

const hover = (element: Element, from: Element | null = null) => {
  element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, relatedTarget: from }))
}

const hoverAndWait = () => {
  hover(button)
  vi.advanceTimersByTime(400)
}

beforeEach(() => {
  vi.useFakeTimers()
  openPopovers.clear()
  document.body.innerHTML = '<button title="Why it is disabled" aria-describedby="hint" disabled>Publish</button><div>elsewhere</div>'
  button = document.querySelector('button')!
  elsewhere = document.querySelector('div')!
  wrapper = mount(TitleTooltip, { attachTo: document.body })
})

afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
})

describe('TitleTooltip', () => {
  it('shows the title in the bubble after the delay and hides the native title', () => {
    hover(button)
    vi.advanceTimersByTime(399)
    expect(bubbleShowing()).toBe(false)

    vi.advanceTimersByTime(1)

    expect(bubbleShowing()).toBe(true)
    expect(bubble().textContent).toBe('Why it is disabled')
    expect(button.getAttribute('title')).toBe('')
    expect(button.dataset.titleTip).toBe('Why it is disabled')
    expect(button.getAttribute('aria-describedby')).toBe(`hint ${bubble().id}`)
  })

  it('restores the title and description exactly when the pointer leaves', () => {
    hoverAndWait()

    hover(elsewhere, button)

    expect(bubbleShowing()).toBe(false)
    expect(button.getAttribute('title')).toBe('Why it is disabled')
    expect(button.getAttribute('aria-describedby')).toBe('hint')
    expect(button.hasAttribute('data-title-tip')).toBe(false)
  })

  it('ignores an empty or whitespace title', () => {
    button.setAttribute('title', '   ')

    hoverAndWait()

    expect(bubbleShowing()).toBe(false)
    expect(button.getAttribute('title')).toBe('   ')
  })

  it('follows a title that changes while showing', async () => {
    hoverAndWait()

    button.setAttribute('title', 'An agent is running on this ticket.')
    await Promise.resolve()

    expect(bubble().textContent).toBe('An agent is running on this ticket.')
    expect(button.getAttribute('title')).toBe('')
  })

  it('drops the title for good when it is removed while showing', async () => {
    hoverAndWait()

    button.removeAttribute('title')
    await Promise.resolve()

    expect(bubbleShowing()).toBe(false)
    expect(button.hasAttribute('title')).toBe(false)
    expect(button.hasAttribute('data-title-tip')).toBe(false)
  })

  it('stays dismissed after Escape until the pointer leaves', () => {
    hoverAndWait()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    vi.advanceTimersByTime(1000)
    expect(bubbleShowing()).toBe(false)

    hover(elsewhere, button)
    hoverAndWait()
    expect(bubbleShowing()).toBe(true)
  })

  it('keeps a description the app changed while showing', () => {
    hoverAndWait()

    button.setAttribute('aria-describedby', `error ${bubble().id}`)
    hover(elsewhere, button)

    expect(button.getAttribute('aria-describedby')).toBe('error')
  })

  it('lets Escape through when the bubble is not on screen yet', () => {
    button.removeAttribute('disabled')
    button.focus()
    vi.spyOn(button, 'matches').mockReturnValue(true)
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    const escape = new KeyboardEvent('keydown', { key: 'Escape' })
    const stopPropagation = vi.spyOn(escape, 'stopPropagation')

    window.dispatchEvent(escape)
    vi.advanceTimersByTime(400)

    expect(stopPropagation).not.toHaveBeenCalled()
    expect(bubbleShowing()).toBe(false)
  })

  it('hides on pointerdown', () => {
    hoverAndWait()

    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))

    expect(bubbleShowing()).toBe(false)
  })

  it('hides without throwing when the target leaves the DOM', () => {
    hoverAndWait()

    button.remove()

    expect(() => hover(elsewhere)).not.toThrow()
    expect(bubbleShowing()).toBe(false)
  })
})
