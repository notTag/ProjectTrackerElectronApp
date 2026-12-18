import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export interface MenuPoint {
  x: number
  y: number
}

export const VIEWPORT_MARGIN = 8

export const focusNeighbourItem = (items: HTMLElement[], step: 1 | -1) => {
  const currentIndex = items.indexOf(document.activeElement as HTMLElement)
  const startIndex = currentIndex === -1 && step === -1 ? 0 : currentIndex
  const nextIndex = (startIndex + step + items.length) % items.length
  items[nextIndex]?.focus()
}

export const useFloatingMenu = (menuElement: Ref<HTMLElement | null>, position: MenuPoint, close: () => void) => {
  const placement = ref<MenuPoint>({ ...position })

  const placeInViewport = () => {
    const menu = menuElement.value
    if (!menu) return
    const maxLeft = window.innerWidth - VIEWPORT_MARGIN - menu.offsetWidth
    const maxTop = window.innerHeight - VIEWPORT_MARGIN - menu.offsetHeight
    placement.value = {
      x: Math.max(VIEWPORT_MARGIN, Math.min(position.x, maxLeft)),
      y: Math.max(VIEWPORT_MARGIN, Math.min(position.y, maxTop))
    }
  }

  const isInsideMenu = (target: EventTarget | null) => menuElement.value?.contains(target as Node) ?? false

  const closeOnOutsideEvent = (event: Event) => {
    if (!isInsideMenu(event.target)) close()
  }

  onMounted(() => {
    placeInViewport()
    window.addEventListener('pointerdown', closeOnOutsideEvent, true)
    window.addEventListener('wheel', closeOnOutsideEvent, { capture: true, passive: true })
    window.addEventListener('resize', close)
    window.addEventListener('dragstart', close, true)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('pointerdown', closeOnOutsideEvent, true)
    window.removeEventListener('wheel', closeOnOutsideEvent, true)
    window.removeEventListener('resize', close)
    window.removeEventListener('dragstart', close, true)
  })

  return placement
}
