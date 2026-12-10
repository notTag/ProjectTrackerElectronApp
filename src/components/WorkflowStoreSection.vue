<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import { formatDate, formatDateTime, projectFolderName } from '@/components/board/boardFormat'
import { ipcErrorMessage } from '@/shared/ipcError'
import { useRowConfirm, type RowAction } from '@/components/rowConfirm'
import {
  boardWorkflows,
  workflowBlockedTitle,
  workflowNameProblem,
  type WorkflowStoreEntry
} from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const props = defineProps<{ projectPath: string }>()

const store = useProjectsStore()
const entries = computed(() => store.workflowStoreEntries)
const workflows = computed(() => boardWorkflows(store.board(props.projectPath)))
const runningItems = computed(() => store.boardRunningItems(props.projectPath))
const { start, cancel, pendingActionOf } = useRowConfirm()
const confirmButtonRef = ref<HTMLButtonElement[]>([])
const loadError = ref('')

const addBlockedReason = (entry: WorkflowStoreEntry): string => {
  const linkedWorkflow = workflows.value.find((workflow) => workflow.storeEntryId === entry.id)
  if (linkedWorkflow) return `Already on this board as ${linkedWorkflow.name}`
  const nameProblem = workflowNameProblem(entry.name, workflows.value)
  if (nameProblem) return nameProblem
  if (runningItems.value.length > 0) return workflowBlockedTitle('Adding a workflow', runningItems.value)
  return ''
}

const askToConfirm = async (entry: WorkflowStoreEntry, action: RowAction) => {
  start(entry.id, action)
  await nextTick()
  confirmButtonRef.value[0]?.focus()
}

const DELETE_TITLE = 'Delete from the store and its publish history. Boards using it keep their copy.'

const laneCountLabel = (laneCount: number) => (laneCount === 1 ? '1 lane' : `${laneCount} lanes`)

const entryDetails = (entry: WorkflowStoreEntry) => ({
  summary: [projectFolderName(entry.originProjectPath), laneCountLabel(entry.laneCount), `updated ${formatDate(entry.updatedAt)}`]
    .filter(Boolean)
    .join(' · '),
  tooltip: [
    `Workflow id: ${entry.id}`,
    `From: ${entry.originProjectPath || 'unknown board'}`,
    `Created: ${formatDateTime(entry.createdAt)}`,
    `Updated: ${formatDateTime(entry.updatedAt)}`
  ].join('\n')
})

const rows = computed(() =>
  entries.value.map((entry) => {
    const pendingAction = pendingActionOf(entry.id)
    const addBlocked = addBlockedReason(entry)
    const confirmBlocked = pendingAction === 'add' ? addBlocked : ''
    const details = entryDetails(entry)
    return { entry, details, pendingAction, addBlocked, confirmBlocked }
  })
)

const confirm = async (entry: WorkflowStoreEntry, action: RowAction) => {
  const confirmBlocked = action === 'add' && addBlockedReason(entry)
  if (confirmBlocked) return
  cancel()
  if (action === 'delete') await store.deleteWorkflowStoreEntry(props.projectPath, entry.id)
  else await store.addWorkflowFromStore(props.projectPath, entry.id)
}

const cancelOnOutsidePointer = (event: PointerEvent) => {
  const onConfirmButton = confirmButtonRef.value.some((button) => button.contains(event.target as Node))
  if (!onConfirmButton) cancel()
}

onBeforeUnmount(() => window.removeEventListener('pointerdown', cancelOnOutsidePointer))
onMounted(() => {
  window.addEventListener('pointerdown', cancelOnOutsidePointer)
  store.loadWorkflowStore().catch((failure: unknown) => {
    loadError.value = ipcErrorMessage(failure)
  })
})
</script>

<template>
  <section class="swimlane-store" aria-labelledby="workflow-store-title">
    <h3 id="workflow-store-title">Published Workflows</h3>
    <p v-if="entries.length === 0" class="field-hint">No published workflows yet. Use Publish next to a workflow.</p>
    <ul v-else class="swimlane-store-list">
      <li v-for="{ entry, details, pendingAction, addBlocked, confirmBlocked } in rows" :key="entry.id" class="swimlane-store-row">
        <span class="swimlane-store-name" :title="details.tooltip">
          {{ entry.name }}
          <span class="field-hint swimlane-store-origin">{{ details.summary }}</span>
        </span>
        <button
          v-if="pendingAction"
          ref="confirmButtonRef"
          class="secondary swimlane-store-button"
          :class="{ danger: pendingAction === 'delete' }"
          :aria-label="pendingAction === 'delete' ? `Confirm delete ${entry.name}` : `Confirm add ${entry.name}`"
          :title="
            confirmBlocked ||
            (pendingAction === 'delete' ? DELETE_TITLE : 'Add to this board')
          "
          :disabled="Boolean(confirmBlocked)"
          @click="confirm(entry, pendingAction)"
          @blur="cancel"
          @keydown.escape.stop="cancel"
        >
          ✓
        </button>
        <template v-else>
          <button
            class="secondary swimlane-store-button"
            :aria-label="`Delete ${entry.name} from the store`"
            :title="DELETE_TITLE"
            @click="askToConfirm(entry, 'delete')"
          >
            −
          </button>
          <button
            class="secondary swimlane-store-button"
            :aria-label="`Add ${entry.name} to this board`"
            :title="addBlocked || 'Add to this board'"
            :disabled="Boolean(addBlocked)"
            @click="askToConfirm(entry, 'add')"
          >
            +
          </button>
        </template>
      </li>
    </ul>
    <span v-if="loadError" class="field-hint field-error">{{ loadError }}</span>
  </section>
</template>
