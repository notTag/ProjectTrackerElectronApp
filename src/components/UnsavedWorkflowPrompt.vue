<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ModalTransition from '@/components/ModalTransition.vue'
import { useProjectsStore, type WorkflowChangeChoice } from '@/stores/projects'

const store = useProjectsStore()
const saveButton = ref<HTMLButtonElement | null>(null)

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
  <ModalTransition>
    <div v-if="store.pendingWorkflowChange" class="modal-backdrop" @click.self="choose('cancel')">
      <section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-workflow-title">
        <h2 id="unsaved-workflow-title">Unsaved workflow changes</h2>
        <p>{{ store.pendingWorkflowChange.workflowName }} has lane edits that are not saved to the store.</p>
        <div class="modal-actions">
          <button type="button" class="secondary" @click="choose('cancel')">Cancel</button>
          <button type="button" class="secondary danger" @click="choose('discard')">Discard and switch</button>
          <button ref="saveButton" type="button" @click="choose('save')">Save and switch</button>
        </div>
      </section>
    </div>
  </ModalTransition>
</template>
