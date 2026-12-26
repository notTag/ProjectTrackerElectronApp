<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ModelField from '@/components/ModelField.vue'
import MachineSelect from '@/components/machines/MachineSelect.vue'
import RemotePathField from '@/components/machines/RemotePathField.vue'
import { TERMINAL_TARGETS } from '@/shared/openInTargets'
import {
  autoRunUsesWorktrees,
  canAutoApprove,
  canRunInBackground,
  effectiveMachine,
  findAgent,
  isRemoteMachine,
  knownLeadOrchestratorSettings,
  leadOrchestratorTabTitle,
  type SwimLane,
  type Ticket
} from '@/shared/projectTypes'
import { HEADLESS_AUTO_RUN_ID, autoRunStartPicks, type AutoRunChoice } from '@/shared/autoRun'
import { useMachinesStore } from '@/stores/machines'
import { useBoardContext } from './boardContext'

const props = defineProps<{ lane: SwimLane; tickets: Ticket[]; startsOrchestratorOnly?: boolean }>()
const emit = defineEmits<{ close: []; confirm: [choice: AutoRunChoice] }>()

const { agents, autoRunDefaults, board, openInStore, projectPath, store } = useBoardContext()
const machines = useMachinesStore()

const startPicks = autoRunStartPicks(props.lane, autoRunDefaults.value, agents.value, openInStore.selectedId)
const [onlyTicket] = props.tickets.length === 1 ? props.tickets : []
const isKnownAgent = (candidateId: string | undefined) => agents.value.some((agent) => agent.id === candidateId)
const ticketAgentId = isKnownAgent(onlyTicket?.agentId) ? onlyTicket?.agentId : undefined
const ticketKeepsStartAgent = !ticketAgentId || ticketAgentId === startPicks.agentId
const agentId = ref(ticketAgentId ?? startPicks.agentId)
const model = ref(onlyTicket?.model ?? (ticketKeepsStartAgent ? startPicks.model : ''))
const orchestratorAgentId = ref(startPicks.orchestratorAgentId)
const orchestratorModel = ref(startPicks.orchestratorModel)
const terminalId = ref(startPicks.terminalId)
const isHeadless = computed(() => terminalId.value === HEADLESS_AUTO_RUN_ID)
const autoApprove = ref(false)
const offersAutoApprove = computed(() => !isHeadless.value && canAutoApprove(findAgent(agents.value, agentId.value)))
const ticketCount = computed(() => props.tickets.length)
const runTitle = computed(() => {
  if (props.startsOrchestratorOnly) return `Start ${props.lane.name} orchestrator`
  return ticketCount.value === 1 ? 'Run 1 ticket agent' : `Run ${ticketCount.value} ticket agents, one per ticket`
})

const laneMachine = ref(startPicks.machine)
const orchestratorMachine = ref(startPicks.orchestratorMachine)
const runLane = computed(() => ({ autoRunHost: laneMachine.value }))
const machineOf = (ticket: Ticket) => effectiveMachine(ticket, runLane.value)
const backgroundAgents = computed(() => agents.value.filter(canRunInBackground))
const orchestratorAgentOptions = computed(() => (isHeadless.value ? backgroundAgents.value : agents.value))
const runsHeadlessOrchestrator = computed(() => backgroundAgents.value.some((agent) => agent.id === orchestratorAgentId.value))
const runsOrchestrator = computed(() => !isHeadless.value || runsHeadlessOrchestrator.value)
const orchestratorMachinesInRun = computed(() => (runsOrchestrator.value ? [orchestratorMachine.value] : []))
const inheritedAgentLabel = computed(() => {
  if (isHeadless.value) return 'None'
  if (!props.startsOrchestratorOnly) return 'Same as ticket agent'
  return `${findAgent(agents.value, agentId.value).name} (default)`
})
const inheritedModelLabel = computed(() => {
  if (orchestratorAgentId.value) return 'CLI default'
  if (!props.startsOrchestratorOnly) return 'Same as ticket model'
  return model.value ? `${model.value} (default)` : 'CLI default'
})
const splitsMachines = computed(() => !props.startsOrchestratorOnly && isHeadless.value && runsOrchestrator.value && orchestratorMachine.value !== laneMachine.value)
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
const needsOrchestratorAgent = computed(() => props.startsOrchestratorOnly && !runsOrchestrator.value)
const canRun = computed(() => machinesReady.value && runBlockers.value.length === 0 && !needsOrchestratorAgent.value)

onMounted(() => void machines.loadOnce().catch(() => undefined))

