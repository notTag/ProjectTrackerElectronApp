<script setup lang="ts">
import { computed } from 'vue'
import { orchestratorPollActive, orchestratorPollMinutes, plural, type OrchestratorPollSettings } from '@/shared/projectTypes'

const props = defineProps<{ settings: OrchestratorPollSettings; idPrefix: string; poller: string; tooltip: string }>()
const emit = defineEmits<{ step: [step: -1 | 1]; setMinutes: [minutes: number] }>()

const polls = computed(() => orchestratorPollActive(props.settings))
const savedMinutes = computed(() => orchestratorPollMinutes(props.settings))
const neverPollsLabel = computed(() => `${props.poller.charAt(0).toUpperCase()}${props.poller.slice(1)} never polls`)

const saveTypedMinutes = (input: HTMLInputElement) => {
  const typedMinutes = input.valueAsNumber
  const isWholeMinutes = Number.isInteger(typedMinutes) && typedMinutes >= 1
  if (isWholeMinutes) emit('setMinutes', typedMinutes)
  else input.value = String(savedMinutes.value)
}
</script>

<template>
  <div class="orchestrator-poll-row">
    <label :id="`${idPrefix}-poll-caption`" :for="polls ? `${idPrefix}-poll-minutes` : undefined">Poll (minutes)</label>
    <div class="poll-stepper" role="group" :aria-labelledby="`${idPrefix}-poll-caption`" :title="tooltip">
      <button type="button" :aria-label="`Decrease ${poller} poll`" :aria-disabled="!polls" @click="emit('step', -1)">−</button>
      <span class="poll-stepper-value">
        <input
          v-if="polls"
          :id="`${idPrefix}-poll-minutes`"
          type="number"
          min="1"
          step="1"
          :value="savedMinutes"
          @change="saveTypedMinutes($event.target as HTMLInputElement)"
          @keydown.esc="($event.target as HTMLInputElement).blur()"
        />
        <span v-else role="img" :aria-label="neverPollsLabel">∞</span>
      </span>
      <span class="poll-stepper-status" aria-live="polite">{{ polls ? plural(savedMinutes, 'minute') : 'Never polls' }}</span>
      <button type="button" :aria-label="`Increase ${poller} poll`" @click="emit('step', 1)">+</button>
    </div>
  </div>
</template>
