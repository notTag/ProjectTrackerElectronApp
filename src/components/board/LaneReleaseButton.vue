<script setup lang="ts">
import { computed } from 'vue'
import { laneReleaseLabel } from '@/shared/release'
import { useReleaseStore } from '@/stores/release'

const props = defineProps<{ projectPath: string }>()
const emit = defineEmits<{ open: [] }>()

const releases = useReleaseStore()
const run = computed(() => releases.runOf(props.projectPath))
</script>

<template>
  <button
    v-if="releases.availableByProject[projectPath]"
    class="secondary lane-release"
    :class="{ 'is-failed': run?.status === 'failed' }"
    @click="emit('open')"
    @dblclick.stop
    @pointerdown.stop
  >
    {{ laneReleaseLabel(run) }}
  </button>
</template>
