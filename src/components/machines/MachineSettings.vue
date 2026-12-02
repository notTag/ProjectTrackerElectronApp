<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { savedMachineRef, type MachineTestResult, type SavedMachine } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'

type MachineDraft = { id?: string; name: string; host: string; user: string; port: number | ''; keyPath: string }

const EMPTY_DRAFT: MachineDraft = { name: '', host: '', user: '', port: '', keyPath: '' }

const machines = useMachinesStore()
const draft = ref<MachineDraft | null>(null)
const configPathDraft = ref('')
const actionError = ref<string | null>(null)
const testResults = reactive<Record<string, MachineTestResult | 'testing'>>({})

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const runAction = async (action: () => Promise<void>) => {
  actionError.value = null
  try {
    await action()
    return true
  } catch (error) {
    actionError.value = messageOf(error)
    return false
  }
}

onMounted(() =>
  runAction(async () => {
    await machines.load()
    configPathDraft.value = machines.settings.sshConfigPath
  })
)

const destinationOf = (machine: SavedMachine) => {
  const userPart = machine.user ? `${machine.user}@` : ''
  const portPart = machine.port ? `:${machine.port}` : ''
  return `${userPart}${machine.host}${portPart}`
}

const startAdd = () => {
  draft.value = { ...EMPTY_DRAFT }
}

const startEdit = (machine: SavedMachine) => {
  draft.value = {
    id: machine.id,
    name: machine.name,
    host: machine.host,
    user: machine.user ?? '',
    port: machine.port ?? '',
    keyPath: machine.keyPath ?? ''
  }
}

const saveDraft = async () => {
  const machineDraft = draft.value
  if (!machineDraft) return
  const port = machineDraft.port === '' ? undefined : machineDraft.port
  const saved = await runAction(() => machines.saveMachine({ ...machineDraft, port }))
  if (saved) draft.value = null
}

const removeSavedMachine = (machine: SavedMachine) => runAction(() => machines.removeMachine(machine.id))

const saveConfigPath = () =>
  runAction(async () => {
    await machines.setSshConfigPath(configPathDraft.value)
    configPathDraft.value = machines.settings.sshConfigPath
  })

const testMachine = async (machineRef: string) => {
  testResults[machineRef] = 'testing'
  try {
    testResults[machineRef] = await machines.testMachine(machineRef)
  } catch (error) {
    testResults[machineRef] = { ok: false, message: messageOf(error) }
  }
}

const testResultOf = (machineRef: string) => {
  const result = testResults[machineRef]
  return result === 'testing' || result === undefined ? undefined : result
}
</script>

<template>
  <section class="machine-settings" aria-label="Machines">
    <p class="field-hint">
      Boxes agents can run on over SSH. Only the key file path is stored; the app never reads the key.
    </p>

    <h3>Saved machines</h3>
    <ul class="machine-list">
      <li v-for="machine in machines.settings.machines" :key="machine.id" class="machine-row">
        <span class="machine-row-name">{{ machine.name }}</span>
        <span class="machine-row-destination">{{ destinationOf(machine) }}</span>
        <button type="button" class="secondary" @click="startEdit(machine)">Edit</button>
        <button type="button" class="secondary" @click="removeSavedMachine(machine)">Remove</button>
        <button
          type="button"
          class="secondary"
          :disabled="testResults[savedMachineRef(machine.id)] === 'testing'"
          @click="testMachine(savedMachineRef(machine.id))"
        >
          Test connection
        </button>
        <span
          v-if="testResultOf(savedMachineRef(machine.id))"
          class="field-hint machine-test-result"
          :class="{ 'field-error': !testResultOf(savedMachineRef(machine.id))?.ok }"
        >
          {{ testResultOf(savedMachineRef(machine.id))?.message }}
        </span>
      </li>
      <li v-if="machines.settings.machines.length === 0" class="field-hint">No machines yet.</li>
    </ul>

    <form v-if="draft" class="machine-form" @submit.prevent="saveDraft">
      <label>Name <input v-model="draft.name" type="text" required maxlength="64" /></label>
      <label>Host <input v-model="draft.host" type="text" required placeholder="203.0.113.7 or box.example.com" spellcheck="false" /></label>
      <label>User <input v-model="draft.user" type="text" placeholder="ssh default" spellcheck="false" /></label>
      <label>Port <input v-model="draft.port" type="number" min="1" max="65535" placeholder="22" /></label>
      <label>Key file path <input v-model="draft.keyPath" type="text" placeholder="~/.ssh/id_ed25519" spellcheck="false" /></label>
      <div class="modal-actions">
        <button type="button" class="secondary" @click="draft = null">Cancel</button>
        <button type="submit">Save machine</button>
      </div>
    </form>
    <button v-else type="button" class="secondary" @click="startAdd">Add machine</button>

    <h3>SSH config file</h3>
    <form class="machine-config-form" @submit.prevent="saveConfigPath">
      <label>
        Path
        <input v-model="configPathDraft" type="text" placeholder="~/.ssh/config (default)" spellcheck="false" />
      </label>
      <button type="submit" class="secondary">Save path</button>
    </form>
    <p class="field-hint">Its hosts are listed in every Machine select, and runs on them use <code>ssh -F</code> with this file.</p>
    <ul class="machine-list">
      <li v-for="alias in machines.settings.configHosts" :key="alias" class="machine-row">
        <span class="machine-row-name">{{ alias }}</span>
        <button type="button" class="secondary" :disabled="testResults[alias] === 'testing'" @click="testMachine(alias)">
          Test connection
        </button>
        <span
          v-if="testResultOf(alias)"
          class="field-hint machine-test-result"
          :class="{ 'field-error': !testResultOf(alias)?.ok }"
        >
          {{ testResultOf(alias)?.message }}
        </span>
      </li>
      <li v-if="machines.settings.configHosts.length === 0" class="field-hint">No hosts in this file.</li>
    </ul>

    <p v-if="actionError" class="field-hint field-error" role="alert">{{ actionError }}</p>
  </section>
</template>
