<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import type { PublishMode } from '@/shared/projectTypes'

defineProps<{ workflowName: string }>()
const emit = defineEmits<{ choose: [mode: PublishMode]; cancel: [] }>()

const optionsRef = ref<HTMLElement | null>(null)

const optionButtons = () => [...(optionsRef.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])]

const moveFocus = (step: number) => {
  const buttons = optionButtons()
  const focusedIndex = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const nextIndex = (focusedIndex + step + buttons.length) % buttons.length
  buttons[nextIndex]?.focus()
}

const cancelOnEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  emit('cancel')
}

onMounted(() => {
  optionButtons()[0]?.focus()
  window.addEventListener('keydown', cancelOnEscape, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', cancelOnEscape, true))
</script>

<template>
  <div class="modal-backdrop above-settings-panel" @click.self="emit('cancel')">
    <section class="modal republish-choice" role="dialog" aria-modal="true" aria-labelledby="republish-choice-title">
      <p class="republish-eyebrow">Republish</p>
      <h2 id="republish-choice-title">“{{ workflowName }}” is already in Published Workflows</h2>
      <p class="republish-lead">Choose how to publish your changes.</p>
      <div
        ref="optionsRef"
        class="republish-options"
        @keydown.down.prevent="moveFocus(1)"
        @keydown.up.prevent="moveFocus(-1)"
      >
        <button type="button" class="secondary republish-option" @click="emit('choose', 'overwrite')">
          <strong>Overwrite existing workflow?</strong>
          <span>Update the shared entry. Projects linked to it can get the update.</span>
        </button>
        <button type="button" class="secondary republish-option" @click="emit('choose', 'new')">
          <strong>Publish as a new workflow</strong>
          <span>Add a separate entry from this project. The original stays as it is.</span>
        </button>
      </div>
      <div class="modal-actions">
        <kbd>Esc</kbd>
        <button type="button" class="secondary" @click="emit('cancel')">Cancel</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.above-settings-panel {
  z-index: 260;
}

.republish-eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.7;
}

.republish-lead {
  margin-top: 0;
  opacity: 0.75;
}

.republish-options {
  display: grid;
  gap: 0.6rem;
}

.republish-option {
  display: grid;
  gap: 0.25rem;
  padding: 0.8rem 1rem;
  text-align: left;
}

.republish-option span {
  font-weight: 400;
  opacity: 0.75;
}

.modal-actions {
  align-items: center;
}

kbd {
  padding: 0.1rem 0.35rem;
  border: 1px solid currentColor;
  border-radius: 4px;
  font-size: 0.75rem;
  opacity: 0.6;
}
</style>
