<script setup lang="ts">
import { useLingeringReveal } from '@/components/board/lingeringReveal'

defineProps<{
  side: 'previous' | 'next'
  label: string
  targetId: string | null
}>()

const emit = defineEmits<{ step: [targetId: string] }>()

const { shown, show, hideLater } = useLingeringReveal()

const CHEVRON_PATH = { previous: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7' }
</script>

<template>
  <div
    class="modal-step-zone"
    :class="[side, { shown }]"
    data-backdrop
    @mouseenter="show"
    @mouseleave="hideLater"
  >
    <button
      v-if="targetId"
      type="button"
      class="modal-step-button"
      :aria-label="label"
      :title="label"
      @click="emit('step', targetId)"
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path :d="CHEVRON_PATH[side]" />
      </svg>
    </button>
  </div>
</template>
