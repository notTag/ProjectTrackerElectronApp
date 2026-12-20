<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue'

import {
  UI_DEMO_CONTROLS,
  applyUiDemo,
  clampValue,
  resetUiDemo,
  saveUiDemo,
  selectedSettingsSection,
  uiDemoPanelOpen,
  uiDemoValues,
  type SettingsSection,
  type UiDemoControl
} from '@/uiDemo'

import { projectTrackerApi } from '@/services/projectTrackerApi'

import ApiKeysSettings from './ApiKeysSettings.vue'
import InfoTip from './InfoTip.vue'
import MachineSettings from './machines/MachineSettings.vue'

type SidebarSection = { id: SettingsSection; icon: string; label: string }
type PanelSize = { width: number; height: number }
type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
type ResizeStart = { edge: ResizeEdge; pointerX: number; pointerY: number; left: number; top: number; width: number; height: number }

const RESIZE_EDGES: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const PANEL_SIZE_STORAGE_KEY = 'ui-settings-panel-size'
const MIN_PANEL_HEIGHT = 280
const minPanelWidth = () => Math.min(480, window.innerWidth - 32)

const SECTION_GROUPS: { id: string; label: string; sections: SidebarSection[] }[] = [
  {
    id: 'board',
    label: 'Board Settings',
    sections: [
      { id: 'display', icon: '👁', label: 'Display' },
      { id: 'metrics', icon: '📊', label: 'Metrics' },
      { id: 'autoRun', icon: '▶', label: 'Auto-Run' },
      { id: 'leadOrchestrator', icon: '🧭', label: 'Lead Orchestrator' },
      { id: 'workflows', icon: '🔀', label: 'Workflows' }
    ]
  },
  {
    id: 'ui',
    label: 'UI Settings',
    sections: [{ id: 'ui', icon: '🎨', label: 'UI Settings' }]
  },
  {
    id: 'app',
    label: 'App Settings',
    sections: [
      { id: 'machine', icon: '🖥', label: 'Machine' },
      ...(projectTrackerApi.canManageApiKeys() ? [{ id: 'apiKeys' as const, icon: '🔑', label: 'API Keys' }] : [])
    ]
  }
]

const slots = useSlots()
const hasBoard = computed(() => Boolean(slots.display || slots.metrics || slots.autoRun || slots.leadOrchestrator || slots.workflows))
const visibleControls = computed(() => UI_DEMO_CONTROLS.filter((control) => hasBoard.value || control.scope === 'app'))
const visibleGroups = computed(() => SECTION_GROUPS.filter((group) => hasBoard.value || group.id !== 'board'))
const visibleSectionIds = computed(() => visibleGroups.value.flatMap((group) => group.sections.map((section) => section.id)))
const activeSection = computed<SettingsSection>(() =>
  visibleSectionIds.value.includes(selectedSettingsSection.value) ? selectedSettingsSection.value : 'ui'
)

const panel = ref<HTMLElement | null>(null)
// Component state, not module state: the panel opens centered every time (#145).
const position = ref({ x: 0, y: 0 })
const size = ref<PanelSize | null>(null)
let userSize: PanelSize | null = null

watch(
  uiDemoValues,
  () => {
    applyUiDemo()
    saveUiDemo()
  },
  { deep: true }
)

const clampBetween = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const clampIntoViewport = (x: number, y: number) => {
  const panelWidth = panel.value?.offsetWidth ?? 0
  const panelHeight = panel.value?.offsetHeight ?? 0
  const maxX = Math.max(0, window.innerWidth - panelWidth)
  const maxY = Math.max(0, window.innerHeight - panelHeight)
  const clampedX = clampBetween(x, 0, maxX)
  const clampedY = clampBetween(y, 0, maxY)
  return { x: clampedX, y: clampedY }
}

const centerInViewport = () => {
  const panelWidth = panel.value?.offsetWidth ?? 0
  const panelHeight = panel.value?.offsetHeight ?? 0
  const centeredX = (window.innerWidth - panelWidth) / 2
  const centeredY = (window.innerHeight - panelHeight) / 2
  position.value = clampIntoViewport(centeredX, centeredY)
}

const clampSizeIntoViewport = ({ width, height }: PanelSize): PanelSize => ({
  width: clampBetween(width, minPanelWidth(), window.innerWidth),
  height: clampBetween(height, MIN_PANEL_HEIGHT, window.innerHeight)
})

