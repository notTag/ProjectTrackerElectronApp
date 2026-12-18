import { describe, expect, it } from 'vitest'
import { nextItemInDirection } from './arrowNavigation'

const CARD_WIDTH = 100
const CARD_HEIGHT = 40
const GAP = 10

const card = (name: string, column: number, row: number, width = CARD_WIDTH, height = CARD_HEIGHT) => {
  const left = column * (CARD_WIDTH + GAP)
  const top = row * (CARD_HEIGHT + GAP)
  const rect = { left, top, width, height, right: left + width, bottom: top + height } as DOMRect
  return { name, getBoundingClientRect: () => rect }
}

describe('nextItemInDirection on board lanes', () => {
  const LAYOUT = 'lanes'
  const laneA = [card('a0', 0, 0), card('a1', 0, 1), card('a2', 0, 2)]
  const emptyLaneB: ReturnType<typeof card>[] = []
  const laneC = [card('c0', 2, 0), card('c1', 2, 1)]
  const hiddenLaneD = [card('d0', 3, 0, 0, 0)]
  const cards = [...laneA, ...emptyLaneB, ...laneC, ...hiddenLaneD]
  const named = (name: string) => cards.find((item) => item.name === name)!
  const next = (from: string, direction: Parameters<typeof nextItemInDirection>[2]) =>
    nextItemInDirection(cards, named(from), direction, LAYOUT)?.name

  it('moves up and down within a lane', () => {
    expect(next('a1', 'down')).toBe('a2')
    expect(next('a1', 'up')).toBe('a0')
  })

  it('does not wrap at lane ends', () => {
    expect(next('a0', 'up')).toBeUndefined()
    expect(next('a2', 'down')).toBeUndefined()
  })

  it('skips empty lanes and lands on the vertically nearest card', () => {
    expect(next('a2', 'right')).toBe('c1')
    expect(next('c0', 'left')).toBe('a0')
  })

  it('crosses to a lane whose cards sit higher', () => {
    expect(next('a2', 'right')).toBe('c1')
    expect(nextItemInDirection([...laneA, card('c0', 2, 0)], named('a2'), 'right', LAYOUT)?.name).toBe('c0')
  })

  it('skips cards that are not rendered', () => {
    expect(next('c0', 'right')).toBeUndefined()
  })
})

describe('nextItemInDirection on the dashboard grid', () => {
  const LAYOUT = 'grid'
  const cards = [card('p0', 0, 0), card('p1', 1, 0), card('p2', 2, 0), card('p3', 0, 1), card('p4', 1, 1)]
  const named = (name: string) => cards.find((item) => item.name === name)!
  const next = (from: string, direction: Parameters<typeof nextItemInDirection>[2]) =>
    nextItemInDirection(cards, named(from), direction, LAYOUT)?.name

  it('moves along a row', () => {
    expect(next('p1', 'right')).toBe('p2')
    expect(next('p1', 'left')).toBe('p0')
  })

  it('moves between rows in the same column', () => {
    expect(next('p1', 'down')).toBe('p4')
    expect(next('p4', 'up')).toBe('p1')
  })

  it('stops at grid edges', () => {
    expect(next('p2', 'down')).toBeUndefined()
    expect(next('p3', 'left')).toBeUndefined()
    expect(next('p4', 'right')).toBeUndefined()
  })
})
