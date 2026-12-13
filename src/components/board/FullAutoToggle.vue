<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{ pressed: boolean; explanation: string }>()
defineEmits<{ toggle: [] }>()

const explanationId = useId()
const stateLabel = computed(() => (props.pressed ? 'On' : 'Off'))
const stateDot = computed(() => (props.pressed ? '●' : '○'))
const stateHint = computed(() =>
  props.pressed ? 'Full auto is ON — click to turn off.' : 'Full auto is OFF — click to turn on.'
)
const tooltip = computed(() => `${stateHint.value}\n\n${props.explanation}`)
</script>

<template>
  <button
    type="button"
    class="full-auto-toggle"
    :aria-pressed="pressed"
    :title="tooltip"
    :aria-describedby="explanationId"
    @click="$emit('toggle')"
  >
    <span aria-hidden="true">{{ stateDot }}</span>
    Full auto: {{ stateLabel }}
    <span :id="explanationId" hidden>{{ explanation }}</span>
  </button>
</template>
