<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  boardWorkflows,
  isAgentRunningOn,
  workflowLanes,
  workflowMoveSplit,
  type Ticket,
  type WorkflowMoveSkipReason,
  type WorkflowSummary
} from '@/shared/projectTypes'
import { useBoardContext } from './boardContext'

export interface MenuPoint {
  x: number
  y: number
}

type MenuName = 'root' | 'lanes' | 'workflows'
type SubmenuName = Exclude<MenuName, 'root'>

const props = defineProps<{ tickets: Ticket[]; position: MenuPoint }>()
const emit = defineEmits<{
  moveToLane: [laneId: string]
  pickWorkflow: [workflow: WorkflowSummary]
  open: []
  close: []
}>()

const { store, board, laneColumns } = useBoardContext()

const VIEWPORT_MARGIN = 8

const menuElement = ref<HTMLElement | null>(null)
const placement = ref<MenuPoint>({ ...props.position })
const submenuOpensLeft = ref(false)
const openSubmenu = ref<SubmenuName | null>(null)

const header = computed(() => {
  const [firstTicket] = props.tickets
  if (props.tickets.length > 1) return `${props.tickets.length} tickets`
  return `#${firstTicket.number} ${firstTicket.title}`
})

const laneItems = computed(() =>
  laneColumns.value.map((lane) => ({
    lane,
    isCurrent: props.tickets.every((ticket) => ticket.laneId === lane.id)
  }))
)

const BLOCK_LABELS: Record<WorkflowMoveSkipReason | 'hasNoLanes', string> = {
  holdsTicketLane: 'Already in this workflow',
  agentRunning: 'Agent running',
  hasNoLanes: 'Has no lanes'
}

const isRunning = (ticket: Ticket) => isAgentRunningOn(store.agentRunning, ticket)

const workflowBlock = (workflow: WorkflowSummary) => {
  if (workflowLanes(board.value, workflow).length === 0) return BLOCK_LABELS.hasNoLanes
  const { movable, skipped } = workflowMoveSplit(board.value, workflow, props.tickets, isRunning)
  return movable.length === 0 ? BLOCK_LABELS[skipped[0].reason] : ''
}

const workflowItems = computed(() =>
  boardWorkflows(board.value).map((workflow) => ({ workflow, block: workflowBlock(workflow) }))
)
const offersWorkflows = computed(() => workflowItems.value.length > 1)

const enabledItemsOf = (menuName: MenuName) => {
  const selector = `[data-menu="${menuName}"]:not(:disabled)`
  return [...(menuElement.value?.querySelectorAll<HTMLButtonElement>(selector) ?? [])]
}

const parentItemOf = (submenuName: SubmenuName) =>
  menuElement.value?.querySelector<HTMLButtonElement>(`[data-submenu="${submenuName}"]`)

const focusFirstItem = (menuName: MenuName) => enabledItemsOf(menuName)[0]?.focus()

const keepInViewport = (element: HTMLElement) => {
  const bounds = element.getBoundingClientRect()
  const overflowBottom = bounds.bottom - (window.innerHeight - VIEWPORT_MARGIN)
  const roomAbove = bounds.top - VIEWPORT_MARGIN
  const shiftUp = Math.min(overflowBottom, roomAbove)
  if (shiftUp > 0) element.style.top = `${element.offsetTop - shiftUp}px`
}

const showSubmenu = async (submenuName: SubmenuName, focusesFirst: boolean) => {
  openSubmenu.value = submenuName
  await nextTick()
  const menu = menuElement.value
  const submenu = menu?.querySelector<HTMLElement>(`[data-submenu-list="${submenuName}"]`)
  if (!menu || !submenu) return
  const menuBounds = menu.getBoundingClientRect()
  const roomOnRight = window.innerWidth - VIEWPORT_MARGIN - menuBounds.right
  submenuOpensLeft.value = submenu.offsetWidth > roomOnRight
  keepInViewport(submenu)
  if (focusesFirst) focusFirstItem(submenuName)
}

const hideSubmenu = () => {
  const submenuName = openSubmenu.value
  openSubmenu.value = null
  if (submenuName) parentItemOf(submenuName)?.focus()
}

const moveFocus = (menuName: MenuName, step: 1 | -1) => {
  const items = enabledItemsOf(menuName)
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
  const startIndex = currentIndex === -1 && step === -1 ? 0 : currentIndex
  const nextIndex = (startIndex + step + items.length) % items.length
  items[nextIndex]?.focus()
}

