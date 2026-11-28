import { beforeEach, describe, expect, it, vi } from 'vitest'

import { loadModalWidth, saveModalWidth } from './modalWidth'

const STORAGE_KEY = 'project-tracker-modal-widths'
const cache = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => cache.get(key) ?? null,
  setItem: (key: string, value: string) => void cache.set(key, value)
})

describe('modalWidth storage', () => {
  beforeEach(() => cache.clear())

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
    const corruptValues = ['not json', '"string"', '{"ticket":-5}', '{"ticket":"900"}', '{"ticket":null}', 'null']
    for (const corruptValue of corruptValues) {
      cache.set(STORAGE_KEY, corruptValue)
      expect(loadModalWidth('ticket')).toBeUndefined()
    }
  })

  it('recovers from a corrupt value on the next save', () => {
    cache.set(STORAGE_KEY, 'not json')
    saveModalWidth('lane', 700)
    expect(loadModalWidth('lane')).toBe(700)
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
