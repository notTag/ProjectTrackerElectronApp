<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type VNode } from 'vue'
import { laneModalExpanded, laneModalSectionsOpen, lanePromptView, vEdgeResize } from '@/modalWidth'
import ExpandToggle from '@/components/ExpandToggle.vue'
import ModelField from '@/components/ModelField.vue'
import InfoTip from '@/components/InfoTip.vue'
import OrchestratorPollStepper from './OrchestratorPollStepper.vue'
import { contextFileError, markdownFileTip } from './markdownFileField'
import NextLaneRulesTable from './NextLaneRulesTable.vue'
import EyeOffIcon from '@/components/icons/EyeOffIcon.vue'
import FullAutoToggle from './FullAutoToggle.vue'
import PromptRulesEditor from '@/components/PromptRulesEditor.vue'
import PromptViewToggle from '@/components/PromptViewToggle.vue'
import MachineSelect from '@/components/machines/MachineSelect.vue'
import RemotePathField from '@/components/machines/RemotePathField.vue'
import { TERMINAL_TARGETS } from '@/shared/openInTargets'
import {
  activeWorkflowId,
  autoRunUsesWorktrees,
  boardGlobalRules,
  boardLaneById,
  findAgent,
  isRemoteMachine,
  orchestratorPollActive,
  orchestratorPollMinutes,
  orchestratorPromptMissingTokens,
  laneOrchestratorPrompt,
  laneUsesAppDefaultPrompt,
  orchestratorPromptPatch,
  agentPromptTokenHelp,
  orchestratorPromptTokenHelp,
  plural,
  promptRules,
  rulesEditRewritesPrompt,
  rulesToPrompt,
  steppedOrchestratorPoll,
  toggleLaneModalFieldInLane,
  updateLaneInBoard,
  LANE_MODAL_FIELDS,
  UNASSIGNED_LANE_ID,
  UNASSIGNED_LANE_NAME,
  type LaneMarkdownKind,
  type LaneModalField,
  type LaneModalSection,
  type SwimLane
} from '@/shared/projectTypes'
import { useBackdropPress } from './backdropPress'
import ModalStepZone from './ModalStepZone.vue'
import { NO_NEIGHBOURS, type NeighbourIds } from './neighbourIds'
import { useBoardContext } from './boardContext'
import { lanePublishButton } from './lanePublishButton'
import { useRowConfirm } from '@/components/rowConfirm'

const props = defineProps<{ lane: SwimLane; neighbours: NeighbourIds }>()
const emit = defineEmits<{ close: []; delete: [lane: SwimLane]; step: [laneId: string] }>()

const {
  store,
  projectPath,
  board,
  agents,
  preferences,
  savePreferences,
  editLane,
  autoRunTerminal,
  autoRunAgent,
  orchestratorContextFor,
  nextLaneOptionsFor
} = useBoardContext()
const { notePressTarget, closeIfPressStartedOnBackdrop } = useBackdropPress()

// Bound as :text strings so they can carry \n line breaks for the bubble's pre-line (#112).
const agentPromptTip =
  'Instructions given to the agent each time it starts on a ticket in this lane. Saved with the lane. The Agent markdown file below is additional context added after this text at launch; it can hold the instructions on its own.' +
  `\n\n${agentPromptTokenHelp()}`
const orchestratorPromptTip =
  "Instructions for this lane's orchestrator session, which dispatches and monitors ticket agents. A lane without its own prompt uses the app default, one prompt shared by every lane in every project. Editing the text gives this lane its own prompt; Save as app default makes the text the app default for every lane without its own prompt, and Restore app default drops this lane's own prompt." +
  '\n\nThe Agent Orchestrator markdown file below (default SwimlaneAgentPrompt/<lane>/AgentOrchestratorPrompt.md) is additional prompt context added after this text at launch. It does not replace it.' +
  `\n\n${orchestratorPromptTokenHelp()}`
const LANE_FULL_AUTO_EXPLANATION =
  "Full auto: new tickets created in this lane start with Full auto on. Tickets already on the board keep their own setting. Next Lane rules (and their Otherwise lane) set where a ticket moves when its checklist is done."

// Lane settings modal fields. The Display modal's list is every lane's default;
// a lane's eye button can only hide further. Display-only: values still reach the agent.
const laneFieldShownOnBoard = (field: LaneModalField) => !preferences.value.hiddenLaneModalFields.includes(field)
const laneFieldHiddenInLane = (field: LaneModalField, laneId: string) =>
  preferences.value.hiddenLaneModalFieldsByLane[laneId]?.includes(field) ?? false
