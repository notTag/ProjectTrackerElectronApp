<script setup lang="ts">
import { computed, ref } from 'vue'
import type { HeadlessOrchestratorStatus } from '@/shared/autoRun'
import { useBoardContext } from './boardContext'

const props = defineProps<{ laneId: string }>()

const { store, projectPath } = useBoardContext()

const STATUS_LABELS: Record<HeadlessOrchestratorStatus, string> = {
  running: 'running',
  failed: 'failed to start',
  stopped: 'stopped',
  ended: 'ended'
}

const run = computed(() => store.headlessOrchestratorRun(projectPath.value, props.laneId))
const isRunning = computed(() => run.value?.status === 'running')
const stopping = ref(false)

const stop = async () => {
  stopping.value = true
  try {
    await store.stopHeadlessOrchestrator(projectPath.value, props.laneId)
  } finally {
    stopping.value = false
  }
}

const dismiss = () => store.saveHeadlessOrchestratorRun(projectPath.value, props.laneId, undefined)
</script>

<template>
  <details v-if="run" class="headless-orchestrator" :class="`is-${run.status}`">
    <summary>
      <span class="headless-orchestrator-label">Headless orchestrator {{ STATUS_LABELS[run.status] }}</span>
      <button v-if="isRunning" class="secondary" :disabled="stopping" @click.prevent="stop">Stop</button>
      <button v-else class="icon-button" title="Dismiss" aria-label="Dismiss headless orchestrator status" @click.prevent="dismiss">✕</button>
    </summary>
    <p class="field-hint">{{ run.sessionName }}</p>
    <pre class="headless-orchestrator-output">{{ run.output }}</pre>
  </details>
</template>

<style scoped>
.headless-orchestrator {
  margin: 0 0.5rem 0.5rem;
  font-size: 0.8rem;
}

.headless-orchestrator summary {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.headless-orchestrator-label {
  flex: 1;
}

.headless-orchestrator.is-failed .headless-orchestrator-label {
  color: var(--danger, #c0392b);
}

.headless-orchestrator-output {
  max-height: 12rem;
  overflow: auto;
  white-space: pre-wrap;
}
</style>
