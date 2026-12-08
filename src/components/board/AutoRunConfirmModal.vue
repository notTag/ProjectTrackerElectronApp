<script lang="ts">
export type AutoRunPicks = {
  agentId: string
  model: string
  // '' = same as the ticket agent, matching an absent lane.orchestratorAgentId.
  orchestratorAgentId: string
  orchestratorModel: string
  terminalId: string
  machine: string
  orchestratorMachine: string
}

export const HEADLESS_AUTO_RUN_ID = 'headless'
</script>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ModelField from '@/components/ModelField.vue'
import MachineSelect from '@/components/machines/MachineSelect.vue'
import RemotePathField from '@/components/machines/RemotePathField.vue'
import { TERMINAL_TARGETS } from '@/shared/openInTargets'
import {
  autoRunUsesWorktrees,
  effectiveMachine,
  findAgent,
  isRemoteMachine,
  LOCAL_MACHINE,
  type SwimLane,
  type Ticket
} from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import { useBoardContext } from './boardContext'

const props = defineProps<{ lane: SwimLane; tickets: Ticket[] }>()
const emit = defineEmits<{ close: []; confirm: [picks: AutoRunPicks] }>()

const { agents, autoRunTerminal, projectPath } = useBoardContext()
const machines = useMachinesStore()

// The button only asks; the dialog starts on the lane's defaults and lets this
// one run pick a different agent or terminal without changing the lane.
const laneAgent = findAgent(agents.value, props.lane.autoRunAgentId)
const agentId = ref(laneAgent.id)
const model = ref(props.lane.autoRunModel || laneAgent.defaultModel || '')
const orchestratorAgentId = ref(props.lane.orchestratorAgentId ?? '')
const orchestratorModel = ref(props.lane.orchestratorModel ?? '')
const terminalId = ref(autoRunTerminal(props.lane).id)
const isHeadless = computed(() => terminalId.value === HEADLESS_AUTO_RUN_ID)
const ticketCount = computed(() => props.tickets.length)
const runTitle = computed(() =>
  ticketCount.value === 1 ? 'Run 1 ticket agent' : `Run ${ticketCount.value} ticket agents, one per ticket`
)

const laneMachine = ref(effectiveMachine({}, props.lane))
const orchestratorMachine = ref(props.lane.orchestratorHost ?? LOCAL_MACHINE)
const runLane = computed(() => ({ autoRunHost: laneMachine.value }))
const machineOf = (ticket: Ticket) => effectiveMachine(ticket, runLane.value)
const orchestratorMachinesInRun = computed(() => (isHeadless.value ? [] : [orchestratorMachine.value]))
const remoteMachinesInRun = computed(() => {
  const ticketMachines = props.tickets.map(machineOf)
  const machinesInRun = new Set([...ticketMachines, ...orchestratorMachinesInRun.value])
  return [...machinesInRun].filter(isRemoteMachine)
})
const ticketOverrides = computed(() =>
  props.tickets
    .filter((ticket) => machineOf(ticket) !== laneMachine.value)
    .map((ticket) => `#${ticket.number} runs on ${machines.labelOf(machineOf(ticket))}`)
)
const runBlockers = computed(() =>
  remoteMachinesInRun.value.flatMap((machineRef) => machines.launchBlocker(projectPath.value, machineRef) ?? [])
)
const pathFieldErrors = computed(() =>
  remoteMachinesInRun.value.map((machineRef) => machines.remotePathSaveBlocker(projectPath.value, machineRef))
)
const blockersOutsidePathFields = computed(() => runBlockers.value.filter((blocker) => !pathFieldErrors.value.includes(blocker)))
const machinesReady = computed(() => machines.loaded || remoteMachinesInRun.value.length === 0)
const canRun = computed(() => machinesReady.value && runBlockers.value.length === 0)

onMounted(() => void machines.loadOnce().catch(() => undefined))

