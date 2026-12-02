// @vitest-environment happy-dom
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import type { PageFindResult } from '@/shared/bridgeApi'
import PageFind from './PageFind.vue'

vi.mock('vue-router', () => ({ useRoute: () => reactive({ fullPath: '/' }) }))

const PAGE_MATCHES = 4
const MATCHES_WITH_OWN_INPUT = PAGE_MATCHES + 1

function collapseOwnInputCaret() {
  const ownInput = document.querySelector<HTMLInputElement>('.page-find input')
  ownInput?.setSelectionRange(0, 0)
}

function typeInto(field: HTMLInputElement, text: string) {
  field.value = text
  field.setSelectionRange(text.length, text.length)
  field.dispatchEvent(new Event('input'))
}

let deliverFakeResult: (result: PageFindResult) => void = () => undefined

function createFakeChromiumFind() {
  let activeOrdinal = 0
  const findInPage = vi.fn(async (_text: string, forward = true, newSession = true) => {
    const nextOrdinal = activeOrdinal % MATCHES_WITH_OWN_INPUT + 1
    const previousOrdinal = activeOrdinal <= 1 ? MATCHES_WITH_OWN_INPUT : activeOrdinal - 1
    const steppedOrdinal = forward ? nextOrdinal : previousOrdinal
    activeOrdinal = newSession ? 1 : steppedOrdinal
    const result = { activeMatchOrdinal: activeOrdinal, matches: MATCHES_WITH_OWN_INPUT, finalUpdate: true }
    setTimeout(() => {
      collapseOwnInputCaret()
      const activeElement = document.activeElement as HTMLElement | null
      activeElement?.blur()
      deliverFakeResult(result)
    }, 5)
  })
  return {
    findInPage,
    stopFindInPage: vi.fn(async () => undefined),
    onFindResult: (callback: (result: PageFindResult) => void) => {
      deliverFakeResult = callback
      return () => undefined
    }
  }
}

function pressKey(target: EventTarget, key: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
}

let wrapper: VueWrapper
let previouslyFocusedButton: HTMLButtonElement

const findInput = () => document.querySelector<HTMLInputElement>('.page-find input')
const matchCounter = () => document.querySelector('.page-find span')?.textContent

async function settle() {
  await vi.advanceTimersByTimeAsync(200)
}

async function openAndSearch(text: string) {
  pressKey(window, 'f', { metaKey: true })
  await settle()
  const input = findInput()!
  input.value = text
  input.dispatchEvent(new Event('input'))
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  window.projectTracker = createFakeChromiumFind() as unknown as typeof window.projectTracker
  previouslyFocusedButton = document.createElement('button')
  document.body.append(previouslyFocusedButton)
  previouslyFocusedButton.focus()
  wrapper = mount(PageFind, { attachTo: document.body })
})

afterEach(() => {
  wrapper.unmount()
  previouslyFocusedButton.remove()
  vi.useRealTimers()
})

