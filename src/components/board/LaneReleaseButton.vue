<script setup lang="ts">
import { computed } from 'vue'
import { laneReleaseLabel, releaseProgressFraction } from '@/shared/release'
import { useReleaseStore } from '@/stores/release'

const props = defineProps<{ projectPath: string }>()
const emit = defineEmits<{ open: [] }>()

const releases = useReleaseStore()
const run = computed(() => releases.runOf(props.projectPath))
const unfinishedRun = computed(() => (run.value?.status === 'released' ? null : run.value))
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
    <span
      v-if="unfinishedRun"
      class="lane-release-progress"
      aria-hidden="true"
      :style="{ transform: `scaleX(${releaseProgressFraction(unfinishedRun)})` }"
    />
  </button>
</template>
