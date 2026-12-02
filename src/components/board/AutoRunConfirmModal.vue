<script lang="ts">
export type AutoRunPicks = {
  agentId: string
  model: string
  // '' = same as the ticket agent, matching an absent lane.orchestratorAgentId.
  orchestratorAgentId: string
  orchestratorModel: string
  terminalId: string
  host: string
  remotePath: string
  orchestratorHost: string
  orchestratorRemotePath: string
}

export const HEADLESS_AUTO_RUN_ID = 'headless'
export const LOCAL_MACHINE = ''
</script>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ModelField from '@/components/ModelField.vue'
import { projectTrackerApi } from '@/services/projectTrackerApi'
import { TERMINAL_TARGETS } from '@/shared/openInTargets'
import { autoRunUsesWorktrees, findAgent, type SwimLane } from '@/shared/projectTypes'
import { useBoardContext } from './boardContext'

const props = defineProps<{ lane: SwimLane; ticketCount: number }>()
const emit = defineEmits<{ close: []; confirm: [picks: AutoRunPicks] }>()

const { agents, autoRunTerminal, projectPath } = useBoardContext()

// The button only asks; the dialog starts on the lane's defaults and lets this
// one run pick a different agent or terminal without changing the lane.
const laneAgent = findAgent(agents.value, props.lane.autoRunAgentId)
const agentId = ref(laneAgent.id)
const model = ref(props.lane.autoRunModel || laneAgent.defaultModel || '')
const orchestratorAgentId = ref(props.lane.orchestratorAgentId ?? '')
const orchestratorModel = ref(props.lane.orchestratorModel ?? '')
const terminalId = ref(autoRunTerminal(props.lane).id)
const isHeadless = computed(() => terminalId.value === HEADLESS_AUTO_RUN_ID)

const sshHosts = ref<string[]>([])
const host = ref(LOCAL_MACHINE)
const remotePath = ref('')
const isRemote = computed(() => host.value !== LOCAL_MACHINE)
const hostsLoaded = ref(false)
const orchestratorHost = ref(LOCAL_MACHINE)
const ownOrchestratorPath = ref('')
const orchestratorNeedsOwnPath = computed(
  () => !isHeadless.value && orchestratorHost.value !== LOCAL_MACHINE && orchestratorHost.value !== host.value
)
const orchestratorRemotePath = computed(() => {
  if (isHeadless.value || orchestratorHost.value === LOCAL_MACHINE) return ''
  return orchestratorNeedsOwnPath.value ? ownOrchestratorPath.value.trim() : remotePath.value.trim()
})
const ticketPathReady = computed(() => !isRemote.value || remotePath.value.trim() !== '')
const orchestratorPathReady = computed(
  () => isHeadless.value || orchestratorHost.value === LOCAL_MACHINE || orchestratorRemotePath.value !== ''
)
const canRun = computed(() => hostsLoaded.value && ticketPathReady.value && orchestratorPathReady.value)
const usesWorktrees = autoRunUsesWorktrees(props.lane)
const repositoryName = projectPath.value.split('/').filter(Boolean).pop() ?? ''
const defaultRemotePath = `~/projects/${repositoryName}`

const pickHost = (pickedHost: string) => {
  const leavesOrchestratorHost = host.value === orchestratorHost.value && pickedHost !== orchestratorHost.value
  if (leavesOrchestratorHost && !ownOrchestratorPath.value.trim()) ownOrchestratorPath.value = remotePath.value
  host.value = pickedHost
  remotePath.value = props.lane.autoRunRemotePaths?.[pickedHost] ?? defaultRemotePath
  if (pickedHost !== LOCAL_MACHINE && isHeadless.value) terminalId.value = autoRunTerminal(props.lane).id
}

const pickOrchestratorHost = (pickedHost: string) => {
  orchestratorHost.value = pickedHost
  ownOrchestratorPath.value = props.lane.autoRunRemotePaths?.[pickedHost] ?? ''
}

