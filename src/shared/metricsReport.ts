import { pullRequestNumber } from './github.js'

export type ReportFormat = 'csv' | 'pdf'

export interface ReportRequest {
  projectPath: string
  format: ReportFormat
  start?: string
  end?: string
}

export type ReportResult = { path: string } | { cancelled: true }

export interface CompletedItem {
  number: number
  title: string
  closedAt: string
  pullRequestUrl?: string
  pullRequestMergedAt?: string
}

export interface PullRequestTimestamps {
  openedAt: string[]
  mergedAt: string[]
}

export interface ReportDay {
  day: string
  items: CompletedItem[]
  opened: number
  merged: number
}

export interface Sprint {
  number: number
  start: string
  end: string
}

export interface ReportRange {
  start?: string
  end: string
}

export interface ReportData {
  requested: { start?: string; end?: string }
  range: ReportRange
  days: ReportDay[]
  sprints: Sprint[]
  hasPullRequests: boolean
}

const SPRINT_LENGTH_DAYS = 14
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const twoDigits = (value: number) => String(value).padStart(2, '0')

export const localDay = (date: Date) =>
  `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`

const dateOfDay = (day: string) => {
  const [year, month, dayOfMonth] = day.split('-').map(Number)
  return new Date(year, month - 1, dayOfMonth)
}

export const isReportDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false
  return localDay(dateOfDay(value)) === value
}

export const addDays = (day: string, count: number) => {
  const date = dateOfDay(day)
  date.setDate(date.getDate() + count)
  return localDay(date)
}

const daysBetween = (startDay: string, endDay: string) => {
  const days: string[] = []
  for (let day = startDay; day <= endDay; day = addDays(day, 1)) days.push(day)
  return days
}

const dayCountBetween = (startDay: string, endDay: string) =>
  Math.round((dateOfDay(endDay).getTime() - dateOfDay(startDay).getTime()) / 86_400_000)

export const completionDay = (item: CompletedItem) => localDay(new Date(item.pullRequestMergedAt ?? item.closedAt))

const isWithin = (day: string, start?: string, end?: string) => (!start || day >= start) && (!end || day <= end)

export const reportRange = (items: CompletedItem[], today: string, start?: string, end?: string): ReportRange => {
  const itemDays = items.map(completionDay).filter((day) => isWithin(day, start, end))
  const earliestItemDay = itemDays.sort()[0]
  return { start: start ?? earliestItemDay, end: end ?? today }
}

export const sprintsOverlapping = (firstCommitDay: string, range: ReportRange): Sprint[] => {
  if (!range.start) return []
  const sprints: Sprint[] = []
  const firstSprintIndex = Math.max(0, Math.floor(dayCountBetween(firstCommitDay, range.start) / SPRINT_LENGTH_DAYS))
  for (let index = firstSprintIndex; ; index++) {
    const start = addDays(firstCommitDay, index * SPRINT_LENGTH_DAYS)
    if (start > range.end) break
    const end = addDays(start, SPRINT_LENGTH_DAYS - 1)
    if (end >= range.start) sprints.push({ number: index + 1, start, end })
  }
  return sprints
}

const countByLocalDay = (timestamps: string[]) => {
  const counts = new Map<string, number>()
  for (const timestamp of timestamps) {
    const day = localDay(new Date(timestamp))
    counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  return counts
}

export interface ReportInput {
  items: CompletedItem[]
  pullRequests?: PullRequestTimestamps
  firstCommitDay?: string
  start?: string
  end?: string
  today: string
}

export const buildReportData = ({ items, pullRequests, firstCommitDay, start, end, today }: ReportInput): ReportData => {
  const range = reportRange(items, today, start, end)
  const itemsInRange = items.filter((item) => isWithin(completionDay(item), range.start, range.end))
  const openedByDay = countByLocalDay(pullRequests?.openedAt ?? [])
  const mergedByDay = countByLocalDay(pullRequests?.mergedAt ?? [])
  const chartDays = range.start ? daysBetween(range.start, range.end) : []
  const days = chartDays.map((day) => ({
    day,
    items: itemsInRange.filter((item) => completionDay(item) === day).sort((first, second) => first.number - second.number),
    opened: openedByDay.get(day) ?? 0,
    merged: mergedByDay.get(day) ?? 0
  }))
  return {
    requested: { start, end },
    range,
    days,
    sprints: firstCommitDay ? sprintsOverlapping(firstCommitDay, range) : [],
    hasPullRequests: pullRequests !== undefined
  }
}

export const daysWithItems = (data: ReportData) => data.days.filter((day) => day.items.length > 0)

export const daySummary = (day: ReportDay) => day.items.map((item) => item.title).join('; ')

const SPREADSHEET_FORMULA_START = /^[=+\-@\t\r]/

const csvField = (value: string | number) => {
  const text = String(value)
  const inertText = SPREADSHEET_FORMULA_START.test(text) ? `'${text}` : text
  const needsQuotes = /[",\r\n]/.test(inertText)
  return needsQuotes ? `"${inertText.replace(/"/g, '""')}"` : inertText
}

export const reportCsv = (data: ReportData) => {
  const header = 'Day,Items,Summary'
  const rows = daysWithItems(data).map((day) => [day.day, day.items.length, daySummary(day)].map(csvField).join(','))
  return [header, ...rows].join('\n') + '\n'
}

export const reportFileName = (projectName: string, format: ReportFormat, start?: string, end?: string) => {
  const safeProjectName = projectName.replace(/[^\w.-]+/g, '-')
  return `${safeProjectName}-report-${start ?? 'all'}_${end ?? 'all'}.${format}`
}

const HTML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character])

