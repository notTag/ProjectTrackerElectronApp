<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { SwimLane } from '@/shared/projectTypes'
import { focusNeighbourItem, useFloatingMenu, type MenuPoint } from './useFloatingMenu'

const props = defineProps<{ lane: SwimLane; position: MenuPoint }>()
const emit = defineEmits<{
  newTicket: []
  openSettings: []
  close: []
}>()

const menuElement = ref<HTMLElement | null>(null)
const placement = useFloatingMenu(menuElement, props.position, () => emit('close'))

const menuItems = () => [...(menuElement.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]

const keyActions: Record<string, () => void> = {
  ArrowDown: () => focusNeighbourItem(menuItems(), 1),
  ArrowUp: () => focusNeighbourItem(menuItems(), -1),
  Tab: () => emit('close')
}

const handleMenuKey = (event: KeyboardEvent) => {
  const action = keyActions[event.key]
  if (!action) return
  event.preventDefault()
  action()
}

onMounted(() => menuItems()[0]?.focus())
</script>

<template>
  <div
    ref="menuElement"
    class="filter-popover ticket-context-menu"
    role="menu"
    :aria-label="lane.name"
    :style="{ left: `${placement.x}px`, top: `${placement.y}px` }"
    @keydown="handleMenuKey"
    @contextmenu.prevent
  >
    <p class="context-menu-header" :title="lane.name">{{ lane.name }}</p>
    <button type="button" role="menuitem" class="theme-option" @click="emit('newTicket')">
      <span class="theme-name">New ticket</span>
    </button>
    <button type="button" role="menuitem" class="theme-option" @click="emit('openSettings')">
      <span class="theme-name">Swimlane settings</span>
    </button>
  </div>
</template>