const showsLaneField = (field: LaneModalField, laneId: string) =>
  laneFieldShownOnBoard(field) && !laneFieldHiddenInLane(field, laneId)
const showsLaneSection = (section: LaneModalSection, laneId: string) =>
  LANE_MODAL_FIELDS.some((field) => field.section === section && showsLaneField(field.id, laneId))
const rememberLaneSectionOpen = (section: LaneModalSection, event: Event) => {
  const details = event.target as HTMLDetailsElement
  laneModalSectionsOpen[section] = details.open
}
const toggleLaneFieldInLane = (laneId: string, field: LaneModalField) =>
  savePreferences(toggleLaneModalFieldInLane(preferences.value, laneId, field))

const laneFieldsMenuOpen = ref(false)
const laneFieldsMenuRef = ref<HTMLElement | null>(null)
const closeLaneFieldsMenuOnOutsideClick = (event: PointerEvent) => {
  if (laneFieldsMenuRef.value?.contains(event.target as Node)) return
  laneFieldsMenuOpen.value = false
}
onMounted(() => window.addEventListener('pointerdown', closeLaneFieldsMenuOnOutsideClick))
onBeforeUnmount(() => window.removeEventListener('pointerdown', closeLaneFieldsMenuOnOutsideClick))

// Steps inside the queued mutate, not from the view's lane: the view only sees
// a click's result once its write lands, so fast clicks would repeat a step.
const stepOrchestratorPoll = (laneId: string, step: -1 | 1) => {
  void store.updateBoard(projectPath.value, (board) => {
    const currentLane = boardLaneById(board, laneId)
    const patch = currentLane && steppedOrchestratorPoll(currentLane, step)
    return patch ? updateLaneInBoard(board, laneId, patch) : board
  })
}

const orchestratorPollTooltip = (lane: SwimLane): string => {
  if (!orchestratorPollActive(lane)) return 'The Orchestrator agent never polls: it waits for messages from the ticket agents.'
  const pollInterval = plural(orchestratorPollMinutes(lane), 'minute')
  return `The Orchestrator agent will poll running agents every ${pollInterval}.`
}

// A model id belongs to one CLI ('opus' means nothing to Codex), so switching
// the agent clears it rather than handing the new CLI a model it can't run.
// An orchestrator left on "Same as ticket agent" follows the ticket agent, so
// its model is cleared along with it.
const changeLaneAutoRunAgent = (lane: SwimLane, autoRunAgentId: string) => {
  const orchestratorFollowsTicketAgent = !lane.orchestratorAgentId
  const orchestratorModelPatch = orchestratorFollowsTicketAgent ? { orchestratorModel: undefined } : {}
  editLane(lane, { autoRunAgentId, autoRunModel: undefined, ...orchestratorModelPatch })
}

const pinnedAutoRunAgent = (lane: SwimLane) => (lane.autoRunAgentId ? {} : { autoRunAgentId: autoRunAgent(lane).id })

const editLaneAutoRunModel = (lane: SwimLane, autoRunModel: string) =>
  editLane(lane, { ...pinnedAutoRunAgent(lane), autoRunModel: autoRunModel || undefined })

const editLaneOrchestratorModel = (lane: SwimLane, orchestratorModel: string) => {
  const agentPatch = lane.orchestratorAgentId ? {} : pinnedAutoRunAgent(lane)
  editLane(lane, { ...agentPatch, orchestratorModel: orchestratorModel || undefined })
}

const globalRuleCount = (kind: LaneMarkdownKind) => boardGlobalRules(board.value, kind).length
const globalRulesNote = (kind: LaneMarkdownKind) => {
  const count = globalRuleCount(kind)
  const ruleCount = plural(count, 'global rule')
  const verb = count === 1 ? 'applies' : 'apply'
  return `🌐 ${ruleCount} also ${verb} · switch to Rules to edit`
}

const appDefaultOrchestratorPrompt = computed(() => orchestratorContextFor(autoRunTerminal(props.lane)).appDefaultPrompt)

const openLaneUsesAppDefault = computed(() => laneUsesAppDefaultPrompt(props.lane))

const openLaneOrchestratorPrompt = computed(() => laneOrchestratorPrompt(props.lane, appDefaultOrchestratorPrompt.value))

const openLaneMissingOrchestratorTokens = computed(() => orchestratorPromptMissingTokens(openLaneOrchestratorPrompt.value))

