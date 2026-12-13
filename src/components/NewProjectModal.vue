<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ipcErrorMessage } from '@/shared/ipcError'
import { useProjectsStore } from '@/stores/projects'

const emit = defineEmits<{ close: [] }>()

const store = useProjectsStore()

const name = ref('')
const parentDirectory = ref(store.state.scanDirectories[0] ?? '')
const creating = ref(false)
const error = ref<string | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)

const trimmedName = computed(() => name.value.trim())
const trimmedParent = computed(() => parentDirectory.value.trim().replace(/\/+$/, ''))
const targetPreview = computed(() => `${trimmedParent.value}/${trimmedName.value}`)
const canCreate = computed(() => !creating.value && Boolean(trimmedName.value) && trimmedParent.value.startsWith('/'))

const close = () => {
  if (!creating.value) emit('close')
}

const browse = async () => {
  const picked = await store.pickDirectory()
  if (picked) parentDirectory.value = picked
}

const create = async () => {
  if (!canCreate.value) return
  creating.value = true
  error.value = null
  try {
    await store.createProject({ name: trimmedName.value, parentDirectory: trimmedParent.value })
    creating.value = false
    emit('close')
  } catch (createError) {
    error.value = ipcErrorMessage(createError)
    creating.value = false
  }
}

const closeOnEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close()
}

onMounted(() => {
  window.addEventListener('keydown', closeOnEscape)
  nameInput.value?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', closeOnEscape))
</script>

<template>
  <div class="modal-backdrop" @click.self="close">
    <form class="modal new-project-modal" @submit.prevent="create">
      <p class="eyebrow">New project</p>
      <label>
        Name
        <input v-model="name" class="ticket-title-input" ref="nameInput" placeholder="my-project" :disabled="creating" />
      </label>
      <label>
        Parent directory
        <span class="new-project-parent">
          <input v-model="parentDirectory" placeholder="/Users/you/Code" :disabled="creating" />
          <button type="button" class="secondary" :disabled="creating" @click="browse">Browse</button>
        </span>
      </label>
      <code class="new-project-preview">{{ targetPreview }}</code>
      <span v-if="error" class="field-hint field-error" role="alert">{{ error }}</span>
      <div class="modal-actions">
        <button type="button" class="secondary" :disabled="creating" @click="close">Cancel</button>
        <button type="submit" :disabled="!canCreate">{{ creating ? 'Creating…' : 'Create' }}</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.new-project-modal {
  display: grid;
  gap: 12px;
  width: min(520px, 92vw);
}

.new-project-modal label {
  display: grid;
  gap: 4px;
}

.new-project-parent {
  display: flex;
  gap: 8px;
}

.new-project-parent input {
  flex: 1;
}

.new-project-preview {
  overflow-wrap: anywhere;
}
</style>
