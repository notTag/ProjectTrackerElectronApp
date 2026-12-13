<script lang="ts">
export const TITLEBAR_OVERFLOW_MENU = '#titlebar-overflow-menu'
</script>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const collapsed = defineModel<boolean>('collapsed', { required: true })

const menuOpen = ref(false)
const rootRef = ref<HTMLElement | null>(null)
let titlebar: HTMLElement | null = null
let widthNeededToExpand = 0

const titlebarResizeObserver = new ResizeObserver(() => fitTitlebar())
const titlebarContentObserver = new MutationObserver(() => fitTitlebar())

const fitTitlebar = () => {
  if (!titlebar) return
  const titlebarOverflows = titlebar.scrollWidth > titlebar.clientWidth
  if (!collapsed.value && titlebarOverflows) {
    widthNeededToExpand = titlebar.scrollWidth
    collapsed.value = true
  } else if (collapsed.value && titlebar.clientWidth >= widthNeededToExpand) {
    collapsed.value = false
  }
}

const closeOnOutsideClick = (event: PointerEvent) => {
  if (rootRef.value?.contains(event.target as Node)) return
  menuOpen.value = false
}

const closeAfterAction = (event: MouseEvent) => {
  const clickedInsidePicker = (event.target as HTMLElement).closest('.titlebar-overflow-menu .filter-menu')
  if (!clickedInsidePicker) menuOpen.value = false
}

watch(collapsed, (isCollapsed) => {
  if (!isCollapsed) menuOpen.value = false
  void nextTick(fitTitlebar)
})

onMounted(() => {
  titlebar = rootRef.value?.closest('.titlebar') ?? null
  if (titlebar) {
    titlebarResizeObserver.observe(titlebar)
    titlebarContentObserver.observe(titlebar, { childList: true, subtree: true, characterData: true })
  }
  window.addEventListener('pointerdown', closeOnOutsideClick)
  void nextTick(fitTitlebar)
})

onBeforeUnmount(() => {
  titlebarResizeObserver.disconnect()
  titlebarContentObserver.disconnect()
  window.removeEventListener('pointerdown', closeOnOutsideClick)
})
</script>

<template>
  <div v-show="collapsed" ref="rootRef" class="titlebar-overflow filter-menu">
    <button
      class="secondary"
      :class="{ active: menuOpen }"
      title="More actions"
      aria-label="More actions"
      @click="menuOpen = !menuOpen"
    >
      ⋯
    </button>
    <div
      v-show="menuOpen"
      :id="TITLEBAR_OVERFLOW_MENU.slice(1)"
      class="filter-popover titlebar-overflow-menu"
      @click="closeAfterAction"
    />
  </div>
</template>