type LaneTextField = LaneMarkdownKind | 'agentFile' | 'orchestratorFile'
const savedLaneText: Record<LaneTextField, () => string> = {
  agent: () => props.lane.agentPrompt ?? '',
  orchestrator: () => openLaneOrchestratorPrompt.value,
  agentFile: () => props.lane.agentFilePath,
  orchestratorFile: () => props.lane.orchestratorFilePath ?? ''
}
const LANE_TEXT_FIELDS = Object.keys(savedLaneText) as LaneTextField[]
const laneTextDraft = ref<Record<LaneTextField, string>>({ agent: '', orchestrator: '', agentFile: '', orchestratorFile: '' })
const resetDraftsToSavedText = () => {
  for (const field of LANE_TEXT_FIELDS) laneTextDraft.value[field] = savedLaneText[field]()
}

type LaneStoreStatus = { savedMessage: string; error: string }
const idleLaneStoreStatus = (): LaneStoreStatus => ({ savedMessage: '', error: '' })

const openLaneOrchestratorDiffersFromAppDefault = computed(() => {
  const typedPrompt = laneTextDraft.value.orchestrator.trim()
  const untouchedAppDefault = openLaneUsesAppDefault.value && typedPrompt === openLaneOrchestratorPrompt.value.trim()
  return typedPrompt !== '' && typedPrompt !== appDefaultOrchestratorPrompt.value.trim() && !untouchedAppDefault
})

type LaneTextPatch = Partial<Omit<SwimLane, 'id'>>
type HeldLaneEdit = { projectPath: string; workflowId: string; laneId: string; patch: LaneTextPatch; textBeforeTyping?: string }
const heldEdits = reactive<Partial<Record<LaneTextField, HeldLaneEdit>>>({})
const hasHeldEdits = computed(() => Object.keys(heldEdits).length > 0)

const showSavedTextUnlessTyping = (field: LaneTextField, savedText: string) => {
  if (!heldEdits[field]) laneTextDraft.value[field] = savedText
}
for (const field of LANE_TEXT_FIELDS) {
  watch(savedLaneText[field], (savedText) => showSavedTextUnlessTyping(field, savedText), { immediate: true })
}
watch(
  () => props.lane.id,
  (laneId) => void store.ensureLaneMarkdownFiles(projectPath.value, laneId),
  { immediate: true }
)

const shownWorkflowId = computed(() => activeWorkflowId(board.value))
const shownLaneKey = computed(() => `${projectPath.value}:${shownWorkflowId.value}:${props.lane.id}`)

const laneTextPatch: Record<LaneTextField, (text: string) => LaneTextPatch> = {
  agent: (text) => ({ agentPrompt: text }),
  orchestrator: (text) => orchestratorPromptPatch(text, appDefaultOrchestratorPrompt.value),
  agentFile: (text) => ({ agentFilePath: text }),
  orchestratorFile: (text) => ({ orchestratorFilePath: text })
}

const savesInFlight: Record<LaneTextField, number> = { agent: 0, orchestrator: 0, agentFile: 0, orchestratorFile: 0 }
const textBeforeTyping = (field: LaneTextField): string | undefined => {
  const held = heldEdits[field]
  if (held) return held.textBeforeTyping
  const savedTextIsOutdated = savesInFlight[field] > 0
  return savedTextIsOutdated ? undefined : savedLaneText[field]()
}

const holdLaneText = (lane: SwimLane, field: LaneTextField, text: string) => {
  heldEdits[field] = {
    projectPath: projectPath.value,
    workflowId: shownWorkflowId.value,
    laneId: lane.id,
    patch: laneTextPatch[field](text),
    textBeforeTyping: textBeforeTyping(field)
  }
}

const dropHeldEdit = (field: LaneTextField) => {
  delete heldEdits[field]
  laneTextDraft.value[field] = savedLaneText[field]()
}

const saveHeldEdit = async (field: LaneTextField, held: HeldLaneEdit) => {
  savesInFlight[field] += 1
  try {
    await store.updateWorkflowLane(held.projectPath, held.workflowId, held.laneId, held.patch)
  } finally {
    savesInFlight[field] -= 1
  }
}

const commitHeldEdits = () => {
  for (const field of LANE_TEXT_FIELDS) {
    const held = heldEdits[field]
    if (!held) continue
    delete heldEdits[field]
    void saveHeldEdit(field, held)
  }
}

