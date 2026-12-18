import type { MenuPoint } from './useFloatingMenu'

const KEYBOARD_MENU_INSET = 16

export const isContextMenuKey = (event: KeyboardEvent) => event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')

export const keyboardMenuPoint = (element: Element): MenuPoint => {
  const bounds = element.getBoundingClientRect()
  return { x: bounds.left + KEYBOARD_MENU_INSET, y: bounds.top + KEYBOARD_MENU_INSET }
}

export const laneMenuPoint = (event: MouseEvent): MenuPoint | null => {
  const fromTicketCard = (event.target as Element).closest('.ticket')
  return fromTicketCard ? null : { x: event.clientX, y: event.clientY }
}
