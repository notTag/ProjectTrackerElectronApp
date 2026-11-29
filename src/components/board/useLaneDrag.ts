import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { placeLaneInBoard, UNASSIGNED_LANE_ID, type LanePlacement, type ProjectBoard, type SwimLane } from '@/shared/projectTypes'

type LaneDragSources = {
  boardElement: Ref<HTMLElement | null>
  board: Ref<ProjectBoard>
  visibleLanes: () => SwimLane[]
  visibleColumns: Ref<SwimLane[][]>
  laneCanMove: (laneId: string) => boolean
  placeLane: (laneId: string, placement: LanePlacement) => Promise<unknown>
  onNewTicket: (laneId: string) => void
}

export const useLaneDrag = ({
  boardElement,
  board,
  visibleLanes,
  visibleColumns,
  laneCanMove,
  placeLane,
  onNewTicket
}: LaneDragSources) => {
  const movableVisibleLanes = computed(() => visibleLanes().filter((lane) => lane.id !== UNASSIGNED_LANE_ID))

  const movableVisibleColumns = computed(() =>
    visibleColumns.value.filter((column) => column[0].id !== UNASSIGNED_LANE_ID)
  )

  const LANE_DRAG_THRESHOLD_PX = 4

  type DropIndicator = { orientation: 'vertical' | 'horizontal'; left: number; top: number; length: number }

  const laneDrag = ref<{
    laneId: string
    startX: number
    startY: number
    offsetX: number
    offsetY: number
    active: boolean
    placement: LanePlacement | null
    indicator: DropIndicator | null
  } | null>(null)

  // A drag ends with a click on the header; two quick drags would read as a
  // double-click and open a ticket draft. Remembering when the last drag ended
  // lets the double-click handler tell them apart.
  let lastLaneDragEndedAt = 0
  const LANE_DRAG_DBLCLICK_GRACE_MS = 500

  const startTicketDraftFromHeading = (laneId: string) => {
    const endedRecently = performance.now() - lastLaneDragEndedAt < LANE_DRAG_DBLCLICK_GRACE_MS
    if (!endedRecently) onNewTicket(laneId)
  }

  const startLaneDrag = (lane: SwimLane, event: PointerEvent) => {
    const pressedHeaderButton = (event.target as HTMLElement).closest('button')
    if (event.button !== 0 || pressedHeaderButton || !laneCanMove(lane.id)) return
    laneDrag.value = {
      laneId: lane.id,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: 0,
      offsetY: 0,
      active: false,
      placement: null,
      indicator: null
    }
    // Captured straight away (as the resize handle does) so a fast flick that
    // leaves the header before the threshold still arrives here.
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  const HALF_BOARD_GAP_PX = 6

  const isDropCandidate = (laneId: string | undefined, draggedLaneId: string) =>
    laneId !== undefined && laneId !== draggedLaneId && laneId !== UNASSIGNED_LANE_ID

  const stackTargetAt = (pointerX: number, pointerY: number, draggedLaneId: string) => {
    const laneElements = boardElement.value?.querySelectorAll<HTMLElement>('.lane[data-lane-id]') ?? []
    for (const element of laneElements) {
      const laneId = element.dataset.laneId
      if (!laneId || !isDropCandidate(laneId, draggedLaneId)) continue
      const rect = element.getBoundingClientRect()
      const insideX = pointerX >= rect.left && pointerX <= rect.right
      const insideY = pointerY >= rect.top && pointerY <= rect.bottom
      if (!insideX || !insideY) continue
      const heightFraction = (pointerY - rect.top) / rect.height
      const inTopThird = heightFraction < 1 / 3
      const inBottomThird = heightFraction > 2 / 3
      if (!inTopThird && !inBottomThird) return null
      const side = inTopThird ? 'above' : 'below'
      const gapAboveTop = Math.max(0, element.offsetTop - HALF_BOARD_GAP_PX)
      const gapBelowTop = element.offsetTop + element.offsetHeight + HALF_BOARD_GAP_PX
      const edgeTop = side === 'above' ? gapAboveTop : gapBelowTop
      const placement: LanePlacement = { kind: 'stack', anchorLaneId: laneId, side }
      const indicator: DropIndicator = { orientation: 'horizontal', left: element.offsetLeft, top: edgeTop, length: element.offsetWidth }
      return { placement, indicator }
    }
    return null
  }

  const columnTargetAt = (pointerX: number, draggedLaneId: string) => {
    const columnElements = boardElement.value?.querySelectorAll<HTMLElement>('.lane-column') ?? []
    const candidateColumns = Array.from(columnElements).flatMap((element) => {
      const laneIds = Array.from(element.querySelectorAll<HTMLElement>('.lane[data-lane-id]'), (lane) => lane.dataset.laneId)
      const topLaneId = laneIds.find((laneId) => laneId !== draggedLaneId)
      return isDropCandidate(topLaneId, draggedLaneId) ? [{ element, topLaneId: topLaneId as string }] : []
    })
    const anchor = candidateColumns.find(({ element }) => {
      const rect = element.getBoundingClientRect()
      return rect.left + rect.width / 2 > pointerX
    })
    const lastColumn = candidateColumns.at(-1)?.element
    let indicatorLeft: number | null = null
    if (anchor) indicatorLeft = anchor.element.offsetLeft - HALF_BOARD_GAP_PX
    else if (lastColumn) indicatorLeft = lastColumn.offsetLeft + lastColumn.offsetWidth + HALF_BOARD_GAP_PX
    const placement: LanePlacement = { kind: 'column', beforeLaneId: anchor?.topLaneId ?? null }
    const indicator: DropIndicator | null =
      indicatorLeft === null ? null : { orientation: 'vertical', left: indicatorLeft, top: 0, length: 0 }
    return { placement, indicator }
  }

  const trackLaneDrag = (event: PointerEvent) => {
    const drag = laneDrag.value
    if (!drag) return
    drag.offsetX = event.clientX - drag.startX
    drag.offsetY = event.clientY - drag.startY
    const pointerTravel = Math.hypot(drag.offsetX, drag.offsetY)
    if (!drag.active && pointerTravel < LANE_DRAG_THRESHOLD_PX) return
    drag.active = true
    const target = stackTargetAt(event.clientX, event.clientY, drag.laneId) ?? columnTargetAt(event.clientX, drag.laneId)
    const dropWouldMoveNothing = placeLaneInBoard(board.value, drag.laneId, target.placement) === board.value
    drag.placement = target.placement
    drag.indicator = dropWouldMoveNothing ? null : target.indicator
  }

  const pointerIsOverBoard = (event: PointerEvent) => {
    const rect = boardElement.value?.getBoundingClientRect()
    if (!rect) return false
    const insideX = event.clientX >= rect.left && event.clientX <= rect.right
    const insideY = event.clientY >= rect.top && event.clientY <= rect.bottom
    return insideX && insideY
  }

  const cancelLaneDrag = () => {
    if (laneDrag.value?.active) lastLaneDragEndedAt = performance.now()
    laneDrag.value = null
  }

  // A refresh, filter or hide can unmount the dragged header mid-drag. Its
  // lostpointercapture then fires at the document, not the header, so the
  // drag would never end on its own.
  watch(movableVisibleLanes, (lanes) => {
    const drag = laneDrag.value
    if (!drag) return
    const draggedLaneStillShown = lanes.some((lane) => lane.id === drag.laneId)
    if (!draggedLaneStillShown || !laneCanMove(drag.laneId)) cancelLaneDrag()
  })

  // Saved once on release, like the resize. A drop outside the board writes
  // nothing; a drop into the lane's own slot is a no-op the store skips. The
  // store places the lane at once and puts it back if the save fails.
  const endLaneDrag = async (event: PointerEvent) => {
    const drag = laneDrag.value
    const droppedOnBoard = pointerIsOverBoard(event)
    cancelLaneDrag()
    if (!drag?.active || !droppedOnBoard || !drag.placement) return
    await placeLane(drag.laneId, drag.placement)
  }

  const laneDragStyle = (laneId: string) => {
    const drag = laneDrag.value
    if (drag?.active && drag.laneId === laneId) return { transform: `translate(${drag.offsetX}px, ${drag.offsetY}px)` }
    return {}
  }

  const dropIndicatorStyle = (indicator: DropIndicator) => {
    if (indicator.orientation === 'vertical') return { left: `${indicator.left}px` }
    return { left: `${indicator.left}px`, top: `${indicator.top}px`, width: `${indicator.length}px` }
  }

  const focusLaneHeading = (laneId: string) => {
    const escapedLaneId = CSS.escape(laneId)
    const headingSelector = `.lane[data-lane-id="${escapedLaneId}"] .lane-heading`
    const heading = boardElement.value?.querySelector<HTMLElement>(headingSelector)
    heading?.focus()
  }

  const LANE_MOVE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

  const keyboardPlacement = (laneId: string, key: string): LanePlacement | null => {
    const columns = movableVisibleColumns.value
    const columnIndex = columns.findIndex((column) => column.some((lane) => lane.id === laneId))
    const column = columns[columnIndex]
    if (!column) return null
    const stackIndex = column.findIndex((lane) => lane.id === laneId)
    const laneAbove = column[stackIndex - 1]
    const laneBelow = column[stackIndex + 1]
    const isStacked = column.length > 1
    const columnToTheLeft = columns[columnIndex - 1]
    const columnToTheRight = columns[columnIndex + 1]
    const columnTwoToTheRight = columns[columnIndex + 2]

    if (key === 'ArrowUp') return laneAbove ? { kind: 'stack', anchorLaneId: laneAbove.id, side: 'above' } : null
    if (key === 'ArrowDown') return laneBelow ? { kind: 'stack', anchorLaneId: laneBelow.id, side: 'below' } : null
    if (key === 'ArrowLeft' && isStacked) {
      const restOfStackTop = column.find((lane) => lane.id !== laneId) as SwimLane
      return { kind: 'column', beforeLaneId: restOfStackTop.id }
    }
    if (key === 'ArrowLeft') return columnToTheLeft ? { kind: 'column', beforeLaneId: columnToTheLeft[0].id } : null
    if (isStacked) return { kind: 'column', beforeLaneId: columnToTheRight?.[0].id ?? null }
    if (!columnToTheRight) return null
    return { kind: 'column', beforeLaneId: columnTwoToTheRight?.[0].id ?? null }
  }

  const laneKeyShortcuts = (laneId: string, column: SwimLane[]) => {
    if (!laneCanMove(laneId)) return undefined
    const columnKeys = 'Alt+ArrowLeft Alt+ArrowRight'
    return column.length > 1 ? `${columnKeys} Alt+ArrowUp Alt+ArrowDown` : columnKeys
  }

  const moveLaneByKeyboard = async (lane: SwimLane, event: KeyboardEvent) => {
    // Keys bubbling up from the ▶ / ⚙ buttons inside the header aren't a lane move.
    const fromHeadingItself = event.target === event.currentTarget
    if (!fromHeadingItself || !event.altKey || !LANE_MOVE_KEYS.has(event.key) || !laneCanMove(lane.id)) return
    event.preventDefault()
    const placement = keyboardPlacement(lane.id, event.key)
    if (!placement) return
    const saving = placeLane(lane.id, placement)
    // The keyed v-for may re-insert the moved lane's DOM node, which drops focus.
    await nextTick()
    focusLaneHeading(lane.id)
    await saving
  }

  return {
    laneDrag,
    startTicketDraftFromHeading,
    startLaneDrag,
    trackLaneDrag,
    cancelLaneDrag,
    endLaneDrag,
    laneDragStyle,
    dropIndicatorStyle,
    laneKeyShortcuts,
    moveLaneByKeyboard
  }
}
