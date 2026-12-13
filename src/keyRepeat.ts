import { ref } from 'vue'

export const REPEAT_INTERVAL = { min: 0.05, max: 2, step: 0.05, defaultSeconds: 0.2 }

const STORAGE_KEY = 'project-tracker-key-repeat'

export const clampRepeatInterval = (raw: unknown, fallback = REPEAT_INTERVAL.defaultSeconds) => {
  const isBlank = typeof raw === 'string' && raw.trim() === ''
  const seconds = isBlank ? NaN : Number(raw)
  if (raw === null || !Number.isFinite(seconds)) return fallback
  const stepCount = Math.round(seconds / REPEAT_INTERVAL.step)
  const snapped = Number((stepCount * REPEAT_INTERVAL.step).toFixed(2))
  return Math.min(REPEAT_INTERVAL.max, Math.max(REPEAT_INTERVAL.min, snapped))
}

const readStoredInterval = () => {
  try {
    return clampRepeatInterval(localStorage.getItem(STORAGE_KEY))
  } catch {
    return REPEAT_INTERVAL.defaultSeconds
  }
}

export const repeatIntervalSeconds = ref(readStoredInterval())

const storeInterval = (seconds: number) => {
  try {
    localStorage.setItem(STORAGE_KEY, String(seconds))
    return true
  } catch {
    return false
  }
}

export const setRepeatInterval = (raw: unknown) => {
  repeatIntervalSeconds.value = clampRepeatInterval(raw, repeatIntervalSeconds.value)
  storeInterval(repeatIntervalSeconds.value)
  return repeatIntervalSeconds.value
}

const lastFiredAt = new Map<string, number>()

export const allowKeyRepeat = (event: Pick<KeyboardEvent, 'repeat'>, shortcutId: string, now = performance.now()) => {
  const lastFired = lastFiredAt.get(shortcutId)
  const intervalMs = repeatIntervalSeconds.value * 1000
  const isFreshPress = !event.repeat || lastFired === undefined
  if (!isFreshPress && now - lastFired < intervalMs) return false
  lastFiredAt.set(shortcutId, now)
  return true
}
