import { beforeEach, describe, expect, it } from 'vitest'

import { allowKeyRepeat, clampRepeatInterval, repeatIntervalSeconds, setRepeatInterval } from './keyRepeat'

const press = { repeat: false }
const held = { repeat: true }

let shortcutCount = 0
const freshShortcut = () => `shortcut-${shortcutCount++}`

describe('keyRepeat', () => {
  beforeEach(() => {
    repeatIntervalSeconds.value = 0.2
  })

  it('defaults to 0.2 seconds', () => {
    expect(clampRepeatInterval(null)).toBe(0.2)
    expect(clampRepeatInterval('nonsense')).toBe(0.2)
  })

  it('fires the first press at once', () => {
    expect(allowKeyRepeat(press, freshShortcut(), 1000)).toBe(true)
  })

  it('swallows a held repeat that comes before the interval', () => {
    const shortcut = freshShortcut()
    allowKeyRepeat(press, shortcut, 1000)
    expect(allowKeyRepeat(held, shortcut, 1030)).toBe(false)
    expect(allowKeyRepeat(held, shortcut, 1199)).toBe(false)
  })

  it('fires a held repeat once the interval has passed, then waits again', () => {
    const shortcut = freshShortcut()
    allowKeyRepeat(press, shortcut, 1000)
    expect(allowKeyRepeat(held, shortcut, 1200)).toBe(true)
    expect(allowKeyRepeat(held, shortcut, 1350)).toBe(false)
    expect(allowKeyRepeat(held, shortcut, 1400)).toBe(true)
  })

  it('resets on a new press so it fires at once', () => {
    const shortcut = freshShortcut()
    allowKeyRepeat(press, shortcut, 1000)
    expect(allowKeyRepeat(press, shortcut, 1010)).toBe(true)
    expect(allowKeyRepeat(held, shortcut, 1050)).toBe(false)
  })

  it('times each shortcut on its own', () => {
    const cardMove = freshShortcut()
    const laneMove = freshShortcut()
    allowKeyRepeat(press, cardMove, 1000)
    expect(allowKeyRepeat(press, laneMove, 1010)).toBe(true)
    expect(allowKeyRepeat(held, laneMove, 1210)).toBe(true)
  })

  it('reads the interval live', () => {
    const shortcut = freshShortcut()
    allowKeyRepeat(press, shortcut, 1000)
    setRepeatInterval(1)
    expect(allowKeyRepeat(held, shortcut, 1500)).toBe(false)
    expect(allowKeyRepeat(held, shortcut, 2000)).toBe(true)
  })

  it('clamps out-of-range values and snaps to 0.05 steps', () => {
    expect(setRepeatInterval(0)).toBe(0.05)
    expect(setRepeatInterval(9)).toBe(2)
    expect(setRepeatInterval('0.33')).toBe(0.35)
    expect(setRepeatInterval('')).toBe(0.35)
  })
})
