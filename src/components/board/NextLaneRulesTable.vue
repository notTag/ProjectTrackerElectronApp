<script setup lang="ts">
import InfoTip from '@/components/InfoTip.vue'
import type { NextLaneRule, SwimLane } from '@/shared/projectTypes'

const props = defineProps<{ rules: NextLaneRule[] | undefined; lanes: SwimLane[] }>()
const emit = defineEmits<{ 'update:rules': [rules: NextLaneRule[] | undefined] }>()

const EMPTY_ROW: NextLaneRule = { rule: '', laneId: '' }

function saveRows(rows: NextLaneRule[]) {
  emit('update:rules', rows.length ? rows : undefined)
}
function editRow(index: number, edit: Partial<NextLaneRule>) {
  const rows = (props.rules ?? []).map((row, rowIndex) => (rowIndex === index ? { ...row, ...edit } : row))
  saveRows(rows)
}
function deleteRow(index: number) {
  saveRows((props.rules ?? []).filter((_, rowIndex) => rowIndex !== index))
}
function addRow() {
  saveRows([...(props.rules ?? []), { ...EMPTY_ROW }])
}
</script>

<template>
  <div class="next-lane-rules">
    <p class="field-group-caption">
      Next Lane rules
      <InfoTip
        text="The agent checks these in order and sends the ticket to the first lane whose rule matches. Ticket rules come before lane rules. No match → Next Lane."
      />
    </p>
    <div v-if="rules?.length" class="next-lane-rules-header" aria-hidden="true">
      <span>Rules</span>
      <span>Next Lane</span>
    </div>
    <div v-for="(row, index) in rules" :key="index" class="graph-rule next-lane-rule">
      <input
        type="text"
        :value="row.rule"
        :aria-label="`Rule ${index + 1}`"
        placeholder="e.g. it's a bug"
        @change="editRow(index, { rule: ($event.target as HTMLInputElement).value })"
      />
      <select
        :value="row.laneId"
        :aria-label="`Next Lane for rule ${index + 1}`"
        @change="editRow(index, { laneId: ($event.target as HTMLSelectElement).value })"
      >
        <option value="">None</option>
        <option v-for="lane in lanes" :key="lane.id" :value="lane.id">{{ lane.name }}</option>
      </select>
      <button
        type="button"
        class="secondary graph-rule-delete"
        :aria-label="`Delete rule ${index + 1}`"
        title="Delete rule"
        @click="deleteRow(index)"
      >×</button>
    </div>
    <button type="button" class="secondary graph-rule-add" @click="addRow">+ Add rule</button>
  </div>
</template>