watch(shownLaneKey, () => {
  laneFieldsMenuOpen.value = false
  laneStoreStatus.value = idleLaneStoreStatus()
  commitHeldEdits()
  resetDraftsToSavedText()
})
onBeforeUnmount(commitHeldEdits)

const laneStoreStatus = ref<LaneStoreStatus>(idleLaneStoreStatus())
const laneStoreLink = computed(() => board.value.laneStoreLinks?.[props.lane.id])
const getUpdateConfirm = useRowConfirm()

const focusMountedButton = ({ el }: VNode) => el?.focus()

const ignoreHeldKey = (event: KeyboardEvent) => {
  if (event.repeat) event.preventDefault()
}

const confirmLaneUpdate = (event: MouseEvent, lane: SwimLane) => {
  const isDoubleClick = event.detail > 1
  if (!isDoubleClick) return getLaneUpdate(lane)
}

const isUnassignedLane = computed(() => props.lane.id === UNASSIGNED_LANE_ID)
const hasHeaderStatus = computed(() => {
  const { error, savedMessage } = laneStoreStatus.value
  return isUnassignedLane.value || Boolean(error || savedMessage)
})

const publishButton = computed(() => lanePublishButton(laneStoreLink.value, hasHeldEdits.value))

const runLaneStoreAction = async (lane: SwimLane, action: () => Promise<boolean>, doneMessage: string) => {
  const succeeded = await action()
  if (props.lane.id !== lane.id) return
  laneStoreStatus.value = succeeded ? { savedMessage: doneMessage, error: '' } : { savedMessage: '', error: store.error ?? '' }
}

const publishLane = (lane: SwimLane) => {
  const doneMessage = laneStoreLink.value ? 'Republished' : 'Published'
  return runLaneStoreAction(lane, () => store.publishLane(projectPath.value, lane.id), doneMessage)
}

const getLaneUpdate = (lane: SwimLane) => {
  getUpdateConfirm.cancel()
  return runLaneStoreAction(lane, () => store.getLaneUpdate(projectPath.value, lane.id), 'Updated from the store')
}

const onLaneTextInput = (lane: SwimLane, field: LaneTextField, event: Event) => {
  const text = (event.target as HTMLInputElement | HTMLTextAreaElement).value
  laneTextDraft.value[field] = text
  const typingWasUndone = text === textBeforeTyping(field)
  if (typingWasUndone) dropHeldEdit(field)
  else holdLaneText(lane, field, text)
}

const onRulesDraft = (lane: SwimLane, kind: LaneMarkdownKind, text: string) => {
  const promptBeforeTyping = textBeforeTyping(kind)
  const typingWasUndone = promptBeforeTyping !== undefined && text === rulesToPrompt(promptRules(promptBeforeTyping))
  if (typingWasUndone) dropHeldEdit(kind)
  else holdLaneText(lane, kind, text)
}

const saveRulesPrompt = (lane: SwimLane, kind: LaneMarkdownKind, text: string) => {
  laneTextDraft.value[kind] = text
  holdLaneText(lane, kind, text)
  commitHeldEdits()
}

const rulesEditorHandlers = (kind: LaneMarkdownKind) => {
  const { lane } = props
  const editedLaneKey = shownLaneKey.value
  const editorIsStillShown = () => shownLaneKey.value === editedLaneKey
  return {
    onSave: (text: string) => {
      if (editorIsStillShown()) saveRulesPrompt(lane, kind, text)
    },
    onDraft: (text: string) => {
      if (editorIsStillShown()) onRulesDraft(lane, kind, text)
    }
  }
}

const followAppOrchestratorPrompt = (boardPath: string, workflowId: string, lane: SwimLane) =>
  store.updateWorkflowLane(boardPath, workflowId, lane.id, { currentAgentOrchestratorPrompt: '' })

const saveOrchestratorPromptAsAppDefault = async (lane: SwimLane) => {
  delete heldEdits.orchestrator
  const boardPath = projectPath.value
  const workflowId = shownWorkflowId.value
  const typedPrompt = laneTextDraft.value.orchestrator
  const saved = await store.saveDefaultOrchestratorPrompt(typedPrompt)
  if (saved) void followAppOrchestratorPrompt(boardPath, workflowId, lane)
}

const restoreAppOrchestratorPrompt = (lane: SwimLane) => {
  delete heldEdits.orchestrator
  void followAppOrchestratorPrompt(projectPath.value, shownWorkflowId.value, lane)
}

