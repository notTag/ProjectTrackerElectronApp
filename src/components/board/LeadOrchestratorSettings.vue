<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PromptRulesEditor from '@/components/PromptRulesEditor.vue'
import PromptViewToggle from '@/components/PromptViewToggle.vue'
import { leadPromptView } from '@/modalWidth'
import {
  DEFAULT_LEAD_ORCHESTRATOR_PROMPT,
  LEAD_ORCHESTRATOR_RUN_KEY,
  leadOrchestratorSavedPrompt
} from '@/shared/projectTypes'
import { useBoardContext } from './boardContext'
import HeadlessOrchestratorStatus from './HeadlessOrchestratorStatus.vue'
import LeadOrchestratorLaunchSettings from './LeadOrchestratorLaunchSettings.vue'

const { board, projectPath, store } = useBoardContext()

const savedPrompt = computed(() => leadOrchestratorSavedPrompt(board.value))
const usesAppDefault = computed(() => !board.value.leadOrchestratorPrompt?.trim())
const draft = ref(savedPrompt.value)
let unsavedRulesPrompt: string | null = null
const holdRulesDraft = (prompt: string) => {
  unsavedRulesPrompt = prompt
}
watch(savedPrompt, (prompt) => {
  const isOwnSaveLanding = prompt === draft.value
  if (isOwnSaveLanding) return
  unsavedRulesPrompt = null
  draft.value = prompt
})

const isAppDefault = (prompt: string) => !prompt.trim() || prompt.trim() === DEFAULT_LEAD_ORCHESTRATOR_PROMPT

const save = (prompt: string) => {
  unsavedRulesPrompt = null
  const followsAppDefault = isAppDefault(prompt)
  draft.value = followsAppDefault ? DEFAULT_LEAD_ORCHESTRATOR_PROMPT : prompt
  void store.setLeadOrchestratorPrompt(projectPath.value, followsAppDefault ? '' : prompt)
}

const commitDraft = () => {
  const unsavedPrompt = unsavedRulesPrompt ?? draft.value
  if (unsavedPrompt !== savedPrompt.value) save(unsavedPrompt)
}

onBeforeUnmount(commitDraft)
</script>

<template>
  <div class="lead-orchestrator-settings">
    <p class="field-hint">
      One session per board, started from the Auto Run modal. It coordinates the lane orchestrators; this prompt says how.
      Synced with the board.
    </p>
    <div class="lead-orchestrator-prompt">
      <span class="lane-prompt-label-row">
        <span id="lead-orchestrator-prompt-label">Lead orchestrator prompt</span>
        <PromptViewToggle v-model="leadPromptView" label="Lead orchestrator prompt" @before-switch="commitDraft" />
      </span>
      <span class="field-hint">{{ usesAppDefault ? 'Uses the app default' : "This board's own prompt" }}</span>
      <PromptRulesEditor
        v-if="leadPromptView === 'rules'"
        :prompt="draft"
        label="Lead orchestrator prompt"
        :offers-global-rules="false"
        @save="save"
        @draft="holdRulesDraft"
      />
      <textarea
        v-else
        v-model="draft"
        aria-labelledby="lead-orchestrator-prompt-label"
        class="agent-prompt orchestrator-prompt"
        spellcheck="false"
        @blur="commitDraft"
      />
    </div>
    <p class="field-hint">
      Added at launch, not editable here: project path and name, DB path, lane list with each lane orchestrator's session,
      shell tab recipes, and the app's safety rules. Blank prompt → app default.
    </p>
    <button v-if="!usesAppDefault" type="button" class="secondary" @click="save('')">Reset to default</button>
    <HeadlessOrchestratorStatus :lane-id="LEAD_ORCHESTRATOR_RUN_KEY" />
    <LeadOrchestratorLaunchSettings />
  </div>
</template>

<style scoped>
.lead-orchestrator-settings,
.lead-orchestrator-prompt {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lead-orchestrator-settings > p {
  margin: 0;
}

.lead-orchestrator-settings > button {
  align-self: flex-start;
}
</style>
