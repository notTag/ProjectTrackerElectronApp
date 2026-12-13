<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'

const SHOW_DELAY_MS = 400
const ANCHOR_NAME = '--title-tip'
const TITLED = '[title], [data-title-tip]'

const bubbleId = useId()
const bubble = ref<HTMLElement>()

let target: HTMLElement | null = null
let openedByFocus = false
let dismissed = false
let showTimer: ReturnType<typeof setTimeout> | undefined
let originalDescribedBy: string | null = null
let originalAnchorName = ''

const hasText = (text: string | null) => Boolean(text?.trim())

const setBubble = (visible: boolean) => {
  if (bubble.value?.isConnected) bubble.value.togglePopover(visible)
}

const stashTitle = (element: HTMLElement, title: string) => {
  element.dataset.titleTip = title
  element.setAttribute('title', '')
  if (bubble.value) bubble.value.textContent = title
  titleWatcher.takeRecords()
}

const release = () => {
  clearTimeout(showTimer)
  setBubble(false)
  titleWatcher.disconnect()
  if (!target) return
  const stashedTitle = target.dataset.titleTip
  delete target.dataset.titleTip
  if (stashedTitle !== undefined) target.setAttribute('title', stashedTitle)
  if (originalDescribedBy === null) target.removeAttribute('aria-describedby')
  else target.setAttribute('aria-describedby', originalDescribedBy)
  target.style.setProperty('anchor-name', originalAnchorName)
  target = null
  dismissed = false
}

const onTitleChange = () => {
  if (!target) return
  const title = target.getAttribute('title')
  if (title === null) {
    delete target.dataset.titleTip
    release()
  } else if (hasText(title)) {
    stashTitle(target, title)
  } else {
    target.dataset.titleTip = title
    release()
  }
}

const titleWatcher = new MutationObserver(onTitleChange)

const show = () => {
  if (!target?.isConnected || dismissed) return
  setBubble(true)
}

const arm = (element: HTMLElement | null, byFocus: boolean) => {
  if (element === target) return
  release()
  const title = element?.getAttribute('title') ?? null
  if (!element || !hasText(title)) return
  target = element
  openedByFocus = byFocus
  originalDescribedBy = element.getAttribute('aria-describedby')
  originalAnchorName = element.style.getPropertyValue('anchor-name')
  stashTitle(element, title!)
  const describedBy = [originalDescribedBy, bubbleId].filter(Boolean).join(' ')
  element.setAttribute('aria-describedby', describedBy)
  element.style.setProperty('anchor-name', ANCHOR_NAME)
  titleWatcher.observe(element, { attributeFilter: ['title'] })
  showTimer = setTimeout(show, SHOW_DELAY_MS)
}

const titledAncestor = (node: EventTarget | null) =>
  node instanceof Element ? node.closest<HTMLElement>(TITLED) : null

const dismiss = () => {
  if (!target) return
  dismissed = true
  clearTimeout(showTimer)
  setBubble(false)
}

const onPointerOver = (event: PointerEvent) => arm(titledAncestor(event.target), false)

const onPointerOut = (event: PointerEvent) => {
  if (!event.relatedTarget && !openedByFocus) release()
}

const onFocusIn = (event: FocusEvent) => {
  const element = titledAncestor(event.target)
  const focusedByKeyboard = event.target instanceof Element && event.target.matches(':focus-visible')
  if (element && focusedByKeyboard) arm(element, true)
}

const onFocusOut = () => {
  if (openedByFocus) release()
}

const onEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented || !target || dismissed) return
  dismiss()
  if (openedByFocus) event.stopPropagation()
}

const listeners = [
  ['pointerover', onPointerOver],
  ['pointerout', onPointerOut],
  ['pointerdown', dismiss],
  ['focusin', onFocusIn],
  ['focusout', onFocusOut]
] as const

onMounted(() => {
  for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener)
  window.addEventListener('keydown', onEscape, true)
  window.addEventListener('blur', release)
})

onBeforeUnmount(() => {
  for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener)
  window.removeEventListener('keydown', onEscape, true)
  window.removeEventListener('blur', release)
  release()
})
</script>

<template>
  <span
    :id="bubbleId"
    ref="bubble"
    role="tooltip"
    popover="manual"
    class="tooltip-bubble title-tooltip"
    :style="{ positionAnchor: ANCHOR_NAME }"
  ></span>
</template>
