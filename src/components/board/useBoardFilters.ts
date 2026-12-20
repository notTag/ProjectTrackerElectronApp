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

const NO_TICKETS = Object.freeze([]) as unknown as Ticket[]

export const useBoardFilters = ({ board, laneColumns, laneIsHidden, projectPath, userId }: BoardFilterSources) => {
  const filterQuery = ref('')
  const showOnlyMine = ref(false)
  const filterLaneIds = ref<string[]>([])

  const shownLanes = computed(() => laneColumns.value.filter((lane) => !laneIsHidden(lane.id)))

  const activeFilterLaneIds = computed(() =>
    filterLaneIds.value.filter((laneId) => shownLanes.value.some((lane) => lane.id === laneId))
  )

  const laneFilterNarrows = computed(() => {
    const pickedCount = activeFilterLaneIds.value.length
    return pickedCount > 0 && pickedCount < shownLanes.value.length
  })

  watch(projectPath, () => {
    filterLaneIds.value = []
    showOnlyMine.value = false
  })

  const pickedLanes = computed(() => {
    if (!laneFilterNarrows.value) return shownLanes.value
    const pickedIds = activeFilterLaneIds.value
    return shownLanes.value.filter((lane) => pickedIds.includes(lane.id))
  })

  const normalizedQuery = computed(() => filterQuery.value.trim().toLowerCase())
  const queryActive = computed(() => normalizedQuery.value !== '')

  const lanesNarrowed = computed(() => laneFilterNarrows.value || queryActive.value)

  const matchesAssignee = (ticket: Ticket) => {
    if (!showOnlyMine.value) return true
    const currentUserId = toValue(userId)
    return currentUserId !== undefined && ticket.assigneeId === currentUserId
  }

  const matchesQuery = (ticket: Ticket) => {
    if (!queryActive.value) return true
    return ticketSearchText(ticket).includes(normalizedQuery.value)
  }

  const ticketsByLane = computed(() =>
    groupTicketsByLane(board.value.tickets, (ticket) => matchesQuery(ticket) && matchesAssignee(ticket))
  )
  const ticketsInLane = (laneId: string) => ticketsByLane.value.get(laneId) ?? NO_TICKETS

  const visibleLanes = computed(() => {
    if (!queryActive.value) return pickedLanes.value
    const lanesWithMatches = pickedLanes.value.filter((lane) => ticketsInLane(lane.id).length > 0)
    return lanesWithMatches.length > 0 ? lanesWithMatches : pickedLanes.value
  })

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
    lanesNarrowed,
    visibleLanes,
    ticketsInLane,
    visibleTickets,
    filtersActive,
    clearFilters,
    clearFilterOf
  }
}
