<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { graphPanelStyle, ticketModalExpanded, ticketModalSectionsOpen, vEdgeResize } from '@/modalWidth'
import ExpandToggle from '@/components/ExpandToggle.vue'
import GraphPanelResizeHandle from '@/components/GraphPanelResizeHandle.vue'
import ModelField from '@/components/ModelField.vue'
import NextLaneRulesTable from './NextLaneRulesTable.vue'
import FullAutoToggle from './FullAutoToggle.vue'
import HeadlessOrchestratorStatus from './HeadlessOrchestratorStatus.vue'
import MachineSelect from '@/components/machines/MachineSelect.vue'
import RemotePathField from '@/components/machines/RemotePathField.vue'
import CopyIcon from '@/components/icons/CopyIcon.vue'
import EyeOffIcon from '@/components/icons/EyeOffIcon.vue'
import { project999Api } from '@/services/project999Api'
import { useMachinesStore } from '@/stores/machines'
import {
  addChecklistItem,
  addExternalLink,
  agentForTicket,
  boardWorkflows,
  canGoToAgentTab,
  canResume,
  isTicketOnActiveWorkflow,
  workflowLanes,
  workflowMoveBlock,
  workflowOfTicket,
  type WorkflowMoveBlock,
  type WorkflowSummary,
  checklistProgress,
  effectiveMachine,
  effectiveNextLaneId,
  isFullAuto,
  isRemoteMachine,
  findAgent,
  formatLabels,
  githubErrorMessage,
  hasKillableAgentRun,
  isWebUrl,
  normalizeSemanticVersion,
  parseLabels,
  pullRequestLabel,
  pullRequestStatusLabel,
  removeChecklistItem,
  removeExternalLink,
  isAgentRunningOn,
  runningAgentRuns,
  setChecklistItemDone,
  toggleModalField,
  TICKET_MODAL_FIELDS,
  UNASSIGNED_LANE_ID,
  UNASSIGNED_LANE_NAME,
  type Ticket,
  type TicketModalField,
  type TicketModalSection,
  type TicketPatch
} from '@/shared/projectTypes'
import { useBackdropPress } from './backdropPress'
import { useBoardContext } from './boardContext'
import {
  formatDate,
  formatDateTime,
  attachmentFilesOf,
  isTextFieldPaste,
  trimmedInputValue
} from './boardFormat'
import { ipcErrorMessage } from '@/shared/ipcError'
import { attachImages, editTicketImages, saveImageFiles } from './ticketImages'
import AttachmentThumb from './AttachmentThumb.vue'
import WorkflowMoveDialog from './WorkflowMoveDialog.vue'
import ModalStepZone from './ModalStepZone.vue'
import { NO_NEIGHBOURS, type NeighbourIds } from './neighbourIds'
import { formatDuration, laneTimeTotals } from '@/shared/laneTime'
import { useLaneClock } from './laneClock'

const props = defineProps<{
  ticket: Ticket
  boardView: 'lanes' | 'graph'
  // An upload that failed while the new-ticket draft saved: shown on the ticket it belongs to.
  initialImageError?: string | null
  neighbours: NeighbourIds
}>()
const emit = defineEmits<{
  close: []
  delete: [ticket: Ticket]
  clone: [ticket: Ticket]
  step: [ticketId: string]
  autoRun: [ticket: Ticket]
  killAgent: [ticket: Ticket]
}>()

const {
  store,
  projectPath,
  project,
  board,
  users,
  agents,
  preferences,
  savePreferences,
  laneName,
  nextLaneOptionsFor,
  laneOfTicket
} = useBoardContext()
const { notePressTarget, closeIfPressStartedOnBackdrop } = useBackdropPress()
const machines = useMachinesStore()

const githubUrl = computed(() => project.value?.githubUrl)

const checklistDraft = ref('')
const linkDraft = ref('')
const linkDraftInvalid = ref(false)
const linkInput = ref<HTMLInputElement | null>(null)
const imageError = ref<string | null>(props.initialImageError ?? null)
const modalFieldsMenuOpen = ref(false)

// Display-only: ticketAgentPrompt never reads preferences, so hidden fields still reach the agent.
const hidesModalField = (field: TicketModalField) => preferences.value.hiddenModalFields.includes(field)
const toggleModalFieldVisibility = (field: TicketModalField) =>
  savePreferences(toggleModalField(preferences.value, field))
const showsTicketSection = (section: TicketModalSection) =>
  TICKET_MODAL_FIELDS.some((field) => field.section === section && !hidesModalField(field.id))
const showsLinksSection = computed(
  () => showsTicketSection('links') || Boolean(props.ticket.externalUrl) || Boolean(imageError.value)
)
const rememberTicketSectionOpen = (section: TicketModalSection, event: Event) => {
  const details = event.target as HTMLDetailsElement
  ticketModalSectionsOpen[section] = details.open
}
const revealImageError = (error: string | null) => {
  if (error) ticketModalSectionsOpen.links = true
}
watch(imageError, revealImageError, { immediate: true })

