<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  workflowLanes,
  type ProjectBoard,
  type Ticket,
  type WorkflowMoveSkipReason,
  type WorkflowMoveSplit,
  type WorkflowSummary
} from '@/shared/projectTypes'

const props = defineProps<{
  board: ProjectBoard
  workflow: WorkflowSummary
  tickets: Ticket[]
  skipped: WorkflowMoveSplit['skipped']
}>()
const emit = defineEmits<{ confirm: [laneId: string]; cancel: [] }>()

const lanes = computed(() => workflowLanes(props.board, props.workflow))
const laneId = ref(lanes.value[0]?.id ?? '')

const movedSubject = computed(() => {
  const ticketCount = props.tickets.length + props.skipped.length
  if (ticketCount !== 1) return `${ticketCount} tickets`
  const [onlyTicket] = [...props.tickets, ...props.skipped.map((skip) => skip.ticket)]
  return `#${onlyTicket.number}`
})

const SKIP_REASON_LABELS: Record<WorkflowMoveSkipReason, string> = {
  holdsTicketLane: 'already in this workflow',
  agentRunning: 'agent running'
}

const skipSummary = computed(() => {
  if (props.skipped.length === 0) return ''
  const reasonCounts = new Map<WorkflowMoveSkipReason, number>()
  for (const { reason } of props.skipped) {
    const previousCount = reasonCounts.get(reason) ?? 0
    reasonCounts.set(reason, previousCount + 1)
  }
  const reasonParts = [...reasonCounts].map(([reason, count]) => `${count} ${SKIP_REASON_LABELS[reason]}`)
  return `${props.skipped.length} skipped: ${reasonParts.join(', ')}`
})

const canMove = computed(() => props.tickets.length > 0 && Boolean(laneId.value))

const laneSelect = ref<HTMLSelectElement | null>(null)
onMounted(() => laneSelect.value?.focus())
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('cancel')">
    <section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="workflow-move-title">
      <h2 id="workflow-move-title">Move {{ movedSubject }} to {{ workflow.name }}?</h2>
      <label>
        Lane
        <select ref="laneSelect" v-model="laneId">
          <option v-for="lane in lanes" :key="lane.id" :value="lane.id">{{ lane.name }}</option>
        </select>
      </label>
      <p v-if="skipSummary" class="field-hint workflow-move-skips">{{ skipSummary }}</p>
      <div class="modal-actions">
        <button type="button" class="secondary" @click="emit('cancel')">Cancel</button>
        <button type="button" :disabled="!canMove" @click="emit('confirm', laneId)">Move</button>
      </div>
    </section>
  </div>
</template>
