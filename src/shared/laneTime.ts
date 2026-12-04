import type { LaneVisit } from './tickets.js'

export interface LaneTimeTotal {
  laneId: string
  totalMs: number
  isCurrent: boolean
  backfilled: boolean
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const visitDurationMs = (visit: LaneVisit, now: number) => {
  const endMs = visit.leftAt ? Date.parse(visit.leftAt) : now
  return Math.max(0, endMs - Date.parse(visit.enteredAt))
}

export const laneTimeTotals = (visits: LaneVisit[], now: number): LaneTimeTotal[] => {
  const totalsByLaneId = new Map<string, LaneTimeTotal>()
  for (const visit of visits) {
    const total = totalsByLaneId.get(visit.laneId) ?? {
      laneId: visit.laneId,
      totalMs: 0,
      isCurrent: false,
      backfilled: false
    }
    total.totalMs += visitDurationMs(visit, now)
    total.isCurrent ||= !visit.leftAt
    total.backfilled ||= Boolean(visit.backfilled)
    totalsByLaneId.set(visit.laneId, total)
  }
  return [...totalsByLaneId.values()]
}

export const currentLaneElapsed = (visits: LaneVisit[], laneId: string, now: number): number | undefined => {
  const openVisit = visits.find((visit) => !visit.leftAt && visit.laneId === laneId)
  return openVisit && visitDurationMs(openVisit, now)
}

export const formatDuration = (ms: number): string => {
  const days = Math.floor(ms / DAY_MS)
  const hours = Math.floor((ms % DAY_MS) / HOUR_MS)
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS)
  const units = [
    { value: days, suffix: 'd' },
    { value: hours, suffix: 'h' },
    { value: minutes, suffix: 'm' }
  ]
  const firstNonZero = units.findIndex((unit) => unit.value > 0)
  if (firstNonZero === -1) return '<1m'
  const largestTwo = units.slice(firstNonZero, firstNonZero + 2).filter((unit) => unit.value > 0)
  return largestTwo.map((unit) => `${unit.value}${unit.suffix}`).join(' ')
}
