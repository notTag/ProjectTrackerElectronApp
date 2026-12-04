<script setup lang="ts">
import { ref, watch } from 'vue'
import InfoTip from '@/components/InfoTip.vue'
import type { NextLaneRule, SwimLane } from '@/shared/projectTypes'

const props = defineProps<{ rules: NextLaneRule[] | undefined; lanes: SwimLane[] }>()
const emit = defineEmits<{ 'update:rules': [rules: NextLaneRule[] | undefined] }>()

const EMPTY_ROW: NextLaneRule = { rule: '', laneId: '' }

const copyRows = (rules: NextLaneRule[] | undefined) => (rules ?? []).map((row) => ({ ...row }))
const rows = ref(copyRows(props.rules))
watch(
  () => props.rules,
  (rules) => {
    rows.value = copyRows(rules)
  }
)

function saveRows(nextRows: NextLaneRule[]) {
  const plainRows = copyRows(nextRows)
  rows.value = plainRows
  emit('update:rules', plainRows.length ? copyRows(plainRows) : undefined)
}
function editRow(index: number, edit: Partial<NextLaneRule>) {
  const nextRows = rows.value.map((row, rowIndex) => (rowIndex === index ? { ...row, ...edit } : row))
  saveRows(nextRows)
}
function onRuleChange(index: number, event: Event) {
  const ruleInput = event.target as HTMLInputElement
  editRow(index, { rule: ruleInput.value })
}
function onLaneChange(index: number, event: Event) {
  const laneSelect = event.target as HTMLSelectElement
  editRow(index, { laneId: laneSelect.value })
}
function deleteRow(index: number) {
  saveRows(rows.value.filter((_, rowIndex) => rowIndex !== index))
}
function addRow() {
  saveRows([...rows.value, { ...EMPTY_ROW }])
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
    <div v-if="rows.length" class="next-lane-rules-header" aria-hidden="true">
      <span>Rules</span>
      <span>Next Lane</span>
    </div>
    <div v-for="(row, index) in rows" :key="index" class="graph-rule next-lane-rule">
      <input
        type="text"
        :value="row.rule"
        :aria-label="`Rule ${index + 1}`"
        placeholder="e.g. it's a bug"
        @change="onRuleChange(index, $event)"
      />
      <select :value="row.laneId" :aria-label="`Next Lane for rule ${index + 1}`" @change="onLaneChange(index, $event)">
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