const readStoredSize = (): PanelSize | null => {
  try {
    const stored = JSON.parse(localStorage.getItem(PANEL_SIZE_STORAGE_KEY) ?? 'null')
    const isUsableSize = Number.isFinite(stored?.width) && Number.isFinite(stored?.height)
    return isUsableSize ? { width: stored.width, height: stored.height } : null
  } catch {
    return null
  }
}

const storeSize = (panelSize: PanelSize) => {
  try {
    localStorage.setItem(PANEL_SIZE_STORAGE_KEY, JSON.stringify(panelSize))
  } catch {}
}

const keepInViewport = async () => {
  if (userSize) size.value = clampSizeIntoViewport(userSize)
  await nextTick()
  position.value = clampIntoViewport(position.value.x, position.value.y)
}

let resizeStart: ResizeStart | null = null

const startResize = (event: PointerEvent, edge: ResizeEdge) => {
  const isPrimaryButton = event.button === 0
  if (!isPrimaryButton || !panel.value) return
  resizeStart = {
    edge,
    pointerX: event.clientX,
    pointerY: event.clientY,
    left: position.value.x,
    top: position.value.y,
    width: panel.value.offsetWidth,
    height: panel.value.offsetHeight
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

const resizeAxis = (start: number, length: number, delta: number, minLength: number, viewportLength: number, dragsStartEdge: boolean) => {
  if (!dragsStartEdge) {
    const nextLength = clampBetween(length + delta, minLength, Math.max(minLength, viewportLength - start))
    const nextStart = clampBetween(start, 0, viewportLength - nextLength)
    return { start: nextStart, length: nextLength }
  }
  const end = start + length
  const nextStart = clampBetween(start + delta, 0, end - minLength)
  return { start: nextStart, length: end - nextStart }
}

const resize = (event: PointerEvent) => {
  if (!resizeStart) return
  const { edge } = resizeStart
  const resizesHorizontally = edge.includes('e') || edge.includes('w')
  const resizesVertically = edge.includes('n') || edge.includes('s')
  const deltaX = resizesHorizontally ? event.clientX - resizeStart.pointerX : 0
  const deltaY = resizesVertically ? event.clientY - resizeStart.pointerY : 0
  const horizontal = resizeAxis(resizeStart.left, resizeStart.width, deltaX, minPanelWidth(), window.innerWidth, edge.includes('w'))
  const vertical = resizeAxis(resizeStart.top, resizeStart.height, deltaY, MIN_PANEL_HEIGHT, window.innerHeight, edge.includes('n'))
  position.value = { x: horizontal.start, y: vertical.start }
  size.value = { width: horizontal.length, height: vertical.length }
}

const endResize = () => {
  if (resizeStart && size.value) {
    userSize = size.value
    storeSize(userSize)
  }
  resizeStart = null
}

let dragOffset: { x: number; y: number } | null = null

const startDrag = (event: PointerEvent) => {
  // Title bar buttons (✕) keep their own click; the ⓘ tip (button + bubble) isn't a drag handle.
  const isPrimaryButton = event.button === 0
  if (!isPrimaryButton) return
  if ((event.target as HTMLElement).closest('button, .info-tip')) return
  dragOffset = { x: event.clientX - position.value.x, y: event.clientY - position.value.y }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

const drag = (event: PointerEvent) => {
  if (!dragOffset) return
  const nextX = event.clientX - dragOffset.x
  const nextY = event.clientY - dragOffset.y
  position.value = clampIntoViewport(nextX, nextY)
}

const endDrag = () => {
  dragOffset = null
}

const commitNumber = (control: UiDemoControl, event: Event) => {
  const input = event.target as HTMLInputElement
  const typed = input.value
  // Garbage in the box reverts to the current value, not the control default.
  const isNumeric = typed.trim() !== '' && Number.isFinite(Number(typed))
  const nextValue = isNumeric ? clampValue(control, typed) : uiDemoValues[control.key]
  uiDemoValues[control.key] = nextValue
  input.value = String(nextValue)
}

const setRange = (control: UiDemoControl, event: Event) => {
  uiDemoValues[control.key] = clampValue(control, (event.target as HTMLInputElement).value)
}

const setChoice = (control: UiDemoControl, event: Event) => {
  uiDemoValues[control.key] = clampValue(control, (event.target as HTMLSelectElement).value)
}

onMounted(async () => {
  window.addEventListener('resize', keepInViewport)
  userSize = readStoredSize()
  if (userSize) size.value = clampSizeIntoViewport(userSize)
  await nextTick()
  centerInViewport()
})

onBeforeUnmount(() => window.removeEventListener('resize', keepInViewport))
</script>

<template>
  <section
    ref="panel"
    class="ui-demo-panel"
    role="dialog"
    aria-label="Settings"
    :style="{
      left: `${position.x}px`,
      top: `${position.y}px`,
      width: size ? `${size.width}px` : undefined,
      height: size ? `${size.height}px` : undefined,
      maxWidth: `calc(100vw - ${position.x}px)`,
      maxHeight: `calc(100vh - ${position.y}px)`
    }"
  >
    <span
      v-for="edge in RESIZE_EDGES"
      :key="edge"
      class="panel-resize-handle"
      :class="`resize-${edge}`"
      aria-hidden="true"
      @pointerdown="startResize($event, edge)"
      @pointermove="resize"
      @pointerup="endResize"
      @pointercancel="endResize"
    />
    <header
      class="ui-demo-titlebar"
      @pointerdown="startDrag"
      @pointermove="drag"
      @pointerup="endDrag"
      @pointercancel="endDrag"
    >
      <span class="label-with-tip">
        <strong>⚙ Settings</strong>
        <InfoTip text="Changes save automatically as you edit, on this machine only. Reset restores the defaults." />
      </span>
      <button class="secondary" title="Close (Esc)" aria-label="Close Settings" @click="uiDemoPanelOpen = false">
        ✕
      </button>
    </header>
    <div class="settings-layout">
      <nav class="settings-sidebar" aria-label="Settings sections">
        <div
          v-for="group in visibleGroups"
          :key="group.id"
          role="group"
          class="settings-sidebar-group"
          :aria-labelledby="`settings-group-${group.id}`"
        >
          <span :id="`settings-group-${group.id}`" class="eyebrow settings-sidebar-group-heading">{{ group.label }}</span>
          <button
            v-for="section in group.sections"
            :key="section.id"
            type="button"
            class="settings-sidebar-item"
            :class="{ selected: activeSection === section.id }"
            :aria-current="activeSection === section.id ? 'true' : undefined"
            @click="selectedSettingsSection = section.id"
          >
            <span class="settings-sidebar-icon" aria-hidden="true">{{ section.icon }}</span>
            {{ section.label }}
          </button>
        </div>
      </nav>
      <div class="ui-demo-body">
        <slot v-if="activeSection === 'metrics'" name="metrics" />
        <slot v-else-if="activeSection === 'display'" name="display" />
        <slot v-else-if="activeSection === 'autoRun'" name="autoRun" />
        <slot v-else-if="activeSection === 'leadOrchestrator'" name="leadOrchestrator" />
        <slot v-else-if="activeSection === 'workflows'" name="workflows" />
        <MachineSettings v-else-if="activeSection === 'machine'" />
        <ApiKeysSettings v-else-if="activeSection === 'apiKeys'" />
        <template v-else>
          <label v-for="control in visibleControls" :key="control.key" class="ui-demo-row">
            <span>{{ control.label }}</span>
            <template v-if="control.kind === 'range'">
              <input
                type="range"
                :min="control.min"
                :max="control.max"
                :value="uiDemoValues[control.key]"
                @input="setRange(control, $event)"
              />
              <!-- Esc commits here, before the board's window handler unmounts the panel;
                   the blur that follows doesn't fire change. -->
              <input
                type="number"
                :min="control.min"
                :max="control.max"
                :value="uiDemoValues[control.key]"
                :aria-label="`${control.label} value`"
                @change="commitNumber(control, $event)"
                @keydown.esc="commitNumber(control, $event)"
              />
            </template>
            <select v-else :value="uiDemoValues[control.key]" @change="setChoice(control, $event)">
              <option v-for="option in control.options" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </label>
          <button class="secondary" @click="resetUiDemo(visibleControls)">Reset</button>
        </template>
      </div>
    </div>
  </section>
</template>
