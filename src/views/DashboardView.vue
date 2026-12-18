<script setup lang="ts">
import DOMPurify from 'dompurify'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { moveFocusWithArrow } from '@/arrowNavigation'

import CardMetrics from '@/components/CardMetrics.vue'
import MetricsPanel from '@/components/MetricsPanel.vue'
import OfflineBadge from '@/components/OfflineBadge.vue'
import MessageBanners from '@/components/MessageBanners.vue'
import NewProjectModal from '@/components/NewProjectModal.vue'
import OpenInPicker from '@/components/OpenInPicker.vue'
import ProjectToolbar from '@/components/ProjectToolbar.vue'
import ThemePicker from '@/components/ThemePicker.vue'
import TitlebarOverflow, { TITLEBAR_OVERFLOW_MENU } from '@/components/TitlebarOverflow.vue'
import UiSettingsPanel from '@/components/UiSettingsPanel.vue'
import { uiDemoPanelOpen } from '@/uiDemo'
import { useOpenInStore } from '@/stores/openIn'
import { useProjectsStore } from '@/stores/projects'
import { projectTrackerApi } from '@/services/projectTrackerApi'
import * as projectFilters from '@/shared/projectFilters'
import type { ProjectFilters } from '@/shared/projectFilters'
import type { ProjectMetrics, ProjectPriority, ProjectRecord, ProjectStatus } from '@/shared/projectTypes'

type MetricFilter = 'total' | 'visible' | 'active' | 'ongoing' | 'completed' | 'high' | 'thirdparty' | 'hidden' | null
type ProjectTab = 'details' | 'readme' | 'metrics'
type SortField = 'name' | 'status' | 'priority'
type SortDirection = 'asc' | 'desc'

const router = useRouter()
const store = useProjectsStore()
const openInStore = useOpenInStore()
const onboardingPath = ref('')
const onboardingSkipped = ref(false)
const onboardingOpen = computed(() => store.isFirstLaunch && !onboardingSkipped.value)
const query = ref('')
const selectedStatuses = ref<ProjectStatus[]>([])
const selectedPriorities = ref<ProjectPriority[]>([])
const activeMetric = ref<MetricFilter>(null)
const showDirs = ref(false)
const newProjectOpen = ref(false)
const newProjectBlockedReason = computed(() => {
  if (store.scanning) return 'Scanning…'
  if (store.state.scanDirectories.length === 0) return 'Add a scan directory first'
  return null
})
const titlebarActionsCollapsed = ref(false)
const directoryPendingRemoval = ref<string | null>(null)
const expandedProjectPath = ref<string | null>(null)
const activeTabs = ref<Record<string, ProjectTab>>({})
const sortField = ref<SortField>('priority')
const sortDirection = ref<SortDirection>('desc')

const statusOptions: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'unknown', label: 'Unknown' }
]

const priorityOptions: Array<{ value: ProjectPriority; label: string }> = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'none', label: 'None' }
]

const statusRank: Record<ProjectStatus, number> = {
  active: 6,
  ongoing: 5,
  paused: 4,
  completed: 3,
  archived: 2,
  hidden: 1,
  unknown: 0
}

const priorityRank: Record<ProjectPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0
}

const isProjectHidden = (project: ProjectRecord) =>
  projectFilters.isProjectHidden(project, store.state.hiddenPaths)

const isProjectThirdParty = (project: ProjectRecord) =>
  projectFilters.isProjectThirdParty(project, store.state.thirdPartyPaths)

