<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { projectTrackerApi } from '@/services/projectTrackerApi'
import { METRIC_WINDOWS, prCounts, prUnavailableReason } from '@/shared/metrics'
import type { ReportFormat } from '@/shared/metricsReport'
import type { MetricWindowCounts, ProjectMetrics, ProjectPrMetrics } from '@/shared/projectTypes'

const props = defineProps<{
  projectPaths: string[]
  // Which view this is, so each remembers its own open state.
  scope: 'dashboard' | 'board'
  // Always open with no toggle button, e.g. inside the Settings panel.
  inline?: boolean
}>()

const storageKey = `metrics-panel-open:${props.scope}`
const readStoredOpen = () => {
  try {
    return localStorage.getItem(storageKey) === '1'
  } catch {
    return false
  }
}
const storeOpen = (isOpen: boolean) => {
  try {
    localStorage.setItem(storageKey, isOpen ? '1' : '0')
  } catch {
    // Remembering the panel is a convenience; losing it changes nothing else.
  }
}

const open = ref(false)
const loading = ref(false)
const loadError = ref<string | null>(null)
const rows = ref<ProjectMetrics[]>([])
let latestRequest = 0
// Each load runs git/gh per project; search typing changes paths per key, so
// wait for the filters to settle before pulling.
const RELOAD_DEBOUNCE_MS = 300
let reloadTimer: ReturnType<typeof setTimeout> | undefined

// Rows are cleared first so a slow or failed pull never leaves old numbers
// on screen looking current.
const load = async () => {
  clearTimeout(reloadTimer)
  const request = ++latestRequest
  loading.value = true
  loadError.value = null
  rows.value = []
  if (props.projectPaths.length === 0) {
    loading.value = false
    return
  }
  try {
    const metrics = await projectTrackerApi.getMetrics(props.projectPaths)
    if (request === latestRequest) rows.value = metrics
  } catch (error) {
    if (request === latestRequest) loadError.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (request === latestRequest) loading.value = false
  }
}

const setOpen = (isOpen: boolean) => {
  open.value = isOpen
  storeOpen(isOpen)
  if (isOpen) void load()
}

// Same as the sibling titlebar pickers, so two popovers never stack open.
const rootRef = ref<HTMLElement | null>(null)
const closeOnOutsideClick = (event: PointerEvent) => {
  if (!open.value || rootRef.value?.contains(event.target as Node)) return
  setOpen(false)
}

onMounted(() => {
  if (props.inline) {
    open.value = true
    void load()
    return
  }
  window.addEventListener('pointerdown', closeOnOutsideClick)
  if (readStoredOpen()) setOpen(true)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', closeOnOutsideClick)
  clearTimeout(reloadTimer)
})
// The old rows belong to the previous project set, so they go (and any pull
// still in flight is dropped) the moment the paths change, not when the
// debounced load fires.
const scheduleReload = () => {
  if (!open.value) return
  latestRequest++
  rows.value = []
  loadError.value = null
  loading.value = true
  clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => {
    if (open.value) void load()
  }, RELOAD_DEBOUNCE_MS)
}
watch(() => props.projectPaths.join('\n'), scheduleReload)

const projectsWithoutClosingLanes = computed(() => rows.value.filter((row) => !row.hasClosingLanes))

const sumOf = (values: number[]) => values.reduce((total, value) => total + value, 0)
const totals = computed(() => {
  const prRows = rows.value.map(prCounts).filter((prs): prs is ProjectPrMetrics => prs !== undefined)
  const sumWindows = (counts: MetricWindowCounts[]): MetricWindowCounts => ({
    today: sumOf(counts.map((count) => count.today)),
    week: sumOf(counts.map((count) => count.week)),
    month: sumOf(counts.map((count) => count.month)),
    year: sumOf(counts.map((count) => count.year))
  })
  const agentCounts = rows.value.map((row) => row.agentsRunning)
  const agentsKnown = agentCounts.every((count) => count !== null)
  // A repo that failed would make the sum look complete when it isn't. Rows
  // with no repo have nothing to count, so they don't block the total.
  const prsKnown = rows.value.every((row) => !row.prs || 'open' in row.prs)
  const prsOpen = sumOf(prRows.map((prs) => prs.open))
  const prsMerged = sumWindows(prRows.map((prs) => prs.merged))
  return {
    closed: sumWindows(rows.value.map((row) => row.closed)),
    prs: prsKnown ? { open: prsOpen, merged: prsMerged } : null,
    agentsRunning: agentsKnown ? sumOf(agentCounts as number[]) : null
  }
})
const showTotals = computed(() => props.scope === 'dashboard' && rows.value.length > 0)

const canGenerateReport = computed(
  () => Boolean(props.inline) && props.projectPaths.length === 1 && projectTrackerApi.canGenerateMetricsReport()
)
const reportFormOpen = ref(false)
const reportFormat = ref<ReportFormat>('pdf')
const reportStart = ref('')
const reportEnd = ref('')
const reportRunning = ref(false)
const reportSavedPath = ref('')
const reportError = ref('')
const reportRangeReversed = computed(() => Boolean(reportStart.value && reportEnd.value && reportStart.value > reportEnd.value))