const stepTargets = computed(() => (laneFieldsMenuOpen.value ? NO_NEIGHBOURS : props.neighbours))

// BoardView's single Escape handler calls this at its place in the order.
defineExpose({
  closeMenuOnEscape: () => {
    if (!laneFieldsMenuOpen.value) return false
    // The focused checkbox unmounts with the popover; hand focus back to its toggle.
    laneFieldsMenuRef.value?.querySelector<HTMLElement>('button')?.focus()
    laneFieldsMenuOpen.value = false
    return true
  }
})
</script>

<template>
  <div
    class="modal-backdrop modal-stepper"
    @pointerdown="notePressTarget"
    @click="closeIfPressStartedOnBackdrop($event, () => emit('close'))"
  >
    <ModalStepZone
      side="previous"
      label="Previous lane"
      :target-id="stepTargets.previousId"
      @step="emit('step', $event)"
    />
    <section v-edge-resize="'lane'" class="modal lane-modal resizable" :class="{ expanded: laneModalExpanded }">
      <div class="ticket-modal-header">
        <p class="eyebrow">Swim lane</p>
        <FullAutoToggle
          v-if="showsLaneField('fullAuto', lane.id)"
          :pressed="Boolean(lane.fullAuto)"
          :explanation="LANE_FULL_AUTO_EXPLANATION"
          @toggle="editLane(lane, { fullAuto: !lane.fullAuto })"
        />
        <div ref="laneFieldsMenuRef" class="filter-menu">
          <button
            type="button"
            class="icon-button"
            title="Settings shown for this lane"
            :aria-label="`Settings shown for ${lane.name}`"
            aria-haspopup="true"
            :aria-expanded="laneFieldsMenuOpen"
            @click="laneFieldsMenuOpen = !laneFieldsMenuOpen"
          >
            <EyeOffIcon />
          </button>
          <div v-if="laneFieldsMenuOpen" class="filter-popover" role="group" aria-label="Settings shown for this lane">
            <label
              v-for="field in LANE_MODAL_FIELDS"
              :key="field.id"
              :title="laneFieldShownOnBoard(field.id) ? undefined : 'Hidden for the whole board'"
            >
              <input
                type="checkbox"
                :checked="showsLaneField(field.id, lane.id)"
                :disabled="!laneFieldShownOnBoard(field.id)"
                @change="toggleLaneFieldInLane(lane.id, field.id)"
              />
              <span>
                {{ field.label }}
                <small v-if="!laneFieldShownOnBoard(field.id)" class="field-hint">Hidden for the whole board</small>
              </span>
            </label>
          </div>
        </div>
        <ExpandToggle v-model="laneModalExpanded" />
        <div class="lane-modal-actions">
          <template v-if="!isUnassignedLane">
            <button
              class="secondary danger lane-delete"
              :title="`Delete ${lane.name} — its tickets move to ${UNASSIGNED_LANE_NAME}`"
              @click="emit('delete', lane)"
            >
              Delete lane
            </button>
            <button
              class="secondary"
              :aria-label="`${publishButton.label} ${lane.name}`"
              :title="publishButton.title"
              :disabled="publishButton.disabled"
              @click="publishLane(lane)"
            >
              {{ publishButton.label }}
            </button>
            <template v-if="laneStoreLink?.updatePending">
              <button
                v-if="getUpdateConfirm.pendingActionOf(lane.id)"
                class="secondary danger lane-get-update"
                :aria-label="`Confirm get update for ${lane.name}`"
                title="Replace this lane's settings and prompts with the store version. Local edits are lost."
                @click="confirmLaneUpdate($event, lane)"
                @vue:mounted="focusMountedButton"
                @keydown="ignoreHeldKey"
                @blur="getUpdateConfirm.cancel"
                @keydown.escape.stop="getUpdateConfirm.cancel"
              >
                ✓
              </button>
              <button
                v-else
                class="secondary danger lane-get-update"
                :aria-label="`Get update for ${lane.name}`"
                title="Replace this lane's settings and prompts with the store version. Local edits are lost."
                @click="getUpdateConfirm.start(lane.id, 'update')"
              >
                Get update
              </button>
            </template>
          </template>
          <button @click="emit('close')">Done</button>
        </div>
        <div v-if="hasHeaderStatus" class="lane-modal-status">
          <span v-if="isUnassignedLane" class="field-hint">This column always exists — it holds tickets with no status.</span>
          <span v-if="laneStoreStatus.error" class="field-hint field-error">{{ laneStoreStatus.error }}</span>
          <span v-else-if="laneStoreStatus.savedMessage" class="field-hint">{{ laneStoreStatus.savedMessage }}</span>
        </div>
      </div>
      <input
        class="ticket-title-input"
        :value="lane.name"
        @change="editLane(lane, { name: ($event.target as HTMLInputElement).value })"
      />

      <details
        v-if="showsLaneSection('agent', lane.id)"
        class="modal-section"
        :open="laneModalSectionsOpen.agent"
        @toggle="rememberLaneSectionOpen('agent', $event)"
      >
        <summary class="eyebrow">Agent</summary>
        <div class="modal-section-body">
          <label v-if="showsLaneField('agentPrompt', lane.id)" for="lane-agent-prompt">
            <span class="lane-prompt-label-row">
              <span class="label-with-tip">
                <span id="lane-agent-prompt-label">Agent prompt</span>
                <InfoTip :text="agentPromptTip" />
              </span>
              <PromptViewToggle v-model="lanePromptView.agent" label="Agent prompt" @before-switch="commitHeldEdits" />
            </span>
            <template v-if="lanePromptView.agent === 'rules'">
              <PromptRulesEditor
                :key="shownLaneKey"
                :prompt="laneTextDraft.agent"
                label="Agent prompt"
                :global-rules="boardGlobalRules(board, 'agent')"
                v-bind="rulesEditorHandlers('agent')"
                @save-global="store.setGlobalRules(projectPath, 'agent', $event)"
              />
              <span v-if="rulesEditRewritesPrompt(laneTextDraft.agent)" class="field-hint">
                Editing here rewrites the prompt as a bullet list.
              </span>
            </template>
            <textarea
              v-else
              id="lane-agent-prompt"
              aria-labelledby="lane-agent-prompt-label"
              class="agent-prompt"
              :value="laneTextDraft.agent"
              placeholder="Instructions for the agent that handles tickets in this lane — format, required sections, clarifying questions to ask..."
              @input="onLaneTextInput(lane, 'agent', $event)"
              @change="commitHeldEdits"
            />
            <span v-if="lanePromptView.agent !== 'rules' && globalRuleCount('agent')" class="field-hint">
              {{ globalRulesNote('agent') }}
            </span>
          </label>

          <label v-if="showsLaneField('agentFile', lane.id)" for="lane-agent-file">
            <span class="label-with-tip">
              <span id="lane-agent-file-label">Agent markdown file</span>
              <InfoTip :text="markdownFileTip" />
            </span>
            <input
              id="lane-agent-file"
              aria-labelledby="lane-agent-file-label"
              class="agent-file-path"
              :value="laneTextDraft.agentFile"
              placeholder="/Users/you/Projects/thing/docs/agent-prompt.md"
              @input="onLaneTextInput(lane, 'agentFile', $event)"
              @change="commitHeldEdits"
            />
            <span v-if="contextFileError(lane.agentFilePath)" class="field-hint field-error">
              {{ contextFileError(lane.agentFilePath) }}
            </span>
          </label>

          <label v-if="showsLaneField('output', lane.id)">
            Output
            <textarea
              class="agent-prompt"
              :value="lane.outputTarget ?? ''"
              placeholder="A file, a directory, or where it goes — e.g. a new folder inside the project directory"
              @change="editLane(lane, { outputTarget: ($event.target as HTMLTextAreaElement).value })"
            />
            <span class="field-hint">Where the agent puts its work. An existing directory is used as-is, no prompt.</span>
          </label>
        </div>
      </details>

      <details
        v-if="showsLaneSection('orchestrator', lane.id)"
        class="modal-section"
        :open="laneModalSectionsOpen.orchestrator"
        @toggle="rememberLaneSectionOpen('orchestrator', $event)"
      >
        <summary class="eyebrow">
          Orchestrator
          <span
            v-if="openLaneMissingOrchestratorTokens.length && !laneModalSectionsOpen.orchestrator"
            class="field-error"
          >
            · prompt missing {{ openLaneMissingOrchestratorTokens.join(', ') }}
          </span>
        </summary>
        <div class="modal-section-body">
          <label v-if="showsLaneField('orchestratorPrompt', lane.id)" for="lane-orchestrator-prompt">
            <span class="lane-prompt-label-row">
              <span class="label-with-tip">
                <span id="lane-orchestrator-prompt-label">Orchestrator prompt</span>
                <InfoTip :text="orchestratorPromptTip" />
              </span>
              <PromptViewToggle v-model="lanePromptView.orchestrator" label="Orchestrator prompt" @before-switch="commitHeldEdits" />
            </span>
            <span class="field-hint lane-prompt-source">
              {{ openLaneUsesAppDefault ? 'Uses the app default' : "This lane's own prompt" }}
            </span>
            <template v-if="lanePromptView.orchestrator === 'rules'">
              <PromptRulesEditor
                :key="shownLaneKey"
                :prompt="laneTextDraft.orchestrator"
                label="Orchestrator prompt"
                :global-rules="boardGlobalRules(board, 'orchestrator')"
                v-bind="rulesEditorHandlers('orchestrator')"
                @save-global="store.setGlobalRules(projectPath, 'orchestrator', $event)"
              />
              <span v-if="rulesEditRewritesPrompt(laneTextDraft.orchestrator)" class="field-hint">
                Editing here rewrites the prompt as a bullet list.
              </span>
            </template>
            <textarea
              v-else
              id="lane-orchestrator-prompt"
              aria-labelledby="lane-orchestrator-prompt-label"
              class="agent-prompt orchestrator-prompt"
              :value="laneTextDraft.orchestrator"
              spellcheck="false"
              @input="onLaneTextInput(lane, 'orchestrator', $event)"
              @change="commitHeldEdits"
            />
            <span v-if="lanePromptView.orchestrator !== 'rules' && globalRuleCount('orchestrator')" class="field-hint">
              {{ globalRulesNote('orchestrator') }}
            </span>
          </label>
          <span v-if="openLaneMissingOrchestratorTokens.length" class="field-hint field-error">
            Missing {{ openLaneMissingOrchestratorTokens.join(', ') }}: the orchestrator won't know which tickets to watch.
          </span>
          <div
            v-if="
              showsLaneField('orchestratorPrompt', lane.id) &&
              (openLaneOrchestratorDiffersFromAppDefault || !openLaneUsesAppDefault)
            "
            class="lane-prompt-actions"
          >
            <button
              v-if="openLaneOrchestratorDiffersFromAppDefault"
              class="secondary lane-prompt-save-default"
              type="button"
              title="Every lane without its own prompt uses this, in every project"
              @mousedown.prevent
              @click="saveOrchestratorPromptAsAppDefault(lane)"
            >
              Save as app default
            </button>
            <button
              v-if="!openLaneUsesAppDefault"
              class="secondary lane-prompt-restore-app-default"
              type="button"
              @mousedown.prevent
              @click="restoreAppOrchestratorPrompt(lane)"
            >
              Restore app default
            </button>
          </div>

          <label v-if="showsLaneField('orchestratorFile', lane.id)" for="lane-orchestrator-file">
            <span class="label-with-tip">
              <span id="lane-orchestrator-file-label">Agent Orchestrator markdown file</span>
              <InfoTip :text="markdownFileTip" />
            </span>
            <input
              id="lane-orchestrator-file"
              aria-labelledby="lane-orchestrator-file-label"
              class="agent-file-path"
              :value="laneTextDraft.orchestratorFile"
              placeholder="/Users/you/Projects/thing/docs/orchestrator.md"
              @input="onLaneTextInput(lane, 'orchestratorFile', $event)"
              @change="commitHeldEdits"
            />
            <span v-if="contextFileError(lane.orchestratorFilePath)" class="field-hint field-error">
              {{ contextFileError(lane.orchestratorFilePath) }}
            </span>
          </label>

          <div class="field-row">
            <OrchestratorPollStepper
              v-if="showsLaneField('orchestratorPoll', lane.id)"
              :settings="lane"
              id-prefix="orchestrator"
              poller="orchestrator"
              :tooltip="orchestratorPollTooltip(lane)"
              @step="stepOrchestratorPoll(lane.id, $event)"
              @set-minutes="editLane(lane, { orchestratorPollMinutes: $event })"
            />
            <label v-if="showsLaneField('orchestratorAgent', lane.id)">
              Agent
              <select
                :value="lane.orchestratorAgentId ?? ''"
                @change="
                  editLane(lane, {
                    orchestratorAgentId: ($event.target as HTMLSelectElement).value || undefined,
                    orchestratorModel: undefined
                  })
                "
              >
                <option value="">Same as ticket agent</option>
                <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
              </select>
            </label>
            <label v-if="showsLaneField('orchestratorModel', lane.id)">
              Model
              <ModelField
                :model-value="lane.orchestratorModel ?? ''"
                :agent="lane.orchestratorAgentId ? findAgent(agents, lane.orchestratorAgentId) : autoRunAgent(lane)"
                :placeholder="lane.orchestratorAgentId ? 'CLI default' : 'Same as ticket model'"
                @update:model-value="editLaneOrchestratorModel(lane, $event)"
              />
            </label>
          </div>
        </div>
      </details>

      <details
        v-if="showsLaneSection('autoRun', lane.id)"
        class="modal-section"
        :open="laneModalSectionsOpen.autoRun"
        @toggle="rememberLaneSectionOpen('autoRun', $event)"
      >
        <summary class="eyebrow">Auto Run</summary>
        <div class="modal-section-body ticket-agent">
          <div class="field-row">
            <label v-if="showsLaneField('autoRunAgent', lane.id)">
              Agent
              <select
                :value="autoRunAgent(lane).id"
                @change="changeLaneAutoRunAgent(lane, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
              </select>
            </label>
            <label v-if="showsLaneField('autoRunShell', lane.id)">
              Shell
              <select
                :value="autoRunTerminal(lane).id"
                @change="editLane(lane, { autoRunTerminalId: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="terminal in TERMINAL_TARGETS" :key="terminal.id" :value="terminal.id">
                  {{ terminal.label }}
                </option>
              </select>
            </label>
          </div>
          <label v-if="showsLaneField('autoRunModel', lane.id)">
            Model
            <ModelField
              :model-value="lane.autoRunModel ?? ''"
              :agent="autoRunAgent(lane)"
              placeholder="CLI default"
              @update:model-value="editLaneAutoRunModel(lane, $event)"
            />
          </label>
          <template v-if="showsLaneField('autoRunMachine', lane.id)">
            <label>
              Machine
              <MachineSelect
                :model-value="lane.autoRunHost ?? ''"
                inherit-label="Ticket's last machine"
                @update:model-value="editLane(lane, { autoRunHost: $event })"
              />
            </label>
            <RemotePathField
              v-if="isRemoteMachine(lane.autoRunHost ?? '')"
              :project-path="projectPath"
              :machine-ref="lane.autoRunHost ?? ''"
            />
          </template>
          <label v-if="showsLaneField('worktrees', lane.id)" class="checkbox-label">
            <input
              type="checkbox"
              :checked="autoRunUsesWorktrees(lane)"
              @change="editLane(lane, { autoRunWorktrees: ($event.target as HTMLInputElement).checked })"
            />
            Worktree and branch per ticket
          </label>
          <NextLaneRulesTable
            v-if="showsLaneField('nextLane', lane.id)"
            :key="lane.id"
            requires-rule-text
            has-otherwise
            :rules="lane.nextLaneRules"
            :lanes="nextLaneOptionsFor(lane.id)"
            :otherwise-lane-id="lane.nextLaneId"
            @update:rules="editLane(lane, { nextLaneRules: $event })"
            @update:otherwise-lane-id="editLane(lane, { nextLaneId: $event })"
          />
          <template v-if="showsLaneField('agentSetsVersion', lane.id)">
            <label class="checkbox-label">
              <input
                type="checkbox"
                :checked="Boolean(lane.agentSetsVersion)"
                @change="editLane(lane, { agentSetsVersion: ($event.target as HTMLInputElement).checked })"
              />
              Agent sets semantic version
            </label>
            <span class="field-hint">This lane's agent decides whether the ticket needs a version and writes it.</span>
          </template>
          <label v-if="showsLaneField('closesTicket', lane.id)" class="checkbox-label">
            <input
              type="checkbox"
              :checked="Boolean(lane.closesTicket)"
              @change="editLane(lane, { closesTicket: ($event.target as HTMLInputElement).checked })"
            />
            Counts as closed: tickets entering this lane count as closed in Metrics
          </label>
          <span class="field-hint">
            The next agent starts on the board's next refresh (about 10 seconds). While you're typing in a field it
            waits until focus leaves it.
          </span>
          <span class="field-hint">
            Auto Run on this lane opens one new window with a tab per visible ticket, each running its agent command.
            With worktrees on, each ticket gets .worktrees/tN on its own branch off freshly fetched main, so parallel
            agents never share a checkout. Terminal needs Accessibility permission to open tabs.
          </span>
        </div>
      </details>
    </section>
    <ModalStepZone
      side="next"
      label="Next lane"
      :target-id="stepTargets.nextId"
      @step="emit('step', $event)"
    />
  </div>
</template>
