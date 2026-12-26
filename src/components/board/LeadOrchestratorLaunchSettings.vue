<script setup lang="ts">
import { computed } from 'vue'
import InfoTip from '@/components/InfoTip.vue'
import ModelField from '@/components/ModelField.vue'
import {
  findAgent,
  knownLeadOrchestratorSettings,
  orchestratorPollActive,
  orchestratorPollMinutes,
  plural,
  steppedOrchestratorPoll,
  type LeadOrchestratorSettings
} from '@/shared/projectTypes'
import { useBoardContext } from './boardContext'
import { contextFileError, markdownFileTip } from './markdownFileField'
import OrchestratorPollStepper from './OrchestratorPollStepper.vue'

const { agents, autoRunDefaults, board, projectPath, store } = useBoardContext()

const settings = computed(() => knownLeadOrchestratorSettings(board.value.leadOrchestratorSettings, agents.value))
const fileError = computed(() => contextFileError(settings.value.orchestratorFilePath))
const boardOrchestratorAgentId = computed(() => autoRunDefaults.value.orchestratorAgentId || autoRunDefaults.value.agentId)
const modelAgent = computed(() => findAgent(agents.value, settings.value.orchestratorAgentId || boardOrchestratorAgentId.value))

const pollTooltip = computed(() => {
  if (!orchestratorPollActive(settings.value)) {
    return 'The Lead orchestrator never polls: it waits for messages from the lane orchestrators.'
  }
  const pollInterval = plural(orchestratorPollMinutes(settings.value), 'minute')
  return `The Lead orchestrator will poll lane orchestrators every ${pollInterval}.`
})

const save = (patch: LeadOrchestratorSettings) => {
  void store.updateLeadOrchestratorSettings(projectPath.value, () => patch)
}

const stepPoll = (step: -1 | 1) => {
  void store.updateLeadOrchestratorSettings(projectPath.value, (saved) => steppedOrchestratorPoll(saved, step))
}

const saveModel = (orchestratorModel: string) => {
  const pinsAgent = orchestratorModel !== '' && !settings.value.orchestratorAgentId
  save(pinsAgent ? { orchestratorAgentId: modelAgent.value.id, orchestratorModel } : { orchestratorModel })
}
</script>

<template>
  <div class="lead-orchestrator-launch-settings">
    <hr />
    <p class="eyebrow">Launch settings</p>
    <p class="field-hint">Used the next time a Lead starts. One that is already running keeps its settings.</p>
    <label for="lead-orchestrator-file">
      <span class="label-with-tip">
        <span id="lead-orchestrator-file-label">Agent Orchestrator markdown file</span>
        <InfoTip :text="markdownFileTip" />
      </span>
      <input
        id="lead-orchestrator-file"
        aria-labelledby="lead-orchestrator-file-label"
        :aria-invalid="fileError ? true : undefined"
        :aria-describedby="fileError ? 'lead-orchestrator-file-error' : undefined"
        class="agent-file-path"
        :value="settings.orchestratorFilePath ?? ''"
        placeholder="/Users/you/Projects/thing/docs/orchestrator.md"
        @change="save({ orchestratorFilePath: ($event.target as HTMLInputElement).value })"
        @keydown.esc="($event.target as HTMLInputElement).blur()"
      />
      <span v-if="fileError" id="lead-orchestrator-file-error" class="field-hint field-error">{{ fileError }}</span>
    </label>
    <div class="field-row">
      <OrchestratorPollStepper
        :settings="settings"
        id-prefix="lead-orchestrator"
        poller="Lead orchestrator"
        :tooltip="pollTooltip"
        @step="stepPoll"
        @set-minutes="save({ orchestratorPollMinutes: $event })"
      />
      <label>
        Agent
        <select
          :value="settings.orchestratorAgentId ?? ''"
          @change="save({ orchestratorAgentId: ($event.target as HTMLSelectElement).value, orchestratorModel: '' })"
        >
          <option value="">Same as ticket agent</option>
          <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
        </select>
      </label>
      <label>
        Model
        <ModelField
          :model-value="settings.orchestratorModel ?? ''"
          :agent="modelAgent"
          :placeholder="settings.orchestratorAgentId ? 'CLI default' : 'Same as ticket model'"
          @update:model-value="saveModel"
        />
      </label>
    </div>
  </div>
</template>

<style scoped>
.lead-orchestrator-launch-settings {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lead-orchestrator-launch-settings > p {
  margin: 0;
}
</style>
