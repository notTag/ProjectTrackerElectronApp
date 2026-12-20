<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { makeRuleGlobal, makeRuleLaneOnly, moveRule, promptRules, rulesToPrompt, type ScopedRules } from '@/shared/projectTypes'
import GlobeIcon from '@/components/icons/GlobeIcon.vue'

type RuleGroup = 'global' | 'lane'
interface RuleRow {
  group: RuleGroup
  groupIndex: number
  text: string
}

const props = withDefaults(defineProps<{ prompt: string; label: string; globalRules?: string[]; offersGlobalRules?: boolean }>(), {
  globalRules: () => [],
  offersGlobalRules: true
})
const emit = defineEmits<{ save: [prompt: string]; draft: [prompt: string]; saveGlobal: [rules: string[]] }>()

const laneRules = computed(() => promptRules(props.prompt))
const savedGlobalRules = ref([...props.globalRules])
watch(() => JSON.stringify(props.globalRules), () => { savedGlobalRules.value = [...props.globalRules] })
const rulesOf = (group: RuleGroup) => (group === 'global' ? savedGlobalRules.value : laneRules.value)
const rowsOf = (group: RuleGroup): RuleRow[] => rulesOf(group).map((text, groupIndex) => ({ group, groupIndex, text }))
const rows = computed(() => [...rowsOf('global'), ...rowsOf('lane')])
const showsGroupLabels = computed(() => savedGlobalRules.value.length > 0)

const isAddingRule = ref(false)
const draggingIndex = ref<number | null>(null)
const dropTargetIndex = ref<number | null>(null)
const handleIndexToFocus = ref<number | null>(null)
const vFocusWhen = {
  mounted(element: HTMLElement, binding: { value: boolean }) {
    if (binding.value) element.focus()
  }
}

const keptRules = (rules: string[]) => rules.map(rule => rule.trim()).filter(Boolean)
const promptFromRules = (rules: string[]) => rulesToPrompt(keptRules(rules))

const unsavedGlobalEdit = ref<{ groupIndex: number; text: string } | null>(null)
function saveGlobalRules(rules: string[]) {
  unsavedGlobalEdit.value = null
  const nextGlobalRules = keptRules(rules)
  savedGlobalRules.value = nextGlobalRules
  emit('saveGlobal', nextGlobalRules)
}
function saveGroup(group: RuleGroup, rules: string[]) {
  if (group === 'global') saveGlobalRules(rules)
  else emit('save', promptFromRules(rules))
}
function saveScopedRules({ globalRules, laneRules }: ScopedRules) {
  saveGroup('global', globalRules)
  saveGroup('lane', laneRules)
}
function rulesWithEdit(row: RuleRow, text: string) {
  const editedRules = [...rulesOf(row.group)]
  editedRules[row.groupIndex] = text
  return editedRules
}
function editRule(row: RuleRow, text: string) {
  saveGroup(row.group, rulesWithEdit(row, text))
}
function draftRuleEdit(row: RuleRow, text: string) {
  if (row.group === 'global') unsavedGlobalEdit.value = { groupIndex: row.groupIndex, text }
  else emit('draft', promptFromRules(rulesWithEdit(row, text)))
}
onBeforeUnmount(() => {
  const edit = unsavedGlobalEdit.value
  if (!edit || savedGlobalRules.value[edit.groupIndex] === edit.text) return
  const editedRules = [...savedGlobalRules.value]
  editedRules[edit.groupIndex] = edit.text
  saveGlobalRules(editedRules)
})
function draftNewRule(text: string) {
  emit('draft', promptFromRules([...laneRules.value, text]))
}
function deleteRule(row: RuleRow) {
  const remainingRules = rulesOf(row.group).filter((_, ruleIndex) => ruleIndex !== row.groupIndex)
  saveGroup(row.group, remainingRules)
}
function addRule(text: string) {
  isAddingRule.value = false
  if (text.trim()) saveGroup('lane', [...laneRules.value, text])
}
function toggleGlobal(row: RuleRow) {
  const scopedRules = { globalRules: savedGlobalRules.value, laneRules: laneRules.value }
  const toggle = row.group === 'global' ? makeRuleLaneOnly : makeRuleGlobal
  saveScopedRules(toggle(scopedRules, row.groupIndex))
}
const globeLabel = (row: RuleRow, index: number) =>
  row.group === 'global' ? `Make rule ${index + 1} lane-only` : `Make rule ${index + 1} global`
const globeTitle = (row: RuleRow) => (row.group === 'global' ? 'Global: applies to every lane' : 'Apply to every lane')

