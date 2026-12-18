import { ref, type Ref } from 'vue'
import { DEFAULT_LANE_WIDTH, clampLaneWidth, setLaneWidth, type BoardPreferences, type SwimLane } from '@/shared/projectTypes'

import { uiDemoValues } from '@/uiDemo'

const hoverGrowFactor = () => 1 + Number(uiDemoValues.laneHoverGrow) / 100

type LaneResizeSources = {
  preferences: Ref<BoardPreferences>
  savePreferences: (next: BoardPreferences) => Promise<unknown>
  columnTopId: (laneId: string) => string
}

export const useLaneResize = ({ preferences, savePreferences, columnTopId }: LaneResizeSources) => {
  const laneResize = ref<{ laneId: string; startX: number; startWidth: number; width: number } | null>(null)

  const laneWidth = (laneId: string) => {
    const widthOwnerId = columnTopId(laneId)
    if (laneResize.value?.laneId === widthOwnerId) return laneResize.value.width
    return preferences.value.laneWidths[widthOwnerId] ?? DEFAULT_LANE_WIDTH
  }

  const startLaneResize = (lane: SwimLane, event: PointerEvent) => {
    if (event.button !== 0) return
    const startWidth = laneWidth(lane.id)
    laneResize.value = { laneId: columnTopId(lane.id), startX: event.clientX, startWidth, width: startWidth }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  const trackLaneResize = (event: PointerEvent) => {
    const resize = laneResize.value
    if (!resize) return
    const pointerTravel = event.clientX - resize.startX
    const savedWidthTravel = pointerTravel / hoverGrowFactor()
    resize.width = clampLaneWidth(resize.startWidth + savedWidthTravel)
  }

  const endLaneResize = async () => {
    const resize = laneResize.value
    if (!resize) return
    if (resize.width !== resize.startWidth) {
      await savePreferences(setLaneWidth(preferences.value, resize.laneId, resize.width))
    }
    laneResize.value = null
  }

  return { laneResize, laneWidth, startLaneResize, trackLaneResize, endLaneResize }
}
