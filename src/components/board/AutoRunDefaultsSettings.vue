<script setup lang="ts">
import { computed } from 'vue'
import ModelField from '@/components/ModelField.vue'
import MachineSelect from '@/components/machines/MachineSelect.vue'
import { TERMINAL_TARGETS } from '@/shared/openInTargets'
import { findAgent } from '@/shared/projectTypes'
import {
  HEADLESS_AUTO_RUN_ID,
  withAutoRunDefault,
  withAutoRunDefaultAgent,
  type AutoRunPicks,
  type BoardAutoRunDefaults
} from '@/shared/autoRun'
import { useBoardContext } from './boardContext'

const { agents, autoRunDefaults, preferences, savePreferences } = useBoardContext()

const isHeadless = computed(() => autoRunDefaults.value.terminalId === HEADLESS_AUTO_RUN_ID)
const ticketAgent = computed(() => findAgent(agents.value, autoRunDefaults.value.agentId))
const orchestratorAgentId = computed(() => autoRunDefaults.value.orchestratorAgentId ?? '')
const orchestratorAgent = computed(() => findAgent(agents.value, orchestratorAgentId.value || ticketAgent.value.id))

const saveDefaults = (next: BoardAutoRunDefaults) => savePreferences({ ...preferences.value, autoRunDefaults: next })
const setDefault = (key: keyof AutoRunPicks, value: string) => saveDefaults(withAutoRunDefault(autoRunDefaults.value, key, value))
const setOrchestratorAgent = (agentId: string) => {
  const withAgent = withAutoRunDefault(autoRunDefaults.value, 'orchestratorAgentId', agentId)
  saveDefaults(withAutoRunDefault(withAgent, 'orchestratorModel', ''))
}
const selectedValue = (event: Event) => (event.target as HTMLSelectElement).value
</script>

<template>
  <div class="auto-run-defaults">
    <p class="field-hint">Starting picks for the Auto-Run dialog. A lane's own Auto Run settings override these.</p>
    <div class="auto-run-columns">
      <section class="auto-run-column">
        <p class="eyebrow">Ticket agents</p>
        <label>
          Agent
          <select
            :value="autoRunDefaults.agentId ?? ''"
            @change="saveDefaults(withAutoRunDefaultAgent(autoRunDefaults, selectedValue($event)))"
          >
            <option value="">App default</option>
            <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
          </select>
        </label>
        <label>
          Model
          <ModelField
            :model-value="autoRunDefaults.model ?? ''"
            :agent="ticketAgent"
            placeholder="CLI default"
            @update:model-value="setDefault('model', $event)"
          />
        </label>
        <label>
          Ticket agents run on
          <MachineSelect
            :model-value="autoRunDefaults.machine ?? ''"
            local-label="This Mac"
            @update:model-value="setDefault('machine', $event)"
          />
        </label>
        <label>
          Shell
          <select :value="autoRunDefaults.terminalId ?? ''" @change="setDefault('terminalId', selectedValue($event))">
            <option value="">Open In terminal</option>
            <option v-for="terminal in TERMINAL_TARGETS" :key="terminal.id" :value="terminal.id">{{ terminal.label }}</option>
            <option :value="HEADLESS_AUTO_RUN_ID">Headless</option>
          </select>
        </label>
      </section>
      <section v-if="!isHeadless" class="auto-run-column">
        <p class="eyebrow">Orchestrator</p>
        <label>
          Agent
          <select :value="orchestratorAgentId" @change="setOrchestratorAgent(selectedValue($event))">
            <option value="">Same as ticket agent</option>
            <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
          </select>
        </label>
        <label>
          Model
          <ModelField
            :model-value="autoRunDefaults.orchestratorModel ?? ''"
            :agent="orchestratorAgent"
            :placeholder="orchestratorAgentId ? 'CLI default' : 'Same as ticket model'"
            @update:model-value="setDefault('orchestratorModel', $event)"
          />
        </label>
        <label>
          Machine
          <MachineSelect
            :model-value="autoRunDefaults.orchestratorMachine ?? ''"
            local-label="This Mac"
            @update:model-value="setDefault('orchestratorMachine', $event)"
          />
        </label>
      </section>
    </div>
  </div>
</template>
