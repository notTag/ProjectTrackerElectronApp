import { nextTick, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import type { ProjectBoard, SwimLane, Ticket } from '@/shared/projectTypes'
import { useBoardFilters } from './useBoardFilters'

const makeLane = (id: string) => ({ id, name: id }) as SwimLane

const makeTicket = (id: string, laneId: string, title: string, assigneeId?: string) =>
  ({ id, laneId, title, number: 1, description: '', labels: [], assigneeId }) as unknown as Ticket

const setupFilters = (hiddenLaneIds: string[] = [], userIdLoaded = true) => {
  const lanes = [makeLane('todo'), makeLane('doing'), makeLane('done')]
  const tickets = [makeTicket('a', 'todo', 'Fix login', 'me'), makeTicket('b', 'todo', 'Write docs'), makeTicket('c', 'done', 'Fix tests')]
  const board = ref({ lanes, tickets } as ProjectBoard)
  const projectPath = ref('/project-one')
  const filters = useBoardFilters({
    board,
    laneColumns: ref(lanes),
    laneIsHidden: (laneId) => hiddenLaneIds.includes(laneId),
    projectPath,
    userId: userIdLoaded ? 'me' : undefined
  })
  return { filters, projectPath }
}

const laneIdsOf = (lanes: SwimLane[]) => lanes.map((item) => item.id)
const ticketIdsOf = (tickets: Ticket[]) => tickets.map((item) => item.id)

describe('useBoardFilters', () => {
  it('treats picking every lane as no lane filter', () => {
    const { filters } = setupFilters()
    filters.filterLaneIds.value = ['todo', 'doing', 'done']
    expect(filters.laneFilterNarrows.value).toBe(false)
    expect(filters.filtersActive.value).toBe(false)
    filters.filterLaneIds.value = ['done']
    expect(filters.laneFilterNarrows.value).toBe(true)
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['done'])
  })

  it('drops a picked lane id once that lane is hidden', () => {
    const { filters } = setupFilters(['doing'])
    filters.filterLaneIds.value = ['doing', 'done']
    expect(filters.activeFilterLaneIds.value).toEqual(['done'])
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['done'])
  })

  it('filters tickets by query and by mine', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = '  FIX '
    expect(ticketIdsOf(filters.visibleTickets.value)).toEqual(['a', 'c'])
    filters.showOnlyMine.value = true
    expect(ticketIdsOf(filters.visibleTickets.value)).toEqual(['a'])
    expect(filters.ticketsInLane('done')).toEqual([])
  })

  it('hides lanes without matching tickets while a query is typed', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = 'fix'
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo', 'done'])
    filters.filterQuery.value = 'docs'
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo'])
  })

  it('shows every lane for a blank or whitespace-only query', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = '   '
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo', 'doing', 'done'])
    filters.filterQuery.value = ''
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo', 'doing', 'done'])
  })

  it('keeps the picked lanes when the query matches nothing', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = 'zzz'
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo', 'doing', 'done'])
    filters.filterLaneIds.value = ['doing', 'done']
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['doing', 'done'])
  })

  it('composes the query with the lane pick and mine', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = 'fix'
    filters.filterLaneIds.value = ['doing', 'done']
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['done'])
    filters.filterLaneIds.value = []
    filters.showOnlyMine.value = true
    expect(laneIdsOf(filters.visibleLanes.value)).toEqual(['todo'])
  })

  it('narrows lanes when either the query or the lane pick is active', () => {
    const { filters } = setupFilters()
    expect(filters.lanesNarrowed.value).toBe(false)
    filters.filterQuery.value = 'fix'
    expect(filters.lanesNarrowed.value).toBe(true)
    filters.filterQuery.value = ''
    filters.filterLaneIds.value = ['todo']
    expect(filters.lanesNarrowed.value).toBe(true)
    expect(filters.laneFilterNarrows.value).toBe(true)
  })

  it('shows no tickets as mine before the user id loads', () => {
    const { filters } = setupFilters([], false)
    filters.showOnlyMine.value = true
    expect(filters.visibleTickets.value).toEqual([])
  })

  it('clears one filter control at a time', () => {
    const { filters } = setupFilters()
    filters.filterQuery.value = 'fix'
    filters.showOnlyMine.value = true
    filters.filterLaneIds.value = ['todo']
    filters.clearFilterOf('query')
    expect(filters.filterQuery.value).toBe('')
    expect(filters.showOnlyMine.value).toBe(true)
    filters.clearFilterOf('lanes')
    expect(filters.filterLaneIds.value).toEqual([])
    filters.clearFilterOf('mine')
    expect(filters.filtersActive.value).toBe(false)
  })

  it('resets the lane pick and only mine when the project changes', async () => {
    const { filters, projectPath } = setupFilters()
    filters.filterLaneIds.value = ['todo']
    filters.showOnlyMine.value = true
    projectPath.value = '/project-two'
    await nextTick()
    expect(filters.filterLaneIds.value).toEqual([])
    expect(filters.showOnlyMine.value).toBe(false)
  })
})