const getProjectDisplayName = (project: ProjectRecord) => {
  const scanDirectory = [...store.state.scanDirectories]
    .sort((a, b) => b.length - a.length)
    .find((directory) => project.path === directory || project.path.startsWith(`${directory}/`))

  if (!scanDirectory) return project.name
  const relativePath = project.path.slice(scanDirectory.length).replace(/^\//, '')
  return relativePath.includes('/') ? relativePath : project.name
}

const scanProgressLabel = computed(() => {
  const progress = store.scanProgress
  if (!progress) return 'Scanning...'
  const folderWord = progress.directoriesSeen === 1 ? 'folder' : 'folders'
  return `Scanned ${progress.directoriesSeen} ${folderWord}`
})

const filteredProjects = computed(() => {
  const filters: ProjectFilters = {
    query: query.value,
    statuses: selectedStatuses.value,
    priorities: selectedPriorities.value,
    thirdPartyOnly: activeMetric.value === 'thirdparty',
    hiddenPaths: store.state.hiddenPaths,
    thirdPartyPaths: store.state.thirdPartyPaths
  }
  const matchesCurrentFilters = (project: ProjectRecord) => {
    const displayName = getProjectDisplayName(project)
    return projectFilters.projectMatchesFilters(project, displayName, filters)
  }
  return store.projects.filter(matchesCurrentFilters)
})

const metricsProjectPaths = computed(() => filteredProjects.value.map((project) => project.path))

const sortedProjects = computed(() => {
  const direction = sortDirection.value === 'asc' ? 1 : -1
  return [...filteredProjects.value].sort((a, b) => {
    let comparison = 0

    if (sortField.value === 'name') {
      comparison = getProjectDisplayName(a).localeCompare(getProjectDisplayName(b))
    } else if (sortField.value === 'status') {
      comparison = statusRank[a.status] - statusRank[b.status]
    } else {
      comparison = priorityRank[a.priority] - priorityRank[b.priority]
    }

    if (comparison === 0) comparison = getProjectDisplayName(a).localeCompare(getProjectDisplayName(b))
    return comparison * direction
  })
})

const displayProjects = computed(() => {
  const projects = [...sortedProjects.value]
  const expandedIndex = projects.findIndex((project) => project.path === expandedProjectPath.value)
  if (expandedIndex > 0 && expandedIndex % 2 === 1) {
    const expanded = projects[expandedIndex]
    projects.splice(expandedIndex, 1)
    projects.splice(expandedIndex - 1, 0, expanded)
  }
  return projects
})

const counts = computed(() => ({
  total: store.projects.length,
  visible: store.projects.filter((project) => !isProjectHidden(project)).length,
  high: store.projects.filter((project) => project.priority === 'high' && !isProjectHidden(project)).length,
  active: store.projects.filter((project) => project.status === 'active').length,
  ongoing: store.projects.filter((project) => project.status === 'ongoing').length,
  completed: store.projects.filter((project) => project.status === 'completed').length,
  thirdParty: store.projects.filter((project) => isProjectThirdParty(project) && !isProjectHidden(project)).length,
  hidden: store.projects.filter(isProjectHidden).length
}))

const hasActiveFilters = computed(
  () =>
    query.value.length > 0 ||
    selectedStatuses.value.length > 0 ||
    selectedPriorities.value.length > 0 ||
    activeMetric.value !== null
)
const isSortFieldActive = computed(() => sortField.value !== 'priority')
const isSortDirectionActive = computed(() => sortDirection.value !== 'desc')

onMounted(() => {
  void store.load()
  window.addEventListener('keydown', handleDashboardKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDashboardKeydown)
})

const setMetricFilter = (metric: Exclude<MetricFilter, null>) => {
  activeMetric.value = activeMetric.value === metric ? null : metric

  if (
    !activeMetric.value ||
    activeMetric.value === 'total' ||
    activeMetric.value === 'visible' ||
    activeMetric.value === 'thirdparty'
  ) {
    selectedStatuses.value = []
    selectedPriorities.value = []
    return
  }

  if (activeMetric.value === 'high') {
    selectedStatuses.value = []
    selectedPriorities.value = ['high']
    return
  }

  selectedPriorities.value = []
  selectedStatuses.value = [activeMetric.value]
}

// Called at setup (not onMounted) so the first render is already filtered.
// The view remounts on every return from a board, so this also resets to Active then.
setMetricFilter('active')

const clearFilters = () => {
  query.value = ''
  selectedStatuses.value = []
  selectedPriorities.value = []
  activeMetric.value = null
}

const clearMetricFilter = () => {
  activeMetric.value = null
}

const projectCards = () => [...document.querySelectorAll<HTMLElement>('.project-list .project-card')]

const toggleProjectFromKeyboard = (event: KeyboardEvent, project: ProjectRecord) => {
  const activatesCard = event.key === 'Enter' || event.key === ' '
  const card = event.currentTarget
  if (!activatesCard || event.target !== card || !(card instanceof HTMLElement)) return
  event.preventDefault()
  toggleProject(project)
  void nextTick(() => card.focus({ preventScroll: true }))
}

const handleDashboardKeydown = (event: KeyboardEvent) => {
  if (newProjectOpen.value) return
  if (!uiDemoPanelOpen.value && !directoryPendingRemoval.value) moveFocusWithArrow(event, projectCards(), 'grid')
  if (event.key !== 'Escape') return
  if (directoryPendingRemoval.value) {
    directoryPendingRemoval.value = null
    event.preventDefault()
    return
  }
  if (uiDemoPanelOpen.value) {
    uiDemoPanelOpen.value = false
    event.preventDefault()
    return
  }
  if (expandedProjectPath.value) {
    expandedProjectPath.value = null
    event.preventDefault()
  }
}

const pickOnboardingPath = async () => {
  const selected = await store.pickDirectory()
  if (selected) onboardingPath.value = selected
}

const startFirstScan = async () => {
  if (!onboardingPath.value) return
  const ok = await store.scan(onboardingPath.value, { requireProjects: true })
  if (ok) onboardingSkipped.value = true
}

const removePendingDirectory = async () => {
  const directory = directoryPendingRemoval.value
  directoryPendingRemoval.value = null
  if (directory) await store.removeScanDirectory(directory)
}

const addAndScan = async (directory: string) => {
  await store.addScanDirectory(directory)
  await store.scan()
}

const addScanDirectory = async () => {
  const selected = await store.pickDirectory()
  if (selected) await addAndScan(selected)
}

// Web build only: the server's macOS folder chooser can open behind the
// browser, so a typed absolute path works too.
const isWebBuild = import.meta.env.MODE === 'web'
const typedScanDirectory = ref('')
const typedScanDirectoryIsAbsolute = computed(() => typedScanDirectory.value.trim().startsWith('/'))

const addTypedScanDirectory = async () => {
  if (!typedScanDirectoryIsAbsolute.value) return
  const directory = typedScanDirectory.value.trim()
  typedScanDirectory.value = ''
  await addAndScan(directory)
}

const rescan = () => {
  void store.scan()
}

const updateNotes = (project: ProjectRecord, event: Event) => {
  const notes = (event.target as HTMLTextAreaElement).value
  void store.setNotes(project.path, notes)
}

const openBoard = (project: ProjectRecord) => {
  void router.push(`/board/${encodeURIComponent(project.path)}`)
}

interface CardMetricsState {
  requestId: number
  loading: boolean
  metrics?: ProjectMetrics
  error?: string
  fetchedAt?: Date
}

// Only one card expands at a time, so one slot holds its metrics. Each load
// replaces the slot, so stale numbers never show as current, and a reply from
// an older request (collapse + re-expand, or another card) is dropped.
const cardMetricsState = ref<CardMetricsState | null>(null)
let latestCardMetricsRequest = 0

const loadCardMetrics = async (projectPath: string) => {
  latestCardMetricsRequest += 1
  const requestId = latestCardMetricsRequest
  cardMetricsState.value = { requestId, loading: true }
  const isLatestRequest = () => cardMetricsState.value?.requestId === requestId
  try {
    const [metrics] = await projectTrackerApi.getMetrics([projectPath])
    if (!isLatestRequest()) return
    const missingMessage = metrics ? undefined : 'No metrics returned for this project'
    cardMetricsState.value = { requestId, loading: false, metrics, error: missingMessage, fetchedAt: new Date() }
  } catch (error) {
    if (!isLatestRequest()) return
    const errorMessage = error instanceof Error ? error.message : String(error)
    cardMetricsState.value = { requestId, loading: false, error: errorMessage }
  }
}

const toggleProject = (project: ProjectRecord) => {
  const isExpanding = expandedProjectPath.value !== project.path
  expandedProjectPath.value = isExpanding ? project.path : null
  activeTabs.value[project.path] ??= 'details'
  if (isExpanding) void loadCardMetrics(project.path)
}

const selectTab = (project: ProjectRecord, tab: ProjectTab) => {
  activeTabs.value[project.path] = tab
  if (tab === 'readme') void store.loadReadme(project.path)
}

const formatDate = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

const renderInlineMarkdown = (value: string) =>
  escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>')

const renderMarkdown = (markdown: string | null) => {
  if (!markdown) return ''
  const lines = markdown.split(/\r?\n/)
  const html: string[] = []
  let inCode = false
  let listOpen = false

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inCode) {
        html.push('</code></pre>')
      } else {
        if (listOpen) {
          html.push('</ul>')
          listOpen = false
        }
        html.push('<pre><code>')
      }
      inCode = !inCode
      continue
    }

    if (inCode) {
      html.push(`${escapeHtml(line)}\n`)
      continue
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) {
      if (listOpen) {
        html.push('</ul>')
        listOpen = false
      }
      html.push(`<h${heading[1].length}>${renderInlineMarkdown(heading[2])}</h${heading[1].length}>`)
      continue
    }

    const listItem = /^[-*]\s+(.*)$/.exec(line)
    if (listItem) {
      if (!listOpen) {
        html.push('<ul>')
        listOpen = true
      }
      html.push(`<li>${renderInlineMarkdown(listItem[1])}</li>`)
      continue
    }

    if (line.trim() === '') {
      if (listOpen) {
        html.push('</ul>')
        listOpen = false
      }
      continue
    }

    if (listOpen) {
      html.push('</ul>')
      listOpen = false
    }
    html.push(`<p>${renderInlineMarkdown(line)}</p>`)
  }

  if (listOpen) html.push('</ul>')
  if (inCode) html.push('</code></pre>')
  return DOMPurify.sanitize(html.join(''))
}
</script>

