<script setup lang="ts">
import { computed, ref } from 'vue'

import { useMachinesStore } from '@/stores/machines'

const props = defineProps<{ projectPath: string; machineRef: string }>()

const machines = useMachinesStore()
const saveError = ref<string | null>(null)
const machineName = computed(() => machines.labelOf(props.machineRef))
const savedPath = computed(() => machines.remotePathFor(props.projectPath, props.machineRef))

const savePath = async (event: Event) => {
  const input = event.target as HTMLInputElement
  saveError.value = null
  try {
    await machines.rememberRemotePath(props.projectPath, props.machineRef, input.value)
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <label class="remote-path-field">
    Remote repo path on {{ machineName }}
    <input type="text" :value="savedPath" placeholder="~/code/repo" spellcheck="false" @change="savePath" />
    <span v-if="saveError" class="field-hint field-error" role="alert">{{ saveError }}</span>
  </label>
</template>
