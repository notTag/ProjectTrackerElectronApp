<script setup lang="ts">
import { reactive } from 'vue'
import InfoTip from '@/components/InfoTip.vue'
import {
  BOARD_FILTER_CONTROLS,
  toggleCardField,
  toggleFilterControl,
  toggleLaneFilterChip,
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
  laneColumns,
  optionalChipLanes,
  preferences,
  savePreferences,
  laneIsHidden,
  toggleLaneVisibility,
  showsFilterControl,
  laneTicketTotal
} = useBoardContext()

// A hidden control can't be undone from the filter bar, so its filter is cleared with it.
const toggleFilterControlOnBoard = (control: BoardFilterControl) => {
  if (showsFilterControl(control)) emit('filterControlHidden', control)
  savePreferences(toggleFilterControl(preferences.value, control))
}

const showsLaneChip = (laneId: string) => preferences.value.laneFilterChipIds.includes(laneId)
const toggleLaneChip = (laneId: string) => savePreferences(toggleLaneFilterChip(preferences.value, laneId))

const showsField = (field: TicketCardField) => preferences.value.cardFields.includes(field)
const toggleField = (field: TicketCardField) => savePreferences(toggleCardField(preferences.value, field))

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
      <template v-if="optionalChipLanes.length">
        <div>
          <strong id="lane-chips-heading">Swim lane chips</strong>
          <div class="field-hint">Adds a button to the filter bar that shows or hides the lane's column.</div>
        </div>
        <ul class="card-field-list" aria-labelledby="lane-chips-heading">
          <li v-for="lane in optionalChipLanes" :key="lane.id">
            <label>
              <input type="checkbox" :checked="showsLaneChip(lane.id)" @change="toggleLaneChip(lane.id)" />
              {{ lane.name }}
            </label>
          </li>
        </ul>
      </template>
    </div>
  </details>

  <hr />

  <details class="modal-section" :open="sectionsOpen.swimlane" @toggle="rememberSectionOpen('swimlane', $event)">
    <summary class="eyebrow">
      Swimlane
      <InfoTip text="Show/Hide columns on the board" />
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
