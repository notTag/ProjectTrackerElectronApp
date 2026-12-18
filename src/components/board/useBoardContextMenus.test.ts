import { describe, expect, it } from 'vitest'
import { useBoardContextMenus } from './useBoardContextMenus'

const point = { x: 1, y: 2 }

describe('useBoardContextMenus', () => {
  it('opening the lane menu closes the ticket menu', () => {
    const menus = useBoardContextMenus()
    menus.showTicketMenu(point, 't1')
    menus.showLaneMenu(point, 'todo')
    expect(menus.ticketMenu.value).toBeNull()
    expect(menus.laneMenu.value).toEqual({ laneId: 'todo', position: point })
  })

  it('opening the ticket menu closes the lane menu', () => {
    const menus = useBoardContextMenus()
    menus.showLaneMenu(point, 'todo')
    menus.showTicketMenu(point, 't1')
    expect(menus.laneMenu.value).toBeNull()
    expect(menus.ticketMenu.value).toEqual({ ticketId: 't1', position: point })
  })
})