const leadOrchestratorTitle = computed(() => leadOrchestratorTabTitle(projectPath.value))
const leadAlreadyRunning = ref(false)
const wantsLeadOrchestrator = ref(false)
const leadNeedsMessageableAgent = computed(() => isHeadless.value && !runsHeadlessOrchestrator.value)
const leadSettings = computed(() => knownLeadOrchestratorSettings(board.value.leadOrchestratorSettings, agents.value))
const leadOwnAgent = computed(() => {
  const leadAgentId = leadSettings.value.orchestratorAgentId
  return leadAgentId ? findAgent(agents.value, leadAgentId) : undefined
})
const unmessageableLeadAgent = computed(() => {
  const agent = leadOwnAgent.value
  return isHeadless.value && agent && !canRunInBackground(agent) ? agent : undefined
})
const leadLocked = computed(
  () => leadAlreadyRunning.value || leadNeedsMessageableAgent.value || unmessageableLeadAgent.value !== undefined
)
const sessionLead = computed(() => {
  if (props.startsOrchestratorOnly) return isHeadless.value ? 'Runs' : 'Opens in its own'
  return isHeadless.value ? 'Each runs' : 'Each opens in its own'
})
const leadSourceHint = computed(() => {
  if (!leadOwnAgent.value) {
    const source = props.startsOrchestratorOnly ? 'Uses the agent, model and machine above.' : 'Uses the Orchestrator agent, model and machine.'
    return `${source} Prompt: Settings → Lead Orchestrator.`
  }
  const leadModel = leadSettings.value.orchestratorModel
  const agentAndModel = leadModel ? `${leadOwnAgent.value.name} (${leadModel})` : leadOwnAgent.value.name
  const machine = props.startsOrchestratorOnly ? 'the machine above' : 'the Orchestrator machine'
  return `Runs ${agentAndModel} on ${machine}. Agent, model and prompt: Settings → Lead Orchestrator.`
})
const leadHint = computed(() => {
  if (leadAlreadyRunning.value) return `Lead orchestrator already running: ${leadOrchestratorTitle.value}`
  if (leadNeedsMessageableAgent.value && !props.startsOrchestratorOnly) {
    return 'Headless needs an orchestrator agent that can be messaged. Pick one under Orchestrator → Agent.'
  }
  if (unmessageableLeadAgent.value) {
    return `Headless needs a Lead agent that can be messaged, and ${unmessageableLeadAgent.value.name} can't be. Change it in Settings → Lead Orchestrator → Agent.`
  }
  return `One board-wide session that watches every lane orchestrator. ${leadSourceHint.value}`
})
const leadChecked = computed(() => leadAlreadyRunning.value || (wantsLeadOrchestrator.value && !leadLocked.value))

onMounted(async () => {
  leadAlreadyRunning.value = await store.isLeadOrchestratorRunning(projectPath.value).catch(() => false)
})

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
    orchestratorMachine: orchestratorMachine.value,
    autoApprove: offersAutoApprove.value && autoApprove.value,
    startsLeadOrchestrator: !leadLocked.value && wantsLeadOrchestrator.value
  })
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section class="modal auto-run-modal" :class="{ 'is-two-column': !startsOrchestratorOnly }" role="alertdialog" aria-labelledby="auto-run-confirm-question">
      <p class="eyebrow">Auto Run · {{ lane.name }}</p>
      <p id="auto-run-confirm-question" class="auto-run-title">{{ runTitle }}</p>
      <div class="auto-run-columns">
        <section v-if="!startsOrchestratorOnly" class="auto-run-column">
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
          <label v-if="offersAutoApprove" class="checkbox-label">
            <input v-model="autoApprove" type="checkbox" />
            Run with --yolo: approve every command without asking
          </label>
        </section>
        <section class="auto-run-column">
          <p v-if="startsOrchestratorOnly" class="field-hint">
            No tickets to run in this lane. The orchestrator starts alone and picks up tickets handed to it later.
          </p>
          <p v-else class="eyebrow">Orchestrator</p>
          <label>
            Agent
            <select v-model="orchestratorAgentId" @change="orchestratorModel = ''">
              <option value="">{{ inheritedAgentLabel }}</option>
              <option v-for="agent in orchestratorAgentOptions" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
            </select>
          </label>
          <p v-if="isHeadless" class="field-hint">Runs in the background. Only agents that can be messaged are listed.</p>
          <label v-if="runsOrchestrator">
            Model
            <ModelField
              v-model="orchestratorModel"
              :agent="findAgent(agents, orchestratorAgentId || agentId)"
              :placeholder="inheritedModelLabel"
            />
          </label>
          <label v-if="runsOrchestrator">
            Machine
            <MachineSelect v-model="orchestratorMachine" />
          </label>
          <p v-if="splitsMachines" class="field-hint">On another machine than the ticket agents, messages may need Remote Control.</p>
        </section>
      </div>
      <section class="auto-run-sessions">
        <p class="eyebrow">{{ startsOrchestratorOnly ? 'Session' : 'Sessions' }}</p>
        <label>
          {{ sessionLead }}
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
        <p v-if="!startsOrchestratorOnly" class="field-hint">{{ placementHint }}</p>
        <label class="checkbox-label">
          <input
            type="checkbox"
            :checked="leadChecked"
            :disabled="leadLocked"
            aria-describedby="auto-run-lead-hint"
            @change="wantsLeadOrchestrator = ($event.target as HTMLInputElement).checked"
          />
          Start a Lead orchestrator
        </label>
        <p id="auto-run-lead-hint" class="field-hint">{{ leadHint }}</p>
      </section>
      <div class="auto-run-launch-checks">
        <RemotePathField
          v-for="machineRef in remoteMachinesInRun"
          :key="machineRef"
          :project-path="projectPath"
          :machine-ref="machineRef"
        />
        <p v-if="remoteMachinesInRun.length" class="field-hint">A remote repo path that doesn't exist yet is cloned from origin first.</p>
        <p v-for="blocker in blockersOutsidePathFields" :key="blocker" class="field-hint field-error">{{ blocker }}</p>
        <p v-if="needsOrchestratorAgent" id="auto-run-needs-orchestrator-agent" class="field-hint">Pick an orchestrator agent to start.</p>
      </div>
      <div class="modal-actions">
        <button class="secondary" @click="emit('close')">Cancel</button>
        <button
          :disabled="!canRun"
          :aria-describedby="needsOrchestratorAgent ? 'auto-run-needs-orchestrator-agent' : undefined"
          @click="confirm"
        >
          Run
        </button>
      </div>
    </section>
  </div>
</template>
