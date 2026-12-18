import { ref } from 'vue'
import type { MenuPoint } from './useFloatingMenu'

export const useBoardContextMenus = () => {
  const ticketMenu = ref<{ ticketId: string; position: MenuPoint } | null>(null)
  const laneMenu = ref<{ laneId: string; position: MenuPoint } | null>(null)

  const showTicketMenu = (position: MenuPoint, ticketId: string) => {
    laneMenu.value = null
    ticketMenu.value = { ticketId, position }
  }

  const showLaneMenu = (position: MenuPoint, laneId: string) => {
    ticketMenu.value = null
    laneMenu.value = { laneId, position }
  }

  return { ticketMenu, laneMenu, showTicketMenu, showLaneMenu }
}
