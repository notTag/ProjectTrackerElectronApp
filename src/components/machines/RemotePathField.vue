<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { defaultRemoteRepoPath } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'

const props = defineProps<{ projectPath: string; machineRef: string }>()

const machines = useMachinesStore()
const machineName = computed(() => machines.labelOf(props.machineRef))
const savedPath = computed(() => machines.remotePathFor(props.projectPath, props.machineRef))
const saveError = computed(() => machines.remotePathSaveBlocker(props.projectPath, props.machineRef))

const savePath = (remotePath: string) => machines.rememberRemotePath(props.projectPath, props.machineRef, remotePath)

onMounted(async () => {
  await machines.loadOnce().catch(() => undefined)
  if (!savedPath.value) await savePath(defaultRemoteRepoPath(props.projectPath))
})
</script>

<template>
  <label class="remote-path-field">
    Remote repo path on {{ machineName }}
    <input
      type="text"
      :value="savedPath"
      placeholder="~/code/repo"
      spellcheck="false"
      @change="savePath(($event.target as HTMLInputElement).value)"
    />
    <span v-if="saveError" class="field-hint field-error" role="alert">{{ saveError }}</span>
  </label>
</template>
