<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { allowKeyRepeat } from '@/keyRepeat'
import { useRoute } from 'vue-router'
import { pageFindActive } from '@/pageFind'
import type { PageFindResult } from '@/shared/bridgeApi'

const OWN_INPUT_MATCH_ORDINAL = 1
const CARET_MOVING_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

const route = useRoute()
const visible = ref(false)
const query = ref('')
const input = ref<HTMLInputElement | null>(null)
const result = ref({ activeMatchOrdinal: 0, matches: 0 })
let unsubscribe: (() => void) | undefined
let previousFocus: HTMLElement | null = null
let searchTimer: ReturnType<typeof setTimeout> | undefined
let lastSearchForward = true
let focusLostToFind = false
let intendedCaret = { start: 0, end: 0 }
let findInFlight = false
let blurCausedByPointer = false

function cancelPendingSearch() {
  clearTimeout(searchTimer)
  searchTimer = undefined
}

function search(forward = true, newSession = true) {
  cancelPendingSearch()
  lastSearchForward = forward
  if (!query.value) {
    result.value = { activeMatchOrdinal: 0, matches: 0 }
    findInFlight = false
    const findStopped = window.projectTracker?.stopFindInPage?.()
    void findStopped?.then(reviveCaret)
    return
  }
  findInFlight = true
  void window.projectTracker?.findInPage?.(query.value, forward, newSession)
}
function rememberCaret() {
  const field = input.value
  if (!field) return
  const caretEnd = field.value.length
  intendedCaret = { start: field.selectionStart ?? caretEnd, end: field.selectionEnd ?? caretEnd }
}
function rememberCaretAfterKey(event: KeyboardEvent) {
  const isSelectAll = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a'
  if (CARET_MOVING_KEYS.has(event.key) || isSelectAll) rememberCaret()
}
function reviveCaret() {
  const field = input.value
  if (!field) return
  const fieldHasFocus = document.activeElement === field
  if (!fieldHasFocus && !focusLostToFind) return
  if (fieldHasFocus) field.blur()
  field.focus({ preventScroll: true })
  field.setSelectionRange(intendedCaret.start, intendedCaret.end)
}
function insertTypedCharacter(event: KeyboardEvent) {
  const field = input.value
  const isPlainCharacter = event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey
  if (!field || !findInFlight || !isPlainCharacter || event.isComposing) return
  event.preventDefault()
  field.setRangeText(event.key, intendedCaret.start, intendedCaret.end, 'end')
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
function showResult({ activeMatchOrdinal, matches, finalUpdate }: PageFindResult) {
  if (finalUpdate) findInFlight = false
  if (!visible.value) return
  reviveCaret()
  const newerQueryPending = searchTimer !== undefined
  if (!query.value || newerQueryPending) return
  const landedOnOwnInput = finalUpdate && activeMatchOrdinal === OWN_INPUT_MATCH_ORDINAL
  const hasPageMatches = matches > 1
  if (landedOnOwnInput && hasPageMatches) {
    search(lastSearchForward, false)
    return
  }
  result.value = {
    activeMatchOrdinal: Math.max(activeMatchOrdinal - 1, 0),
    matches: Math.max(matches - 1, 0)
  }
}
function continueFromActiveMatch() {
  input.value?.blur()
  window.getSelection()?.removeAllRanges()
}
function step(forward: boolean) {
  if (!query.value) return
  const queryChangedSinceLastSearch = searchTimer !== undefined
  if (!queryChangedSinceLastSearch) continueFromActiveMatch()
  search(forward, queryChangedSinceLastSearch)
}
function noteInputBlur(event: FocusEvent) {
  focusLostToFind = event.relatedTarget === null && !blurCausedByPointer
}
function forgetLostFocus() {
  focusLostToFind = false
}
function notePointerDown() {
  forgetLostFocus()
  blurCausedByPointer = true
  setTimeout(() => {
    blurCausedByPointer = false
  })
}
function reclaimKeystroke(event: KeyboardEvent) {
  const hasCommandModifier = event.metaKey || event.ctrlKey || event.altKey
  if (hasCommandModifier) return
  event.stopPropagation()
  if (event.key === 'Enter') {
    event.preventDefault()
    if (allowKeyRepeat(event, 'step-find-match')) step(!event.shiftKey)
    return
  }
  reviveCaret()
}
function close() {
  cancelPendingSearch()
  forgetLostFocus()
  findInFlight = false
  if (!visible.value) return
  visible.value = false
  void window.projectTracker?.stopFindInPage?.()
  previousFocus?.focus()
}
async function keydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (!visible.value) previousFocus = document.activeElement as HTMLElement | null
    visible.value = true
    await nextTick()
    input.value?.focus()
    input.value?.select()
    rememberCaret()
    search()
  } else if (visible.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
  } else if (visible.value && focusLostToFind && document.activeElement === document.body) {
    reclaimKeystroke(event)
  }
}
watch(query, () => {
  cancelPendingSearch()
  searchTimer = setTimeout(() => search(), 100)
})
watch(() => route.fullPath, close)
watch(
  () => visible.value && Boolean(query.value),
  (active) => {
    pageFindActive.value = active
  }
)
onMounted(() => {
  window.addEventListener('keydown', keydown, true)
  window.addEventListener('pointerdown', notePointerDown, true)
  unsubscribe = window.projectTracker?.onFindResult?.(showResult)
})
onBeforeUnmount(() => {
  pageFindActive.value = false
  cancelPendingSearch()
  window.removeEventListener('keydown', keydown, true)
  window.removeEventListener('pointerdown', notePointerDown, true)
  unsubscribe?.()
  void window.projectTracker?.stopFindInPage?.()
})
</script>

<template>
  <section v-if="visible" class="page-find" role="search" aria-label="Find on page">
    <input
      ref="input"
      v-model="query"
      aria-label="Find on page"
      placeholder="Find on page…"
      @blur="noteInputBlur"
      @focus="forgetLostFocus"
      @input="rememberCaret"
      @keyup="rememberCaretAfterKey"
      @keypress="insertTypedCharacter"
      @pointerup="rememberCaret"
      @keydown.enter.prevent="step(!$event.shiftKey)"
    />
    <span aria-live="polite">{{ query ? `${result.activeMatchOrdinal} of ${result.matches}` : '' }}</span>
    <button class="secondary" title="Previous match (Shift+Enter)" aria-label="Previous match" :disabled="!result.matches" @click="step(false)">↑</button>
    <button class="secondary" title="Next match (Enter)" aria-label="Next match" :disabled="!result.matches" @click="step(true)">↓</button>
    <button class="secondary" title="Close (Escape)" aria-label="Close search" @click="close">×</button>
  </section>
</template>