const shortDate = (day: string) => dateOfDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const longDate = (day: string) =>
  dateOfDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

const rangeLabel = (data: ReportData) => {
  const { start, end } = data.requested
  if (!start && !end) return 'All time'
  if (!data.range.start) return `Until ${longDate(data.range.end)}`
  return `${longDate(data.range.start)} – ${longDate(data.range.end)}`
}

export const SERIES_COLORS = { items: '#1f6fd1', opened: '#f28e2b', merged: '#d62728' }

const CHART = { width: 720, height: 300, left: 36, right: 12, top: 34, bottom: 34 }
const plotWidth = CHART.width - CHART.left - CHART.right
const plotHeight = CHART.height - CHART.top - CHART.bottom
const APPROXIMATE_CHARACTER_WIDTH = 5.5
const MAX_X_LABELS = 10
const MAX_Y_TICKS = 5

const yTickStep = (maxCount: number) => Math.max(1, Math.ceil(maxCount / MAX_Y_TICKS))

const chartSvg = (data: ReportData) => {
  const dayCount = data.days.length
  const xSpacing = dayCount > 1 ? plotWidth / (dayCount - 1) : 0
  const xOf = (index: number) => CHART.left + (dayCount > 1 ? index * xSpacing : plotWidth / 2)
  const seriesCounts = data.days.flatMap((day) => [day.items.length, day.opened, day.merged])
  const step = yTickStep(Math.max(1, ...seriesCounts))
  const yMax = Math.ceil(Math.max(1, ...seriesCounts) / step) * step
  const yOf = (count: number) => CHART.top + plotHeight - (count / yMax) * plotHeight
  const indexOfDay = (day: string) => dayCountBetween(data.days[0].day, day)
  const clampIndex = (index: number) => Math.min(dayCount - 1, Math.max(0, index))
  const halfBandWidth = dayCount > 1 ? xSpacing / 2 : plotWidth / 2
  const firstYear = data.days[0].day.slice(0, 4)
  const lastYear = data.days[dayCount - 1].day.slice(0, 4)
  const chartDate = firstYear === lastYear ? shortDate : longDate

  const sprintBands = data.sprints.map((sprint, position) => {
    const bandStart = xOf(clampIndex(indexOfDay(sprint.start))) - halfBandWidth
    const bandEnd = xOf(clampIndex(indexOfDay(sprint.end))) + halfBandWidth
    const left = Math.max(CHART.left, bandStart)
    const width = Math.min(CHART.left + plotWidth, bandEnd) - left
    const fullLabel = `Sprint ${sprint.number} · ${chartDate(sprint.start)} – ${chartDate(sprint.end)}`
    const fitsFullLabel = fullLabel.length * APPROXIMATE_CHARACTER_WIDTH <= width
    const label = fitsFullLabel ? fullLabel : `S${sprint.number}`
    const fill = position % 2 === 0 ? '#eef2f7' : '#f8f9fb'
    return `<rect x="${left}" y="${CHART.top}" width="${width}" height="${plotHeight}" fill="${fill}"/>
      <text x="${left + width / 2}" y="${CHART.top - 6}" text-anchor="middle" class="sprint-label">${escapeHtml(label)}</text>`
  })

  const yTicks: string[] = []
  for (let count = 0; count <= yMax; count += step) {
    yTicks.push(`<line x1="${CHART.left}" x2="${CHART.left + plotWidth}" y1="${yOf(count)}" y2="${yOf(count)}" class="grid"/>
      <text x="${CHART.left - 6}" y="${yOf(count) + 3}" text-anchor="end" class="tick">${count}</text>`)
  }

  const xLabelEvery = Math.max(1, Math.ceil(dayCount / MAX_X_LABELS))
  const xTicks = data.days.flatMap((day, index) =>
    index % xLabelEvery === 0
      ? [`<text x="${xOf(index)}" y="${CHART.top + plotHeight + 16}" text-anchor="middle" class="tick">${chartDate(day.day)}</text>`]
      : []
  )

  const linePoints = (countOf: (day: ReportDay) => number) =>
    data.days.map((day, index) => `${xOf(index)},${yOf(countOf(day))}`).join(' ')
  const itemsLine = `<polyline points="${linePoints((day) => day.items.length)}" fill="none" stroke="${SERIES_COLORS.items}" stroke-width="2"/>`
  const openedLine = `<polyline points="${linePoints((day) => day.opened)}" fill="none" stroke="${SERIES_COLORS.opened}" stroke-width="2"/>`
  const mergedLine = `<polyline points="${linePoints((day) => day.merged)}" fill="none" stroke="${SERIES_COLORS.merged}" stroke-width="2" stroke-dasharray="6 4"/>`
  const mergedMarkers = data.days
    .map((day, index) => ({ day, index }))
    .filter(({ day }) => day.merged > 0)
    .map(({ day, index }) => `<rect x="${xOf(index) - 3}" y="${yOf(day.merged) - 3}" width="6" height="6" fill="${SERIES_COLORS.merged}"/>`)
    .join('')
  const lines = data.hasPullRequests ? [itemsLine, openedLine, mergedLine, mergedMarkers] : [itemsLine]

  return `<svg viewBox="0 0 ${CHART.width} ${CHART.height}" width="100%" role="img" aria-label="Completed items per day">
    ${sprintBands.join('')}
    ${yTicks.join('')}
    ${xTicks.join('')}
    ${lines.join('')}
  </svg>`
}