onMounted(async () => {
  sshHosts.value = await projectTrackerApi.listSshHosts().catch(() => [])
  const laneHost = props.lane.autoRunHost ?? LOCAL_MACHINE
  if (sshHosts.value.includes(laneHost)) pickHost(laneHost)
  const laneOrchestratorHost = props.lane.orchestratorHost ?? LOCAL_MACHINE
  if (sshHosts.value.includes(laneOrchestratorHost)) pickOrchestratorHost(laneOrchestratorHost)
  hostsLoaded.value = true
})

const placementHint = computed(() => {
  const remoteDirectory = `${host.value}:${remotePath.value.trim() || '<path>'}`
  if (isRemote.value && usesWorktrees) return `Runs on ${remoteDirectory}/.worktrees/tN, each on its own branch cut from freshly fetched main.`
  if (isRemote.value) return `All run on ${remoteDirectory}, on whatever branch it has checked out.`
  if (usesWorktrees) return 'Each runs in .worktrees/tN on its own branch, cut from freshly fetched main.'
  return 'All run in the project directory, on whatever branch it has checked out.'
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
    host: host.value,
    remotePath: remotePath.value.trim(),
    orchestratorHost: isHeadless.value ? LOCAL_MACHINE : orchestratorHost.value,
    orchestratorRemotePath: orchestratorRemotePath.value
  })
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section class="modal" role="alertdialog" aria-labelledby="auto-run-confirm-question">
      <p class="eyebrow">Auto Run · {{ lane.name }}</p>
      <p id="auto-run-confirm-question" class="auto-run-question">
        Run {{ ticketCount }} separate
        <select v-model="agentId" aria-label="Agent" @change="changeAgent">
          <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
        </select>
        agents with
        <ModelField
          v-model="model"
          :agent="findAgent(agents, agentId)"
          placeholder="CLI default"
        />
        for {{ ticketCount }} tickets?
      </p>
      <section v-if="!isHeadless" class="auto-run-orchestrator">
        <p class="eyebrow">Orchestrator</p>
        <div class="auto-run-orchestrator-fields">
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
            <select :value="orchestratorHost" @change="pickOrchestratorHost(($event.target as HTMLSelectElement).value)">
              <option :value="LOCAL_MACHINE">Local</option>
              <option v-for="sshHost in sshHosts" :key="sshHost" :value="sshHost">{{ sshHost }}</option>
            </select>
          </label>
          <label v-if="orchestratorNeedsOwnPath">
            Remote repo path
            <input v-model="ownOrchestratorPath" type="text" placeholder="~/code/repo" spellcheck="false" />
          </label>
        </div>
      </section>
      <p class="auto-run-question">
        Each {{ isHeadless ? 'runs' : 'opens in its own' }}
        <select v-model="terminalId" aria-label="Shell">
          <option v-for="terminal in TERMINAL_TARGETS" :key="terminal.id" :value="terminal.id">
            {{ terminal.label }}
          </option>
          <option v-if="!isRemote" :value="HEADLESS_AUTO_RUN_ID">Headless</option>
        </select>
        {{ isHeadless ? 'in the background.' : 'tab.' }}
      </p>
      <p class="auto-run-question">
        <label>
          Machine
          <select :value="host" @change="pickHost(($event.target as HTMLSelectElement).value)">
            <option :value="LOCAL_MACHINE">Local</option>
            <option v-for="sshHost in sshHosts" :key="sshHost" :value="sshHost">{{ sshHost }}</option>
          </select>
        </label>
        <label v-if="isRemote">
          Remote repo path
          <input v-model="remotePath" type="text" placeholder="~/code/repo" spellcheck="false" />
        </label>
      </p>
      <p class="field-hint">{{ placementHint }}</p>
      <p v-if="isRemote" class="field-hint">If this path doesn't exist on {{ host }}, Auto Run clones origin there first.</p>
      <div class="modal-actions">
        <button class="secondary" @click="emit('close')">Cancel</button>
        <button :disabled="!canRun" @click="confirm">Run</button>
      </div>
    </section>
  </div>
</template>
