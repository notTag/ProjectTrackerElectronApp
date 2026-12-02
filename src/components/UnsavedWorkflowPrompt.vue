<script setup lang="ts">
import { useProjectsStore, type WorkflowChangeChoice } from '@/stores/projects'

const store = useProjectsStore()

const choose = (choice: WorkflowChangeChoice) => void store.resolveWorkflowChange(choice)
</script>

<template>
  <div
    v-if="store.pendingWorkflowChange"
    class="modal-backdrop"
    @click.self="choose('cancel')"
    @keydown.escape="choose('cancel')"
  >
    <section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-workflow-title">
      <h2 id="unsaved-workflow-title">Unsaved workflow changes</h2>
      <p>{{ store.pendingWorkflowChange.workflowName }} has lane edits that are not saved to the store.</p>
      <div class="modal-actions">
        <button type="button" class="secondary" @click="choose('cancel')">Cancel</button>
        <button type="button" class="secondary danger" @click="choose('discard')">Discard and switch</button>
        <button type="button" autofocus @click="choose('save')">Save and switch</button>
      </div>
    </section>
  </div>
</template>