const legendHtml = (hasPullRequests: boolean) => {
  const itemsEntry = `<span><svg width="24" height="10"><line x1="0" x2="24" y1="5" y2="5" stroke="${SERIES_COLORS.items}" stroke-width="2"/></svg> Items completed</span>`
  const openedEntry = `<span><svg width="24" height="10"><line x1="0" x2="24" y1="5" y2="5" stroke="${SERIES_COLORS.opened}" stroke-width="2"/></svg> PRs opened</span>`
  const mergedEntry = `<span><svg width="24" height="10"><line x1="0" x2="24" y1="5" y2="5" stroke="${SERIES_COLORS.merged}" stroke-width="2" stroke-dasharray="6 4"/><rect x="9" y="2" width="6" height="6" fill="${SERIES_COLORS.merged}"/></svg> PRs merged</span>`
  const entries = hasPullRequests ? [itemsEntry, openedEntry, mergedEntry] : [itemsEntry]
  return `<div class="legend">${entries.join('')}</div>`
}

const summaryTableHtml = (filledDays: ReportDay[]) => {
  const rows = filledDays.map(
    (day) => `<tr><td>${day.day}</td><td class="count">${day.items.length}</td><td>${escapeHtml(daySummary(day))}</td></tr>`
  )
  const total = filledDays.reduce((sum, day) => sum + day.items.length, 0)
  return `<table>
    <thead><tr><th>Day</th><th>Items</th><th>Summary</th></tr></thead>
    <tbody>${rows.join('')}<tr class="total"><th>Total</th><th class="count">${total}</th><th></th></tr></tbody>
  </table>`
}

const itemLine = (item: CompletedItem) => {
  const prNumber = item.pullRequestUrl ? pullRequestNumber(item.pullRequestUrl) : undefined
  const prSuffix = prNumber ? ` — PR #${prNumber}` : ''
  return `<li>#${item.number} ${escapeHtml(item.title)}${prSuffix}</li>`
}

const detailsHtml = (filledDays: ReportDay[]) =>
  filledDays.map((day) => `<h3>${longDate(day.day)}</h3><ul>${day.items.map(itemLine).join('')}</ul>`).join('')

const REPORT_STYLE = `
  body { font: 11px -apple-system, Helvetica, Arial, sans-serif; color: #1d1d1f; margin: 32px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 24px 0 8px; }
  h3 { font-size: 12px; margin: 12px 0 4px; }
  .range { color: #555; margin: 0 0 16px; }
  .note { color: #a33; }
  .sprint-label, .tick { font-size: 9px; fill: #555; }
  .grid { stroke: #ddd; stroke-width: 1; }
  .legend { display: flex; gap: 16px; margin: 6px 0 0; }
  .legend span { display: inline-flex; align-items: center; gap: 4px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border-bottom: 1px solid #ddd; padding: 4px 6px; text-align: left; vertical-align: top; }
  .count { text-align: right; }
  .total th { border-top: 2px solid #999; }
  td:first-child { white-space: nowrap; }
  ul { margin: 0; padding-left: 18px; }
  tr, li { break-inside: avoid; }
`

export const reportHtml = (data: ReportData, projectName: string, prUnavailableReason?: string) => {
  const filledDays = daysWithItems(data)
  const escapedUnavailableReason = escapeHtml(prUnavailableReason ?? 'PR fetch failed')
  const unavailableNote = data.hasPullRequests ? '' : `<p class="note">PR data unavailable: ${escapedUnavailableReason}</p>`
  const chartWithLegend = () => `${chartSvg(data)}${legendHtml(data.hasPullRequests)}${unavailableNote}`
  const chartSection = data.days.length > 0 ? chartWithLegend() : '<p>No completed items.</p>'
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(projectName)} report</title><style>${REPORT_STYLE}</style></head>
<body>
  <h1>${escapeHtml(projectName)} — Completed work report</h1>
  <p class="range">${rangeLabel(data)}</p>
  ${chartSection}
  <h2>Summary</h2>
  ${summaryTableHtml(filledDays)}
  <h2>Details by day</h2>
  ${detailsHtml(filledDays)}
</body></html>`
}