const laneClock = useLaneClock()
const laneTimes = computed(() => laneTimeTotals(props.ticket.laneVisits ?? [], laneClock.value))
const inactiveWorkflowLaneName = (laneId: string) => {
  const allWorkflowLanes = boardWorkflows(board.value).flatMap((workflow) => workflow.lanes)
  return allWorkflowLanes.find((lane) => lane.id === laneId)?.name
}
const laneTimeName = (laneId: string) => {
  if (isTicketOnActiveWorkflow(board.value, { laneId })) return laneName(laneId)
  return inactiveWorkflowLaneName(laneId) ?? 'Deleted lane'
}

const modalFieldsMenuRef = ref<HTMLElement | null>(null)
const closeModalFieldsMenuOnOutsideClick = (event: PointerEvent) => {
  if (modalFieldsMenuRef.value?.contains(event.target as Node)) return
  modalFieldsMenuOpen.value = false
}
onMounted(() => window.addEventListener('pointerdown', closeModalFieldsMenuOnOutsideClick))
onBeforeUnmount(() => window.removeEventListener('pointerdown', closeModalFieldsMenuOnOutsideClick))

// Fields save on change, so Cancel can't just drop a draft. Instead each field
// keeps the value it held just before its first edit this session. Captured at
// edit time, not on open, so a write that lands from elsewhere (a background
// run, an agent, a drag) before the user touches that field is never undone.
// A field that was unset keeps its key as undefined, which clears it on restore.
const valuesBeforeEdit = new Map<keyof TicketPatch, unknown>()

const rememberValuesBeforeEdit = (ticket: Ticket, patch: TicketPatch) => {
  const editedFields = Object.keys(patch) as (keyof TicketPatch)[]
  for (const field of editedFields) {
    if (valuesBeforeEdit.has(field)) continue
    const currentValue = toRaw(ticket[field])
    valuesBeforeEdit.set(field, structuredClone(currentValue))
  }
}

const cancelTicketEdits = () => {
  const ticketId = props.ticket.id
  const restorePatch: TicketPatch = Object.fromEntries(valuesBeforeEdit)
  emit('close')
  if (valuesBeforeEdit.size > 0) void store.updateTicket(projectPath.value, ticketId, restorePatch)
}

let latestFieldSave: Promise<unknown> = Promise.resolve()

const trackFieldSave = (saving: Promise<unknown>) => {
  latestFieldSave = saving.catch(() => undefined)
  return saving
}

const editTicket = (ticket: Ticket, patch: TicketPatch) => {
  const editsOpenTicket = ticket.id === props.ticket.id
  if (editsOpenTicket) rememberValuesBeforeEdit(ticket, patch)
  const saving = store.updateTicket(projectPath.value, ticket.id, patch)
  void trackFieldSave(saving)
}

type DraftField =
  | 'title'
  | 'description'
  | 'labels'
  | 'version'
  | 'branchName'
  | 'worktreePath'
  | 'pullRequestUrl'
type FieldDraft = { text: string; focused: boolean }

const fieldDrafts = ref<Partial<Record<DraftField, FieldDraft>>>({})

const textOf = (event: Event) => (event.target as HTMLInputElement | HTMLTextAreaElement).value

const keepsDraftAfterBlur = (field: DraftField) => field === 'version' && versionInvalid.value

const releaseDraft = async (field: DraftField, draft: FieldDraft) => {
  draft.focused = false
  await latestFieldSave
  const draftReplaced = fieldDrafts.value[field] !== draft
  if (draftReplaced || keepsDraftAfterBlur(field)) return
  delete fieldDrafts.value[field]
}

const showFieldText = (field: DraftField, input: HTMLInputElement, text: string) => {
  input.value = text
  const draft = fieldDrafts.value[field]
  if (draft) draft.text = text
}

const windowLostFocus = (event: Event) => event.target === document.activeElement

const draftBinding = (field: DraftField, storedText: string) => ({
  value: fieldDrafts.value[field]?.text ?? storedText,
  onFocus: (event: Event) => {
    fieldDrafts.value[field] = { text: textOf(event), focused: true }
  },
  onInput: (event: Event) => {
    const draft = fieldDrafts.value[field]
    if (draft) draft.text = textOf(event)
  },
  onBlur: (event: Event) => {
    const draft = fieldDrafts.value[field]
    if (!draft || windowLostFocus(event)) return
    void releaseDraft(field, draft)
  }
})

const TICKET_FULL_AUTO_EXPLANATION =
  "Same as a lane's Full auto, but for this ticket in every lane it enters: when an agent moves this ticket on, the next lane's agent starts on it."

const editTicketLabels = (ticket: Ticket, value: string) => editTicket(ticket, { labels: parseLabels(value) })

const pullRequestRefreshing = ref(false)
const pullRequestError = ref<string | null>(null)

const refreshOpenTicketPullRequest = async () => {
  pullRequestRefreshing.value = true
  pullRequestError.value = null
  try {
    await store.refreshPullRequest(projectPath.value, props.ticket)
  } catch (error) {
    pullRequestError.value = githubErrorMessage(error)
  } finally {
    pullRequestRefreshing.value = false
  }
}

