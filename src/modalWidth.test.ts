import { beforeEach, describe, expect, it, vi } from 'vitest'

import { clampGraphPanelWidth, loadModalWidth, saveModalWidth } from './modalWidth'

const STORAGE_KEY = 'project-tracker-modal-widths'
const cache = new Map<string, string>()

describe('modalWidth storage', () => {
  beforeEach(() => {
    cache.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => cache.get(key) ?? null,
      setItem: (key: string, value: string) => void cache.set(key, value)
    })
  })

  it('round-trips each kind without the kinds colliding', () => {
    saveModalWidth('ticket', 900)
    saveModalWidth('lane', 640)
    expect(loadModalWidth('ticket')).toBe(900)
    expect(loadModalWidth('lane')).toBe(640)
    expect(JSON.parse(cache.get(STORAGE_KEY)!)).toEqual({ ticket: 900, lane: 640 })
  })

  it('clears only the given kind when saved as undefined', () => {
    saveModalWidth('ticket', 900)
    saveModalWidth('lane', 640)
    saveModalWidth('ticket', undefined)
    expect(loadModalWidth('ticket')).toBeUndefined()
    expect(loadModalWidth('lane')).toBe(640)
  })

  it('ignores corrupt stored values', () => {
    const corruptValues = ['not json', '"string"', '{"ticket":-5}', '{"ticket":"900"}', '{"ticket":null}', 'null', '[]']
    for (const corruptValue of corruptValues) {
      cache.set(STORAGE_KEY, corruptValue)
      expect(loadModalWidth('ticket')).toBeUndefined()
    }
  })

  it('recovers from a corrupt value on the next save', () => {
    for (const corruptValue of ['not json', '[]']) {
      cache.set(STORAGE_KEY, corruptValue)
      saveModalWidth('lane', 700)
      expect(loadModalWidth('lane')).toBe(700)
    }
  })

  it('swallows storage write failures', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      }
    })
    expect(() => saveModalWidth('ticket', 900)).not.toThrow()
  })
})

describe('clampGraphPanelWidth', () => {
  it('keeps a width inside the limits', () => {
    expect(clampGraphPanelWidth(500, 1400)).toBe(500)
  })

  it('never goes below 280px', () => {
    expect(clampGraphPanelWidth(100, 1400)).toBe(280)
  })

  it('leaves the canvas 320px of the graph', () => {
    expect(clampGraphPanelWidth(1300, 1400)).toBe(1080)
  })

  it('stops growing where the canvas would drop under 320px in a 960px window', () => {
    const graphWidthAtMinimumWindow = 920
    expect(clampGraphPanelWidth(599, graphWidthAtMinimumWindow)).toBe(599)
    expect(clampGraphPanelWidth(601, graphWidthAtMinimumWindow)).toBe(600)
  })

  it('prefers the 280px minimum when the graph is too narrow for both', () => {
    expect(clampGraphPanelWidth(400, 500)).toBe(280)
  })
})
