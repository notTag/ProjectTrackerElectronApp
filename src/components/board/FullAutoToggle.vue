<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ pressed: boolean; explanation: string }>()
defineEmits<{ toggle: [] }>()

const explanationId = useId()
</script>

<template>
  <button
    type="button"
    class="full-auto-toggle"
    :aria-pressed="pressed"
    :title="explanation"
    :aria-describedby="explanationId"
    @click="$emit('toggle')"
  >
    Full auto
    <span :id="explanationId" hidden>{{ explanation }}</span>
  </button>
</template>
