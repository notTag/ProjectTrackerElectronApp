import { readonly, ref } from 'vue'

const TICK_MS = 60_000

const nowMs = ref(Date.now())
let ticking = false

export const useLaneClock = () => {
  if (!ticking) {
    ticking = true
    nowMs.value = Date.now()
    setInterval(() => (nowMs.value = Date.now()), TICK_MS)
  }
  return readonly(nowMs)
}
