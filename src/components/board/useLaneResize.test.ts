import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useLaneResize } from './useLaneResize'
import { uiDemoValues } from '@/uiDemo'
import type { BoardPreferences, SwimLane } from '@/shared/projectTypes'

const pointer = (clientX: number) =>
  ({ clientX, button: 0, pointerId: 1, currentTarget: { setPointerCapture: () => {} } }) as unknown as PointerEvent

describe('useLaneResize', () => {
  it('keeps the grown edge under the pointer and saves the un-grown width before releasing it', async () => {
    uiDemoValues.laneHoverGrow = 10
    const preferences = ref({ laneWidths: { todo: 300 } } as unknown as BoardPreferences)
    let finishSave = () => {}
    const savePreferences = vi.fn(
      (_next: BoardPreferences) => new Promise<void>((resolve) => (finishSave = resolve))
    )
    const { laneResize, laneWidth, startLaneResize, trackLaneResize, endLaneResize } = useLaneResize({
      preferences,
      savePreferences,
      columnTopId: (laneId) => laneId
    })

    startLaneResize({ id: 'todo' } as SwimLane, pointer(1000))
    trackLaneResize(pointer(1110))
    expect(laneWidth('todo')).toBe(400)

    const ending = endLaneResize()
    expect(laneResize.value).not.toBeNull()
    finishSave()
    await ending
    expect(laneResize.value).toBeNull()
    expect(savePreferences).toHaveBeenCalledWith(expect.objectContaining({ laneWidths: { todo: 400 } }))
  })
})
