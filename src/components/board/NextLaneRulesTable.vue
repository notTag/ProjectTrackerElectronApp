<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import InfoTip from '@/components/InfoTip.vue'
import { meaningfulNextLaneRules, nextLaneRuleErrors, type NextLaneRule, type SwimLane } from '@/shared/projectTypes'

const props = defineProps<{ rules: NextLaneRule[] | undefined; lanes: SwimLane[] }>()
const emit = defineEmits<{ 'update:rules': [rules: NextLaneRule[] | undefined] }>()

const placeholderRow = (): NextLaneRule => ({ rule: '', laneId: '' })

const copyRows = (rules: NextLaneRule[] | undefined) => (rules ?? []).map((row) => ({ ...row }))
const withPlaceholder = (rows: NextLaneRule[]) => (rows.length ? rows : [placeholderRow()])

const rows = ref(withPlaceholder(copyRows(props.rules)))
watch(
  () => props.rules,
  (rules) => {
    rows.value = withPlaceholder(copyRows(rules))
  }
)

const laneName = (laneId: string) => props.lanes.find((lane) => lane.id === laneId)?.name ?? laneId
const rowErrors = computed(() => nextLaneRuleErrors(rows.value, laneName))

const sameRules = (left: NextLaneRule[], right: NextLaneRule[]) => JSON.stringify(left) === JSON.stringify(right)

function saveRows(nextRows: NextLaneRule[]) {
  rows.value = withPlaceholder(copyRows(nextRows))
  const hasErrors = nextLaneRuleErrors(rows.value, laneName).some(Boolean)
  const savedRules = meaningfulNextLaneRules(rows.value)
  if (hasErrors || sameRules(savedRules, props.rules ?? [])) return
  emit('update:rules', savedRules.length ? copyRows(savedRules) : undefined)
}
function editRow(index: number, edit: Partial<NextLaneRule>) {
  const nextRows = rows.value.map((row, rowIndex) => (rowIndex === index ? { ...row, ...edit } : row))
  saveRows(nextRows)
}
function onRuleChange(index: number, event: Event) {
  const ruleInput = event.target as HTMLTextAreaElement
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
  saveRows([...rows.value, placeholderRow()])
}
</script>

<template>
  <div class="next-lane-rules">
    <p class="field-group-caption">
      Next Lane rules
      <InfoTip
        text="Checked in order; the ticket goes to the first lane whose rule matches. One rule with no text = always go there. No match → the lane's Next Lane."
      />
    </p>
    <div class="next-lane-rules-header" aria-hidden="true">
      <span>Rules</span>
      <span>Next Lane</span>
    </div>
    <template v-for="(row, index) in rows" :key="index">
      <div class="graph-rule next-lane-rule">
        <textarea
          rows="1"
          :value="row.rule"
          :aria-label="`Rule ${index + 1}`"
          :aria-invalid="Boolean(rowErrors[index])"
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
      <span v-if="rowErrors[index]" class="field-hint field-error">{{ rowErrors[index] }}</span>
    </template>
    <button type="button" class="secondary graph-rule-add" @click="addRow">+ Add rule</button>
  </div>
</template>
