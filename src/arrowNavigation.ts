import { pageFindActive } from './pageFind'

export type Direction = 'up' | 'down' | 'left' | 'right'

type Positioned = Pick<Element, 'getBoundingClientRect'>

const ARROW_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right'
}

const EDGE_TOLERANCE = 1

const centerX = (rect: DOMRect) => rect.left + rect.width / 2
const centerY = (rect: DOMRect) => rect.top + rect.height / 2
const overlapsHorizontally = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right
const overlapsVertically = (a: DOMRect, b: DOMRect) => a.top < b.bottom && b.top < a.bottom

export type Layout = 'lanes' | 'grid'

type Distance = { along: number; across: number }

const distanceInDirection = (from: DOMRect, to: DOMRect, direction: Direction, layout: Layout): Distance | null => {
  const leavesGridRow = layout === 'grid' && !overlapsVertically(from, to)
  const verticalAcross = Math.abs(centerX(to) - centerX(from))
  const horizontalAcross = Math.abs(centerY(to) - centerY(from))
  switch (direction) {
    case 'up':
      if (!overlapsHorizontally(from, to)) return null
      return { along: from.top - to.bottom, across: verticalAcross }
    case 'down':
      if (!overlapsHorizontally(from, to)) return null
      return { along: to.top - from.bottom, across: verticalAcross }
    case 'left':
      if (leavesGridRow) return null
      return { along: from.left - to.right, across: horizontalAcross }
    case 'right':
      if (leavesGridRow) return null
      return { along: to.left - from.right, across: horizontalAcross }
  }
}

const isCloser = (candidate: Distance, best: Distance) =>
  candidate.along < best.along || (candidate.along === best.along && candidate.across < best.across)

const isRendered = (rect: DOMRect) => rect.width > 0 && rect.height > 0

export const nextItemInDirection = <Item extends Positioned>(
  items: Item[],
  current: Item,
  direction: Direction,
  layout: Layout
): Item | undefined => {
  const currentRect = current.getBoundingClientRect()
  let closest: { item: Item; distance: Distance } | undefined
  for (const item of items) {
    if (item === current) continue
    const rect = item.getBoundingClientRect()
    if (!isRendered(rect)) continue
    const distance = distanceInDirection(currentRect, rect, direction, layout)
    if (!distance || distance.along < -EDGE_TOLERANCE) continue
    if (!closest || isCloser(distance, closest.distance)) closest = { item, distance }
  }
  return closest?.item
}

const hasModifier = (event: KeyboardEvent) => event.altKey || event.ctrlKey || event.metaKey || event.shiftKey

const focusIsUnclaimed = () => !document.activeElement || document.activeElement === document.body

export const moveFocusWithArrow = (event: KeyboardEvent, items: HTMLElement[], layout: Layout) => {
  const direction = ARROW_DIRECTIONS[event.key]
  if (!direction || hasModifier(event) || pageFindActive.value || items.length === 0) return
  const current = items.find((item) => item === document.activeElement)
  if (!current && !focusIsUnclaimed()) return
  const target = current ? nextItemInDirection(items, current, direction, layout) : items[0]
  if (!target) return
  event.preventDefault()
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