const versionInvalid = ref(false)

// An invalid value is kept in the input with an error instead of being saved.
// A valid one is written back so "v1.4.0" shows as the "1.4.0" it saved as,
// even when that equals the stored value and Vue sees nothing to re-render.
const editTicketVersion = (ticket: Ticket, input: HTMLInputElement) => {
  const version = normalizeSemanticVersion(input.value)
  versionInvalid.value = version === null
  if (version === null) return
  showFieldText('version', input, version ?? '')
  editTicket(ticket, { version })
}

// A version written from outside (an agent's sqlite3 UPDATE) replaces whatever
// invalid text the error was about.
watch(() => props.ticket.version, () => {
  if (fieldDrafts.value.version?.focused) return
  versionInvalid.value = false
  delete fieldDrafts.value.version
})

// Drafts, errors and the cancel snapshot belong to the ticket they were made
// on, not the next one opened. Immediate: opening a ticket refreshes its PR.
watch(
  () => props.ticket.id,
  (_ticketId, previousTicketId) => {
    if (previousTicketId !== undefined) {
      imageError.value = props.initialImageError ?? null
      checklistDraft.value = ''
      linkDraft.value = ''
      linkDraftInvalid.value = false
    }
    modalFieldsMenuOpen.value = false
    fieldDrafts.value = {}
    valuesBeforeEdit.clear()
    pullRequestError.value = null
    versionInvalid.value = false
    void refreshOpenTicketPullRequest()
  },
  { immediate: true }
)

// A new URL points at a different PR, so the cached state is dropped rather
// than shown against it until the refresh lands.
const overridePullRequestUrl = async (ticket: Ticket, rawUrl: string) => {
  const saving = store.updateTicket(projectPath.value, ticket.id, {
    pullRequestUrl: rawUrl.trim() || undefined,
    pullRequestState: undefined,
    pullRequestMergedAt: undefined
  })
  await trackFieldSave(saving)
  await refreshOpenTicketPullRequest()
}

const addChecklistDraft = (ticket: Ticket) => {
  const text = checklistDraft.value.trim()
  if (!text) return
  checklistDraft.value = ''
  editTicket(ticket, { checklist: addChecklistItem(ticket.checklist, text) })
}

const toggleChecklistItem = (ticket: Ticket, index: number, done: boolean) =>
  editTicket(ticket, { checklist: setChecklistItemDone(ticket.checklist, index, done) })

const dropChecklistItem = (ticket: Ticket, index: number) =>
  editTicket(ticket, { checklist: removeChecklistItem(ticket.checklist, index) })

// Invalid input keeps its text so it can be fixed; a duplicate clears, since
// that link is already listed above.
const addLinkDraft = (ticket: Ticket) => {
  const url = linkDraft.value.trim()
  if (!url) return
  linkInput.value?.focus()
  if (!isWebUrl(url)) {
    linkDraftInvalid.value = true
    return
  }
  linkDraft.value = ''
  const isAlreadyListed = ticket.externalLinks?.includes(url)
  if (!isAlreadyListed) editTicketLinks(ticket, (links) => addExternalLink(links, url))
}

const dropExternalLink = (ticket: Ticket, link: string) =>
  editTicketLinks(ticket, (links = []) => removeExternalLink(links, links.indexOf(link)))

// Store state only refreshes after the IPC save returns, so the new list is
// computed inside the queued mutate from the latest saved links: two quick
// adds or removes in a row would otherwise overwrite each other.
const editTicketLinks = (ticket: Ticket, change: (links?: string[]) => string[]) => {
  const updatedAt = new Date().toISOString()
  void store.updateBoard(projectPath.value, (board) => ({
    ...board,
    tickets: board.tickets.map((current) => {
      if (current.id !== ticket.id) return current
      const links = change(current.externalLinks)
      return { ...current, externalLinks: links.length ? links : undefined, updatedAt }
    })
  }))
}

const ticketImageUrl = (imagePath: string) => project999Api.ticketImageUrl(imagePath)

// A later success must not wipe an error another image action raised meanwhile.
const showImageResult = async (saving: Promise<string | null>, unsupportedError: string | null = null) => {
  imageError.value = unsupportedError
  const savingError = await saving
  if (savingError) imageError.value = savingError
}

const pickTicketImages = (ticket: Ticket) =>
  showImageResult(attachImages(projectPath.value, ticket, [project999Api.pickTicketImages(ticket.id)]))

const pasteTicketImages = (ticket: Ticket, event: ClipboardEvent) => {
  if (isTextFieldPaste(event)) return
  const { supported, unsupportedError } = attachmentFilesOf(event.clipboardData)
  if (!supported.length && !unsupportedError) return
  event.preventDefault()
  void showImageResult(saveImageFiles(projectPath.value, ticket, supported), unsupportedError)
}

const dropTicketImages = (ticket: Ticket, event: DragEvent) => {
  const { supported, unsupportedError } = attachmentFilesOf(event.dataTransfer)
  if (!supported.length && !unsupportedError) return
  void showImageResult(saveImageFiles(projectPath.value, ticket, supported), unsupportedError)
}