describe('PageFind keyboard stepping', () => {
  it('steps forward with Enter, wraps at the end, and keeps the input focused', async () => {
    await openAndSearch('git')
    expect(matchCounter()).toBe('1 of 4')

    const seenOrdinals = []
    for (let press = 0; press < PAGE_MATCHES; press++) {
      pressKey(findInput()!, 'Enter')
      await settle()
      seenOrdinals.push(matchCounter())
      expect(document.activeElement).toBe(findInput())
    }
    expect(seenOrdinals).toEqual(['2 of 4', '3 of 4', '4 of 4', '1 of 4'])
  })

  it('steps backward with Shift+Enter and wraps at the start', async () => {
    await openAndSearch('git')

    pressKey(findInput()!, 'Enter', { shiftKey: true })
    await settle()
    expect(matchCounter()).toBe('4 of 4')
    pressKey(findInput()!, 'Enter', { shiftKey: true })
    await settle()
    expect(matchCounter()).toBe('3 of 4')
    expect(document.activeElement).toBe(findInput())
  })

  it('still steps when Enter lands on the body before focus comes back', async () => {
    await openAndSearch('git')

    pressKey(findInput()!, 'Enter')
    expect(document.activeElement).toBe(document.body)
    pressKey(document.body, 'Enter')
    await settle()
    expect(matchCounter()).toBe('3 of 4')
  })

  it('sends typing on the body back to the input', async () => {
    await openAndSearch('git')

    pressKey(findInput()!, 'Enter')
    expect(document.activeElement).toBe(document.body)
    pressKey(document.body, 'x')
    expect(document.activeElement).toBe(findInput())
  })

  it('leaves page keystrokes alone after the user clicks away from the bar', async () => {
    await openAndSearch('git')

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    findInput()!.blur()
    pressKey(document.body, 'Enter')
    await settle()

    expect(matchCounter()).toBe('1 of 4')
    expect(document.activeElement).toBe(document.body)
  })

  it('still steps from the body when a press never got its release', async () => {
    await openAndSearch('git')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await settle()

    pressKey(findInput()!, 'Enter')
    expect(document.activeElement).toBe(document.body)
    pressKey(document.body, 'Enter')
    await settle()
    expect(matchCounter()).toBe('3 of 4')
  })

  it('restores the caret when a non-Enter key reclaims focus from the body', async () => {
    await openAndSearch('git')

    pressKey(findInput()!, 'Enter')
    collapseOwnInputCaret()
    pressKey(document.body, 'Backspace')

    expect(document.activeElement).toBe(findInput())
    expect([findInput()!.selectionStart, findInput()!.selectionEnd]).toEqual([3, 3])
  })

  it('treats a find as running until its final update', async () => {
    pressKey(window, 'f', { metaKey: true })
    await settle()
    const field = findInput()!
    window.projectTracker!.findInPage = vi.fn(async () => {
      deliverFakeResult({ activeMatchOrdinal: 1, matches: 2, finalUpdate: false })
    })
    typeInto(field, 'work')
    await vi.advanceTimersByTimeAsync(101)

    field.dispatchEvent(new KeyboardEvent('keypress', { key: 'f', bubbles: true, cancelable: true }))

    expect(field.value).toBe('workf')
  })

  it('puts the caret back after a find collapses it, even when the result is for an older query', async () => {
    pressKey(window, 'f', { metaKey: true })
    await settle()
    const field = findInput()!
    typeInto(field, 'wor')
    await vi.advanceTimersByTimeAsync(101)
    typeInto(field, 'work')
    await vi.advanceTimersByTimeAsync(5)

    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 4])
  })

  it('keeps a character typed while a find is running', async () => {
    pressKey(window, 'f', { metaKey: true })
    await settle()
    const field = findInput()!
    typeInto(field, 'work')
    await vi.advanceTimersByTimeAsync(101)

    field.dispatchEvent(new KeyboardEvent('keypress', { key: 'f', bubbles: true, cancelable: true }))
    await vi.advanceTimersByTimeAsync(5)

    expect(field.value).toBe('workf')
    expect([field.selectionStart, field.selectionEnd]).toEqual([5, 5])
  })

  it('re-focuses the input after deleting the whole query, so typing keeps working', async () => {
    await openAndSearch('git')
    const field = findInput()!
    let refocusCount = 0
    field.addEventListener('focus', () => refocusCount++)

    field.setSelectionRange(0, 3)
    typeInto(field, '')
    await settle()

    expect(window.projectTracker?.stopFindInPage).toHaveBeenCalled()
    expect(refocusCount).toBeGreaterThan(0)
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 0])
  })

  it('re-focuses the input on a find result even when the caret was already in place', async () => {
    await openAndSearch('git')
    const field = findInput()!
    let refocusCount = 0
    field.addEventListener('focus', () => refocusCount++)
    window.projectTracker!.findInPage = vi.fn(async () => {
      setTimeout(() => deliverFakeResult({ activeMatchOrdinal: 1, matches: 1, finalUpdate: true }), 5)
    })

    typeInto(field, 'zq')
    await settle()

    expect(refocusCount).toBeGreaterThan(0)
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 2])
  })

  it('keeps the caret where the user left it after a find result', async () => {
    await openAndSearch('github')
    const field = findInput()!
    field.setSelectionRange(3, 3)
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }))

    pressKey(field, 'Enter')
    await settle()

    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([3, 3])
  })

  it('lands on the first match when Enter comes before the typing debounce', async () => {
    pressKey(window, 'f', { metaKey: true })
    await settle()
    const input = findInput()!
    input.value = 'git'
    input.dispatchEvent(new Event('input'))
    pressKey(input, 'Enter')
    await settle()
    expect(matchCounter()).toBe('1 of 4')

    pressKey(findInput()!, 'Enter')
    await settle()
    expect(matchCounter()).toBe('2 of 4')
  })

  it('keeps the input focused when Enter is pressed with no query', async () => {
    pressKey(window, 'f', { metaKey: true })
    await settle()

    pressKey(findInput()!, 'Enter')
    await settle()
    expect(document.activeElement).toBe(findInput())
  })

  it('closes on Escape, restores focus, and reopens with the query selected', async () => {
    await openAndSearch('git')

    pressKey(findInput()!, 'Escape')
    await settle()
    expect(findInput()).toBeNull()
    expect(document.activeElement).toBe(previouslyFocusedButton)

    pressKey(window, 'f', { metaKey: true })
    await settle()
    const reopenedInput = findInput()!
    expect(document.activeElement).toBe(reopenedInput)
    expect(reopenedInput.value).toBe('git')
    expect(reopenedInput.selectionStart).toBe(0)
    expect(reopenedInput.selectionEnd).toBe(3)
  })
})
