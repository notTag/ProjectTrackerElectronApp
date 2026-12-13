<script setup lang="ts">
import { computed, ref } from 'vue'
import { allowKeyRepeat } from '@/keyRepeat'
import { moveRule, promptRules, rulesToPrompt } from '@/shared/projectTypes'

const props = defineProps<{ prompt: string; label: string }>()
const emit = defineEmits<{ save: [prompt: string]; draft: [prompt: string] }>()

const rules = computed(() => promptRules(props.prompt))
const isAddingRule = ref(false)
const draggingIndex = ref<number | null>(null)
const dropTargetIndex = ref<number | null>(null)
const handleIndexToFocus = ref<number | null>(null)
const vFocusWhen = {
  mounted(element: HTMLElement, binding: { value: boolean }) {
    if (binding.value) element.focus()
  }
}

function promptFromRules(nextRules: string[]) {
  const keptRules = nextRules.map(rule => rule.trim()).filter(Boolean)
  return rulesToPrompt(keptRules)
}
function saveRules(nextRules: string[]) {
  emit('save', promptFromRules(nextRules))
}
function rulesWithEdit(index: number, text: string) {
  const editedRules = [...rules.value]
  editedRules[index] = text
  return editedRules
}
function editRule(index: number, text: string) {
  saveRules(rulesWithEdit(index, text))
}
function draftRuleEdit(index: number, text: string) {
  emit('draft', promptFromRules(rulesWithEdit(index, text)))
}
function draftNewRule(text: string) {
  emit('draft', promptFromRules([...rules.value, text]))
}
function deleteRule(index: number) {
  const remainingRules = rules.value.filter((_, ruleIndex) => ruleIndex !== index)
  saveRules(remainingRules)
}
function addRule(text: string) {
  isAddingRule.value = false
  if (text.trim()) saveRules([...rules.value, text])
}

function reorderRule(fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex) return
  saveRules(moveRule(rules.value, fromIndex, toIndex))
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
  if (draggingIndex.value === null) return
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
  if (!allowKeyRepeat(event, 'move-prompt-rule')) return
  const targetIndex = index + step
  const isSameText = rules.value[targetIndex] === rules.value[index]
  if (targetIndex < 0 || targetIndex >= rules.value.length || isSameText) return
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
    <div
      v-for="(rule, index) in rules"
      :key="`${index}:${rule}`"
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
        :value="rule"
        :aria-label="`${label} rule ${index + 1}`"
        @keydown="commitOnEnter"
        @input="draftRuleEdit(index, ($event.target as HTMLTextAreaElement).value)"
        @change="editRule(index, ($event.target as HTMLTextAreaElement).value)"
      />
      <button type="button" class="secondary graph-rule-delete" :aria-label="`Delete rule ${index + 1}`" title="Delete rule" @click="deleteRule(index)">×</button>
    </div>
    <p v-if="!rules.length && !isAddingRule">No rules yet</p>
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
