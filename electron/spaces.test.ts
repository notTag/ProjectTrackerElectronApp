import { describe, expect, it } from 'vitest'

import { decideWindowShow, parseSpaceSnapshot, type SpaceSnapshot } from './spaces'

const snapshotText = (active: number, visible: Array<{ space: number; type: number; display: number | null }>) =>
  JSON.stringify({ active, visible })

describe('parseSpaceSnapshot', () => {
  it('reads the active Space and every display’s current Space', () => {
    const text = snapshotText(4, [
      { space: 4, type: 0, display: 1 },
      { space: 46, type: 0, display: 2 }
    ])
    expect(parseSpaceSnapshot(text)).toEqual({
      readable: true,
      activeSpaceId: 4,
      visible: [
        { spaceId: 4, displayId: 1 },
        { spaceId: 46, displayId: 2 }
      ]
    })
  })

  it('treats a fullscreen app Space as no Space, but still readable', () => {
    const text = snapshotText(9, [{ space: 9, type: 4, display: 1 }])
    expect(parseSpaceSnapshot(text)).toEqual({ readable: true, activeSpaceId: null, visible: [] })
  })

  it('reads the active Space JXA returns as a string', () => {
    const text = JSON.stringify({ active: '4', visible: [{ space: 4, type: 0, display: 1 }] })
    expect(parseSpaceSnapshot(text).activeSpaceId).toBe(4)
  })

  it('keeps a Space whose display could not be matched', () => {
    const text = snapshotText(4, [{ space: 4, type: 0, display: null }])
    expect(parseSpaceSnapshot(text).visible).toEqual([{ spaceId: 4, displayId: null }])
  })

  it.each(['', 'not json', '{}', '{"active":4}', '{"active":4,"visible":"x"}', '{"visible":[{"type":0}]}'])(
    'returns no Spaces for %j',
    (text) => {
      expect(parseSpaceSnapshot(text)).toEqual({ readable: false, activeSpaceId: null, visible: [] })
    }
  )
})

describe('decideWindowShow', () => {
  const twoDisplays: SpaceSnapshot = {
    readable: true,
    activeSpaceId: 4,
    visible: [
      { spaceId: 4, displayId: 1 },
      { spaceId: 46, displayId: 2 }
    ]
  }

  it('shows at once when the run has no origin Space', () => {
    expect(decideWindowShow(null, twoDisplays)).toEqual({ show: true, displayId: null })
  })

  it('shows on the display that holds the origin Space', () => {
    expect(decideWindowShow(46, twoDisplays)).toEqual({ show: true, displayId: 2 })
  })

  it('waits while the origin Space is on no display', () => {
    expect(decideWindowShow(5, twoDisplays)).toEqual({ show: false })
  })

  it('shows at once when Spaces cannot be read', () => {
    expect(decideWindowShow(5, { readable: false, activeSpaceId: null, visible: [] })).toEqual({ show: true, displayId: null })
  })

  it('waits while the user is on a fullscreen app Space', () => {
    expect(decideWindowShow(5, { readable: true, activeSpaceId: null, visible: [] })).toEqual({ show: false })
  })
})
