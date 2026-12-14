<script setup lang="ts">
import { computed, reactive } from 'vue'
import InfoTip from '@/components/InfoTip.vue'
import {
  activeWorkflow,
  boardWorkflows,
  workflowBlockedTitle,
  BOARD_FILTER_CONTROLS,
  toggleCardField,
  toggleFilterControl,
  toggleLaneModalField,
  LANE_MODAL_FIELDS,
  TICKET_CARD_FIELDS,
  type BoardFilterControl,
  type LaneModalField,
  type TicketCardField
} from '@/shared/projectTypes'
import { useBoardContext } from './boardContext'

const emit = defineEmits<{ filterControlHidden: [control: BoardFilterControl] }>()

const {
  store,
  projectPath,
  board,
  laneColumns,
  preferences,
  savePreferences,
  laneIsHidden,
  toggleLaneVisibility,
  showsFilterControl,
  laneTicketTotal
} = useBoardContext()

const workflows = computed(() => boardWorkflows(board.value))
const activeWorkflowId = computed(() => activeWorkflow(board.value).id)
const runningItems = computed(() => store.boardRunningItems(projectPath.value))
const agentsRunning = computed(() => runningItems.value.length > 0)
const workflowSelectTitle = computed(() =>
  agentsRunning.value ? workflowBlockedTitle('Switching workflows', runningItems.value) : 'Switch swim lane workflow'
)

const switchWorkflowTo = async (select: HTMLSelectElement) => {
  const pickedWorkflowId = select.value
  select.value = activeWorkflowId.value
  await store.switchWorkflow(projectPath.value, pickedWorkflowId)
}

const setDefaultWorkflowTo = (select: HTMLSelectElement) =>
  store.setDefaultWorkflow(projectPath.value, select.value || null)

// A hidden control can't be undone from the filter bar, so its filter is cleared with it.
const toggleFilterControlOnBoard = (control: BoardFilterControl) => {
  if (showsFilterControl(control)) emit('filterControlHidden', control)
  savePreferences(toggleFilterControl(preferences.value, control))
}

const showsField = (field: TicketCardField) => preferences.value.cardFields.includes(field)
const toggleField = (field: TicketCardField) => savePreferences(toggleCardField(preferences.value, field))

// This list is every lane's default; a lane's own eye button can only hide further.
type DisplaySection = 'dashboard' | 'swimlane' | 'ticketCard' | 'laneSettings'

const sectionStorageKey = (section: DisplaySection) => `display-settings-open:${section}`

const readStoredOpen = (section: DisplaySection) => {
  try {
    return localStorage.getItem(sectionStorageKey(section)) === '1'
  } catch {
    return false
  }
}

const storeOpen = (section: DisplaySection, isOpen: boolean) => {
  try {
    localStorage.setItem(sectionStorageKey(section), isOpen ? '1' : '0')
  } catch {}
}

const sectionsOpen = reactive<Record<DisplaySection, boolean>>({
  dashboard: readStoredOpen('dashboard'),
  swimlane: readStoredOpen('swimlane'),
  ticketCard: readStoredOpen('ticketCard'),
  laneSettings: readStoredOpen('laneSettings')
})

const rememberSectionOpen = (section: DisplaySection, event: Event) => {
  const isOpen = (event.target as HTMLDetailsElement).open
  sectionsOpen[section] = isOpen
  storeOpen(section, isOpen)
}

const laneFieldShownOnBoard = (field: LaneModalField) => !preferences.value.hiddenLaneModalFields.includes(field)
const toggleLaneFieldOnBoard = (field: LaneModalField) => savePreferences(toggleLaneModalField(preferences.value, field))
</script>

<template>
  <label class="display-workflow">
    <span class="eyebrow">Workflow</span>
    <select
      :value="activeWorkflowId"
      :disabled="agentsRunning"
      :title="workflowSelectTitle"
      @change="switchWorkflowTo($event.target as HTMLSelectElement)"
    >
      <option v-for="workflow in workflows" :key="workflow.id" :value="workflow.id">
        {{ workflow.name }}{{ workflow.unsaved ? ' •' : '' }}
      </option>
    </select>
  </label>
  <label class="display-workflow">
    <span class="eyebrow">Default workflow</span>
    <select
      :value="board.defaultWorkflowId ?? ''"
      title="The workflow this board opens on"
      @change="setDefaultWorkflowTo($event.target as HTMLSelectElement)"
    >
      <option value="">None</option>
      <option v-for="workflow in workflows" :key="workflow.id" :value="workflow.id">{{ workflow.name }}</option>
    </select>
  </label>

  <hr />

  <details class="modal-section" :open="sectionsOpen.dashboard" @toggle="rememberSectionOpen('dashboard', $event)">
    <summary class="eyebrow">
      Ticket Dashboard
      <InfoTip text="Show/Hide filter bar controls" />
    </summary>
    <div class="modal-section-body">
      <ul class="card-field-list">
        <li v-for="control in BOARD_FILTER_CONTROLS" :key="control.id">
          <label>
            <input
              type="checkbox"
              :checked="showsFilterControl(control.id)"
              @change="toggleFilterControlOnBoard(control.id)"
            />
            {{ control.label }}
          </label>
        </li>
      </ul>
    </div>
  </details>

  <hr />

  <details class="modal-section" :open="sectionsOpen.swimlane" @toggle="rememberSectionOpen('swimlane', $event)">
    <summary class="eyebrow">
      Swimlane
      <InfoTip text="Show/Hide Swimlane's" />
    </summary>
    <div class="modal-section-body">
      <ul class="card-field-list">
        <li v-for="lane in laneColumns" :key="lane.id">
          <label>
            <input
              type="checkbox"
              :checked="!laneIsHidden(lane.id)"
              @change="toggleLaneVisibility(lane.id)"
            />
            {{ lane.name }} ({{ laneTicketTotal(lane.id) }})
          </label>
        </li>
      </ul>
    </div>
  </details>

  <hr />

  <details class="modal-section" :open="sectionsOpen.ticketCard" @toggle="rememberSectionOpen('ticketCard', $event)">
    <summary class="eyebrow">
      Ticket Card
      <InfoTip text="Show/Hide Ticket Card fields" />
    </summary>
    <div class="modal-section-body">
      <ul class="card-field-list">
        <li>
          <label>
            <input type="checkbox" checked disabled />
            Title
          </label>
        </li>
        <li v-for="field in TICKET_CARD_FIELDS" :key="field.id">
          <label>
            <input type="checkbox" :checked="showsField(field.id)" @change="toggleField(field.id)" />
            {{ field.label }}
          </label>
        </li>
      </ul>
    </div>
  </details>

  <hr />

  <details class="modal-section" :open="sectionsOpen.laneSettings" @toggle="rememberSectionOpen('laneSettings', $event)">
    <summary class="eyebrow">
      Swim lane Settings
      <InfoTip text="Show/Hide Swim lane Settings fields" />
    </summary>
    <div class="modal-section-body">
      <span class="field-hint">Every lane's settings. The eye button in a lane's settings hides more for that lane.</span>
      <ul class="card-field-list">
        <li v-for="field in LANE_MODAL_FIELDS" :key="field.id">
          <label>
            <input
              type="checkbox"
              :checked="laneFieldShownOnBoard(field.id)"
              @change="toggleLaneFieldOnBoard(field.id)"
            />
            {{ field.label }}
          </label>
        </li>
      </ul>
    </div>
  </details>
</template>