const handleMenuKey = (event: KeyboardEvent) => {
  const focusedItem = document.activeElement as HTMLElement | null
  const menuName = (focusedItem?.dataset.menu ?? 'root') as MenuName
  const submenuName = focusedItem?.dataset.submenu as SubmenuName | undefined
  const keyActions: Record<string, () => void> = {
    ArrowDown: () => moveFocus(menuName, 1),
    ArrowUp: () => moveFocus(menuName, -1),
    ArrowRight: () => {
      if (submenuName) void showSubmenu(submenuName, true)
    },
    ArrowLeft: () => {
      if (menuName !== 'root') hideSubmenu()
    },
    Tab: () => emit('close')
  }
  const action = keyActions[event.key]
  if (!action) return
  event.preventDefault()
  action()
}

const placeInViewport = () => {
  const menu = menuElement.value
  if (!menu) return
  const maxLeft = window.innerWidth - VIEWPORT_MARGIN - menu.offsetWidth
  const maxTop = window.innerHeight - VIEWPORT_MARGIN - menu.offsetHeight
  placement.value = {
    x: Math.max(VIEWPORT_MARGIN, Math.min(props.position.x, maxLeft)),
    y: Math.max(VIEWPORT_MARGIN, Math.min(props.position.y, maxTop))
  }
}

const isInsideMenu = (target: EventTarget | null) => menuElement.value?.contains(target as Node) ?? false

const closeOnOutsidePointer = (event: PointerEvent) => {
  if (!isInsideMenu(event.target)) emit('close')
}

const closeOnOutsideWheel = (event: WheelEvent) => {
  if (!isInsideMenu(event.target)) emit('close')
}

const close = () => emit('close')

onMounted(() => {
  placeInViewport()
  focusFirstItem('root')
  window.addEventListener('pointerdown', closeOnOutsidePointer, true)
  window.addEventListener('wheel', closeOnOutsideWheel, { capture: true, passive: true })
  window.addEventListener('resize', close)
  window.addEventListener('dragstart', close, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', closeOnOutsidePointer, true)
  window.removeEventListener('wheel', closeOnOutsideWheel, true)
  window.removeEventListener('resize', close)
  window.removeEventListener('dragstart', close, true)
})
</script>

<template>
  <div
    ref="menuElement"
    class="filter-popover ticket-context-menu"
    role="menu"
    :aria-label="header"
    :style="{ left: `${placement.x}px`, top: `${placement.y}px` }"
    @keydown="handleMenuKey"
    @contextmenu.prevent
  >
    <p class="context-menu-header" :title="header">{{ header }}</p>

    <div class="context-menu-parent" @mouseenter="showSubmenu('lanes', false)">
      <button
        type="button"
        role="menuitem"
        class="theme-option"
        data-menu="root"
        data-submenu="lanes"
        aria-haspopup="menu"
        :aria-expanded="openSubmenu === 'lanes'"
        @click="showSubmenu('lanes', true)"
      >
        <span class="theme-name">Move to lane</span><span aria-hidden="true">▸</span>
      </button>
      <div
        v-if="openSubmenu === 'lanes'"
        class="filter-popover context-submenu"
        :class="{ 'opens-left': submenuOpensLeft }"
        role="menu"
        aria-label="Move to lane"
        data-submenu-list="lanes"
      >
        <button
          v-for="item in laneItems"
          :key="item.lane.id"
          type="button"
          role="menuitem"
          class="theme-option"
          data-menu="lanes"
          :disabled="item.isCurrent"
          @click="emit('moveToLane', item.lane.id)"
        >
          <span class="theme-name">{{ item.lane.name }}{{ item.isCurrent ? ' (current)' : '' }}</span>
        </button>
      </div>
    </div>

    <div v-if="offersWorkflows" class="context-menu-parent" @mouseenter="showSubmenu('workflows', false)">
      <button
        type="button"
        role="menuitem"
        class="theme-option"
        data-menu="root"
        data-submenu="workflows"
        aria-haspopup="menu"
        :aria-expanded="openSubmenu === 'workflows'"
        @click="showSubmenu('workflows', true)"
      >
        <span class="theme-name">Move to workflow</span><span aria-hidden="true">▸</span>
      </button>
      <div
        v-if="openSubmenu === 'workflows'"
        class="filter-popover context-submenu"
        :class="{ 'opens-left': submenuOpensLeft }"
        role="menu"
        aria-label="Move to workflow"
        data-submenu-list="workflows"
      >
        <button
          v-for="item in workflowItems"
          :key="item.workflow.id"
          type="button"
          role="menuitem"
          class="theme-option"
          data-menu="workflows"
          :disabled="Boolean(item.block)"
          @click="emit('pickWorkflow', item.workflow)"
        >
          <span class="theme-name">{{ item.workflow.name }}{{ item.block ? ` (${item.block})` : '' }}</span>
        </button>
      </div>
    </div>

    <button
      v-if="tickets.length === 1"
      type="button"
      role="menuitem"
      class="theme-option"
      data-menu="root"
      @mouseenter="openSubmenu = null"
      @click="emit('open')"
    >
      <span class="theme-name">Open</span>
    </button>
  </div>
</template>
