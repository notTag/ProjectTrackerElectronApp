<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { workflowBlockedTitle } from '@/shared/projectTypes'
import { useProjectsStore, type WorkflowChangeChoice } from '@/stores/projects'

const store = useProjectsStore()
const saveButton = ref<HTMLButtonElement | null>(null)

const runningItems = computed(() => {
  const pending = store.pendingWorkflowChange
  return pending ? store.boardRunningItems(pending.projectPath) : []
})
const saveBlocked = computed(() => runningItems.value.length > 0)
const saveTitle = computed(() => (saveBlocked.value ? workflowBlockedTitle('Save', runningItems.value) : undefined))

const choose = (choice: WorkflowChangeChoice) => void store.resolveWorkflowChange(choice)

const cancelOnEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !store.pendingWorkflowChange) return
  event.preventDefault()
  event.stopImmediatePropagation()
  choose('cancel')
}

watch(
  () => store.pendingWorkflowChange,
  async (pending) => {
    if (!pending) return
    await nextTick()
    saveButton.value?.focus()
  }
)

onMounted(() => window.addEventListener('keydown', cancelOnEscape, true))
onBeforeUnmount(() => window.removeEventListener('keydown', cancelOnEscape, true))
</script>

<template>
  <div v-if="store.pendingWorkflowChange" class="modal-backdrop above-settings-panel" @click.self="choose('cancel')">
    <section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-workflow-title">
      <h2 id="unsaved-workflow-title">Unsaved workflow changes</h2>
      <p>{{ store.pendingWorkflowChange.workflowName }} has lane edits that are not saved to the store.</p>
      <div class="modal-actions">
        <button type="button" class="secondary" @click="choose('cancel')">Cancel</button>
        <button type="button" class="secondary danger" @click="choose('discard')">Discard and switch</button>
        <button
          ref="saveButton"
          type="button"
          :disabled="saveBlocked"
          :title="saveTitle"
          @click="choose('save')"
        >
          Save and switch
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.above-settings-panel {
  z-index: 260;
}
</style>
