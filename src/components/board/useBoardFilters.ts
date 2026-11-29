import { computed, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import {
  groupTicketsByLane,
  ticketSearchText,
  type BoardFilterControl,
  type ProjectBoard,
  type SwimLane,
  type Ticket
} from '@/shared/projectTypes'

type BoardFilterSources = {
  board: Ref<ProjectBoard>
  laneColumns: Ref<SwimLane[]>
  laneIsHidden: (laneId: string) => boolean
  projectPath: Ref<string>
  userId: MaybeRefOrGetter<string | undefined>
}

const NO_TICKETS: Ticket[] = []

export const useBoardFilters = ({ board, laneColumns, laneIsHidden, projectPath, userId }: BoardFilterSources) => {
  const filterQuery = ref('')
  const showOnlyMine = ref(false)
  // Empty = every lane. Read through activeFilterLaneIds, never directly.
  const filterLaneIds = ref<string[]>([])

  // Lanes the Display toggles hide are not offered: picking only those would
  // leave the board with no columns.
  const shownLanes = computed(() => laneColumns.value.filter((lane) => !laneIsHidden(lane.id)))

  // A deleted or hidden lane leaves its id behind; dropping it here keeps a
  // stale pick from blanking the board.
  const activeFilterLaneIds = computed(() =>
    filterLaneIds.value.filter((laneId) => shownLanes.value.some((lane) => lane.id === laneId))
  )

  // Every lane picked shows the whole board, so it counts as no filter.
  const laneFilterNarrows = computed(() => {
    const pickedCount = activeFilterLaneIds.value.length
    return pickedCount > 0 && pickedCount < shownLanes.value.length
  })

  // The view stays mounted across boards and seeded lane ids repeat between
  // projects, so a pick would otherwise carry over to the next board.
  watch(projectPath, () => {
    filterLaneIds.value = []
  })

  // Board order, not pick order.
  const visibleLanes = computed(() => {
    if (!laneFilterNarrows.value) return shownLanes.value
    const pickedIds = activeFilterLaneIds.value
    return shownLanes.value.filter((lane) => pickedIds.includes(lane.id))
  })

  const matchesAssignee = (ticket: Ticket) => !showOnlyMine.value || ticket.assigneeId === toValue(userId)

  const matchesQuery = (ticket: Ticket) => {
    const query = filterQuery.value.trim().toLowerCase()
    if (!query) return true
    return ticketSearchText(ticket).includes(query)
  }

  const ticketsByLane = computed(() =>
    groupTicketsByLane(board.value.tickets, (ticket) => matchesQuery(ticket) && matchesAssignee(ticket))
  )
  const ticketsInLane = (laneId: string) => ticketsByLane.value.get(laneId) ?? NO_TICKETS

  const visibleTickets = computed(() => visibleLanes.value.flatMap((lane) => ticketsInLane(lane.id)))

  const filtersActive = computed(() => Boolean(filterQuery.value || laneFilterNarrows.value || showOnlyMine.value))

  const clearFilters = () => {
    filterQuery.value = ''
    filterLaneIds.value = []
    showOnlyMine.value = false
  }

  const clearFilterOf = (control: BoardFilterControl) => {
    if (control === 'query') filterQuery.value = ''
    if (control === 'lanes') filterLaneIds.value = []
    if (control === 'mine') showOnlyMine.value = false
  }

  return {
    filterQuery,
    showOnlyMine,
    filterLaneIds,
    shownLanes,
    activeFilterLaneIds,
    laneFilterNarrows,
    visibleLanes,
    ticketsInLane,
    visibleTickets,
    filtersActive,
    clearFilters,
    clearFilterOf
  }
}
