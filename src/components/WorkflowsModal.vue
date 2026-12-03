<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'

import SwimlaneStoreSection from '@/components/SwimlaneStoreSection.vue'
import {
  activeWorkflow,
  boardWorkflows,
  workflowBlockedTitle,
  workflowNameProblem,
  workflowTicketCount
} from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

type DraftAction = 'create' | 'clone'

const props = defineProps<{ projectPath: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useProjectsStore()
const board = computed(() => store.board(props.projectPath))
const workflows = computed(() => boardWorkflows(board.value))
const active = computed(() => activeWorkflow(board.value))
const runningItems = computed(() => store.boardRunningItems(props.projectPath))
const agentsRunning = computed(() => runningItems.value.length > 0)

const ACTION_NAMES = { create: 'Create', clone: 'Clone' } as const

const ACTION_TITLES: Record<DraftAction, string> = {
  create: 'Make a new workflow with no lanes',
  clone: 'Copy the current lanes into a new workflow'
}

const listRef = ref<HTMLUListElement | null>(null)
onMounted(() => listRef.value?.querySelector('button')?.focus())

const nameInputRef = ref<HTMLInputElement | null>(null)
const draftAction = ref<DraftAction | null>(null)
const draftName = ref('')
const draftProblem = computed(() => workflowNameProblem(draftName.value, workflows.value))
const draftNameTaken = computed(() => Boolean(draftName.value.trim()) && Boolean(draftProblem.value))

const actionTitle = (action: DraftAction) =>
  agentsRunning.value ? workflowBlockedTitle(ACTION_NAMES[action], runningItems.value) : ACTION_TITLES[action]

const saveTitle = computed(() => {
  if (agentsRunning.value) return workflowBlockedTitle('Save', runningItems.value)
  if (!active.value.unsaved) return 'No unsaved changes to save'
  return `Save the current lanes into ${active.value.name}`
})

const workflowTitle = (workflowId: string) => {
  if (workflowId === active.value.id) return 'Active workflow'
  if (agentsRunning.value) return workflowBlockedTitle('Switching workflows', runningItems.value)
  return 'Switch to this workflow'
}

const ticketCounts = computed(
  () => new Map(workflows.value.map((workflow) => [workflow.id, workflowTicketCount(board.value, workflow)]))
)
const ticketCountOf = (workflowId: string) => ticketCounts.value.get(workflowId) ?? 0

const select = async (workflowId: string) => {
  if (workflowId === active.value.id || agentsRunning.value) return
  emit('close')
  await store.switchWorkflow(props.projectPath, workflowId)
}

const startDraft = async (action: DraftAction) => {
  draftAction.value = action
  draftName.value = ''
  await nextTick()
  nameInputRef.value?.focus()
}

const saveActiveWorkflow = async () => {
  if (!active.value.unsaved || agentsRunning.value) return
  await store.saveWorkflow(props.projectPath)
}

const submitDraft = async () => {
  const action = draftAction.value
  if (!action || draftProblem.value || agentsRunning.value) return
  const name = draftName.value.trim()
  emit('close')
  if (action === 'create') await store.createEmptyWorkflow(props.projectPath, name)
  else await store.cloneWorkflow(props.projectPath, name)
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section class="modal workflows-modal" role="dialog" aria-modal="true" aria-labelledby="workflows-modal-title">
      <h2 id="workflows-modal-title">Workflows</h2>
      <ul ref="listRef" class="workflows-list" aria-label="Workflows">
        <li v-for="workflow in workflows" :key="workflow.id">
          <button
            type="button"
            class="theme-option"
            :class="{ selected: workflow.id === active.id }"
            :aria-current="workflow.id === active.id"
            :disabled="agentsRunning && workflow.id !== active.id"
            :title="workflowTitle(workflow.id)"
            @click="select(workflow.id)"
          >
            <span class="theme-name">
              {{ workflow.name }}
              <span v-if="workflow.unsaved" class="unsaved-dot" title="Unsaved lane edits" aria-label="unsaved" />
            </span>
            <span v-if="ticketCountOf(workflow.id) > 0" class="workflow-ticket-count">{{ ticketCountOf(workflow.id) }}</span>
            <span v-if="workflow.id === active.id" class="theme-check">✓</span>
          </button>
        </li>
      </ul>
      <form v-if="draftAction" class="workflow-create" @submit.prevent="submitDraft">
        <input
          ref="nameInputRef"
          v-model="draftName"
          :aria-label="draftAction === 'create' ? 'New workflow name' : 'Cloned workflow name'"
          placeholder="Workflow name"
          :aria-invalid="draftNameTaken"
        />
        <button type="submit" :disabled="Boolean(draftProblem) || agentsRunning" :title="agentsRunning ? actionTitle(draftAction) : draftProblem || actionTitle(draftAction)">
          {{ draftAction === 'create' ? 'Create' : 'Clone' }}
        </button>
        <button type="button" class="secondary" @click="draftAction = null">Cancel</button>
      </form>
      <div v-else class="workflow-actions">
        <button
          type="button"
          class="image-dropzone create-tile"
          :disabled="agentsRunning"
          :title="actionTitle('create')"
          @click="startDraft('create')"
        >
          Create
        </button>
        <button
          type="button"
          class="image-dropzone create-tile"
          :disabled="agentsRunning || !active.unsaved"
          :title="saveTitle"
          @click="saveActiveWorkflow"
        >
          Save
        </button>
        <button
          type="button"
          class="image-dropzone create-tile"
          :disabled="agentsRunning"
          :title="actionTitle('clone')"
          @click="startDraft('clone')"
        >
          Clone
        </button>
      </div>
      <SwimlaneStoreSection :project-path="projectPath" />
      <div class="modal-actions">
        <button type="button" @click="emit('close')">Close</button>
      </div>
    </section>
  </div>
</template>