// The ticket stops listing the image before its file goes.
const removeTicketImage = async (ticket: Ticket, imagePath: string) => {
  imageError.value = null
  try {
    await editTicketImages(projectPath.value, ticket, (images) => images.filter((existingPath) => existingPath !== imagePath))
    await project999Api.removeTicketImage(ticket.id, imagePath)
  } catch (error) {
    imageError.value = ipcErrorMessage(error)
  }
}

const openTicketImage = (imagePath: string) =>
  project999Api.openTicketImage(imagePath).catch((error) => {
    imageError.value = ipcErrorMessage(error)
  })


const showsWhoRunsIt = computed(
  () => !hidesModalField('agent') || !hidesModalField('model') || !hidesModalField('machine')
)

const machineOfTicket = (ticket: Ticket) => effectiveMachine(ticket, laneOfTicket(ticket))
const openTicketMachine = computed(() => machineOfTicket(props.ticket))
const openTicketLaneMachineLabel = computed(() => {
  const laneMachine = effectiveMachine({}, laneOfTicket(props.ticket))
  return `Lane default: ${machines.labelOf(laneMachine)}`
})
const openTicketRunBlocker = computed(() => machines.launchBlocker(projectPath.value, openTicketMachine.value))
const openTicketNextLaneId = computed(() => effectiveNextLaneId(props.ticket, laneOfTicket(props.ticket)))
const openTicketIsFullAuto = computed(() => isFullAuto(props.ticket, laneOfTicket(props.ticket)))

const showsActionItems = computed(() => !hidesModalField('checklist') && Boolean(props.ticket.checklist?.length))

// Watching the open ticket (not the card click) also covers opening from the
// graph view, and a run that finishes while its modal is already open.
// Only unseen runs are written, so reopening a ticket doesn't touch it.
watch(
  () => props.ticket.agentRun,
  (agentRun) => {
    const ticket = props.ticket
    if (!agentRun || agentRun.seenAt !== undefined) return
    void store.markAgentRunSeen(projectPath.value, ticket.id, agentRun.at)
  },
  { immediate: true }
)

// The run's own agent, not the ticket's current pick: only the CLI that
// started a session can resume it.
const ticketCanResume = (ticket: Ticket) => {
  const runAgent = findAgent(agents.value, ticket.agentRun?.agentId ?? ticket.agentId)
  return canResume(ticket, runAgent)
}

const resumeTicketAgent = (ticket: Ticket) => void store.resumeTicketAgent(projectPath.value, ticket)

const hasLiveAgentInLane = (ticket: Ticket) => runningAgentRuns([ticket]).length > 0

const TAB_GONE_NOTICE = 'That tab is no longer open.'
const TAB_GONE_OR_RENAMED_NOTICE = "Couldn't find that tab. It may be closed, or the agent renamed it."
const tabMissNotice = (terminalId: string) => (terminalId === 'iterm2' ? TAB_GONE_OR_RENAMED_NOTICE : TAB_GONE_NOTICE)
const goingToTab = ref(false)
const goToTabError = ref<string | null>(null)
const showsGoToTab = computed(() => project999Api.canFocusTerminalTab() && canGoToAgentTab(props.ticket))
const goToTabTooltip = computed(() =>
  props.ticket.agentRun?.terminalId === 'warp'
    ? "Open Warp — Warp can't focus a specific tab"
    : "Bring this ticket's agent tab to the front"
)

const goToAgentTab = async ({ agentRun }: Ticket) => {
  if (!agentRun?.terminalId || !agentRun.tabTitle) return
  goingToTab.value = true
  goToTabError.value = null
  try {
    const focusResult = await project999Api.focusTerminalTab(agentRun.terminalId, agentRun.tabTitle)
    if (focusResult !== 'focused') goToTabError.value = tabMissNotice(agentRun.terminalId)
  } catch (error) {
    goToTabError.value = ipcErrorMessage(error)
  } finally {
    goingToTab.value = false
  }
}

const WORKFLOW_MOVE_BLOCK_LABELS: Record<NonNullable<WorkflowMoveBlock>, string> = {
  holdsTicketLane: 'Already in this workflow',
  hasNoLanes: 'Has no lanes'
}

const ticketWorkflowId = computed(() => workflowOfTicket(board.value, props.ticket)?.id ?? '')
const workflowOptions = computed(() =>
  boardWorkflows(board.value).map((workflow) => ({
    workflow,
    block: workflowMoveBlock(board.value, workflow, props.ticket)
  }))
)
const ticketAgentRunning = computed(() => isAgentRunningOn(store.agentRunning, props.ticket))
const showsKillAgent = computed(() => hasKillableAgentRun(props.ticket))
const killingAgent = computed(() => Boolean(store.agentKilling[props.ticket.id]))
const agentRunStatusLabel = computed(() =>
  killingAgent.value ? 'Stopping agent…' : `Agent running · ${props.ticket.agentRun?.mode ?? 'terminal'}`
)

const workflowMove = ref<WorkflowSummary | null>(null)
watch(() => props.ticket.id, () => {
  workflowMove.value = null
  goToTabError.value = null
})

