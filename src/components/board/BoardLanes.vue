<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLingeringReveal } from '@/components/board/lingeringReveal'
import LaneCardList from '@/components/LaneCardList.vue'
import TicketCard from '@/components/TicketCard.vue'
import { pageFindActive } from '@/pageFind'
import {
  DEFAULT_LANE_WIDTH,
  hasUnseenAgentResult,
  isFullAuto,
  isReadyToMove,
  laneColumns,
  UNASSIGNED_LANE_ID,
  type SwimLane,
  type Ticket
} from '@/shared/projectTypes'
import { autoRunStartsHeadless, orchestratorOnlyRunTooltip } from '@/shared/autoRun'
import { RELEASE_LANE_ID } from '@/shared/release'
import { useBoardContext } from './boardContext'
import { isContextMenuKey, keyboardMenuPoint, laneMenuPoint } from './contextMenuTrigger'
import type { MenuPoint } from './useFloatingMenu'
import LaneReleaseButton from './LaneReleaseButton.vue'
import { useLaneDrag } from './useLaneDrag'
import { useLaneResize } from './useLaneResize'
import { useTicketDrag } from './useTicketDrag'

const props = defineProps<{
  visibleLanes: SwimLane[]
  visibleTickets: Ticket[]
  ticketsInLane: (laneId: string) => Ticket[]
  autoRunTicketCount: (lane: SwimLane) => number
  lanesNarrowed: boolean
  selectedTicketIds: Set<string>
}>()
const emit = defineEmits<{
  openTicket: [ticketId: string]
  openLane: [laneId: string]
  autoRun: [lane: SwimLane]
  release: []
  newTicket: [laneId: string]
  newLane: []
  toggleSelected: [ticketId: string]
  ticketMenu: [point: MenuPoint, ticketId: string]
  laneMenu: [point: MenuPoint, laneId: string]
}>()

const {
  store,
  projectPath,
  board,
  preferences,
  savePreferences,
  agents,
  assigneeName,
  laneName,
  laneOfTicket,
  autoRunTerminal,
  autoRunAgent,
  autoRunDefaults
} = useBoardContext()

const boardColumns = computed(() => laneColumns(board.value.lanes))

const columnTopIdByLaneId = computed(() => {
  const topIds = new Map<string, string>()
  for (const column of boardColumns.value) {
    for (const lane of column) topIds.set(lane.id, column[0].id)
  }
  return topIds
})

const columnTopId = (laneId: string) => columnTopIdByLaneId.value.get(laneId) ?? laneId

const titleOnlyWhenTruncated = (event: MouseEvent, fullName: string) => {
  const heading = event.currentTarget as HTMLElement
  const nameRange = document.createRange()
  nameRange.selectNodeContents(heading)
  const nameWidth = nameRange.getBoundingClientRect().width
  const headingWidth = heading.getBoundingClientRect().width
  const isTruncated = nameWidth > headingWidth
  if (isTruncated) heading.title = fullName
  else heading.removeAttribute('title')
}

const visibleColumns = computed(() => {
  const visibleLaneById = new Map(props.visibleLanes.map((lane) => [lane.id, lane]))
  const unassignedColumns = props.visibleLanes.filter((lane) => lane.id === UNASSIGNED_LANE_ID).map((lane) => [lane])
  const visibleBoardColumns = boardColumns.value
    .map((column) => column.flatMap((lane) => visibleLaneById.get(lane.id) ?? []))
    .filter((column) => column.length > 0)
  return [...unassignedColumns, ...visibleBoardColumns]
})

const { laneResize, laneWidth, startLaneResize, trackLaneResize, endLaneResize } = useLaneResize({
  preferences,
  savePreferences,
  columnTopId
})

// Lane order is board data, shared by every user, so a move goes through the
// store rather than preferences. Only rendered lanes can be anchors; the
// helper's id anchoring keeps hidden lanes where they were.
const boardElement = ref<HTMLElement | null>(null)

// A filtered board shows a subset of lanes, so a drop position among them is
// ambiguous against the full order — and with one lane, "before nothing" would
// send it to the end.
const laneCanMove = (laneId: string) => laneId !== UNASSIGNED_LANE_ID && !props.lanesNarrowed

const {
  laneDrag,
  startTicketDraftFromHeading,
  startLaneDrag,
  trackLaneDrag,
  cancelLaneDrag,
  endLaneDrag,
  laneDragStyle,
  dropIndicatorStyle,
  laneKeyShortcuts,
  moveLaneByKeyboard
} = useLaneDrag({
  boardElement,
  board,
  visibleLanes: () => props.visibleLanes,
  visibleColumns,
  laneCanMove,
  placeLane: (laneId, placement) => store.placeLane(projectPath.value, laneId, placement),
  onNewTicket: (laneId) => emit('newTicket', laneId)
})

