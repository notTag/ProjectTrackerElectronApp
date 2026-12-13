import { afterEach, describe, expect, it, vi } from 'vitest'

import { growModalFromClickOrigin, recordClickOrigin } from './modalOrigin'

const rectAt = (x: number, y: number, size = 20) => ({ left: x - size / 2, top: y - size / 2, width: size, height: size }) as DOMRect

const clickOn = (trigger: { getBoundingClientRect: () => DOMRect } | null) =>
  recordClickOrigin({ target: { closest: () => trigger } } as unknown as MouseEvent)

const openModalCentredAt = (x: number, y: number) => {
  const originVars = new Map<string, string>()
  const backdrop = {
    querySelector: () => ({ getBoundingClientRect: () => rectAt(x, y, 400), style: {}, offsetWidth: 400 }),
    style: { setProperty: (name: string, value: string) => originVars.set(name, value) },
  }
  growModalFromClickOrigin(backdrop as unknown as Element)
  return originVars
}

const setClock = (ms: number) => vi.spyOn(performance, 'now').mockReturnValue(ms)

describe('modal click origin', () => {
  afterEach(() => vi.restoreAllMocks())

  it('offsets the modal to the clicked trigger centre', () => {
    setClock(1000)
    clickOn({ getBoundingClientRect: () => rectAt(100, 50) })
    expect(Object.fromEntries(openModalCentredAt(500, 400))).toEqual({
      '--modal-origin-x': '-400px',
      '--modal-origin-y': '-350px',
    })
  })

  it('grows from centre when the click was not on a trigger', () => {
    setClock(1000)
    clickOn({ getBoundingClientRect: () => rectAt(100, 50) })
    clickOn(null)
    expect(openModalCentredAt(500, 400).size).toBe(0)
  })

  it('grows from centre when the last click is stale', () => {
    setClock(1000)
    clickOn({ getBoundingClientRect: () => rectAt(100, 50) })
    setClock(1600)
    expect(openModalCentredAt(500, 400).size).toBe(0)
  })
})
