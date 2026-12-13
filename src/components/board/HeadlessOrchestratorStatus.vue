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
  <details v-if="run" class="modal-section headless-orchestrator" :class="`is-${run.status}`">
    <summary class="eyebrow">Headless orchestrator</summary>
    <div class="modal-section-body">
      <p class="headless-orchestrator-status">
        <span class="headless-orchestrator-label">{{ run.sessionName }} · {{ STATUS_LABELS[run.status] }}</span>
        <button v-if="isRunning" class="secondary" :disabled="stopping" @click="stop">Stop</button>
        <button v-else class="secondary" @click="dismiss">Dismiss</button>
      </p>
      <pre class="headless-orchestrator-output">{{ run.output }}</pre>
    </div>
  </details>
</template>

<style scoped>
.headless-orchestrator-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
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
