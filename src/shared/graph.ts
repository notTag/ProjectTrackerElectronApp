import type { SwimLane } from './tickets.js'

// Graph view (#131): node x is its left edge, y its vertical center.
export const GRAPH_LEFT_MARGIN = 50

export const GRAPH_COLUMN_WIDTH = 220

export const GRAPH_ROW_Y = 70

export type GraphPosition = NonNullable<SwimLane['graphPosition']>

// The stored JSON can be hand- or agent-edited, so anything but two finite numbers counts as unset.
const isValidGraphPosition = (position: unknown): position is GraphPosition => {
  if (typeof position !== 'object' || position === null) return false
  const { x, y } = position as Record<string, unknown>
  return Number.isFinite(x) && Number.isFinite(y)
}

// A lane never dragged keeps the #71 row slot, so untouched boards look the same.
export const laneGraphPosition = (lane: SwimLane, index: number): GraphPosition => {
  const savedPosition = lane.graphPosition
  if (isValidGraphPosition(savedPosition)) return { x: savedPosition.x, y: savedPosition.y }
  return { x: GRAPH_LEFT_MARGIN + index * GRAPH_COLUMN_WIDTH, y: GRAPH_ROW_Y }
}

// Where a lane added from the graph lands: one column right of the rightmost node.
export const graphPositionRightOf = (positions: GraphPosition[]): GraphPosition => {
  const nodeXs = positions.map((position) => position.x)
  const rightmostX = Math.max(GRAPH_LEFT_MARGIN - GRAPH_COLUMN_WIDTH, ...nodeXs)
  return { x: rightmostX + GRAPH_COLUMN_WIDTH, y: GRAPH_ROW_Y }
}