const openReportForm = () => {
  reportFormOpen.value = true
  reportSavedPath.value = ''
  reportError.value = ''
}

const generateReport = async () => {
  reportRunning.value = true
  reportSavedPath.value = ''
  reportError.value = ''
  try {
    const result = await projectTrackerApi.generateMetricsReport({
      projectPath: props.projectPaths[0],
      format: reportFormat.value,
      start: reportStart.value || undefined,
      end: reportEnd.value || undefined
    })
    if ('path' in result) {
      reportSavedPath.value = result.path
      reportFormOpen.value = false
    }
  } catch (error) {
    reportError.value = error instanceof Error ? error.message : String(error)
  } finally {
    reportRunning.value = false
  }
}
</script>

<template>
  <div ref="rootRef" class="filter-menu metrics-menu">
    <button v-if="!inline" class="secondary" :class="{ active: open }" :aria-expanded="open" @click="setOpen(!open)">
      📊 Metrics
    </button>
    <section v-if="open" class="filter-popover metrics-popover" aria-label="Metrics">
      <div class="metrics-popover-header">
        <strong>Metrics</strong>
        <button class="secondary" title="Pull fresh numbers" :disabled="loading" @click="load">↻</button>
      </div>
      <p v-if="loading" class="field-hint">Loading…</p>
      <p v-else-if="loadError" class="metrics-error">{{ loadError }}</p>
      <p v-else-if="projectPaths.length === 0" class="field-hint">No projects match the current filters.</p>
      <template v-else>
        <table class="metrics-table">
          <thead>
            <tr>
              <th rowspan="2" scope="col">Project</th>
              <th colspan="4" scope="colgroup">Closed</th>
              <th rowspan="2" scope="col">PRs open</th>
              <th colspan="4" scope="colgroup">PRs merged</th>
              <th rowspan="2" scope="col">Agents</th>
            </tr>
            <tr>
              <th v-for="column in METRIC_WINDOWS" :key="`closed-${column.key}`" scope="col">{{ column.label }}</th>
              <th v-for="column in METRIC_WINDOWS" :key="`merged-${column.key}`" scope="col">{{ column.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.projectPath">
              <th scope="row" :title="row.projectPath">{{ row.name }}</th>
              <td v-for="column in METRIC_WINDOWS" :key="column.key">{{ row.closed[column.key] }}</td>
              <template v-if="prCounts(row)">
                <td>{{ prCounts(row)!.open }}</td>
                <td v-for="column in METRIC_WINDOWS" :key="column.key">{{ prCounts(row)!.merged[column.key] }}</td>
              </template>
              <td v-else colspan="5" class="metrics-unavailable" :title="prUnavailableReason(row)">—</td>
              <td :title="row.agentsRunning === null ? 'Could not list processes' : ''">
                {{ row.agentsRunning ?? '—' }}
              </td>
            </tr>
          </tbody>
          <tfoot v-if="showTotals">
            <tr>
              <th scope="row">Total</th>
              <td v-for="column in METRIC_WINDOWS" :key="column.key">{{ totals.closed[column.key] }}</td>
              <template v-if="totals.prs">
                <td>{{ totals.prs.open }}</td>
                <td v-for="column in METRIC_WINDOWS" :key="column.key">{{ totals.prs.merged[column.key] }}</td>
              </template>
              <td v-else colspan="5" class="metrics-unavailable" title="A repository failed to load">—</td>
              <td>{{ totals.agentsRunning ?? '—' }}</td>
            </tr>
          </tfoot>
        </table>
        <p v-for="row in projectsWithoutClosingLanes" :key="row.projectPath" class="field-hint">
          No closing lanes set on {{ row.name }} (lane ⚙ → "Counts as closed").
        </p>
      </template>
      <div v-if="canGenerateReport" class="metrics-report">
        <button v-if="!reportFormOpen" class="secondary" @click="openReportForm">Generate report</button>
        <form v-else class="metrics-report-form" aria-label="Report options" @submit.prevent="generateReport">
          <fieldset class="metrics-report-format">
            <legend>File type</legend>
            <label><input v-model="reportFormat" type="radio" value="pdf" /> PDF</label>
            <label><input v-model="reportFormat" type="radio" value="csv" /> CSV</label>
          </fieldset>
          <label>Start <input v-model="reportStart" type="date" :max="reportEnd || undefined" /></label>
          <label>End <input v-model="reportEnd" type="date" :min="reportStart || undefined" /></label>
          <p class="field-hint">Leave a date empty to keep that side open.</p>
          <p v-if="reportRangeReversed" class="metrics-error">Start date is after end date.</p>
          <div class="metrics-report-actions">
            <button type="submit" :disabled="reportRunning || reportRangeReversed">
              {{ reportRunning ? 'Generating…' : 'Generate' }}
            </button>
            <button type="button" class="secondary" :disabled="reportRunning" @click="reportFormOpen = false">Cancel</button>
          </div>
        </form>
        <p v-if="reportSavedPath" class="field-hint">Saved to {{ reportSavedPath }}</p>
        <p v-if="reportError" class="metrics-error">{{ reportError }}</p>
      </div>
    </section>
  </div>
</template>
