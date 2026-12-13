import { onBeforeUnmount, ref } from 'vue'

// Shown on hover, lingers after the pointer leaves so a control doesn't vanish
// mid-reach. Re-entering just cancels the pending hide.
export const REVEAL_LINGER_MS = 3000

export const useLingeringReveal = () => {
  const shown = ref(false)
  let hideTimer: ReturnType<typeof setTimeout> | undefined

  const show = () => {
    clearTimeout(hideTimer)
    shown.value = true
  }

  const hideNow = () => {
    clearTimeout(hideTimer)
    shown.value = false
  }

  const hideLater = () => {
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hideNow, REVEAL_LINGER_MS)
  }

  onBeforeUnmount(() => clearTimeout(hideTimer))

  return { shown, show, hideNow, hideLater }
}