const showsStepZones = computed(() => props.boardView !== 'graph')
const nestedDialogOpen = computed(() => modalFieldsMenuOpen.value || Boolean(workflowMove.value))
const stepTargets = computed(() => (nestedDialogOpen.value ? NO_NEIGHBOURS : props.neighbours))

const startWorkflowMove = (select: HTMLSelectElement) => {
  const pickedWorkflow = boardWorkflows(board.value).find((workflow) => workflow.id === select.value)
  select.value = ticketWorkflowId.value
  const pickedWorkflowHasLanes = pickedWorkflow && workflowLanes(board.value, pickedWorkflow).length > 0
  if (!pickedWorkflowHasLanes) return
  workflowMove.value = pickedWorkflow
}

const confirmWorkflowMove = (laneId: string) => {
  workflowMove.value = null
  editTicket(props.ticket, { laneId })
  const staysOnBoard = isTicketOnActiveWorkflow(board.value, { laneId })
  if (!staysOnBoard) emit('close')
}

// Like the delete confirm: Escape closes the fields menu, not the modal under it.
// BoardView's single Escape handler calls this at its place in the order.
defineExpose({
  closeMenuOnEscape: () => {
    if (workflowMove.value) {
      workflowMove.value = null
      return true
    }
    if (!modalFieldsMenuOpen.value) return false
    modalFieldsMenuOpen.value = false
    return true
  }
})
</script>