const sharesGroup = (fromIndex: number, toIndex: number) => rows.value[fromIndex]?.group === rows.value[toIndex]?.group

function reorderRule(fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex || !sharesGroup(fromIndex, toIndex)) return
  const fromRow = rows.value[fromIndex]
  const toRow = rows.value[toIndex]
  saveGroup(fromRow.group, moveRule(rulesOf(fromRow.group), fromRow.groupIndex, toRow.groupIndex))
}
function startRuleDrag(index: number, event: DragEvent) {
  draggingIndex.value = index
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  const ruleRow = (event.currentTarget as HTMLElement).parentElement
  if (ruleRow) event.dataTransfer.setDragImage(ruleRow, 0, 0)
}
function endRuleDrag() {
  draggingIndex.value = null
  dropTargetIndex.value = null
}
function dragOverRule(index: number, event: DragEvent) {
  const fromIndex = draggingIndex.value
  if (fromIndex === null || !sharesGroup(fromIndex, index)) return
  event.preventDefault()
  dropTargetIndex.value = index
}
function dropRule(index: number, event: DragEvent) {
  const fromIndex = draggingIndex.value
  if (fromIndex === null) return
  event.preventDefault()
  endRuleDrag()
  reorderRule(fromIndex, index)
}
function dropIndicatorClass(index: number) {
  const fromIndex = draggingIndex.value
  if (fromIndex === null || dropTargetIndex.value !== index || fromIndex === index) return undefined
  return fromIndex > index ? 'drop-before' : 'drop-after'
}
const ruleStepByKey: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 }
function moveRuleByKey(index: number, event: KeyboardEvent) {
  const step = ruleStepByKey[event.key]
  if (!step) return
  event.preventDefault()
  const targetIndex = index + step
  const isSameText = rows.value[targetIndex]?.text === rows.value[index].text
  if (!sharesGroup(index, targetIndex) || isSameText) return
  handleIndexToFocus.value = targetIndex
  reorderRule(index, targetIndex)
}

function commitOnEnter(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  ;(event.target as HTMLTextAreaElement).blur()
}
</script>

<template>
  <div class="prompt-rules">
    <template v-for="(row, index) in rows" :key="`${row.group}:${row.groupIndex}:${row.text}`">
      <p v-if="showsGroupLabels && row.groupIndex === 0" class="rule-group-label">
        {{ row.group === 'global' ? 'Global · all lanes' : 'This lane' }}
      </p>
      <div
        class="graph-rule"
        :class="dropIndicatorClass(index)"
        @dragover="dragOverRule(index, $event)"
        @dragleave="dropTargetIndex = null"
        @drop="dropRule(index, $event)"
      >
        <button
          v-focus-when="handleIndexToFocus === index"
          type="button"
          class="secondary graph-rule-handle"
          draggable="true"
          :aria-label="`Reorder rule ${index + 1}`"
          title="Drag or use arrow keys to reorder"
          @dragstart="startRuleDrag(index, $event)"
          @dragend="endRuleDrag"
          @keydown="moveRuleByKey(index, $event)"
          @focus="handleIndexToFocus = null"
        >☰</button>
        <textarea
          rows="1"
          :value="row.text"
          :aria-label="`${label} rule ${index + 1}`"
          @keydown="commitOnEnter"
          @input="draftRuleEdit(row, ($event.target as HTMLTextAreaElement).value)"
          @change="editRule(row, ($event.target as HTMLTextAreaElement).value)"
        />
        <div class="graph-rule-controls">
          <button type="button" class="secondary graph-rule-delete" :aria-label="`Delete rule ${index + 1}`" title="Delete rule" @click="deleteRule(row)">×</button>
          <button
            v-if="offersGlobalRules"
            type="button"
            class="secondary graph-rule-globe"
            :aria-pressed="row.group === 'global'"
            :aria-label="globeLabel(row, index)"
            :title="globeTitle(row)"
            @click="toggleGlobal(row)"
          ><GlobeIcon /></button>
        </div>
      </div>
    </template>
    <p v-if="!rows.length && !isAddingRule">No rules yet</p>
    <div v-if="isAddingRule" class="graph-rule">
      <textarea
        v-focus-when="true"
        rows="1"
        :aria-label="`New ${label} rule`"
        @keydown="commitOnEnter"
        @input="draftNewRule(($event.target as HTMLTextAreaElement).value)"
        @blur="addRule(($event.target as HTMLTextAreaElement).value)"
      />
    </div>
    <button v-else type="button" class="secondary graph-rule-add" @click="isAddingRule = true">+ Add rule</button>
  </div>
</template>
