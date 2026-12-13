<script setup lang="ts">
import { computed } from 'vue'
import {
  agentRunBadge,
  checklistProgress,
  isWebUrl,
  pullRequestLabel,
  pullRequestStatusLabel,
  worktreeFolderName,
  type AgentRunBadge,
  type Ticket,
  type TicketCardField
} from '@/shared/projectTypes'
import { currentLaneElapsed, formatDuration } from '@/shared/laneTime'
import { allowKeyRepeat } from '@/keyRepeat'
import { useMachinesStore } from '@/stores/machines'
import { useLaneClock } from './board/laneClock'

const props = defineProps<{
  ticket: Ticket
  cardFields: TicketCardField[]
  selected: boolean
  carried: boolean
  agentRunning: boolean
  fullAuto: boolean
  readyLaneName?: string
  assigneeName: string
}>()

const machines = useMachinesStore()
const worktreeTitle = computed(() => {
  const runMachine = props.ticket.agentRun?.host
  const worktreePath = props.ticket.worktreePath
  return runMachine ? `${worktreePath} · last run on ${machines.labelOf(runMachine)}` : worktreePath
})

const emit = defineEmits<{
  open: [ticketId: string]
  'toggle-select': [ticketId: string]
  'drag-start': [event: DragEvent, ticketId: string]
  'drag-end': []
  move: [direction: 'up' | 'down']
  'context-menu': [point: { x: number; y: number }, ticketId: string]
}>()

const openContextMenuAt = (x: number, y: number) => emit('context-menu', { x, y }, props.ticket.id)

const isContextMenuKey = (event: KeyboardEvent) => event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')

const openContextMenuFromKeyboard = (card: HTMLElement) => {
  const cardBounds = card.getBoundingClientRect()
  openContextMenuAt(cardBounds.left + 16, cardBounds.top + 16)
}

const ARROW_DIRECTIONS: Record<string, 'up' | 'down'> = { ArrowUp: 'up', ArrowDown: 'down' }

const handleCardKey = (event: KeyboardEvent) => {
  if (event.target !== event.currentTarget) return
  if (isContextMenuKey(event)) {
    event.preventDefault()
    if (!event.repeat) openContextMenuFromKeyboard(event.currentTarget as HTMLElement)
    return
  }
  const direction = ARROW_DIRECTIONS[event.key]
  if (event.altKey && direction) {
    event.preventDefault()
    if (allowKeyRepeat(event, 'move-card')) emit('move', direction)
    return
  }
  const opensCard = event.key === 'Enter' || event.key === ' '
  if (!opensCard) return
  event.preventDefault()
  if (!event.repeat) emit('open', props.ticket.id)
}

const AGENT_BADGES: Record<AgentRunBadge, { className: string; label: string; glyph?: string }> = {
  running: { className: 'agent-status-running', label: 'Agent running' },
  succeeded: { className: 'agent-status-done', label: 'Agent succeeded', glyph: '✓' },
  failed: { className: 'agent-status-failed', label: 'Agent failed', glyph: '✕' },
  blocked: { className: 'agent-status-blocked', label: 'Blocked', glyph: '!' },
  interrupted: { className: 'agent-status-interrupted', label: 'Interrupted', glyph: '⏸' }
}

const agentBadge = computed(() => {
  const badge = agentRunBadge(props.ticket, props.agentRunning)
  return badge ? AGENT_BADGES[badge] : null
})

const checklist = computed(() => checklistProgress(props.ticket.checklist))

const showsField = (field: TicketCardField) => props.cardFields.includes(field)

const laneClock = useLaneClock()
const timeInLane = computed(() => {
  const elapsedMs = currentLaneElapsed(props.ticket.laneVisits ?? [], props.ticket.laneId, laneClock.value)
  return elapsedMs === undefined ? undefined : formatDuration(elapsedMs)
})
const showsLaneTime = computed(() => showsField('laneTime') && timeInLane.value !== undefined)
</script>

<template>
  <article
    class="ticket"
    :data-ticket-id="ticket.id"
    :class="{ 'ticket-carried': carried }"
    draggable="true"
    tabindex="0"
    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Shift+F10"
    @keydown="handleCardKey"
    @dragstart="emit('drag-start', $event, ticket.id)"
    @dragend="emit('drag-end')"
    @click="emit('open', ticket.id)"
    @contextmenu.prevent="openContextMenuAt($event.clientX, $event.clientY)"
  >
    <input
      type="checkbox"
      class="ticket-select"
      :checked="selected"
      :aria-label="`Select #${ticket.number} (run / move)`"
      title="Select (run / move)"
      @click.stop
      @change="emit('toggle-select', ticket.id)"
    />
    <h3>
      <span
        v-if="agentBadge"
        :class="['agent-status', agentBadge.className]"
        role="img"
        :aria-label="agentBadge.label"
        :title="agentBadge.label"
      >{{ agentBadge.glyph }}</span>
      <span v-if="showsField('number')" class="ticket-number">#{{ ticket.number }}</span>
      {{ ticket.title }}
      <span
        v-if="fullAuto"
        class="full-auto-badge"
        title="Full auto: the next lane's agent starts when this one moves the ticket on"
      >auto</span>
      <span
        v-if="readyLaneName"
        class="full-auto-badge ready-badge"
        :title="`Move rules and checklist pass; ready to move to ${readyLaneName}`"
      >ready → {{ readyLaneName }}</span>
    </h3>
    <p v-if="showsField('description') && ticket.description" class="ticket-preview">
      {{ ticket.description }}
    </p>
    <p v-if="showsField('assignee') && ticket.assigneeId" class="ticket-assignee">
      {{ assigneeName }}
    </p>
    <ul v-if="showsField('labels') && ticket.labels?.length" class="ticket-labels">
      <li v-for="label in ticket.labels" :key="label">{{ label }}</li>
    </ul>
    <p
      v-if="
        (showsField('checklist') && ticket.checklist?.length) ||
        (showsField('branch') && ticket.branchName) ||
        (showsField('worktree') && ticket.worktreePath) ||
        (showsField('version') && ticket.version) ||
        (showsField('pullRequest') && isWebUrl(ticket.pullRequestUrl)) ||
        showsLaneTime
      "
      class="ticket-meta"
    >
      <span v-if="showsLaneTime" class="ticket-lane-time" title="Time in this lane">◷ {{ timeInLane }}</span>
      <span v-if="showsField('checklist') && ticket.checklist?.length">
        ☑ {{ checklist.done }}/{{ checklist.total }}
      </span>
      <span v-if="showsField('branch') && ticket.branchName" class="ticket-branch">
        ⑂ {{ ticket.branchName }}
      </span>
      <span
        v-if="showsField('worktree') && ticket.worktreePath"
        class="ticket-branch"
        :title="worktreeTitle"
      >
        ⌂ {{ worktreeFolderName(ticket.worktreePath) }}
      </span>
      <span v-if="showsField('version') && ticket.version" class="ticket-branch">v{{ ticket.version }}</span>
      <a
        v-if="showsField('pullRequest') && isWebUrl(ticket.pullRequestUrl)"
        :href="ticket.pullRequestUrl"
        target="_blank"
        draggable="false"
        @click.stop
      >
        <span
          v-if="ticket.pullRequestState"
          class="pull-request-dot"
          :data-state="ticket.pullRequestState"
          :title="pullRequestStatusLabel(ticket.pullRequestState)"
        ></span>
        {{ pullRequestLabel(ticket.pullRequestUrl) }} ↗
      </a>
    </p>
  </article>
</template>