const {
  draggedTicketId,
  isCarriedBehind,
  startTicketDrag,
  ticketDrop,
  endTicketDrag,
  trackTicketDrop,
  leaveTicketDrop,
  dropOnLane,
  moveTicketByKeyboard
} = useTicketDrag({
  boardElement,
  selectedTicketIds: () => props.selectedTicketIds,
  visibleTickets: () => props.visibleTickets,
  ticketsInLane: (laneId) => props.ticketsInLane(laneId),
  dropTickets: (ticketIds, laneId, anchor) => store.dropTickets(projectPath.value, ticketIds, laneId, anchor)
})

const openLaneMenu = (laneId: string, event: MouseEvent) => {
  const point = laneMenuPoint(event)
  if (!point) return
  event.preventDefault()
  emit('laneMenu', point, laneId)
}

const handleHeadingKey = (lane: SwimLane, event: KeyboardEvent) => {
  const fromHeadingItself = event.target === event.currentTarget
  if (!fromHeadingItself || !isContextMenuKey(event)) return void moveLaneByKeyboard(lane, event)
  event.preventDefault()
  emit('laneMenu', keyboardMenuPoint(event.currentTarget as Element), lane.id)
}

const autoRunTooltip = (lane: SwimLane) => {
  const agentName = autoRunAgent(lane).name
  const ticketCount = props.autoRunTicketCount(lane)
  const terminalLabel = autoRunTerminal(lane).label
  if (ticketCount === 0) return orchestratorOnlyRunTooltip(lane, autoRunDefaults.value, agents.value, terminalLabel)
  if (autoRunStartsHeadless(lane, autoRunDefaults.value)) return `Auto Run ${ticketCount} — headless, running ${agentName}`
  return `Auto Run ${ticketCount} — one ${terminalLabel} tab per ticket, running ${agentName}`
}

const autoRunLabel = (lane: SwimLane) => {
  const ticketCount = props.autoRunTicketCount(lane)
  return ticketCount === 0 ? `Start ${lane.name} orchestrator` : `Auto Run ${ticketCount} in ${lane.name}`
}

const {
  shown: addZoneShown,
  show: showAddZone,
  hideNow: hideAddZoneNow,
  hideLater: hideAddZoneLater
} = useLingeringReveal()

const readyLaneNameByTicketId = computed(() => {
  const names = new Map<string, string>()
  for (const ticket of board.value.tickets) {
    const targetLaneId = isReadyToMove(ticket, board.value)
    if (targetLaneId) names.set(ticket.id, laneName(targetLaneId))
  }
  return names
})

// A re-running ticket shows the running dot, not its old result, so the lane
// count leaves it out too.
const showsUnseenResult = (ticket: Ticket) => !store.agentRunning[ticket.id] && hasUnseenAgentResult(ticket)
const unseenCountByLaneId = computed(() => {
  const counts = new Map<string, number>()
  for (const lane of props.visibleLanes) counts.set(lane.id, props.ticketsInLane(lane.id).filter(showsUnseenResult).length)
  return counts
})
const unseenAgentResultCount = (laneId: string) => unseenCountByLaneId.value.get(laneId) ?? 0

// Claimed first in BoardView's Escape order: an unhandled Escape leaves the board.
defineExpose({
  cancelDragOnEscape: () => {
    if (!laneDrag.value?.active) return false
    cancelLaneDrag()
    return true
  }
})
</script>

