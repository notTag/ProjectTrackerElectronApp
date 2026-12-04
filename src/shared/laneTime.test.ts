import { describe, expect, it } from 'vitest'

import { currentLaneElapsed, formatDuration, laneTimeTotals } from './laneTime'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1) + minutes * MINUTE_MS).toISOString()
const nowAt = (minutes: number) => Date.parse(at(minutes))

describe('laneTimeTotals', () => {
  it('sums revisits into the lane first entered, in first-visited order, marking the current lane', () => {
    const visits = [
      { laneId: 'idea', enteredAt: at(0), leftAt: at(10) },
      { laneId: 'prd', enteredAt: at(10), leftAt: at(40) },
      { laneId: 'idea', enteredAt: at(40), leftAt: at(45) },
      { laneId: 'dev', enteredAt: at(45) }
    ]
    expect(laneTimeTotals(visits, nowAt(60))).toEqual([
      { laneId: 'idea', totalMs: 15 * MINUTE_MS, isCurrent: false, backfilled: false },
      { laneId: 'prd', totalMs: 30 * MINUTE_MS, isCurrent: false, backfilled: false },
      { laneId: 'dev', totalMs: 15 * MINUTE_MS, isCurrent: true, backfilled: false }
    ])
  })

  it('clamps spans from clock skew to zero and carries the backfill flag', () => {
    const visits = [{ laneId: 'idea', enteredAt: at(10), backfilled: true }]
    expect(laneTimeTotals(visits, nowAt(5))).toEqual([
      { laneId: 'idea', totalMs: 0, isCurrent: true, backfilled: true }
    ])
  })
})

describe('currentLaneElapsed', () => {
  it('measures the open visit only', () => {
    const visits = [
      { laneId: 'idea', enteredAt: at(0), leftAt: at(10) },
      { laneId: 'prd', enteredAt: at(10) }
    ]
    expect(currentLaneElapsed(visits, 'prd', nowAt(25))).toBe(15 * MINUTE_MS)
  })

  it('is undefined without an open visit', () => {
    expect(currentLaneElapsed([], 'idea', nowAt(0))).toBeUndefined()
    expect(currentLaneElapsed([{ laneId: 'idea', enteredAt: at(0), leftAt: at(1) }], 'idea', nowAt(5))).toBeUndefined()
  })

  it('is undefined when the open visit is in a lane other than the ticket shows', () => {
    const deletedLaneVisit = [{ laneId: 'qa', enteredAt: at(0) }]
    expect(currentLaneElapsed(deletedLaneVisit, 'unassigned', nowAt(5))).toBeUndefined()
  })
})

describe('formatDuration', () => {
  it.each([
    [0, '<1m'],
    [59_999, '<1m'],
    [12 * MINUTE_MS, '12m'],
    [2 * HOUR_MS + 15 * MINUTE_MS, '2h 15m'],
    [3 * DAY_MS + 4 * HOUR_MS + 10 * MINUTE_MS, '3d 4h'],
    [2 * DAY_MS, '2d'],
    [2 * DAY_MS + 5 * MINUTE_MS, '2d'],
    [3 * HOUR_MS, '3h']
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected)
  })
})
