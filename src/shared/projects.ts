import type { ProjectBoard } from './board.js'
import type { Agent } from './agents.js'
import type { BoardPreferences } from './preferences.js'

export type ProjectStatus = 'active' | 'ongoing' | 'paused' | 'completed' | 'archived' | 'hidden' | 'unknown'

export type ProjectPriority = 'high' | 'medium' | 'low' | 'none'

export type ProjectSource = 'first-party' | 'third-party'

export interface ProjectGithubData {
  defaultBranch: string
  openIssues: number
  stars: number
  forks: number
  description?: string
  pushedAt?: string
  fetchedAt: string
}

export interface ProjectRecord {
  path: string
  name: string
  status: ProjectStatus
  priority: ProjectPriority
  notes: string
  source: ProjectSource
  packageManager?: string
  githubUrl?: string
  github?: ProjectGithubData
  hasGit: boolean
  hasPackageJson: boolean
  hasReadme: boolean
  lastModifiedAt?: string
  lastScannedAt: string
  // Set when the user deletes the scan directory holding this project. The row
  // and everything hanging off it (notes, board) are kept but never shown;
  // adding the directory back clears the flag.
  archived?: boolean
}

export interface ProjectSnapshot {
  projects: ProjectRecord[]
  scannedAt?: string
  failures: ScanFailure[]
}

// One local user today. Every persisted row carries a user id so multi-user is a
// matter of adding rows, not reshaping tables.
export const DEFAULT_USER_ID = 'local'

export const DEFAULT_USER_NAME = 'Local'

export interface User {
  id: string
  name: string
}

export interface ProjectTrackerState {
  // Who this app instance is acting as. Projects and tickets are shared, so this
  // identifies the assignee, not an owner of the data.
  userId: string
  users: User[]
  version: number
  updatedAt: string
  scanDirectories: string[]
  hiddenPaths: string[]
  thirdPartyPaths: string[]
  snapshot: ProjectSnapshot
  // Keyed by project path. Optional so state saved before boards existed still loads.
  boards?: Record<string, ProjectBoard>
  // Also keyed by project path, but per-user rather than shared — see BoardPreferences.
  boardPreferences?: Record<string, BoardPreferences>
  // Per-user confirmed theme. Undefined until the user picks one.
  themeId?: string
  defaultAgentOrchestratorPrompt?: string
  // Extra agents offered on every board beside DEFAULT_AGENT. Optional and empty
  // by default — see availableAgents.
  agents?: Agent[]
}

export interface ScanFailure {
  path: string
  message: string
}

export interface ScanProgress {
  directoriesSeen: number
  currentPath: string
}

export interface ScanResult {
  snapshot: ProjectSnapshot
  failures: ScanFailure[]
}

export const createSeedState = (): ProjectTrackerState => ({
  userId: DEFAULT_USER_ID,
  users: [{ id: DEFAULT_USER_ID, name: DEFAULT_USER_NAME }],
  version: 1,
  updatedAt: new Date().toISOString(),
  scanDirectories: [],
  hiddenPaths: [],
  thirdPartyPaths: [],
  snapshot: {
    scannedAt: undefined,
    failures: [],
    projects: [
      {
        path: '/Users/example/Projects/sample-app',
        name: 'sample-app',
        status: 'unknown',
        priority: 'none',
        notes: 'Seed project shown until your first scan succeeds.',
        source: 'first-party',
        packageManager: 'npm',
        githubUrl: 'https://github.com/example/sample-app',
        hasGit: true,
        hasPackageJson: true,
        hasReadme: true,
        lastModifiedAt: undefined,
        lastScannedAt: new Date().toISOString()
      }
    ]
  }
})

export const mergeScannedProjects = (
  previous: ProjectTrackerState,
  scannedProjects: ProjectRecord[],
  failures: ScanFailure[]
): ProjectTrackerState => {
  const existingByPath = new Map(previous.snapshot.projects.map((project) => [project.path, project]))
  // Only the very first scan qualifies. A known path means an older state that
  // lost its scannedAt, not a new user.
  const isFirstEverScan =
    !previous.snapshot.scannedAt && scannedProjects.every((project) => !existingByPath.has(project.path))
  const firstFirstPartyProject = scannedProjects.find((project) => project.source === 'first-party')
  const firstAddedPath = isFirstEverScan ? firstFirstPartyProject?.path : undefined
  const projects = scannedProjects.map((project) => {
    const existing = existingByPath.get(project.path)
    const scannedStatus: ProjectStatus = project.path === firstAddedPath ? 'active' : project.status
    return {
      ...project,
      status: existing?.status ?? scannedStatus,
      priority: existing?.priority ?? project.priority,
      notes: existing?.notes ?? project.notes,
      githubUrl: project.githubUrl ?? existing?.githubUrl,
      github: existing?.github ?? project.github
    }
  })
  // A scan never finds archived projects (they sit outside every scan
  // directory) or hidden ones (the scanner skips hidden paths). Dropping what
  // the scan missed would delete them and their boards — carry them over.
  const scannedPaths = new Set(scannedProjects.map((project) => project.path))
  const isSkippedByScan = (project: ProjectRecord) =>
    project.archived || isInsideAny(project.path, previous.hiddenPaths)
  const unscannedProjects = previous.snapshot.projects.filter(
    (project) => isSkippedByScan(project) && !scannedPaths.has(project.path)
  )

  return {
    ...previous,
    updatedAt: new Date().toISOString(),
    snapshot: {
      scannedAt: new Date().toISOString(),
      projects: [...projects, ...unscannedProjects],
      failures
    }
  }
}

const isInsideAny = (target: string, parents: string[]) =>
  parents.some((parent) => target === parent || target.startsWith(`${parent}/`))

// What the user sees as deleting a scan directory archives its projects
// instead: nothing is ever destroyed, so re-adding the folder brings it all
// back. Projects still covered by a remaining (nested) scan directory stay put.
export const removeScanDirectory = (state: ProjectTrackerState, directory: string): ProjectTrackerState => {
  const remainingDirectories = state.scanDirectories.filter((entry) => entry !== directory)
  const isOrphaned = (target: string) =>
    isInsideAny(target, [directory]) && !isInsideAny(target, remainingDirectories)
  const projects = state.snapshot.projects.map((project) =>
    isOrphaned(project.path) ? { ...project, archived: true } : project
  )
  return { ...state, scanDirectories: remainingDirectories, snapshot: { ...state.snapshot, projects } }
}

// Re-adding a directory brings back whatever was archived under it, with its
// notes, status, priority and board exactly as they were left.
export const addScanDirectory = (state: ProjectTrackerState, directory: string): ProjectTrackerState => {
  const scanDirectories = [...new Set([...state.scanDirectories, directory])]
  const projects = state.snapshot.projects.map((project) =>
    project.archived && isInsideAny(project.path, [directory]) ? { ...project, archived: false } : project
  )
  return { ...state, scanDirectories, snapshot: { ...state.snapshot, projects } }
}

// Metrics panel (#27). Window starts are ISO timestamps, computed in the main
// process from local time.
export interface MetricWindows {
  today: string
  week: string
  month: string
  year: string
}

export type MetricWindowCounts = Record<keyof MetricWindows, number>

export interface ProjectPrMetrics {
  open: number
  merged: MetricWindowCounts
}

export interface ProjectMetrics {
  projectPath: string
  name: string
  closed: MetricWindowCounts
  hasClosingLanes: boolean
  // undefined: the project has no GitHub repo, so there is nothing to count.
  prs?: ProjectPrMetrics | { error: string }
  // null when the process listing failed.
  agentsRunning: number | null
}