<template>
  <section
    ref="boardElement"
    class="board"
    :class="{
      'board-lane-dragging': laneDrag?.active,
      'board-lane-resizing': laneResize,
      'board-ticket-dragging': draggedTicketId
    }"
    aria-label="Swim lanes"
  >
    <div
      v-if="laneDrag?.active && laneDrag.indicator"
      class="lane-drop-indicator"
      :class="`lane-drop-indicator-${laneDrag.indicator.orientation}`"
      :style="dropIndicatorStyle(laneDrag.indicator)"
      aria-hidden="true"
    />
    <div
      v-for="column in visibleColumns"
      :key="column[0].id"
      class="lane-column"
      :style="{ '--lane-width': `${laneWidth(column[0].id)}px` }"
    >
      <section
        v-for="lane in column"
        :key="lane.id"
        class="lane"
        :data-lane-id="lane.id"
        :class="{
          'lane-unassigned': lane.id === UNASSIGNED_LANE_ID,
          'lane-dragging': laneDrag?.active && laneDrag.laneId === lane.id
        }"
        :style="laneDragStyle(lane.id)"
        @dragover.prevent="trackTicketDrop(lane.id, $event)"
        @dragleave="leaveTicketDrop(lane.id, $event)"
        @drop.prevent="dropOnLane(lane.id, $event)"
        @dblclick.self="emit('newTicket', lane.id)"
        @contextmenu="openLaneMenu(lane.id, $event)"
      >
        <div
          v-if="ticketDrop?.laneId === lane.id"
          class="ticket-drop-indicator"
          :style="{ top: `${ticketDrop.indicatorTop}px` }"
          aria-hidden="true"
        />
        <header
          class="lane-heading"
          :class="{ 'lane-heading-movable': laneCanMove(lane.id) }"
          :tabindex="laneCanMove(lane.id) ? 0 : undefined"
          :aria-keyshortcuts="laneKeyShortcuts(lane.id, column)"
          @dblclick="startTicketDraftFromHeading(lane.id)"
          @pointerdown="startLaneDrag(lane, $event)"
          @pointermove="trackLaneDrag"
          @pointerup="endLaneDrag"
          @pointercancel="cancelLaneDrag"
          @lostpointercapture="cancelLaneDrag"
          @keydown="handleHeadingKey(lane, $event)"
        >
          <h2 @mouseenter="titleOnlyWhenTruncated($event, lane.name)">{{ lane.name }}</h2>
          <span class="lane-count">{{ ticketsInLane(lane.id).length }}</span>
          <span
            v-if="unseenAgentResultCount(lane.id) > 0"
            class="lane-unseen-count"
            role="img"
            :aria-label="`${unseenAgentResultCount(lane.id)} unseen agent results`"
            title="Agent results you haven't opened yet"
          >{{ unseenAgentResultCount(lane.id) }}</span>
          <button
            class="icon-button auto-run-button"
            :title="autoRunTooltip(lane)"
            :aria-label="autoRunLabel(lane)"
            @click="emit('autoRun', lane)"
            @dblclick.stop
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M3 5.5v13a1 1 0 0 0 1.55.83L13 13.2V18.5a1 1 0 0 0 1.55.83l9-6.5a1 1 0 0 0 0-1.66l-9-6.5A1 1 0 0 0 13 5.5v5.3L4.55 4.67A1 1 0 0 0 3 5.5z" />
            </svg>
          </button>
          <button
            class="icon-button"
            title="Lane settings"
            :aria-label="`Lane settings for ${lane.name}`"
            @click="emit('openLane', lane.id)"
            @dblclick.stop
          >
            ⚙
          </button>
        </header>
        <LaneReleaseButton v-if="lane.id === RELEASE_LANE_ID" :project-path="projectPath" @open="emit('release')" />

        <LaneCardList
          v-slot="{ ticket }"
          :tickets="ticketsInLane(lane.id)"
          :render-all="pageFindActive"
          :keep-mounted-id="draggedTicketId"
          @dblclick.self="emit('newTicket', lane.id)"
        >
          <TicketCard
            :ticket="ticket"
            :card-fields="preferences.cardFields"
            :selected="selectedTicketIds.has(ticket.id)"
            :carried="isCarriedBehind(ticket.id)"
            :agent-running="Boolean(store.agentRunning[ticket.id])"
            :full-auto="isFullAuto(ticket, laneOfTicket(ticket))"
            :ready-lane-name="readyLaneNameByTicketId.get(ticket.id)"
            :assignee-name="assigneeName(ticket.assigneeId)"
            @open="emit('openTicket', $event)"
            @toggle-select="emit('toggleSelected', $event)"
            @drag-start="startTicketDrag"
            @drag-end="endTicketDrag"
            @move="moveTicketByKeyboard(ticket, $event)"
            @context-menu="(point, ticketId) => emit('ticketMenu', point, ticketId)"
          />
        </LaneCardList>

        <div
          class="lane-resize-handle"
          role="separator"
          aria-orientation="vertical"
          :aria-label="`Resize ${lane.name}`"
          @pointerdown.prevent="startLaneResize(lane, $event)"
          @pointermove="trackLaneResize"
          @pointerup="endLaneResize"
          @pointercancel="endLaneResize"
        />
      </section>
    </div>

    <!-- Kept (inert) during a lane drag: removing its box would re-center
         every lane under "safe center" the moment the drag starts.
         Unmounting under the pointer fires no mouseleave → reset on unmount. -->
    <div
      v-if="!lanesNarrowed"
      class="lane-add-zone"
      :class="{ shown: addZoneShown }"
      :inert="laneDrag?.active"
      :style="{ width: `${DEFAULT_LANE_WIDTH}px` }"
      @mouseenter="showAddZone"
      @mouseleave="hideAddZoneLater"
      @vue:before-unmount="hideAddZoneNow"
    >
      <button class="lane-add-button" aria-label="Add swim lane" title="Add swim lane" @click="emit('newLane')">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>
      </button>
    </div>
  </section>
</template>