<template>
  <header class="titlebar">
    <span class="titlebar-title">Project Tracker</span>
    <div class="titlebar-actions">
      <OfflineBadge />
      <MetricsPanel :project-paths="metricsProjectPaths" scope="dashboard" />
      <Teleport :to="TITLEBAR_OVERFLOW_MENU" :disabled="!titlebarActionsCollapsed" defer>
        <OpenInPicker />
        <ThemePicker />
        <button
          class="secondary"
          :disabled="Boolean(newProjectBlockedReason)"
          :title="newProjectBlockedReason ?? 'Create a folder + git repo in a scan directory'"
          @click="newProjectOpen = true"
        >
          + New project
        </button>
        <button class="secondary" :disabled="store.scanning" @click="addScanDirectory">Add</button>
        <button class="secondary" @click="showDirs = !showDirs">Dirs</button>
      </Teleport>
      <span v-if="store.scanning" class="scan-progress" :title="store.scanProgress?.currentPath">
        <span>{{ scanProgressLabel }}</span>
        <span v-if="store.scanProgress" class="scan-progress-path">{{ store.scanProgress.currentPath }}</span>
      </span>
      <button v-if="store.scanning" class="secondary" @click="store.cancelScan()">Cancel</button>
      <button
        :disabled="store.scanning || store.state.scanDirectories.length === 0"
        title="A '.git' must be present in order for the project to appear."
        @click="rescan"
      >
        {{ store.scanning ? 'Scanning...' : 'Scan' }}
      </button>
      <button class="secondary" title="Settings" @click="uiDemoPanelOpen = !uiDemoPanelOpen">⚙ Settings</button>
      <TitlebarOverflow v-model:collapsed="titlebarActionsCollapsed" />
    </div>
  </header>

  <UiSettingsPanel v-if="uiDemoPanelOpen" />

  <main class="app-shell">
    <section v-if="showDirs" class="scan-paths">
      <h2>Scan directories</h2>
      <div v-if="store.state.scanDirectories.length" class="path-list">
        <span v-for="directory in store.state.scanDirectories" :key="directory" class="path-row">
          <button
            type="button"
            class="path-remove"
            :title="`Remove ${directory}`"
            :aria-label="`Remove ${directory}`"
            @click="directoryPendingRemoval = directory"
          >
            ×
          </button>
          <code>{{ directory }}</code>
        </span>
      </div>
      <p v-else>No scan directories selected.</p>
      <form v-if="isWebBuild" class="path-add" @submit.prevent="addTypedScanDirectory">
        <input v-model="typedScanDirectory" placeholder="/Users/you/Code" aria-label="Absolute folder path" />
        <button type="submit" class="secondary" :disabled="store.scanning || !typedScanDirectoryIsAbsolute">Add path</button>
      </form>
    </section>

    <MessageBanners />

    <NewProjectModal v-if="newProjectOpen" @close="newProjectOpen = false" />

    <section class="metrics">
      <button class="metric" :class="{ selected: activeMetric === 'total' }" @click="setMetricFilter('total')">
        <span>Total</span>
        <strong>{{ counts.total }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'visible' }" @click="setMetricFilter('visible')">
        <span>Visible</span>
        <strong>{{ counts.visible }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'active' }" @click="setMetricFilter('active')">
        <span>Active</span>
        <strong>{{ counts.active }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'ongoing' }" @click="setMetricFilter('ongoing')">
        <span>Ongoing</span>
        <strong>{{ counts.ongoing }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'completed' }" @click="setMetricFilter('completed')">
        <span>Completed</span>
        <strong>{{ counts.completed }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'high' }" @click="setMetricFilter('high')">
        <span>High Priority</span>
        <strong>{{ counts.high }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'thirdparty' }" @click="setMetricFilter('thirdparty')">
        <span>Third Party</span>
        <strong>{{ counts.thirdParty }}</strong>
      </button>
      <button class="metric" :class="{ selected: activeMetric === 'hidden' }" @click="setMetricFilter('hidden')">
        <span>Hidden</span>
        <strong>{{ counts.hidden }}</strong>
      </button>
    </section>

    <ProjectToolbar
      v-model:query="query"
      v-model:selected-statuses="selectedStatuses"
      v-model:selected-priorities="selectedPriorities"
      v-model:sort-field="sortField"
      v-model:sort-direction="sortDirection"
      :status-options="statusOptions"
      :priority-options="priorityOptions"
      :has-active-filters="hasActiveFilters"
      :is-sort-field-active="isSortFieldActive"
      :is-sort-direction-active="isSortDirectionActive"
      @clear-filters="clearFilters"
      @filter-changed="clearMetricFilter"
    />

    <section class="project-list" aria-label="Project list">
      <article
        v-for="project in displayProjects"
        :key="project.path"
        class="project-card"
        :class="{ expanded: expandedProjectPath === project.path }"
        tabindex="0"
        :aria-expanded="expandedProjectPath === project.path"
        @click="toggleProject(project)"
        @keydown="toggleProjectFromKeyboard($event, project)"
      >
        <div class="project-heading">
          <div>
            <h2>{{ getProjectDisplayName(project) }}</h2>
            <code>{{ project.path }}</code>
          </div>
          <div class="project-heading-actions">
            <button class="icon-button" title="Open ticket board" @click.stop="openBoard(project)">▤</button>
            <button
              class="icon-button"
              :title="`Open in ${openInStore.selectedTarget.label}`"
              @click.stop="store.openIn(project.path, openInStore.selectedId)"
            >
              ⌁
            </button>
          </div>
        </div>

        <div class="project-meta">
          <span>{{ project.source }}</span>
          <span>{{ project.status }}</span>
          <span>{{ project.priority }} priority</span>
          <span v-if="project.packageManager">{{ project.packageManager }}</span>
          <span v-if="project.hasGit">git</span>
          <span v-if="project.hasPackageJson">package.json</span>
          <span v-if="project.hasReadme">readme</span>
        </div>

        <div class="project-github" @click.stop>
          <a
            v-if="project.githubUrl"
            class="github-link"
            :href="project.githubUrl"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
          <span v-else class="github-none">No GitHub repo</span>
          <button
            v-if="project.githubUrl"
            class="secondary github-refresh"
            :disabled="store.githubLoading[project.path]"
            @click="store.fetchGithub(project.path)"
          >
            {{ store.githubLoading[project.path] ? 'Updating...' : 'Refresh GitHub' }}
          </button>
          <template v-if="project.github">
            <span class="github-stat" title="Default branch">⎇ {{ project.github.defaultBranch }}</span>
            <a
              class="github-stat github-stat-link"
              :href="`${project.githubUrl}/pulls`"
              target="_blank"
              rel="noreferrer"
              title="View open pull requests"
            >
              {{ project.github.openIssues }} open
            </a>
            <span class="github-stat" title="Stars">★ {{ project.github.stars }}</span>
            <span class="github-stat" title="Forks">⑂ {{ project.github.forks }}</span>
            <span v-if="project.github.pushedAt" class="github-stat" title="Last push">
              pushed {{ formatDate(project.github.pushedAt) }}
            </span>
          </template>
        </div>

        <template v-if="expandedProjectPath === project.path">
          <div class="tabs" @click.stop>
            <button
              class="tab-button"
              :class="{ selected: (activeTabs[project.path] ?? 'details') === 'details' }"
              @click="selectTab(project, 'details')"
            >
              Details
            </button>
            <button
              class="tab-button"
              :class="{ selected: activeTabs[project.path] === 'readme' }"
              @click="selectTab(project, 'readme')"
            >
              README
            </button>
            <button
              class="tab-button"
              :class="{ selected: activeTabs[project.path] === 'metrics' }"
              @click="selectTab(project, 'metrics')"
            >
              Metrics
            </button>
          </div>

          <div v-if="activeTabs[project.path] === 'metrics'" class="tab-panel card-metrics" @click.stop>
            <p v-if="cardMetricsState?.loading" class="field-hint">Loading metrics…</p>
            <p v-else-if="cardMetricsState?.error" class="metrics-error">{{ cardMetricsState.error }}</p>
            <CardMetrics
              v-else-if="cardMetricsState?.metrics"
              :metrics="cardMetricsState.metrics"
              :fetched-at="cardMetricsState.fetchedAt"
            />
          </div>

          <div v-else-if="activeTabs[project.path] !== 'readme'" class="tab-panel" @click.stop>
            <div class="project-controls">
              <label>
                Status
                <select :value="project.status" @change="store.setStatus(project.path, ($event.target as HTMLSelectElement).value as ProjectStatus)">
                  <option v-for="option in statusOptions" :key="option.value" :value="option.value">
                    {{ option.label }}
                  </option>
                </select>
              </label>

              <label>
                Priority
                <select :value="project.priority" @change="store.setPriority(project.path, ($event.target as HTMLSelectElement).value as ProjectPriority)">
                  <option v-for="option in priorityOptions" :key="option.value" :value="option.value">
                    {{ option.label }}
                  </option>
                </select>
              </label>
            </div>

            <textarea :value="project.notes" placeholder="Notes" @change="updateNotes(project, $event)" />

            <div class="project-actions">
              <label>
                <input
                  type="checkbox"
                  :checked="store.state.thirdPartyPaths.includes(project.path)"
                  @change="store.toggleThirdParty(project.path)"
                />
                Third-party
              </label>
              <label>
                <input
                  type="checkbox"
                  :checked="isProjectHidden(project)"
                  @change="store.toggleHidden(project.path)"
                />
                Hidden
              </label>
            </div>
          </div>

          <div v-else class="tab-panel readme-panel" @click.stop>
            <p v-if="store.readmes[project.path]?.loading">Loading README...</p>
            <p v-else-if="store.readmes[project.path]?.error" class="readme-error">
              {{ store.readmes[project.path].error }}
            </p>
            <p v-else-if="!store.readmes[project.path]?.content">No README found.</p>
            <div v-else>
              <p class="readme-file">{{ store.readmes[project.path].fileName }}</p>
              <div class="markdown-body" v-html="renderMarkdown(store.readmes[project.path].content)" />
            </div>
          </div>
        </template>
      </article>

      <div v-if="!filteredProjects.length" class="empty-state">
        <h2>No projects match the current view.</h2>
        <p>Adjust filters or add another scan directory.</p>
      </div>
    </section>

    <section v-if="store.state.snapshot.failures.length" class="failures">
      <h2>Scan issues</h2>
      <div v-for="failure in store.state.snapshot.failures" :key="`${failure.path}-${failure.message}`">
        <code>{{ failure.path }}</code>
        <span>{{ failure.message }}</span>
      </div>
    </section>

    <div v-if="onboardingOpen" class="modal-backdrop">
      <section class="modal">
        <p class="eyebrow">First launch</p>
        <h2>Choose your projects folder</h2>
        <p>Select the folder where your local projects live. You can skip this and use the seed snapshot until you scan.</p>
        <div class="path-picker">
          <input v-model="onboardingPath" placeholder="/Users/you/Code" />
          <button class="secondary" @click="pickOnboardingPath">Browse</button>
        </div>
        <div class="modal-actions">
          <span v-if="store.scanning" class="scan-progress" :title="store.scanProgress?.currentPath">
            <span>{{ scanProgressLabel }}</span>
            <span v-if="store.scanProgress" class="scan-progress-path">{{ store.scanProgress.currentPath }}</span>
          </span>
          <button v-if="store.scanning" class="secondary" @click="store.cancelScan()">Cancel</button>
          <button v-else class="secondary" @click="onboardingSkipped = true">Skip</button>
          <button :disabled="!onboardingPath || store.scanning" @click="startFirstScan">
            {{ store.scanning ? 'Scanning...' : 'Scan Folder' }}
          </button>
        </div>
      </section>
    </div>

    <div v-if="directoryPendingRemoval" class="modal-backdrop" @click.self="directoryPendingRemoval = null">
      <section class="modal">
        <p class="eyebrow">Remove scan directory</p>
        <h2>Would you like to delete this item?</h2>
        <code>{{ directoryPendingRemoval }}</code>
        <div class="modal-actions">
          <button class="secondary" @click="directoryPendingRemoval = null">Cancel</button>
          <button class="secondary danger" @click="removePendingDirectory">Delete</button>
        </div>
      </section>
    </div>
  </main>
</template>