const placementHint = computed(() => {
  const usesWorktrees = autoRunUsesWorktrees(props.lane)
  const onMachine = isRemoteMachine(laneMachine.value) ? ` on ${machines.labelOf(laneMachine.value)}` : ''
  if (usesWorktrees) return `Each runs in .worktrees/tN${onMachine} on its own branch, cut from freshly fetched main.`
  return `All run in the project directory${onMachine}, on whatever branch it has checked out.`
})

const changeAgent = () => {
  const agent = findAgent(agents.value, agentId.value)
  model.value = agent.defaultModel ?? ''
  if (!orchestratorAgentId.value) orchestratorModel.value = ''
}

const confirm = () =>
  emit('confirm', {
    agentId: agentId.value,
    model: model.value,
    orchestratorAgentId: orchestratorAgentId.value,
    orchestratorModel: orchestratorModel.value,
    terminalId: terminalId.value,
    machine: laneMachine.value,
    orchestratorMachine: isHeadless.value ? LOCAL_MACHINE : orchestratorMachine.value
  })
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section class="modal auto-run-modal" :class="{ 'is-two-column': !isHeadless }" role="alertdialog" aria-labelledby="auto-run-confirm-question">
      <p class="eyebrow">Auto Run · {{ lane.name }}</p>
      <p id="auto-run-confirm-question" class="auto-run-title">{{ runTitle }}</p>
      <div class="auto-run-columns">
        <section class="auto-run-column">
          <p class="eyebrow">Ticket agents</p>
          <label>
            Agent
            <select v-model="agentId" @change="changeAgent">
              <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
            </select>
          </label>
          <label>
            Model
            <ModelField v-model="model" :agent="findAgent(agents, agentId)" placeholder="CLI default" />
          </label>
          <label>
            Ticket agents run on
            <MachineSelect v-model="laneMachine" />
          </label>
          <ul v-if="ticketOverrides.length" class="field-hint auto-run-machine-overrides">
            <li v-for="override in ticketOverrides" :key="override">{{ override }}</li>
          </ul>
          <label>
            Each {{ isHeadless ? 'runs' : 'opens in its own' }}
            <span class="auto-run-shell">
              <select v-model="terminalId" aria-label="Shell">
                <option v-for="terminal in TERMINAL_TARGETS" :key="terminal.id" :value="terminal.id">
                  {{ terminal.label }}
                </option>
                <option :value="HEADLESS_AUTO_RUN_ID">Headless</option>
              </select>
              {{ isHeadless ? 'in the background.' : 'tab.' }}
            </span>
          </label>
          <p class="field-hint">{{ placementHint }}</p>
        </section>
        <section v-if="!isHeadless" class="auto-run-column">
          <p class="eyebrow">Orchestrator</p>
          <label>
            Agent
            <select v-model="orchestratorAgentId" @change="orchestratorModel = ''">
              <option value="">Same as ticket agent</option>
              <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
            </select>
          </label>
          <label>
            Model
            <ModelField
              v-model="orchestratorModel"
              :agent="findAgent(agents, orchestratorAgentId || agentId)"
              :placeholder="orchestratorAgentId ? 'CLI default' : 'Same as ticket model'"
            />
          </label>
          <label>
            Machine
            <MachineSelect v-model="orchestratorMachine" />
          </label>
        </section>
      </div>
      <div class="auto-run-launch-checks">
        <RemotePathField
          v-for="machineRef in remoteMachinesInRun"
          :key="machineRef"
          :project-path="projectPath"
          :machine-ref="machineRef"
        />
        <p v-if="remoteMachinesInRun.length" class="field-hint">A remote repo path that doesn't exist yet is cloned from origin first.</p>
        <p v-for="blocker in blockersOutsidePathFields" :key="blocker" class="field-hint field-error">{{ blocker }}</p>
      </div>
      <div class="modal-actions">
        <button class="secondary" @click="emit('close')">Cancel</button>
        <button :disabled="!canRun" @click="confirm">Run</button>
      </div>
    </section>
  </div>
</template>
