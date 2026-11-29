import { ref, type Ref } from 'vue'
import { DEFAULT_LANE_WIDTH, clampLaneWidth, setLaneWidth, type BoardPreferences, type SwimLane } from '@/shared/projectTypes'

type LaneResizeSources = {
  preferences: Ref<BoardPreferences>
  savePreferences: (next: BoardPreferences) => Promise<unknown>
  columnTopId: (laneId: string) => string
}

export const useLaneResize = ({ preferences, savePreferences, columnTopId }: LaneResizeSources) => {
  // Held as one object so a drag reads its own start point rather than a set of
  // refs that can fall out of sync when a second pointer arrives.
  const laneResize = ref<{ laneId: string; startX: number; startWidth: number; width: number } | null>(null)

  const laneWidth = (laneId: string) => {
    const widthOwnerId = columnTopId(laneId)
    if (laneResize.value?.laneId === widthOwnerId) return laneResize.value.width
    return preferences.value.laneWidths[widthOwnerId] ?? DEFAULT_LANE_WIDTH
  }

  const startLaneResize = (lane: SwimLane, event: PointerEvent) => {
    const startWidth = laneWidth(lane.id)
    laneResize.value = { laneId: columnTopId(lane.id), startX: event.clientX, startWidth, width: startWidth }
    // Capture keeps move and up events on the handle even when the pointer runs
    // ahead of it, so a fast drag never strands the lane mid-resize.
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  const trackLaneResize = (event: PointerEvent) => {
    const resize = laneResize.value
    if (!resize) return
    resize.width = clampLaneWidth(resize.startWidth + event.clientX - resize.startX)
  }

  // Saved once on release rather than on every move: a drag is one width change,
  // not a hundred writes to disk.
  const endLaneResize = async () => {
    const resize = laneResize.value
    laneResize.value = null
    if (!resize || resize.width === resize.startWidth) return
    await savePreferences(setLaneWidth(preferences.value, resize.laneId, resize.width))
  }

  return { laneWidth, startLaneResize, trackLaneResize, endLaneResize }
}