<template>
  <div
    class="modal-backdrop"
    :class="{ 'graph-ticket-panel': boardView === 'graph', 'modal-stepper': showsStepZones }"
    :style="boardView === 'graph' ? graphPanelStyle : undefined"
    @pointerdown="notePressTarget"
    @click="closeIfPressStartedOnBackdrop($event, () => emit('close'))"
  >
    <GraphPanelResizeHandle v-if="boardView === 'graph'" />
    <ModalStepZone
      v-if="showsStepZones"
      side="previous"
      label="Previous ticket"
      :target-id="stepTargets.previousId"
      @step="emit('step', $event)"
    />
    <!-- Refresh before editing so fields include writes from other processes. -->
    <section
      v-edge-resize="'ticket'"
      class="modal ticket-modal"
      :class="{ expanded: ticketModalExpanded && boardView !== 'graph', resizable: boardView !== 'graph' }"
      @focusin="store.refresh()"
      @paste="pasteTicketImages(ticket, $event)"
    >
      <div class="ticket-modal-header ticket-modal-actions-header">
        <div class="ticket-modal-header-group">
          <button
            class="icon-button secondary ticket-delete"
            title="Delete ticket"
            aria-label="Delete ticket"
            @click="emit('delete', ticket)"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>
          </button>
          <ExpandToggle v-if="boardView !== 'graph'" v-model="ticketModalExpanded" />
          <button type="button" class="icon-button" title="Clone ticket" aria-label="Clone ticket" @click="emit('clone', ticket)">
            <CopyIcon />
          </button>
          <div ref="modalFieldsMenuRef" class="filter-menu">
            <button
              type="button"
              class="icon-button"
              title="Ticket fields"
              aria-label="Ticket fields"
              aria-haspopup="true"
              :aria-expanded="modalFieldsMenuOpen"
              @click="modalFieldsMenuOpen = !modalFieldsMenuOpen"
            >
              <EyeOffIcon />
            </button>
            <div v-if="modalFieldsMenuOpen" class="filter-popover" role="group" aria-label="Shown ticket fields">
              <label v-for="field in TICKET_MODAL_FIELDS" :key="field.id">
                <input
                  type="checkbox"
                  :checked="!hidesModalField(field.id)"
                  @change="toggleModalFieldVisibility(field.id)"
                />
                <span>{{ field.label }}</span>
              </label>
            </div>
          </div>
          <p class="eyebrow">#{{ ticket.number }}</p>
          <FullAutoToggle
            v-if="!hidesModalField('fullAuto')"
            :pressed="Boolean(ticket.fullAuto)"
            :explanation="TICKET_FULL_AUTO_EXPLANATION"
            @toggle="editTicket(ticket, { fullAuto: !ticket.fullAuto })"
          />
        </div>
        <div class="ticket-modal-header-group is-actions">
          <button
            :disabled="store.agentRunning[ticket.id] || hasLiveAgentInLane(ticket) || Boolean(openTicketRunBlocker)"
            :title="
              openTicketRunBlocker ??
                (!store.agentRunning[ticket.id] && hasLiveAgentInLane(ticket)
                  ? 'An agent is already running on this ticket in this lane'
                  : 'Open Auto Run for this ticket')
            "
            @click="emit('autoRun', ticket)"
          >
            {{ store.agentRunning[ticket.id] ? 'Running…' : '▶ Run' }}
          </button>
          <button
            v-if="showsGoToTab"
            class="secondary"
            :disabled="goingToTab"
            :title="goToTabTooltip"
            @click="goToAgentTab(ticket)"
          >
            ↗ Go to tab
          </button>
        </div>
      </div>
      <p v-if="goToTabError" class="field-hint field-error go-to-tab-error" role="status">{{ goToTabError }}</p>
      <input
        class="ticket-title-input"
        v-bind="draftBinding('title', ticket.title)"
        @change="editTicket(ticket, { title: ($event.target as HTMLInputElement).value })"
      />

      <details
        v-if="showsTicketSection('details')"
        class="modal-section"
        :open="ticketModalSectionsOpen.details"
        @toggle="rememberTicketSectionOpen('details', $event)"
      >
        <summary class="eyebrow">Details</summary>
        <div class="modal-section-body">
          <label v-if="!hidesModalField('status')">
            Status
            <select
              :value="ticket.laneId"
              @change="editTicket(ticket, { laneId: ($event.target as HTMLSelectElement).value })"
            >
              <option :value="UNASSIGNED_LANE_ID">{{ UNASSIGNED_LANE_NAME }}</option>
              <option v-for="lane in board.lanes" :key="lane.id" :value="lane.id">{{ lane.name }}</option>
            </select>
          </label>

          <label>
            Workflow
            <select
              :value="ticketWorkflowId"
              :disabled="ticketAgentRunning"
              :title="ticketAgentRunning ? 'An agent is running on this ticket.' : 'Move this ticket to another workflow'"
              @change="startWorkflowMove($event.target as HTMLSelectElement)"
            >
              <option v-if="!ticketWorkflowId" value="" disabled>None</option>
              <option
                v-for="option in workflowOptions"
                :key="option.workflow.id"
                :value="option.workflow.id"
                :disabled="Boolean(option.block)"
              >
                {{ option.workflow.name }}{{ option.block ? ` (${WORKFLOW_MOVE_BLOCK_LABELS[option.block]})` : '' }}
              </option>
            </select>
          </label>

          <label v-if="!hidesModalField('assignee')">
            Assignee
            <select
              :value="ticket.assigneeId ?? ''"
              @change="
                editTicket(ticket, {
                  assigneeId: ($event.target as HTMLSelectElement).value || undefined
                })
              "
            >
              <option value="">Unassigned</option>
              <option v-for="user in users" :key="user.id" :value="user.id">{{ user.name }}</option>
            </select>
          </label>

          <label v-if="!hidesModalField('description')">
            Description
            <textarea
              v-bind="draftBinding('description', ticket.description)"
              placeholder="Details, acceptance criteria, links..."
              @change="editTicket(ticket, { description: ($event.target as HTMLTextAreaElement).value })"
            />
          </label>

          <label v-if="!hidesModalField('labels')">
            Labels
            <input
              v-bind="draftBinding('labels', formatLabels(ticket.labels))"
              placeholder="bug, ui, needs-design"
              @change="editTicketLabels(ticket, ($event.target as HTMLInputElement).value)"
            />
            <span class="field-hint">Comma separated. Searchable from the filter box.</span>
          </label>

          <label v-if="!hidesModalField('version')">
            Version
            <input
              class="agent-file-path"
              v-bind="draftBinding('version', ticket.version ?? '')"
              placeholder="1.4.0"
              @change="editTicketVersion(ticket, $event.target as HTMLInputElement)"
            />
            <span v-if="versionInvalid" class="field-hint field-error">Use MAJOR.MINOR.PATCH, like 1.4.0</span>
          </label>
        </div>
      </details>

      <HeadlessOrchestratorStatus :lane-id="ticket.laneId" />

      <details
        v-if="showsTicketSection('git')"
        class="modal-section"
        :open="ticketModalSectionsOpen.git"
        @toggle="rememberTicketSectionOpen('git', $event)"
      >
        <summary class="eyebrow">Git</summary>
        <div class="modal-section-body">
          <label v-if="!hidesModalField('branch')">
            Branch
            <input
              class="agent-file-path"
              v-bind="draftBinding('branchName', ticket.branchName ?? '')"
              placeholder="feat/board-ticket-fields"
              @change="editTicket(ticket, { branchName: trimmedInputValue($event) })"
            />
          </label>

          <label v-if="!hidesModalField('worktree')">
            Worktree
            <input
              class="agent-file-path"
              v-bind="draftBinding('worktreePath', ticket.worktreePath ?? '')"
              placeholder="/Users/me/Code/my-app-board-ticket-fields"
              @change="
                editTicket(ticket, { worktreePath: trimmedInputValue($event) })
              "
            />
          </label>

          <section v-if="!hidesModalField('pullRequest')" class="ticket-pull-request">
            <p class="eyebrow">Merge Request</p>
            <p class="pull-request-status">
              <span class="pull-request-pill" :data-state="ticket.pullRequestState ?? 'none'">
                {{ pullRequestStatusLabel(ticket.pullRequestState) }}
              </span>
              <span v-if="ticket.pullRequestState === 'merged' && ticket.pullRequestMergedAt" class="field-hint">
                Merged {{ formatDateTime(ticket.pullRequestMergedAt) }}
              </span>
              <a v-if="isWebUrl(ticket.pullRequestUrl)" :href="ticket.pullRequestUrl" target="_blank">
                {{ pullRequestLabel(ticket.pullRequestUrl) }} ↗
              </a>
              <button
                class="icon-button"
                title="Refresh from GitHub"
                :disabled="pullRequestRefreshing || !githubUrl"
                @click="refreshOpenTicketPullRequest"
              >
                ↻
              </button>
            </p>
            <span v-if="pullRequestError" class="field-hint field-error">{{ pullRequestError }}</span>
            <label>
              PR URL override
              <input
                type="url"
                class="agent-file-path"
                v-bind="draftBinding('pullRequestUrl', ticket.pullRequestUrl ?? '')"
                placeholder="Found from the branch; paste https://github.com/owner/repo/pull/123 to override"
                @change="overridePullRequestUrl(ticket, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </section>
        </div>
      </details>

      <details
        v-if="showsLinksSection"
        class="modal-section"
        :open="ticketModalSectionsOpen.links"
        @toggle="rememberTicketSectionOpen('links', $event)"
      >
        <summary class="eyebrow">Links &amp; Attachments</summary>
        <div class="modal-section-body">
          <a v-if="ticket.externalUrl" class="ticket-external" :href="ticket.externalUrl" target="_blank" rel="noreferrer">
            View on GitHub ({{ ticket.externalId?.replace('github:', '#') }})
          </a>

          <section v-if="!hidesModalField('externalLinks')" class="ticket-checklist ticket-links">
            <p class="eyebrow">External Links</p>
            <ul v-if="ticket.externalLinks?.length">
              <li v-for="(link, index) in ticket.externalLinks" :key="index">
                <a v-if="isWebUrl(link)" :href="link" :title="link" target="_blank" rel="noreferrer">{{ link }}</a>
                <span v-else :title="link">{{ link }}</span>
                <button class="icon-button" title="Remove link" @click="dropExternalLink(ticket, link)">×</button>
              </li>
            </ul>
            <div class="ticket-links-add">
              <input
                ref="linkInput"
                v-model="linkDraft"
                type="url"
                placeholder="https://…"
                @input="linkDraftInvalid = false"
                @keyup.enter="addLinkDraft(ticket)"
              />
              <button type="button" @click="addLinkDraft(ticket)">Add</button>
            </div>
            <span v-if="linkDraftInvalid" class="field-hint field-error">Use an http(s) URL</span>
          </section>

          <section
            v-if="!hidesModalField('images') || imageError"
            class="ticket-images"
            @dragover.prevent
            @drop.prevent="dropTicketImages(ticket, $event)"
          >
            <p class="eyebrow">Attachments</p>
            <button type="button" class="image-dropzone" @click="pickTicketImages(ticket)">
              <span>Drag or paste files here</span>
              <span class="image-dropzone-plus" aria-hidden="true">+</span>
            </button>
            <ul v-if="ticket.images?.length">
              <li v-for="imagePath in ticket.images" :key="imagePath">
                <button type="button" class="ticket-image-thumb" :title="imagePath" @click="openTicketImage(imagePath)">
                  <AttachmentThumb :src="ticketImageUrl(imagePath)" :file-name="imagePath" />
                </button>
                <button class="icon-button" title="Remove attachment" @click="removeTicketImage(ticket, imagePath)">×</button>
              </li>
            </ul>
            <span v-if="imageError" class="field-hint field-error">{{ imageError }}</span>
          </section>
        </div>
      </details>

      <details
        v-if="showsActionItems"
        class="modal-section"
        :open="ticketModalSectionsOpen.checklist"
        @toggle="rememberTicketSectionOpen('checklist', $event)"
      >
        <summary class="eyebrow">
          Action Item List
          <span>{{ checklistProgress(ticket.checklist).done }}/{{ checklistProgress(ticket.checklist).total }}</span>
        </summary>
        <div class="modal-section-body">
          <section class="ticket-checklist">
            <ul>
              <li v-for="(item, index) in ticket.checklist" :key="index">
                <input
                  type="checkbox"
                  :checked="item.done"
                  @change="toggleChecklistItem(ticket, index, ($event.target as HTMLInputElement).checked)"
                />
                <span :class="{ 'checklist-done': item.done }">{{ item.text }}</span>
                <button class="icon-button" title="Remove item" @click="dropChecklistItem(ticket, index)">×</button>
              </li>
            </ul>
            <input
              v-model="checklistDraft"
              placeholder="Add an item, then press Enter"
              @keyup.enter="addChecklistDraft(ticket)"
            />
          </section>
        </div>
      </details>

      <details
        v-if="!hidesModalField('laneTimes') && laneTimes.length"
        class="modal-section"
        :open="ticketModalSectionsOpen.time"
        @toggle="rememberTicketSectionOpen('time', $event)"
      >
        <summary class="eyebrow">Time in lanes</summary>
        <div class="modal-section-body">
          <table class="lane-times">
            <thead>
              <tr><th>Lane</th><th>Time</th></tr>
            </thead>
            <tbody>
              <tr v-for="laneTime in laneTimes" :key="laneTime.laneId" :class="{ 'lane-time-current': laneTime.isCurrent }">
                <td>
                  {{ laneTimeName(laneTime.laneId) }}
                  <span v-if="laneTime.isCurrent" class="lane-time-note">(current)</span>
                </td>
                <td>
                  {{ formatDuration(laneTime.totalMs) }}
                  <span v-if="laneTime.backfilled" class="lane-time-note">since tracking started</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      <details
        class="modal-section"
        :open="ticketModalSectionsOpen.agent"
        @toggle="rememberTicketSectionOpen('agent', $event)"
      >
        <summary class="eyebrow">Agent completion</summary>
        <div class="modal-section-body ticket-agent">
          <p v-if="showsWhoRunsIt" class="field-group-caption">Who runs it</p>
          <div v-if="showsWhoRunsIt" class="field-row">
            <label v-if="!hidesModalField('agent')">
              Agent
              <select
                :value="agentForTicket(ticket, agents).id"
                @change="editTicket(ticket, { agentId: ($event.target as HTMLSelectElement).value, model: undefined })"
              >
                <option v-for="agent in agents" :key="agent.id" :value="agent.id">{{ agent.name }}</option>
              </select>
            </label>
            <label v-if="!hidesModalField('model')">
              Model
              <ModelField
                :model-value="ticket.model ?? ''"
                :agent="findAgent(agents, ticket.agentId)"
                placeholder="CLI default"
                @update:model-value="editTicket(ticket, { model: $event || undefined })"
              />
            </label>
            <label v-if="!hidesModalField('machine')">
              Machine
              <MachineSelect
                :model-value="ticket.machine ?? ''"
                :inherit-label="openTicketLaneMachineLabel"
                @update:model-value="editTicket(ticket, { machine: $event || undefined })"
              />
            </label>
          </div>
          <RemotePathField
            v-if="!hidesModalField('machine') && isRemoteMachine(openTicketMachine)"
            :project-path="projectPath"
            :machine-ref="openTicketMachine"
          />

          <template v-if="!hidesModalField('nextLane')">
            <p class="field-group-caption">When it's done</p>
            <NextLaneRulesTable
              :key="ticket.id"
              :rules="ticket.nextLaneRules"
              :lanes="nextLaneOptionsFor(ticket.laneId)"
              @update:rules="editTicket(ticket, { nextLaneRules: $event, moveToLaneId: undefined })"
            />
            <p v-if="openTicketNextLaneId" class="field-hint next-lane-hint">
              <template v-if="openTicketIsFullAuto">
                Full auto is on: moves to <b>{{ laneName(openTicketNextLaneId) }}</b> when the checklist completes.
              </template>
              <template v-else>
                Full auto is off: when the checklist completes, the ticket stays here and shows ready →
                {{ laneName(openTicketNextLaneId) }}.
              </template>
            </p>
          </template>

          <div v-if="ticket.agentRun && !hidesModalField('lastAgentRun')" class="ticket-agent-run">
            <p class="eyebrow">
              Last agent run · {{ laneName(ticket.agentRun.laneId) }} · {{ formatDateTime(ticket.agentRun.at) }}
              <template v-if="ticket.agentRun.status === 'blocked'"> · <span class="agent-status-blocked">Blocked</span></template>
            </p>
            <pre v-if="ticket.agentRun.output.trim()">{{ ticket.agentRun.output }}</pre>
            <p
              v-else-if="ticket.agentRun.status !== 'running' && ticket.agentRun.mode !== 'terminal'"
              class="field-hint"
            >
              No output
            </p>
          </div>
        </div>
      </details>

      <div class="modal-actions">
        <template v-if="showsKillAgent">
          <button
            class="secondary danger kill-agent"
            :disabled="killingAgent"
            title="Stop this ticket's agent process"
            @click="emit('killAgent', ticket)"
          >
            {{ killingAgent ? 'Killing…' : '■ Kill agent' }}
          </button>
          <span class="agent-run-status" :class="{ 'is-stopping': killingAgent }" role="status">{{ agentRunStatusLabel }}</span>
        </template>
        <button class="secondary" @click="cancelTicketEdits">Cancel</button>
        <button class="secondary ticket-done" @click="emit('close')">Done</button>
        <button
          v-if="ticketCanResume(ticket)"
          class="secondary"
          :disabled="store.agentRunning[ticket.id]"
          title="Resume the interrupted session in a terminal tab, in the directory it started in"
          @click="resumeTicketAgent(ticket)"
        >
          ⏯ Resume
        </button>
      </div>
      <p class="ticket-timestamps">
        Created {{ formatDate(ticket.createdAt) }}<template v-if="ticket.updatedAt"> · Updated {{ formatDateTime(ticket.updatedAt) }}</template>
      </p>
    </section>
    <ModalStepZone
      v-if="showsStepZones"
      side="next"
      label="Next ticket"
      :target-id="stepTargets.nextId"
      @step="emit('step', $event)"
    />
    <WorkflowMoveDialog
      v-if="workflowMove"
      :board="board"
      :workflow="workflowMove"
      :tickets="[ticket]"
      :skipped="[]"
      @cancel="workflowMove = null"
      @confirm="confirmWorkflowMove"
    />
  </div>
</template>
