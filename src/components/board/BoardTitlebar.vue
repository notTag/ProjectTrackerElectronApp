<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import OfflineBadge from '@/components/OfflineBadge.vue'
import OpenInPicker from '@/components/OpenInPicker.vue'
import TitlebarOverflow, { TITLEBAR_OVERFLOW_MENU } from '@/components/TitlebarOverflow.vue'
import WorkflowPicker from '@/components/WorkflowPicker.vue'
import { useBoardContext } from './boardContext'

defineProps<{ projectTitle: string; githubUrl?: string; pullingIssues: boolean }>()
const emit = defineEmits<{ newTicket: []; newLane: []; toggleSettings: []; pullIssues: [] }>()

const router = useRouter()
const { store, openInStore, projectPath } = useBoardContext()
const actionsCollapsed = ref(false)
</script>

<template>
  <header class="titlebar">
    <div class="titlebar-lead">
      <div class="titlebar-actions">
        <button class="secondary" title="Back to projects" @click="router.push('/')">← Projects</button>
      </div>
      <span class="titlebar-title">{{ projectTitle }}</span>
      <div class="titlebar-actions">
        <Teleport :to="TITLEBAR_OVERFLOW_MENU" :disabled="!actionsCollapsed" defer>
          <OpenInPicker />
          <button
            class="secondary"
            :title="`Open in ${openInStore.selectedTarget.label}`"
            @click="store.openIn(projectPath, openInStore.selectedId)"
          >
            ⌁ Open
          </button>
        </Teleport>
      </div>
    </div>
    <div class="titlebar-actions">
      <OfflineBadge />
      <WorkflowPicker :project-path="projectPath" />
      <button
        class="secondary"
        title="What you want to build"
        @click="emit('newTicket')"
      >
        + Ticket
      </button>
      <Teleport :to="TITLEBAR_OVERFLOW_MENU" :disabled="!actionsCollapsed" defer>
        <button
          class="secondary"
          :disabled="!githubUrl || pullingIssues"
          :title="
            !githubUrl
              ? 'This project has no linked GitHub repository'
              : 'Import open GitHub issues as tickets'
          "
          @click="emit('pullIssues')"
        >
          {{ pullingIssues ? 'Pulling…' : '⇣ Pull issues' }}
        </button>
        <button class="secondary" title="Create swim lane" @click="emit('newLane')">+ Swim lane</button>
      </Teleport>
      <button class="secondary" title="Settings" @click="emit('toggleSettings')">⚙ Settings</button>
      <TitlebarOverflow v-model:collapsed="actionsCollapsed" />
    </div>
  </header>
</template>
