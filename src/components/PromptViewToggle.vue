<script setup lang="ts">
type PromptView = 'text' | 'rules'

defineProps<{ label: string }>()
const view = defineModel<PromptView>({ required: true })
const emit = defineEmits<{ beforeSwitch: [] }>()

const viewOptions: { value: PromptView; name: string }[] = [
  { value: 'text', name: 'Text' },
  { value: 'rules', name: 'Rules' }
]

function switchTo(nextView: PromptView) {
  if (view.value === nextView) return
  emit('beforeSwitch')
  view.value = nextView
}
</script>

<template>
  <span class="prompt-view-toggle" role="group" :aria-label="`${label} view`">
    <button
      v-for="option in viewOptions"
      :key="option.value"
      type="button"
      class="secondary"
      :aria-pressed="view === option.value"
      @click="switchTo(option.value)"
    >{{ option.name }}</button>
  </span>
</template>
