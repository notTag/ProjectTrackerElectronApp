<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import { formatDateTime, projectFolderName } from '@/components/board/boardFormat'
import { useRowConfirm } from '@/components/rowConfirm'
import { workflowBlockedTitle, type WorkflowStoreVersion, type WorkflowSummary } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const props = defineProps<{ projectPath: string; workflow: WorkflowSummary; versions: WorkflowStoreVersion[] }>()

const RESTORE_TITLE =
  "Make this the current store version. Replaces this board's lanes and prompt files now; other linked boards pick it up on next load."
const COPY_TITLE = 'Add this version to this board as a new workflow'

const store = useProjectsStore()
const runningItems = computed(() => store.boardRunningItems(props.projectPath))
const agentsRunning = computed(() => runningItems.value.length > 0)
const { start, cancel, pendingActionOf } = useRowConfirm()
const confirmButtonRef = ref<HTMLButtonElement[]>([])

const boardNameOf = (boardPath: string) => {
  const project = store.state.snapshot.projects.find((candidate) => candidate.path === boardPath)
  return project?.name || projectFolderName(boardPath)
}

const restoreBlockedReason = computed(() => {
  if (agentsRunning.value) return workflowBlockedTitle('Restore', runningItems.value)
  if (props.workflow.unsaved) return "Save this workflow's lane edits first"
  if (props.workflow.updatePending) return 'Get the update first'
  return ''
})

const copyBlockedReason = computed(() =>
  agentsRunning.value ? workflowBlockedTitle('Adding a workflow', runningItems.value) : ''
)

const askToRestore = async (version: WorkflowStoreVersion) => {
  start(version.id, 'restore')
  await nextTick()
  confirmButtonRef.value[0]?.focus()
}

const restore = async (version: WorkflowStoreVersion) => {
  cancel()
  if (restoreBlockedReason.value) return
  await store.restoreWorkflowStoreVersion(props.projectPath, props.workflow.id, version.id)
}

const copyToBoard = async (version: WorkflowStoreVersion) => {
  const entryId = props.workflow.storeEntryId
  if (!entryId || copyBlockedReason.value) return
  await store.addWorkflowFromStore(props.projectPath, entryId, version.id)
}
</script>

<template>
  <ul class="swimlane-store-list workflow-history" :aria-label="`${workflow.name} publish history`">
    <li v-for="version in versions" :key="version.id" class="swimlane-store-row">
      <span class="swimlane-store-name">
        v{{ version.versionNumber }}
        <span class="field-hint swimlane-store-origin">
          {{ formatDateTime(version.publishedAt) }} · {{ boardNameOf(version.publishedByProjectPath) }}
        </span>
        <span v-if="version.isCurrent" class="field-hint workflow-history-current">Current</span>
      </span>
      <template v-if="!version.isCurrent">
        <button
          v-if="pendingActionOf(version.id) === 'restore'"
          ref="confirmButtonRef"
          type="button"
          class="secondary danger swimlane-store-button"
          :aria-label="`Confirm restore v${version.versionNumber}`"
          :title="restoreBlockedReason || RESTORE_TITLE"
          :disabled="Boolean(restoreBlockedReason)"
          @click="restore(version)"
          @blur="cancel"
          @keydown.escape.stop="cancel"
        >
          ✓
        </button>
        <button
          v-else
          type="button"
          class="secondary swimlane-store-button"
          :aria-label="`Restore v${version.versionNumber}`"
          :title="restoreBlockedReason || RESTORE_TITLE"
          :disabled="Boolean(restoreBlockedReason)"
          @click="askToRestore(version)"
        >
          Restore
        </button>
      </template>
      <button
        type="button"
        class="secondary swimlane-store-button"
        :aria-label="`Copy v${version.versionNumber} to this board`"
        :title="copyBlockedReason || COPY_TITLE"
        :disabled="Boolean(copyBlockedReason)"
        @click="copyToBoard(version)"
      >
        Copy to board
      </button>
    </li>
  </ul>
</template>
