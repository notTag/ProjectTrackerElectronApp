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

export interface SwimLane {
  id: string
  name: string
  agentPrompt: string
  // Path to a markdown file whose contents supplement agentPrompt. Both are
  // used together when the lane's agent runs; either may be empty.
  agentFilePath: string
  // Free text naming where the agent's work goes: a file, a directory, or a
  // sentence like "a new PRD folder in the project". Optional so lanes saved
  // before it existed still load.
  outputTarget?: string
  orchestratorPrompt?: string
  orchestratorFilePath?: string
  currentAgentOrchestratorPrompt?: string
  defaultAgentOrchestratorPrompt?: string
  // What the lane's Auto Run button launches: which agent works each ticket and
  // which terminal hosts the tabs. Absent means the defaults.
  autoRunAgentId?: string
  autoRunTerminalId?: string
  // Model handed to the Auto Run agent's CLI. Absent means the CLI's own default.
  autoRunModel?: string
  // Agent and model for the orchestrator tab. Absent agent means the run's
  // ticket agent; absent model means the run's ticket model when the agent is too.
  orchestratorAgentId?: string
  orchestratorModel?: string
  // Each Auto Run ticket gets its own git worktree and branch off freshly
  // fetched main. Absent (lanes saved before it existed) means on.
  autoRunWorktrees?: boolean
  // When this lane's agent moves a ticket on, the destination lane's agent
  // starts on it with no click. Absent means off.
  fullAuto?: boolean
  // A ticket entering this lane counts as closed in the metrics panel. Absent means no.
  closesTicket?: boolean
  // This lane's agent is told it may set the ticket's semantic version, and how.
  // When to set it is the agent's call, not a rule here. Absent means off.
  agentSetsVersion?: boolean
  // How often this lane's Auto Run orchestrator polls, in whole minutes. Absent means 2.
  orchestratorPollMinutes?: number
  // Off means this lane's Auto Run opens no orchestrator tab. Absent means on.
  orchestratorPollActive?: boolean
  // Where this lane's tickets go on completion when they set no Next Lane of
  // their own. Absent means None.
  nextLaneId?: string
  // Where the lane's node sits in the graph view. Absent means its default row slot.
  graphPosition?: { x: number; y: number }
  stacksBelowPrevious?: boolean
}

export interface ChecklistItem {
  text: string
  done: boolean
}

export type AgentRunStatus = 'running' | 'succeeded' | 'failed' | 'blocked' | 'interrupted'

// Captures what a swim lane's agent produced for a ticket. Only the most recent
// run is kept: the board is a working surface, not an audit log.
// Written once BEFORE the agent starts (status 'running') so a run that dies
// mid-way still leaves its session id behind to resume from.
export interface TicketAgentRun {
  at: string
  laneId: string
  output: string
  // Absent on runs saved before it existed; those show no completed badge
  // rather than claiming a success nobody recorded.
  succeeded?: boolean
  // When someone opened the ticket after this run finished. Absent = unseen, so
  // runs saved before it existed still surface their result once.
  seenAt?: string
  // Authoritative when present; runs saved before it existed fall back to `succeeded`.
  status?: AgentRunStatus
  startedAt?: string
  mode?: 'headless' | 'terminal'
  // The agent CLI's own session id, picked by the app so Resume works even when
  // the run died before printing anything.
  sessionId?: string
  // Claude looks sessions up per working directory, so Resume runs from here.
  cwd?: string
  attempts?: number
  agentId?: string
  // The terminal a tab run opened in, so its tab can be looked for later.
  terminalId?: string
  // The title that tab opened with, looked for as-is even if the ticket is renamed.
  tabTitle?: string
}

export const finishedRunStatus = ({ succeeded, blocked }: { succeeded: boolean; blocked?: boolean }): AgentRunStatus => {
  if (blocked) return 'blocked'
  return succeeded ? 'succeeded' : 'failed'
}

export type AgentRunBadge = 'running' | 'succeeded' | 'failed' | 'blocked' | 'interrupted'

// Lane-scoped: each lane has its own prompt, so a run finished in an earlier
// lane says nothing about the work in this one. A running record shows even
// once seen: opening the ticket mid-run doesn't make the run any less live.
export const agentRunBadge = (ticket: Ticket, running: boolean): AgentRunBadge | null => {
  if (running) return 'running'
  const lastRun = ticket.agentRun
  if (!lastRun || lastRun.laneId !== ticket.laneId) return null
  if (lastRun.status === 'running') return 'running'
  if (lastRun.seenAt !== undefined) return null
  if (lastRun.status === 'interrupted') return 'interrupted'
  if (lastRun.status === 'blocked') return 'blocked'
  if (lastRun.succeeded === undefined) return null
  return lastRun.succeeded ? 'succeeded' : 'failed'
}

export const hasUnseenAgentResult = (ticket: Ticket): boolean => {
  const badge = agentRunBadge(ticket, false)
  return badge !== null && badge !== 'running'
}

export interface Ticket {
  id: string
  // Human-facing ticket number, unique within its board and stable once assigned.
  number: number
  laneId: string
  title: string
  description: string
  createdAt: string
  // Every field below is optional so boards saved before it existed still load
  // unchanged — there is no migration step, only absent values.
  updatedAt?: string
  labels?: string[]
  branchName?: string
  worktreePath?: string
  pullRequestUrl?: string
  // Last state GitHub reported for that PR, cached so the board renders
  // without the network. Refreshed by the store, never typed in by hand.
  pullRequestState?: PullRequestState
  pullRequestMergedAt?: string
  // Who picked this ticket up. Absent means nobody has.
  assigneeId?: string
  checklist?: ChecklistItem[]
  // Which configured agent this ticket is earmarked for. Absent means none has
  // been chosen, which is every ticket until agents exist in state.
  agentId?: string
  // Model for this ticket's own Run / Open In. Absent means the CLI's default.
  model?: string
  agentRun?: TicketAgentRun
  // Set only on tickets imported from GitHub. Doubles as the dedupe key so
  // re-pulling issues updates nothing and duplicates nothing.
  externalId?: string
  externalUrl?: string
  // Full auto for this ticket in every lane, whatever the lane's own toggle says.
  fullAuto?: boolean
  // Any further http(s) links: design docs, threads, related issues. Absent means none.
  externalLinks?: string[]
  // Absolute paths of image copies under <userData>/attachments/<ticketId>/. Absent means none.
  images?: string[]
  // The ticket's own Next Lane, overriding its lane's. Cleared once a completion
  // move lands, so the ticket then inherits; moveOnComplete is what arms it.
  moveToLaneId?: string
  moveOnComplete?: boolean
  // Free text, one rule per line or bullet, confirmed by a person or an agent.
  // With rules, the ticket completes only once they pass AND the checklist does.
  moveRules?: string
  // The lane the rules were confirmed in. They pass only while the ticket still
  // sits there, so any move resets them without clearing code (like agentRunBadge).
  moveRulesPassedLaneId?: string
  // The lane where the ticket completed but nothing moved it (it was unarmed).
  readyLaneId?: string
  // The release this ticket ships in, MAJOR.MINOR.PATCH. Absent means unset.
  version?: string
  // Slot set by a drag, 1-based. It counts only while lanePositionLaneId is the
  // ticket's laneId; anywhere else the ticket is unplaced and sorts by number.
  lanePosition?: number
  lanePositionLaneId?: string
}

export type TicketPatch = Partial<Omit<Ticket, 'id' | 'createdAt' | 'updatedAt'>>

// Prefilled into a new ticket so descriptions arrive in the shape a lane's agent
// can act on. Discarded on save when left untouched, so an unused template never
// persists as noise.
export const TICKET_DESCRIPTION_TEMPLATE = `## Context

## Acceptance criteria
-

## Out of scope
`

// Labels are typed into a single comma-separated input, so parsing has to
// survive stray whitespace, empty segments, and repeats.
export const parseLabels = (value: string): string[] => {
  const segments = value.split(',')
  const trimmedSegments = segments.map((segment) => segment.trim())
  const nonEmptySegments = trimmedSegments.filter(Boolean)
  return [...new Set(nonEmptySegments)]
}

export const formatLabels = (labels: string[] = []) => labels.join(', ')

export const addChecklistItem = (checklist: ChecklistItem[] = [], text: string): ChecklistItem[] => [
  ...checklist,
  { text, done: false }
]

export const setChecklistItemDone = (
  checklist: ChecklistItem[] = [],
  index: number,
  done: boolean
): ChecklistItem[] => checklist.map((item, itemIndex) => (itemIndex === index ? { ...item, done } : item))

export const removeChecklistItem = (checklist: ChecklistItem[] = [], index: number): ChecklistItem[] =>
  checklist.filter((_, itemIndex) => itemIndex !== index)

// Returns the same array for a non-web or duplicate URL.
export const addExternalLink = (links: string[] = [], url: string): string[] => {
  const trimmedUrl = url.trim()
  const isNewWebUrl = isWebUrl(trimmedUrl) && !links.includes(trimmedUrl)
  return isNewWebUrl ? [...links, trimmedUrl] : links
}

export const removeExternalLink = (links: string[] = [], index: number): string[] =>
  links.filter((_, linkIndex) => linkIndex !== index)

export const checklistProgress = (checklist: ChecklistItem[] = []) => {
  const doneItems = checklist.filter((item) => item.done)
  return { done: doneItems.length, total: checklist.length }
}

// Searched as one string so a query matches a ticket by number, prose, label, or
// branch without the caller knowing which field it hit.
export const ticketSearchText = (ticket: Ticket) => {
  const labels = formatLabels(ticket.labels)
  const branchName = ticket.branchName ?? ''
  return `#${ticket.number} ${ticket.title} ${ticket.description} ${labels} ${branchName}`.toLowerCase()
}

const placedPosition = (ticket: Ticket): number | undefined => {
  const placedInItsLane = ticket.lanePositionLaneId === ticket.laneId
  return placedInItsLane ? ticket.lanePosition : undefined
}

export const compareLaneOrder = (left: Ticket, right: Ticket) => {
  const leftPosition = placedPosition(left)
  const rightPosition = placedPosition(right)
  const byNumber = left.number - right.number
  if (leftPosition === undefined && rightPosition === undefined) return byNumber
  if (leftPosition === undefined) return 1
  if (rightPosition === undefined) return -1
  return leftPosition - rightPosition || byNumber
}

export const groupTicketsByLane = (tickets: Ticket[], keepTicket: (ticket: Ticket) => boolean) => {
  const ticketsByLane = new Map<string, Ticket[]>()
  for (const ticket of tickets) {
    if (!keepTicket(ticket)) continue
    const laneTickets = ticketsByLane.get(ticket.laneId)
    if (laneTickets) laneTickets.push(ticket)
    else ticketsByLane.set(ticket.laneId, [ticket])
  }
  for (const laneTickets of ticketsByLane.values()) laneTickets.sort(compareLaneOrder)
  return ticketsByLane
}

export interface LaneDropAnchor {
  beforeTicketId: string | null
  afterTicketId: string | null
}

const insertIndexFor = (laneOrder: Ticket[], anchor: LaneDropAnchor) => {
  const beforeIndex = laneOrder.findIndex((ticket) => ticket.id === anchor.beforeTicketId)
  if (beforeIndex >= 0) return beforeIndex
  const afterIndex = laneOrder.findIndex((ticket) => ticket.id === anchor.afterTicketId)
  if (afterIndex >= 0) return afterIndex + 1
  return laneOrder.length
}

export const placeTicketsInLane = (
  tickets: Ticket[],
  carriedIds: string[],
  targetLaneId: string,
  anchor: LaneDropAnchor
): Ticket[] => {
  const carriedIdSet = new Set(carriedIds)
  const ticketById = new Map(tickets.map((ticket) => [ticket.id, ticket]))
  const carriedBlock = carriedIds.flatMap((ticketId) => ticketById.get(ticketId) ?? [])
  const stayingInLane = tickets.filter((ticket) => ticket.laneId === targetLaneId && !carriedIdSet.has(ticket.id))
  const laneOrder = stayingInLane.sort(compareLaneOrder)
  const insertIndex = insertIndexFor(laneOrder, anchor)
  const nextLaneOrder = [...laneOrder.slice(0, insertIndex), ...carriedBlock, ...laneOrder.slice(insertIndex)]
  const positionById = new Map(nextLaneOrder.map((ticket, index) => [ticket.id, index + 1]))
  return tickets.map((ticket) => {
    const lanePosition = positionById.get(ticket.id)
    if (lanePosition === undefined) return ticket
    const alreadyThere =
      ticket.laneId === targetLaneId && ticket.lanePosition === lanePosition && ticket.lanePositionLaneId === targetLaneId
    if (alreadyThere) return ticket
    return { ...ticket, laneId: targetLaneId, lanePosition, lanePositionLaneId: targetLaneId }
  })
}

export const clearStaleLanePositions = (board: ProjectBoard): ProjectBoard => {
  const isStale = (ticket: Ticket) => ticket.lanePositionLaneId != null && ticket.lanePositionLaneId !== ticket.laneId
  if (!board.tickets.some(isStale)) return board
  const withoutStale = (ticket: Ticket): Ticket => {
    if (!isStale(ticket)) return ticket
    const { lanePosition: _lanePosition, lanePositionLaneId: _lanePositionLaneId, ...unplaced } = ticket
    return unplaced
  }
  return { ...board, tickets: board.tickets.map(withoutStale) }
}

// A coding agent a ticket can be handed to. `command` is the CLI that takes the
// prompt as its last argument and runs in the project directory; `headlessArgs`
// go before the prompt when it runs in the background with nobody watching, and
// `promptArgs` go before it when it runs in a terminal someone is watching.
// `modelArgs` is the flag that takes a model name; absent means the CLI's model
// can't be picked here and the model field stays hidden. `models` are suggested
// ids for that field's dropdown — free text still works, so a model shipped
// after this list (or a custom agent's own ids) needs no code change.
// `sessionNameArgs` are the flag words before a terminal session's display name;
// an agent without them gets no name, since not every CLI can set one at launch.
export interface Agent {
  id: string
  name: string
  command: string
  headlessArgs: string[]
  promptArgs?: string[]
  modelArgs?: string[]
  models?: string[]
  // Model the Auto Run dialog starts on when the lane saved none; absent means
  // the dialog starts on "CLI default".
  defaultModel?: string
  sessionNameArgs?: string[]
  // `{sessionId}` is replaced with the run's session id. sessionArgs start a
  // session under that id, resumeArgs pick it back up. No resumeArgs means the
  // CLI can't resume: no session id is passed and Resume stays hidden.
  sessionArgs?: string[]
  resumeArgs?: string[]
}

const SESSION_ID_TOKEN = '{sessionId}'

// acceptEdits lets a background run write its output files without a human to
// approve them, while shell commands stay denied — the run can draft, not execute.
export const DEFAULT_AGENT: Agent = {
  id: 'claude-code',
  name: 'Claude Code',
  command: 'claude',
  headlessArgs: ['-p', '--permission-mode', 'acceptEdits'],
  modelArgs: ['--model'],
  models: [
    'fable',
    'opus',
    'sonnet',
    'haiku',
    'claude-fable-5-2',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-haiku-5-5'
  ],
  defaultModel: 'claude-opus-5-5',
  sessionNameArgs: ['--name'],
  sessionArgs: ['--session-id', SESSION_ID_TOKEN],
  resumeArgs: ['--resume', SESSION_ID_TOKEN]
}

// Codex's workspace-write sandbox is the closest match to acceptEdits: files in
// the project can change, nothing outside it can.
const CODEX_AGENT: Agent = {
  id: 'codex',
  name: 'Codex',
  command: 'codex',
  headlessArgs: ['exec', '--sandbox', 'workspace-write'],
  modelArgs: ['-m'],
  models: ['gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna']
}

// Hermes reads its first positional as a subcommand, so a bare prompt would be
// rejected as an unknown command — the prompt has to ride on a flag.
const HERMES_AGENT: Agent = {
  id: 'hermes',
  name: 'Hermes',
  command: 'hermes',
  headlessArgs: ['-z'],
  promptArgs: ['chat', '-q']
}

// `opencode run` is the non-interactive mode. The TUI reads its first positional
// as a project directory (the Hermes trap again), so the prompt rides on --prompt.
// No --dangerously-skip-permissions: opencode.json's `permission` config decides
// what a headless run may do. To opt in, save an `opencode` agent with the flag —
// and keep promptArgs ['--prompt'], since a saved agent replaces this one whole.
const OPENCODE_AGENT: Agent = {
  id: 'opencode',
  name: 'opencode',
  command: 'opencode',
  headlessArgs: ['run'],
  promptArgs: ['--prompt'],
  modelArgs: ['-m'],
  // ponytail: opencode's ids depend on which providers are configured
  // (`opencode models`), so this is a starting set, not the full list.
  models: [
    'anthropic/claude-opus-5-5',
    'anthropic/claude-sonnet-5-5',
    'anthropic/claude-haiku-5-5',
    'openai/gpt-6.1-sol',
    'openai/gpt-6.1-terra',
    'openai/gpt-5.6-sol',
    'opencode/big-pickle'
  ]
}

const OPTIONAL_BUILT_IN_AGENTS = [CODEX_AGENT, HERMES_AGENT, OPENCODE_AGENT]

// Agents saved in state are offered alongside the built-ins, so adding another
// CLI is one entry, not a code change. A saved agent with a built-in's id wins
// over it — someone who configured their own codex keeps their binary and args —
// except the default, which stays fixed as the fallback every ticket runs with.
export const availableAgents = (state: Pick<ProjectTrackerState, 'agents'>): Agent[] => {
  const savedAgents = (state.agents ?? []).filter((agent) => agent.id !== DEFAULT_AGENT.id)
  const savedAgentIds = new Set(savedAgents.map((agent) => agent.id))
  const unshadowedBuiltIns = OPTIONAL_BUILT_IN_AGENTS.filter((agent) => !savedAgentIds.has(agent.id))
  return [DEFAULT_AGENT, ...unshadowedBuiltIns, ...savedAgents]
}

export const findAgent = (agents: Agent[], agentId?: string): Agent =>
  agents.find((agent) => agent.id === agentId) ?? DEFAULT_AGENT

// A ticket that never picked an agent still runs — with the default — so the
// hand-off works before anyone touches the picker.
export const agentForTicket = (ticket: Ticket, agents: Agent[]): Agent => findAgent(agents, ticket.agentId)

export interface TicketPromptContext {
  assigneeName?: string
  // The board's project path, which the version instruction's SQL filters on.
  projectPath?: string
  // The DB the version instruction points at. Evals swap in a throwaway one.
  databasePath?: string
  // This launch's session and tab, so the agent can name itself to the orchestrator (#124).
  sessionId?: string
  tabTitle?: string
  lanes?: SwimLane[]
  agentFileContext?: LaneMarkdownContext
}

const sessionIdentityInstruction = (context: TicketPromptContext): string => {
  if (!context.sessionId || !context.tabTitle) return ''
  return `Your session id is ${context.sessionId}; your tab is "${context.tabTitle}". Include both in every message to the orchestrator.`
}

// Only fields that carry a value become lines, so a bare ticket stays a short
// prompt instead of a column of "none"s.
const ticketMetadataLines = (ticket: Ticket, lane: SwimLane, context: TicketPromptContext): string => {
  const checklistLines = (ticket.checklist ?? []).map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`)
  const linkLines = (ticket.externalLinks ?? []).map((link) => `- ${link}`)
  const imageLines = (ticket.images ?? []).map((imagePath) => `- ${imagePath}`)
  const lines = [
    `Ticket #${ticket.number}: ${ticket.title}`,
    `Status: ${lane.name}`,
    context.assigneeName ? `Assignee: ${context.assigneeName}` : '',
    ticket.labels?.length ? `Labels: ${formatLabels(ticket.labels)}` : '',
    ticket.branchName ? `Branch: ${ticket.branchName}` : '',
    ticket.worktreePath ? `Worktree: ${ticket.worktreePath}` : '',
    ticket.version ? `Version: ${ticket.version}` : '',
    ticket.pullRequestUrl ? `Pull request: ${ticket.pullRequestUrl}` : '',
    ticket.externalUrl ? `Source: ${ticket.externalUrl}` : '',
    linkLines.length ? ['Links:', ...linkLines].join('\n') : '',
    imageLines.length ? ['Images (open each path to view it):', ...imageLines].join('\n') : '',
    checklistLines.length ? ['Checklist:', ...checklistLines].join('\n') : ''
  ]
  return lines.filter(Boolean).join('\n')
}

// Stated as a standing permission because the agent would otherwise stop to ask
// whether writing into an existing folder is OK — the lane already answered that.
const outputInstruction = (outputTarget: string) =>
  [
    `Output: ${outputTarget}`,
    'Put your work there. Paths are relative to the project directory unless absolute. ' +
      'If that location already exists, use it as-is without asking; otherwise create it.'
  ].join('\n')

// The prompt reaches the agent as a CLI argument, and Claude Code's parser
// reads an argument starting with "-" as an option: a lane prompt written as a
// bullet list ("- Create a PRD…") failed with `error: unknown option`.
// A leading heading avoids that without a per-agent `--` separator, which
// custom agents with arbitrary flags couldn't be relied on to accept.
const guardAgainstOptionParsing = (prompt: string): string =>
  prompt.startsWith('-') ? `Instructions:\n${prompt}` : prompt

// Either toggle is enough: the lane's covers every ticket it runs, the
// ticket's covers that ticket wherever it runs.
export const isFullAuto = (ticket: Ticket, lane: SwimLane): boolean => Boolean(lane.fullAuto || ticket.fullAuto)

const FULL_AUTO_INSTRUCTION =
  "Full auto is on. Work without stopping to ask for confirmation. Leave the ticket in this lane while you work, even if other instructions say to move it when work starts: any move starts the next lane's agent. Move it once, when this lane's work is done, to the next lane as instructed above. Not stopping to ask does not mean dropping questions: anything only the user can answer goes in your open questions. Never exit, kill your own process or close your tab, even with zero open questions: only the orchestrator closes tabs. With open questions, stop with them as the last thing on screen. Finish in this order: move the ticket (when allowed), print your final footer, then message the orchestrator, if one is watching this lane, as your very last action. Nothing comes after that message."

// The official SemVer 2.0 pattern (semver.org), unchanged.
const SEMANTIC_VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/

// undefined = cleared, null = invalid. A leading "v" is a common habit
// ("v1.4.0"), not part of the version, so it is dropped rather than rejected.
export const normalizeSemanticVersion = (input: string): string | undefined | null => {
  const trimmed = input.trim()
  if (!trimmed) return undefined
  const withoutPrefix = trimmed.replace(/^v/i, '')
  return SEMANTIC_VERSION_PATTERN.test(withoutPrefix) ? withoutPrefix : null
}

// The default keeps double quotes so $HOME expands; an injected path is literal.
const quotedTrackerDatabasePath = (context: TicketPromptContext): string =>
  context.databasePath ? shellQuote(context.databasePath) : `"${TRACKER_DATABASE_PATH}"`

const versionInstruction = (ticket: Ticket, context: TicketPromptContext): string => {
  const sentence =
    "Semantic version: you decide whether this ticket's work needs a version and what it is (MAJOR.MINOR.PATCH). Leave it unset if it doesn't apply yet."
  if (!context.projectPath) return sentence
  const quotedDatabasePath = quotedTrackerDatabasePath(context)
  const updateSql =
    "UPDATE tickets SET version = '<X.Y.Z>', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') " +
    `WHERE project_path = ${sqlStringLiteral(context.projectPath)} AND number = ${ticket.number};`
  const command = `sqlite3 ${quotedDatabasePath} ${shellQuote(updateSql)}`
  return [`${sentence} To set or change it:`, command].join('\n')
}

const moveRulesInstruction = (ticket: Ticket, context: TicketPromptContext): string => {
  const rules = moveRulesList(ticket)
  if (rules.length === 0) return ''
  const quotedDatabasePath = quotedTrackerDatabasePath(context)
  // The prompt's lane, not the row's: a ticket moved mid-run must not get its
  // rules confirmed for a lane the agent never checked them in.
  const promptLaneId = sqlStringLiteral(ticket.laneId)
  const confirmSql =
    `UPDATE tickets SET move_rules_passed_lane_id = ${promptLaneId}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ` +
    `WHERE id = ${sqlStringLiteral(ticket.id)} AND lane_id = ${promptLaneId};`
  const confirmCommand = `sqlite3 ${quotedDatabasePath} ${shellQuote(confirmSql)}`
  return [
    'Move rules: move this ticket only when every rule below and every checklist item pass.',
    rulesToPrompt(rules),
    'Once every rule passes, confirm it:',
    confirmCommand
  ].join('\n')
}

const NEXT_LANE_TOKENS = {
  nextLane: '{{next_lane}}',
  nextLaneId: '{{next_lane_id}}'
} as const

type NextLaneTokenValues = Record<keyof typeof NEXT_LANE_TOKENS, string>

const NO_NEXT_LANE = 'none'

export const nextLaneTokenValues = (nextLaneId: string | undefined, lanes: SwimLane[] | undefined): NextLaneTokenValues => {
  if (!nextLaneId) return { nextLane: NO_NEXT_LANE, nextLaneId: NO_NEXT_LANE }
  const nextLane = lanes?.find((boardLane) => boardLane.id === nextLaneId)
  return { nextLane: nextLane?.name ?? nextLaneId, nextLaneId }
}

const AGENT_TOKEN_MEANINGS: NextLaneTokenValues = {
  nextLane: "the ticket's Next Lane name (none if unset)",
  nextLaneId: "the ticket's Next Lane id (none if unset)"
}

export const agentPromptTokenHelp = (): string => {
  const tokenKeys = Object.keys(NEXT_LANE_TOKENS) as (keyof typeof NEXT_LANE_TOKENS)[]
  const tokenLines = tokenKeys.map((key) => `${NEXT_LANE_TOKENS[key]}: ${AGENT_TOKEN_MEANINGS[key]}`)
  return ['Variables:', ...tokenLines, 'Ticket details are added automatically.'].join('\n')
}

const fillTokens = <Key extends string>(
  template: string,
  tokens: Record<Key, string>,
  values: Record<Key, string>
): string => {
  const tokenKeys = Object.keys(tokens) as Key[]
  const tokenValuePairs = tokenKeys.map((key) => [tokens[key].toLowerCase(), values[key]])
  const valueByLowercaseToken: Record<string, string> = Object.fromEntries(tokenValuePairs)
  return template.replace(/\{\{\w+\}\}/g, (token) => valueByLowercaseToken[token.toLowerCase()] ?? token)
}

const filledMarkdownContext = <Key extends string>(
  markdownContext: LaneMarkdownContext | undefined,
  tokens: Record<Key, string>,
  values: Record<Key, string>
): LaneMarkdownContext | undefined =>
  markdownContext && { ...markdownContext, content: fillTokens(markdownContext.content, tokens, values) }

// The lane prompt comes first because it is the standing instruction for every
// ticket in that column; the ticket is the specific work it applies to, and the
// output location closes it out as the last thing the agent reads.
export const ticketAgentPrompt = (ticket: Ticket, lane: SwimLane, context: TicketPromptContext = {}): string => {
  const nextLaneId = effectiveNextLaneId(ticket, lane)
  const nextLaneValues = nextLaneTokenValues(nextLaneId, context.lanes)
  const lanePrompt = fillTokens(lane.agentPrompt.trim(), NEXT_LANE_TOKENS, nextLaneValues)
  const agentFileContext = context.agentFileContext
  const isOldAgentCopy = agentFileContext !== undefined && isAppWrittenAgentCopy(agentFileContext.content, lane)
  const filledAgentFileContext = filledMarkdownContext(agentFileContext, NEXT_LANE_TOKENS, nextLaneValues)
  const laneFileContext = isOldAgentCopy ? '' : additionalContextBlock(filledAgentFileContext)
  const ticketMetadata = ticketMetadataLines(ticket, lane, context)
  const ticketDescription = ticket.description.trim()
  const outputTarget = lane.outputTarget?.trim() ?? ''
  const output = outputTarget ? outputInstruction(outputTarget) : ''
  const versionSection = lane.agentSetsVersion ? versionInstruction(ticket, context) : ''
  const fullAuto = isFullAuto(ticket, lane) ? FULL_AUTO_INSTRUCTION : ''
  const moveRules = moveRulesInstruction(ticket, context)
  const sessionIdentity = sessionIdentityInstruction(context)
  const sections = [
    lanePrompt,
    laneFileContext,
    ticketMetadata,
    sessionIdentity,
    ticketDescription,
    moveRules,
    versionSection,
    fullAuto,
    output
  ]
  const prompt = sections.filter(Boolean).join('\n\n')
  return guardAgainstOptionParsing(prompt)
}

// Each lane's prompt files live together in <project>/SwimlaneAgentPrompt/<lane>/.
export const SWIMLANE_PROMPT_DIRECTORY = 'SwimlaneAgentPrompt'
export const AGENT_PROMPT_FILE_NAME = 'AgentPrompt.md'
export const ORCHESTRATOR_PROMPT_FILE_NAME = 'AgentOrchestratorPrompt.md'

export const CONTEXT_FILE_EXTENSIONS = ['.md', '.txt']

export const isContextFilePath = (filePath: string): boolean => {
  const trimmedPath = filePath.trim().toLowerCase()
  const fileName = trimmedPath.split('/').pop() ?? ''
  const extensionStart = fileName.lastIndexOf('.')
  const extension = extensionStart > 0 ? fileName.slice(extensionStart) : ''
  return trimmedPath === '' || CONTEXT_FILE_EXTENSIONS.includes(extension)
}

// Path separators become word breaks ("In Review/QA" reads as "In-Review-QA");
// the other characters filesystems reject are dropped. Leading dots go so a
// name can't produce a hidden folder or "..".
const fileNamePart = (value: string, fallback: string): string => {
  const hyphenated = value.trim().replace(/[\s/\\]+/g, '-')
  const withoutForbidden = hyphenated.replace(/[:*?"<>|]/g, '')
  const collapsed = withoutForbidden.replace(/-{2,}/g, '-')
  // Dots and hyphens are stripped together: "../../etc" hyphenates to
  // "..-..-etc", and stripping one kind first would expose the other.
  const trimmed = collapsed.replace(/^[.-]+/, '').replace(/-+$/, '')
  return trimmed || fallback
}

export const laneFolderName = (laneName: string): string => fileNamePart(laneName, 'lane')

export type LaneMarkdownKind = 'agent' | 'orchestrator'

// Only unindented markers start a rule: indented sub-bullets and sub-steps stay
// inside their parent rule, indentation intact.
const BULLET_RULE = /^[-*]\s+(.*)$/
// Numbered rules keep their number in the text: prompts refer back to "steps 1-5".
const NUMBERED_RULE = /^\d+[.)]\s/

// A lane prompt read as a list of rules: a bullet or numbered line starts a rule,
// other lines continue the one before. Text above the first bullet is a rule too.
export const promptRules = (prompt: string): string[] => {
  const rules: string[] = []
  for (const rawLine of prompt.split('\n')) {
    const line = rawLine.trimEnd()
    if (!line.trim()) continue
    const bulletText = BULLET_RULE.exec(line)?.[1]
    const startsRule = bulletText !== undefined || NUMBERED_RULE.test(line) || rules.length === 0
    if (startsRule) rules.push(bulletText ?? line.trim())
    else rules[rules.length - 1] += `\n${line}`
  }
  return rules
}

export const rulesToPrompt = (rules: string[]): string =>
  rules.map((rule) => (NUMBERED_RULE.test(rule) ? rule : `- ${rule}`)).join('\n')

export const moveRule = (rules: string[], fromIndex: number, toIndex: number): string[] => {
  const movedRules = [...rules]
  const isInRange = (index: number) => index >= 0 && index < rules.length
  if (!isInRange(fromIndex) || !isInRange(toIndex)) return movedRules
  const [rule] = movedRules.splice(fromIndex, 1)
  movedRules.splice(toIndex, 0, rule)
  return movedRules
}

// Single quotes are the only POSIX quoting that leaves the contents completely
// literal, so a prompt full of backticks, $ and newlines survives intact. An
// embedded quote cannot appear inside them at all — it has to close the string,
// escape itself, and reopen it.
export const shellQuote = (value: string): string => {
  const escapedQuotes = value.split("'").join(`'\\''`)
  return `'${escapedQuotes}'`
}

export const ticketShellCommand = (
  ticket: Ticket,
  lane: SwimLane,
  agent: Agent = DEFAULT_AGENT,
  context: TicketPromptContext = {},
  model?: string,
  sessionId?: string
): string => {
  const prompt = ticketAgentPrompt(ticket, lane, context)
  return agentShellCommand(agent, prompt, { model, sessionName: ticketSessionName(ticket, lane), sessionId })
}

// Control characters become spaces: a title fed through a terminal escape could
// otherwise end the sequence early (ESC, BEL) and inject its own.
const singleLineText = (text: string): string => {
  const withoutControlCharacters = text.replace(/\p{Cc}/gu, ' ')
  const collapsedWhitespace = withoutControlCharacters.replace(/\s+/g, ' ')
  return collapsedWhitespace.trim()
}

const dashedWord = (text: string): string => singleLineText(text).split(' ').join('-')

// The lane as one dash-joined word, so parallel runs of one ticket in different
// lanes are told apart. Unassigned reads "Unassigned" whatever that column is
// called; a name that sanitizes to nothing falls back to the lane id.
export const laneTitleToken = (lane: Pick<SwimLane, 'id' | 'name'>): string => {
  if (lane.id === UNASSIGNED_LANE_ID) return 'Unassigned'
  return dashedWord(lane.name) || dashedWord(lane.id)
}

// Number and lane only: a title can be edited later, and the number is what people search for.
export const ticketSessionName = (ticket: Pick<Ticket, 'number'>, lane: Pick<SwimLane, 'id' | 'name'>): string =>
  `${ticket.number}-${laneTitleToken(lane)}`

// A model starting with "-" would read as another flag, so it counts as empty.
// `quote` lets the terminal path shell-quote the model; argv needs no quoting.
export const agentModelWords = (agent: Agent, model?: string, quote = (word: string) => word): string[] => {
  const trimmedModel = model?.trim() ?? ''
  const isUsableModel = trimmedModel !== '' && !trimmedModel.startsWith('-')
  if (!agent.modelArgs?.length || !isUsableModel) return []
  return [...agent.modelArgs, quote(trimmedModel)]
}

// Strict v4: the id reaches argv and shell strings, so nothing else gets through.
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_V4_PATTERN.test(value)

export const agentSupportsResume = (agent: Agent): boolean =>
  Boolean(agent.sessionArgs?.length && agent.resumeArgs?.length)

// Session ids only exist for agents that can resume them: one that can't would
// get a flag it may not know, for nothing.
export const newAgentSessionId = (agent: Agent): string | undefined =>
  agentSupportsResume(agent) ? crypto.randomUUID() : undefined

const withSessionId = (args: string[], sessionId: string): string[] =>
  args.map((arg) => arg.split(SESSION_ID_TOKEN).join(sessionId))

export const agentSessionWords = (agent: Agent, sessionId?: string): string[] => {
  if (!isUuid(sessionId) || !agentSupportsResume(agent)) return []
  return withSessionId(agent.sessionArgs ?? [], sessionId)
}

export const agentResumeWords = (agent: Agent, sessionId?: string): string[] => {
  if (!isUuid(sessionId) || !agentSupportsResume(agent)) return []
  return withSessionId(agent.resumeArgs ?? [], sessionId)
}

const sessionNameWords = (agent: Agent, sessionName?: string): string[] => {
  const sessionNameArgs = agent.sessionNameArgs ?? []
  if (!sessionName || sessionNameArgs.length === 0) return []
  return [...sessionNameArgs, shellQuote(sessionName)]
}

// Model, name and session go before promptArgs so a prompt flag is never split from its value.
interface AgentLaunchOptions {
  model?: string
  sessionName?: string
  sessionId?: string
}

export const agentShellCommand = (agent: Agent, prompt: string, { model, sessionName, sessionId }: AgentLaunchOptions = {}): string => {
  const modelWords = agentModelWords(agent, model, shellQuote)
  const nameWords = sessionNameWords(agent, sessionName)
  const sessionWords = agentSessionWords(agent, sessionId)
  const commandWords = [
    agent.command,
    ...modelWords,
    ...nameWords,
    ...sessionWords,
    ...(agent.promptArgs ?? []),
    shellQuote(prompt)
  ]
  return commandWords.join(' ')
}

export const RESUME_PROMPT =
  'You were interrupted mid-task. Check `git status` and the ticket, then continue where you left off.'

// Throws rather than building a half-command: callers gate on canResume first.
export const agentResumeCommand = (agent: Agent, run: Pick<TicketAgentRun, 'sessionId' | 'cwd'>, prompt: string): string => {
  if (!agentSupportsResume(agent)) throw new Error(`${agent.name} cannot resume a session.`)
  if (!isUuid(run.sessionId)) throw new Error('This run has no session to resume.')
  const resumeWords = agentResumeWords(agent, run.sessionId)
  const agentWords = [agent.command, ...resumeWords, ...(agent.promptArgs ?? []), shellQuote(prompt)]
  const agentCommand = agentWords.join(' ')
  return run.cwd ? `cd ${shellQuote(run.cwd)} && ${agentCommand}` : agentCommand
}

export const canResume = (ticket: Ticket, agent: Agent): boolean => {
  const run = ticket.agentRun
  if (!run || run.laneId !== ticket.laneId) return false
  const unfinishedStatuses: (AgentRunStatus | undefined)[] = ['interrupted', 'failed', 'blocked']
  const endedUnfinished = unfinishedStatuses.includes(run.status)
  return endedUnfinished && isUuid(run.sessionId) && agentSupportsResume(agent)
}

// Long enough for a real terminal run to be well under way; past it, a tab
// nobody can see is presumed gone.
export const STALE_RUN_MS = 45 * 60 * 1000

export type TabLiveness = 'alive' | 'gone' | 'unknown'

// Sent by main when a headless run hit a transient failure and is about to retry.
export interface AgentRetryEvent {
  sessionId?: string
  attempt: number
  of: number
  delayMs: number
}

export const runningAgentRuns = (tickets: Ticket[]): Ticket[] =>
  tickets.filter((ticket) => ticket.agentRun?.status === 'running' && ticket.agentRun.laneId === ticket.laneId)

// A headless run lives in the main process, so one started before this app
// launch died with the old process. A tab outlives the app, so only its
// absence (or age, when it can't be looked for) says the run is over.
// A tab that died this session is left to the stale threshold: it may still
// be opening.
export const runsToInterrupt = (
  tickets: Ticket[],
  livenessByTicketId: Record<string, TabLiveness>,
  now: number,
  appStartedAt: number
): Ticket[] =>
  runningAgentRuns(tickets).filter((ticket) => {
    const run = ticket.agentRun as TicketAgentRun
    const startedAt = Date.parse(run.startedAt ?? run.at)
    const startedBeforeApp = startedAt < appStartedAt
    const isStale = now - startedAt > STALE_RUN_MS
    if (run.mode !== 'terminal') return startedBeforeApp
    const liveness = livenessByTicketId[ticket.id] ?? 'unknown'
    if (liveness === 'alive') return false
    if (liveness === 'gone') return startedBeforeApp || isStale
    return isStale
  })

// Enough of the title to recognise the ticket; the number already identifies it.
const BRANCH_SLUG_WORD_COUNT = 3

// A ticket's own branch wins; otherwise one is derived from its number and
// title, so a re-run of the same ticket lands on the same branch.
export const ticketBranchName = (ticket: Ticket): string => {
  const ownBranch = ticket.branchName?.trim()
  if (ownBranch) return ownBranch
  const titleWords = ticket.title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const titleSlug = titleWords.slice(0, BRANCH_SLUG_WORD_COUNT).join('-')
  const ticketPrefix = `t${ticket.number}`
  return titleSlug ? `${ticketPrefix}-${titleSlug}` : ticketPrefix
}

// Long enough to tell tickets apart; the terminal truncates tabs further anyway,
// which is why the number leads.
const TAB_TITLE_MAX_CODE_POINTS = 40

const TAB_SESSION_SUFFIX_LENGTH = 8

const tabSessionSuffix = (sessionId: string): string => sessionId.slice(0, TAB_SESSION_SUFFIX_LENGTH)

// Counting code points rather than UTF-16 units keeps an emoji's surrogate pair
// whole at the cut. Only the ticket title is cut: the number-lane prefix and
// the session suffix are what tell tabs apart. The suffix makes two runs of one
// ticket in one lane distinguishable, so the orchestrator closes the right one (#124).
export const ticketTabTitle = (
  ticket: Pick<Ticket, 'number' | 'title'>,
  lane: Pick<SwimLane, 'id' | 'name'>,
  sessionId?: string
): string => {
  const baseTitle = ticketTabTitleWithoutSession(ticket, lane)
  if (!sessionId) return baseTitle
  return `${baseTitle} · ${tabSessionSuffix(sessionId)}`
}

const ticketTabTitleWithoutSession = (
  ticket: Pick<Ticket, 'number' | 'title'>,
  lane: Pick<SwimLane, 'id' | 'name'>
): string => {
  const prefix = ticketSessionName(ticket, lane)
  const titleCodePoints = Array.from(singleLineText(ticket.title))
  if (titleCodePoints.length === 0) return prefix
  const titleBudget = TAB_TITLE_MAX_CODE_POINTS - Array.from(prefix).length - 1
  if (titleCodePoints.length <= titleBudget) return `${prefix}-${titleCodePoints.join('')}`
  const keptTitleCodePoints = titleCodePoints.slice(0, Math.max(titleBudget, 0))
  const keptTitle = keptTitleCodePoints.join('').trimEnd()
  return keptTitle ? `${prefix}-${keptTitle}…` : prefix
}

// One tab of a terminal launch. No title leaves the terminal's own.
export interface TerminalTab {
  title?: string
  command: string
}

// One ticket of an Auto Run as it crosses IPC. With worktrees on, main makes
// the ticket's worktree on branchName and runs the command inside it.
export interface AutoRunTicketLaunch {
  number: number
  branchName: string
  command: string
  title?: string
}

export type TicketWorktreeRequest = Pick<AutoRunTicketLaunch, 'number' | 'branchName'>

export interface HeadlessAutoRunEntry {
  ticket: Ticket
  prompt: string
  branchName: string
}

export interface AutoRunLaunchEntry {
  ticket: Ticket
  launch: AutoRunTicketLaunch
  agentId?: string
  sessionId?: string
}

// With worktrees on, the branch goes into the ticket before its prompt is
// built, so the agent is told which branch it is working on. Any older
// worktree path is dropped from the prompt: the tab runs in the one main
// returns, which for a ticket that already has one is the same path.
const ticketAsAutoRun = (ticket: Ticket, useWorktrees: boolean) => {
  const branchName = ticketBranchName(ticket)
  const ticketAsRun = useWorktrees ? { ...ticket, branchName, worktreePath: undefined } : ticket
  return { branchName, ticketAsRun }
}

export const buildHeadlessAutoRunEntry = (
  ticket: Ticket,
  lane: SwimLane,
  context: TicketPromptContext,
  useWorktrees: boolean
): HeadlessAutoRunEntry => {
  const { branchName, ticketAsRun } = ticketAsAutoRun(ticket, useWorktrees)
  const prompt = ticketAgentPrompt(ticketAsRun, lane, context)
  return { ticket, prompt, branchName }
}

export const buildAutoRunLaunch = (
  ticket: Ticket,
  lane: SwimLane,
  agent: Agent,
  context: TicketPromptContext,
  useWorktrees: boolean,
  model?: string
): AutoRunLaunchEntry => {
  const { branchName, ticketAsRun } = ticketAsAutoRun(ticket, useWorktrees)
  // Fresh per launch: the CLI refuses a session id that is already in use.
  const sessionId = newAgentSessionId(agent)
  const title = ticketTabTitle(ticket, lane, sessionId)
  const contextWithSession = { ...context, sessionId, tabTitle: title }
  const command = ticketShellCommand(ticketAsRun, lane, agent, contextWithSession, model, sessionId)
  const launch = { number: ticket.number, branchName, command, title }
  return { ticket, launch, agentId: agent.id, sessionId }
}

// A ticket that already has a worktree keeps working in it even when the next
// lane has worktrees off, so a handoff never loses the previous lane's work.
export const autoRunUsesWorktrees = (lane: SwimLane, ticket?: Ticket): boolean =>
  lane.autoRunWorktrees !== false || Boolean(ticket?.worktreePath)

export const DEFAULT_ORCHESTRATOR_POLL_MINUTES = 2

// Agents write the DB with sqlite3, so a stored 0, fraction or text must not
// reach the prompt as `sleep 0` / `sleep NaN`.
export const orchestratorPollMinutes = (lane: SwimLane): number => {
  const storedMinutes = lane.orchestratorPollMinutes ?? 0
  const isWholeMinutes = Number.isInteger(storedMinutes) && storedMinutes >= 1
  return isWholeMinutes ? storedMinutes : DEFAULT_ORCHESTRATOR_POLL_MINUTES
}

export const orchestratorPollActive = (lane: SwimLane): boolean => lane.orchestratorPollActive !== false

// Never polls (shown as ∞) sits below 1: stepping down from 1 stops polling
// and leaves the stored minutes alone; stepping up from off lands on 1.
export const steppedOrchestratorPoll = (lane: SwimLane, step: -1 | 1): Partial<SwimLane> | undefined => {
  if (!orchestratorPollActive(lane)) {
    return step === 1 ? { orchestratorPollActive: true, orchestratorPollMinutes: 1 } : undefined
  }
  const steppedMinutes = orchestratorPollMinutes(lane) + step
  if (steppedMinutes < 1) return { orchestratorPollActive: false }
  return { orchestratorPollMinutes: steppedMinutes }
}

export const laneHasAgentWork = (lane: SwimLane, agentFileHasText = false): boolean =>
  Boolean(lane.agentPrompt.trim()) || agentFileHasText

export const laneMayHaveAgentWork = (lane: SwimLane): boolean =>
  Boolean(lane.agentPrompt.trim() || lane.agentFilePath.trim())

export const isAppWrittenAgentCopy = (content: string, lane: Pick<SwimLane, 'agentPrompt'>): boolean => {
  const trimmedContent = content.trim()
  return trimmedContent !== '' && trimmedContent === lane.agentPrompt.trim()
}

export const isAppWrittenOrchestratorCopy = (content: string): boolean => content.includes('{{ticket_numbers}}')

const ORCHESTRATOR_TAB_TITLE_PREFIX = 'AUTORUN-ORCHESTRATOR-'
// main drops titles over 200 UTF-16 units; 100 code points stays under that
// even when every one is a surrogate pair.
const ORCHESTRATOR_TAB_TITLE_MAX_CODE_POINTS = 100

export const orchestratorTabTitle = (lane: Pick<SwimLane, 'name'>): string => {
  const singleLineName = lane.name.replace(/\p{Cc}/gu, ' ').trim()
  const laneSlug = singleLineName.toUpperCase().replace(/\s+/g, '-') || 'LANE'
  const codePoints = Array.from(`${ORCHESTRATOR_TAB_TITLE_PREFIX}${laneSlug}`)
  return codePoints.slice(0, ORCHESTRATOR_TAB_TITLE_MAX_CODE_POINTS).join('')
}

// Fixed in dev and packaged builds alike: main sets the app name before
// Electron resolves userData.
export const TRACKER_DATABASE_PATH = '$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite'

interface TerminalTabRecipes {
  listTabs: string
  closeTab: string
}

// <N> is the ticket number. Each listing prints every tab title in one line.
// Verified against each app's scripting dictionary. Warp has none: its tabs are
// found and closed through their agent's process instead (warpTabSection).
const TERMINAL_TAB_RECIPES: Record<string, TerminalTabRecipes> = {
  ghostty: {
    listTabs: `osascript -e 'tell application "Ghostty" to get name of every tab of every window'`,
    closeTab: [
      `osascript -e 'tell application "Ghostty"' -e 'repeat with w in windows' -e 'repeat with t in tabs of w'`,
      `-e 'if name of t is "<TAB>" then' -e 'close tab t' -e 'return' -e 'end if'`,
      `-e 'end repeat' -e 'end repeat' -e 'end tell'`
    ].join(' ')
  },
  iterm2: {
    listTabs: `osascript -e 'tell application "iTerm" to get name of every session of every tab of every window'`,
    closeTab: [
      `osascript -e 'tell application "iTerm"' -e 'repeat with w in windows' -e 'repeat with t in tabs of w'`,
      `-e 'repeat with s in sessions of t' -e 'if name of s is "<TAB>" then' -e 'close s' -e 'return' -e 'end if'`,
      `-e 'end repeat' -e 'end repeat' -e 'end repeat' -e 'end tell'`
    ].join(' ')
  },
  // Terminal has no close verb for a tab: it is selected and closed with ⌘W.
  terminal: {
    listTabs: `osascript -e 'tell application "Terminal" to get custom title of every tab of every window'`,
    closeTab: [
      `osascript -e 'tell application "Terminal"' -e 'repeat with w in windows' -e 'repeat with t in tabs of w'`,
      `-e 'if custom title of t is "<TAB>" then' -e 'set selected of t to true' -e 'set index of w to 1' -e 'activate'`,
      `-e 'tell application "System Events" to keystroke "w" using command down' -e 'return' -e 'end if'`,
      `-e 'end repeat' -e 'end repeat' -e 'end tell'`
    ].join(' ')
  }
}

export interface OrchestratorPromptContext {
  projectPath: string
  // Every lane a ticket can reach, the unassigned one included.
  lanes: SwimLane[]
  terminalId: string
  terminalLabel: string
  additionalContext?: LaneMarkdownContext
  lanesWithAgentFileText?: string[]
}

export interface LaneMarkdownContext {
  filePath: string
  content: string
}

export const boardLanesWithUnassigned = (board: ProjectBoard): SwimLane[] => [...board.lanes, getUnassignedLane(board)]

export const orchestratorPromptContext = (
  board: ProjectBoard,
  projectPath: string,
  terminal: { id: string; label: string }
): OrchestratorPromptContext => ({
  projectPath,
  lanes: boardLanesWithUnassigned(board),
  terminalId: terminal.id,
  terminalLabel: terminal.label
})

const sqlStringLiteral = (value: string): string => `'${value.split("'").join("''")}'`

// Warp tabs exit with their agent (`; exit`, warpTabConfigToml), so ending the
// agent closes the tab. The session id is a UUID, unique across projects and
// lanes, so no title or ticket number can match the wrong agent. The regex
// form keeps pgrep from matching the shell that runs it, whose argv holds the
// pattern rather than the plain `--session-id <uuid>`.
// An agent without session args (anything but Claude Code) can't be found in
// Warp, so its ticket keeps the old hands-off rule.
const WARP_NO_SESSION_NOTE = ' — no session id: report its agent as unknown and tell the user to close its tab by hand'

const warpTabSection = (context: OrchestratorPromptContext, ticketNumbers: string): string => {
  const handoffSql = [
    "SELECT number, json_extract(agent_run_json, '$.laneId'), json_extract(agent_run_json, '$.sessionId') FROM tickets",
    `WHERE project_path = ${sqlStringLiteral(context.projectPath)} AND number IN (${ticketNumbers});`
  ].join(' ')
  const handoffQuery = `sqlite3 -readonly "${TRACKER_DATABASE_PATH}" ${shellQuote(handoffSql)}`
  return [
    'Warp tabs are found by their agent\'s session id, not by tab title. Each ticket tab closes itself when its agent exits.',
    'This lane\'s session id is the "session <uuid>" on the ticket\'s line above. A handoff tab\'s session id (number, lane id, session id; use it only when that lane id is not this lane). Each new handoff overwrites the last one\'s, so note every handoff session id the first time you see it:',
    handoffQuery,
    '',
    'A ticket\'s agent is running while exactly one pid matches its session id (replace <SESSION> with it):',
    "pgrep -f -- '--(session-id|resume) <SESSION>'",
    '',
    'Close this lane\'s tab once the ticket has left this lane, and its handoff tabs only once the ticket is done; skip any session id more than one pid matches. Close by ending its agent, then rerun the check until no pid matches:',
    'kill -TERM <pid>'
  ].join('\n')
}

const tabSection = (context: OrchestratorPromptContext, ticketNumbers: string): string => {
  if (context.terminalId === 'warp') return warpTabSection(context, ticketNumbers)
  const recipes = TERMINAL_TAB_RECIPES[context.terminalId]
  if (!recipes) {
    return [
      `${context.terminalLabel} cannot be queried or scripted: report every agent as "unknown",`,
      'and when a ticket is done tell the user to close its tab by hand.'
    ].join('\n')
  }
  return [
    `Open tab titles in ${context.terminalLabel}:`,
    recipes.listTabs,
    'A ticket\'s agent is running while a tab with exactly its tab title (listed above) exists. Full auto handoffs',
    'open new tabs titled with the later lane and a new session id; only the title listed above counts. Match the whole title: other projects reuse ticket numbers.',
    'A ticket\'s handoff tabs: open tabs titled with a handoff tab listed above, or that title followed by " · " and an 8-character session id, plus any tab_title the ticket query shows and any tab title its agents report to you. Close each by the exact title the tab list shows.',
    '',
    'Close this lane\'s tab once the ticket has left this lane, and its handoff tabs only once the ticket is done; skip any title more than one open tab matches (replace <TAB> with its tab title, " written as \\" and \' as \'\\\'\'; rerun until it is gone):',
    recipes.closeTab
  ].join('\n')
}

// User text may tune the Loop (which tabs to close) but the
// report-only rule guards a DB shared with the app, and closing a tab
// before its ticket leaves the lane strands a running run (#106), so both win.
const LANE_INSTRUCTIONS_PRECEDENCE =
  'These override the Loop above (e.g. which tabs to close), but never the report-only rule or the rule to close a tab only after its ticket has left this lane.'

const laneInstructionsSection = (lane: SwimLane): string => {
  const laneInstructions = lane.orchestratorPrompt?.trim() ?? ''
  if (!laneInstructions) return ''
  return ['Lane instructions', LANE_INSTRUCTIONS_PRECEDENCE, laneInstructions].join('\n')
}

export const ORCHESTRATOR_PROMPT_TOKENS = {
  tickets: '{{tickets}}',
  ticketNumbers: '{{ticket_numbers}}',
  lanes: '{{lanes}}',
  terminal: '{{terminal}}',
  laneName: '{{lane_name}}',
  laneId: '{{lane_id}}',
  pollStep: '{{poll_step}}',
  ...NEXT_LANE_TOKENS
} as const

type OrchestratorPromptParts = Record<keyof typeof ORCHESTRATOR_PROMPT_TOKENS, string>

// Without these the orchestrator has nothing to watch.
const REQUIRED_ORCHESTRATOR_TOKENS: readonly string[] = [
  ORCHESTRATOR_PROMPT_TOKENS.tickets,
  ORCHESTRATOR_PROMPT_TOKENS.ticketNumbers
]

// Typed by token key, so a new token fails typecheck until it has a meaning.
const ORCHESTRATOR_TOKEN_MEANINGS: Record<keyof typeof ORCHESTRATOR_PROMPT_TOKENS, string> = {
  tickets: 'one line per launched ticket: number, title, tab, branch, handoff tabs',
  ticketNumbers: 'comma-separated ticket numbers, e.g. for SQL IN (…)',
  lanes: 'board lanes: id — name — agent work yes/no',
  terminal: "the lane's Auto Run terminal tab section (list/close recipes)",
  laneName: "this lane's name",
  laneId: "this lane's id",
  pollStep: "Loop step 1, from the lane's Orchestrator poll setting",
  nextLane: "this lane's Next Lane name (none if unset)",
  nextLaneId: "this lane's Next Lane id (none if unset)"
}

const ORCHESTRATOR_TOKEN_KEYS = Object.keys(ORCHESTRATOR_PROMPT_TOKENS) as (keyof typeof ORCHESTRATOR_PROMPT_TOKENS)[]

// The "Variables:" block for the Orchestrator prompt ⓘ tip (#112).
export const orchestratorPromptTokenHelp = (): string => {
  const tokenLines = ORCHESTRATOR_TOKEN_KEYS.map((key) => {
    const token = ORCHESTRATOR_PROMPT_TOKENS[key]
    const requiredMark = REQUIRED_ORCHESTRATOR_TOKENS.includes(token) ? ' (required)' : ''
    return `${token}: ${ORCHESTRATOR_TOKEN_MEANINGS[key]}${requiredMark}`
  })
  return ['Variables:', ...tokenLines].join('\n')
}

// The orchestrator only reports: it shares the DB with the app and the ticket
// agents, so it is told never to write, and never to steer the other agents.
// Shared by the launch and by the lane modal's template, so the two can't drift.
const renderOrchestratorPrompt = (
  lane: SwimLane,
  parts: OrchestratorPromptParts,
  context: OrchestratorPromptContext
): string => {
  const ticketSql = [
    "SELECT number, title, lane_id, branch_name, pull_request_url, json_extract(agent_run_json, '$.tabTitle') AS tab_title, description FROM tickets",
    `WHERE project_path = ${sqlStringLiteral(context.projectPath)} AND number IN (${parts.ticketNumbers});`
  ].join(' ')
  // Double quotes only around the DB path, which needs $HOME expanded; the SQL
  // carries the project path, so it gets literal single quotes.
  const ticketQuery = `sqlite3 -readonly "${TRACKER_DATABASE_PATH}" ${shellQuote(ticketSql)}`

  return [
    `You are the Auto Run orchestrator for the "${parts.laneName}" lane of ${context.projectPath}.`,
    'You report only. Never write to the database, never move tickets, never edit files, never answer or message the ticket agents.',
    ['Watch these tickets until each one is done:', parts.tickets].join('\n'),
    ['Board lanes (id — name — agent work):', parts.lanes].join('\n'),
    ['Ticket state (read-only):', ticketQuery].join('\n'),
    [
      'PR state per ticket (use the branch_name from the database when it differs from the one above):',
      'gh pr list --head <branch> --state all --json number,url,state'
    ].join('\n'),
    parts.terminal,
    [
      'Loop:',
      parts.pollStep,
      '2. On the first pass, and whenever a ticket changed since the last one, print one line per ticket:',
      '   #<N> <title> — lane: <name> — agent: running | not running | unknown — open PRs: <urls> — closed/merged PRs: <urls> — needs you: <question or no>',
      '3. Needs you = its description has a "## Open questions" section that is not empty and not "None",',
      `   or its tab is gone while it is still in the ${parts.laneId} lane.`,
      '4. Done = it is in a lane with agent work: no, or its PR is merged. When a ticket becomes done, close its tab and say so.',
      `   Close only ticket and handoff tabs, never your own: no ${ORCHESTRATOR_TAB_TITLE_PREFIX} tab is yours to close.`,
      `   Close this lane's tab only after the ticket query shows the ticket has left the ${parts.laneId} lane, never on a done message alone:`,
      '   re-run the ticket query first. Close handoff tabs only once the ticket is done: they are the next lane\'s running agents.',
      '   A merged ticket still in this lane keeps its tab: report it instead. Never close when more than one open tab matches the title.',
      '5. When every ticket is done, print a final summary (each ticket: final lane, PR url and state), stop polling and any background processes you started, and stay open.',
      '   Never exit, kill your own process or close your own tab, even when nothing needs the user. Keep any open questions as the last thing on screen.'
    ].join('\n'),
    laneInstructionsSection(lane)
  ]
    .filter(Boolean)
    .join('\n\n')
}

const orchestratorPollStep = (lane: SwimLane): string => {
  if (!orchestratorPollActive(lane)) {
    return [
      '1. On start, gather the state above once. Then do not poll, sleep, loop or schedule wake-ups: end your turn and wait.',
      '   Gather the state again only when a message from a ticket agent arrives.'
    ].join('\n')
  }
  const pollMinutes = orchestratorPollMinutes(lane)
  const pollSeconds = pollMinutes * 60
  return `1. On start, then every ${pollMinutes} minutes (sleep ${pollSeconds}), gather the state above.`
}

const orchestratorPromptParts = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  context: OrchestratorPromptContext
): OrchestratorPromptParts => {
  const fullAutoLanes = context.lanes.filter((boardLane) => boardLane.fullAuto)
  // Warp is watched by the full session id (warpTabSection); isUuid keeps
  // anything else out of the shell recipe it is pasted into. Other terminals
  // match tab titles, which carry only the short suffix.
  const watchesSessions = context.terminalId === 'warp'
  const sessionPartFor = (sessionId: string | undefined): string => {
    if (watchesSessions) return isUuid(sessionId) ? ` — session ${sessionId}` : WARP_NO_SESSION_NOTE
    return sessionId ? ` — session ${tabSessionSuffix(sessionId)}` : ''
  }
  const agentFileLaneIds = new Set(context.lanesWithAgentFileText ?? [])
  const boardLaneHasAgentWork = (boardLane: SwimLane) => laneHasAgentWork(boardLane, agentFileLaneIds.has(boardLane.id))
  const ticketLines = entries.map(({ ticket, launch, sessionId }) => {
    const tabTitle = launch.title ?? `#${launch.number}`
    const line = `- #${launch.number} ${ticket.title}${sessionPartFor(sessionId)} — tab "${tabTitle}" — branch ${launch.branchName}`
    const handsOff = ticket.fullAuto || fullAutoLanes.length > 0
    if (!handsOff) return line
    // ponytail: every agent lane, not the exact handoff path; closing an absent tab is a no-op.
    const handoffTitles = context.lanes
      .filter(boardLaneHasAgentWork)
      .map((boardLane) => ticketTabTitle(ticket, boardLane))
      // A handoff's session id is picked at handoff, so only the part before " · <id>" is predictable (#124).
      .filter((title) => title !== tabTitle && !tabTitle.startsWith(`${title} · `))
    if (handoffTitles.length === 0) return line
    const quotedHandoffTitles = handoffTitles.map((title) => `"${title}"`).join(', ')
    return `${line} — handoff tabs ${quotedHandoffTitles}`
  })
  const laneLines = context.lanes.map(
    (boardLane) => `- ${boardLane.id} — ${boardLane.name} — agent work: ${boardLaneHasAgentWork(boardLane) ? 'yes' : 'no'}`
  )
  const ticketNumbers = entries.map(({ launch }) => launch.number).join(', ')
  return {
    tickets: ticketLines.join('\n'),
    ticketNumbers,
    lanes: laneLines.join('\n'),
    terminal: tabSection(context, ticketNumbers),
    laneName: lane.name,
    laneId: lane.id,
    pollStep: orchestratorPollStep(lane),
    ...nextLaneTokenValues(lane.nextLaneId, context.lanes)
  }
}

export const orchestratorPromptTemplate = (lane: SwimLane, context: OrchestratorPromptContext): string =>
  renderOrchestratorPrompt(lane, ORCHESTRATOR_PROMPT_TOKENS, context)

const nonBlankPrompt = (prompt: string | undefined): string => (prompt?.trim() ? prompt : '')

export const defaultOrchestratorPrompt = (lane: SwimLane, context: OrchestratorPromptContext): string =>
  nonBlankPrompt(lane.defaultAgentOrchestratorPrompt) || orchestratorPromptTemplate(lane, context)

export const APP_ORCHESTRATOR_PROMPT_PATCH = {
  defaultAgentOrchestratorPrompt: '',
  currentAgentOrchestratorPrompt: ''
} as const satisfies Partial<SwimLane>

const additionalContextBlock = (additionalContext: LaneMarkdownContext | undefined): string => {
  const content = additionalContext?.content.trim()
  if (!additionalContext || !content) return ''
  const header = `Additional context (from ${additionalContext.filePath}):`
  return [header, content].join('\n')
}

const withAdditionalContext = (prompt: string, additionalContext: LaneMarkdownContext | undefined): string => {
  const contextBlock = additionalContextBlock(additionalContext)
  return [prompt, contextBlock].filter(Boolean).join('\n\n')
}

export const orchestratorPromptMissingTokens = (text: string): string[] =>
  REQUIRED_ORCHESTRATOR_TOKENS.filter((token) => !text.toLowerCase().includes(token))

export const orchestratorPrompt = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  context: OrchestratorPromptContext
): string => {
  const parts = orchestratorPromptParts(lane, entries, context)
  const currentPrompt = nonBlankPrompt(lane.currentAgentOrchestratorPrompt)
  const savedDefaultPrompt = nonBlankPrompt(lane.defaultAgentOrchestratorPrompt)
  const savedPrompt = currentPrompt || savedDefaultPrompt
  const prompt = savedPrompt ? fillTokens(savedPrompt, ORCHESTRATOR_PROMPT_TOKENS, parts) : renderOrchestratorPrompt(lane, parts, context)
  const filledOrchestratorFileContext = filledMarkdownContext(context.additionalContext, ORCHESTRATOR_PROMPT_TOKENS, parts)
  return withAdditionalContext(prompt, filledOrchestratorFileContext)
}

export const buildOrchestratorLaunch = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  agent: Agent,
  context: OrchestratorPromptContext,
  model?: string
): TerminalTab => {
  const prompt = orchestratorPrompt(lane, entries, context)
  const title = orchestratorTabTitle(lane)
  return { command: agentShellCommand(agent, prompt, { model, sessionName: title }), title }
}

export interface AgentChoice {
  agent: Agent
  model?: string
}

// No orchestrator agent of its own means "same as the ticket agent", model
// included unless the lane names one for the orchestrator.
export const orchestratorAgentChoice = (
  lane: Pick<SwimLane, 'orchestratorAgentId' | 'orchestratorModel'>,
  ticketChoice: AgentChoice,
  agents: Agent[]
): AgentChoice => {
  const orchestratorModel = lane.orchestratorModel?.trim() || undefined
  if (lane.orchestratorAgentId) {
    const orchestratorAgent = findAgent(agents, lane.orchestratorAgentId)
    return { agent: orchestratorAgent, model: orchestratorModel }
  }
  return { agent: ticketChoice.agent, model: orchestratorModel ?? ticketChoice.model }
}

export interface FullAutoHandoff {
  ticket: Ticket
  fromLane: SwimLane
  toLane: SwimLane
}

export const boardLaneById = (board: ProjectBoard, laneId: string): SwimLane | undefined =>
  laneId === UNASSIGNED_LANE_ID ? getUnassignedLane(board) : board.lanes.find((lane) => lane.id === laneId)

// A laneId naming no lane shows in the unassigned column, so it is that lane.
export const currentLaneOf = (board: ProjectBoard, ticket: Pick<Ticket, 'laneId'>): SwimLane =>
  boardLaneById(board, ticket.laneId) ?? getUnassignedLane(board)

// A ticket's own Next Lane wins; without one it inherits its lane's. The modal
// and completionMoves both resolve through here so what is shown is what moves.
// An override naming the ticket's own lane is stale (it was dragged there by
// hand), so it falls through to the lane's Next Lane instead of pinning it.
export const effectiveNextLaneId = (
  ticket: Pick<Ticket, 'moveToLaneId' | 'laneId'>,
  lane: SwimLane | undefined
): string | undefined => {
  const overridesCurrentLane = ticket.moveToLaneId === ticket.laneId
  const override = overridesCurrentLane ? undefined : ticket.moveToLaneId
  return override ?? lane?.nextLaneId
}

// The lane a ticket LEFT decides: its agent did the work and moved the ticket.
// Tickets new in nextBoard have no previous lane, so they never hand off.
export const fullAutoHandoffs = (previousBoard: ProjectBoard, nextBoard: ProjectBoard): FullAutoHandoff[] => {
  const previousLaneIdByTicketId = new Map(previousBoard.tickets.map((ticket) => [ticket.id, ticket.laneId]))
  const handoffs: FullAutoHandoff[] = []
  for (const ticket of nextBoard.tickets) {
    const previousLaneId = previousLaneIdByTicketId.get(ticket.id)
    if (previousLaneId === undefined || previousLaneId === ticket.laneId) continue
    if (ticket.laneId === UNASSIGNED_LANE_ID) continue
    const fromLane = boardLaneById(previousBoard, previousLaneId)
    const toLane = boardLaneById(nextBoard, ticket.laneId)
    if (!fromLane || !toLane) continue
    if (!isFullAuto(ticket, fromLane) || !laneMayHaveAgentWork(toLane)) continue
    handoffs.push({ ticket, fromLane, toLane })
  }
  return handoffs
}

export const moveRulesList = (ticket: Pick<Ticket, 'moveRules'>): string[] => promptRules(ticket.moveRules ?? '')

// Checklist AND rules. An empty checklist passes only alongside rules, so a
// bare ticket keeps completing the old way: only a successful ▶ Run does it.
export const moveGatePasses = (ticket: Ticket | undefined): boolean => {
  if (!ticket) return false
  const hasRules = moveRulesList(ticket).length > 0
  const checklist = ticket.checklist ?? []
  const allItemsDone = checklist.every((item) => item.done)
  const checklistPasses = allItemsDone && (checklist.length > 0 || hasRules)
  return checklistPasses && moveRulesPass(ticket)
}

const moveRulesPass = (ticket: Ticket): boolean => {
  const hasRules = moveRulesList(ticket).length > 0
  return !hasRules || ticket.moveRulesPassedLaneId === ticket.laneId
}

// The lane a ticket is ready to move to, for the card label. With rules the gate
// is read live: the pass is lane-scoped so it can't go stale, and an agent's
// sqlite3 confirm shows after the poll. Without rules the checklist alone stays
// all-done after a move, so only a completion stamped in this lane counts.
export const isReadyToMove = (ticket: Ticket, board: ProjectBoard): string | undefined => {
  const currentLane = boardLaneById(board, ticket.laneId)
  const targetLaneId = effectiveNextLaneId(ticket, currentLane)
  if (!targetLaneId || targetLaneId === ticket.laneId) return undefined
  if (!boardLaneById(board, targetLaneId)) return undefined
  const hasRules = moveRulesList(ticket).length > 0
  const ready = hasRules ? moveGatePasses(ticket) : ticket.readyLaneId === ticket.laneId
  return ready ? targetLaneId : undefined
}

// A rules pass vouches for one lane and one set of rules, and a ready stamp for
// one lane. Any lane change (drag, outside write) or rules edit voids them, so
// dragging a ticket back can't revive a pass nobody re-checked.
const withoutStaleConfirmations = (ticket: Ticket, previousTicket: Ticket | undefined): Ticket => {
  if (!previousTicket) return ticket
  const laneChanged = previousTicket.laneId !== ticket.laneId
  const rulesChanged = (previousTicket.moveRules ?? '') !== (ticket.moveRules ?? '')
  const clearsPass = (laneChanged || rulesChanged) && ticket.moveRulesPassedLaneId !== undefined
  const clearsStamp = laneChanged && ticket.readyLaneId !== undefined
  if (!clearsPass && !clearsStamp) return ticket
  const cleared = { ...ticket }
  if (clearsPass) cleared.moveRulesPassedLaneId = undefined
  if (clearsStamp) cleared.readyLaneId = undefined
  return cleared
}

export interface CompletionMove {
  ticket: Ticket
  toLane: SwimLane
}

// Completed = the move gate (checklist + rules) just started passing, or the
// caller saw it finish another way (a successful ▶ Run, passed in
// alsoCompletedIds; with rules, only while they pass). A transition, not a
// state: a ticket already passing in previousBoard stays put. An unarmed
// completion is stamped as readyLaneId for the card label instead, and cleared
// once the gate stops passing. Every completed ticket with Next Lane armed is
// disarmed, even when it is already in its target lane or that lane is gone,
// so a later re-completion never moves it.
export const completionMoves = (
  previousBoard: ProjectBoard,
  nextBoard: ProjectBoard,
  alsoCompletedIds: string[] = [],
  at = new Date().toISOString()
): { board: ProjectBoard; moves: CompletionMove[] } => {
  const previousTicketById = new Map(previousBoard.tickets.map((ticket) => [ticket.id, ticket]))
  const isJustCompleted = (ticket: Ticket) => {
    const previousTicket = previousTicketById.get(ticket.id)
    const gatePassesNow = moveGatePasses(ticket)
    const gateJustPassed = gatePassesNow && !moveGatePasses(previousTicket)
    const hasRules = moveRulesList(ticket).length > 0
    const runCompleted = alsoCompletedIds.includes(ticket.id) && (!hasRules || gatePassesNow)
    return gateJustPassed || runCompleted
  }
  const gateJustFailed = (ticket: Ticket) =>
    !moveGatePasses(ticket) && moveGatePasses(previousTicketById.get(ticket.id))

  const moves: CompletionMove[] = []
  const tickets = nextBoard.tickets.map((incomingTicket) => {
    const previousTicket = previousTicketById.get(incomingTicket.id)
    let ticket = withoutStaleConfirmations(incomingTicket, previousTicket)
    if (ticket.readyLaneId && gateJustFailed(ticket)) ticket = { ...ticket, readyLaneId: undefined }
    if (ticket !== incomingTicket) ticket = { ...ticket, updatedAt: at }
    const currentLane = boardLaneById(nextBoard, ticket.laneId)
    if (!isJustCompleted(ticket)) return ticket
    if (!ticket.moveOnComplete) {
      if (ticket.readyLaneId === ticket.laneId) return ticket
      return { ...ticket, readyLaneId: ticket.laneId, updatedAt: at }
    }
    const toLaneId = effectiveNextLaneId(ticket, currentLane)
    const toLane = toLaneId ? boardLaneById(nextBoard, toLaneId) : undefined
    const movesLane = toLane !== undefined && toLane.id !== ticket.laneId
    const disarmed = { ...ticket, moveOnComplete: false, updatedAt: at }
    if (!movesLane) return disarmed
    // The override is spent once it lands: from here the ticket inherits its new
    // lane's Next Lane instead of pointing at the lane it already sits in.
    const moved = {
      ...disarmed,
      laneId: toLane.id,
      moveToLaneId: undefined,
      moveRulesPassedLaneId: undefined,
      readyLaneId: undefined
    }
    moves.push({ ticket: moved, toLane })
    return moved
  })
  const anyChanged = tickets.some((ticket, index) => ticket !== nextBoard.tickets[index])
  return { board: anyChanged ? { ...nextBoard, tickets } : nextBoard, moves }
}

export interface GithubIssue {
  number: number
  title: string
  body: string
  htmlUrl: string
}

// GitHub's state_reason: 'completed', 'not_planned', 'duplicate', or null.
export interface GithubClosedIssue extends GithubIssue {
  stateReason: string | null
}

export interface GithubIssueLists {
  open: GithubIssue[]
  closed: GithubClosedIssue[]
}

export interface ProjectBoard {
  lanes: SwimLane[]
  tickets: Ticket[]
  // The unassigned column's own config. Held apart from `lanes` so the column
  // can carry an agent prompt like any other lane while staying undeletable —
  // it is the fallback every orphaned ticket lands in.
  unassignedLane?: SwimLane
  // Read-only here: written only through the workflow:* channels, never diffed.
  workflows?: WorkflowSummary[]
  activeWorkflowId?: string
}

export interface WorkflowSummary {
  id: string
  name: string
}

export interface LaneStoreEntry {
  id: string
  laneId: string
  originProjectPath: string
  name: string
  createdAt: string
  updatedAt: string
}

// A board that never swapped or created a workflow has no workflow rows; it is
// shown as this one, and the first swap or create stores it under this id.
export const DEFAULT_WORKFLOW_ID = 'default'
export const DEFAULT_WORKFLOW_NAME = 'Development Workflow'

export const workflowNameProblem = (name: string, existing: WorkflowSummary[]): string => {
  const trimmedName = name.trim()
  if (!trimmedName) return 'Name the workflow.'
  const lowerName = trimmedName.toLowerCase()
  const nameTaken = existing.some((workflow) => workflow.name.toLowerCase() === lowerName)
  if (nameTaken) return 'A workflow with that name already exists.'
  return ''
}

export const boardWorkflows = (board: ProjectBoard): WorkflowSummary[] =>
  board.workflows?.length ? board.workflows : [{ id: DEFAULT_WORKFLOW_ID, name: DEFAULT_WORKFLOW_NAME }]

export const activeWorkflow = (board: ProjectBoard): WorkflowSummary => {
  const workflows = boardWorkflows(board)
  const activeId = board.activeWorkflowId ?? DEFAULT_WORKFLOW_ID
  return workflows.find((workflow) => workflow.id === activeId) ?? workflows[0]
}

const DEFAULT_LANE_NAMES = ['Idea', 'PRD', 'In Development', 'In PR', 'In Dev', 'In QA', 'In Production']

const laneIdFromName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

// Every lane after the merge to main counts as closed. QA sits between In Dev
// and In Production, so leaving it out would reopen each ticket on its way to ship.
// New boards get these flags; the storage migration seeds the same ids once.
const CLOSING_LANE_NAMES = ['In Dev', 'In QA', 'In Production']
export const SEEDED_CLOSING_LANE_IDS = CLOSING_LANE_NAMES.map(laneIdFromName)

// Tickets with no status live under a lane id that is never stored in
// board.lanes — the board renders it as a virtual column, so it cannot be
// renamed, configured or deleted out from under its tickets.
export const UNASSIGNED_LANE_ID = 'unassigned'
export const UNASSIGNED_LANE_NAME = 'No status'

// Ids are derived from the lane name, never random: a board that has not been
// saved yet is rebuilt on every read, and random ids would hand out a different
// id each time — tickets written against one read would point at lanes that no
// longer exist by the next read.
export const createUnassignedLane = (): SwimLane => ({
  id: UNASSIGNED_LANE_ID,
  name: UNASSIGNED_LANE_NAME,
  agentPrompt: '',
  agentFilePath: ''
})

export const getUnassignedLane = (board: ProjectBoard): SwimLane =>
  board.unassignedLane ?? createUnassignedLane()

// Every column the board renders, in render order: No status is stored apart
// from `lanes` but always shows first.
export const boardLaneColumns = (board: ProjectBoard): SwimLane[] => [getUnassignedLane(board), ...board.lanes]

// Routes a lane edit to wherever that lane lives: the unassigned column is
// stored on its own field, every other lane in `lanes`.
export const updateLaneInBoard = (
  board: ProjectBoard,
  laneId: string,
  patch: Partial<Omit<SwimLane, 'id'>>
): ProjectBoard => {
  if (laneId === UNASSIGNED_LANE_ID) {
    return { ...board, unassignedLane: { ...getUnassignedLane(board), ...patch } }
  }
  return {
    ...board,
    lanes: board.lanes.map((lane) => (lane.id === laneId ? { ...lane, ...patch } : lane))
  }
}

export type LanePlacement =
  | { kind: 'column'; beforeLaneId: string | null }
  | { kind: 'stack'; anchorLaneId: string; side: 'above' | 'below' }

export const laneColumns = (lanes: SwimLane[]): SwimLane[][] => {
  const columns: SwimLane[][] = []
  for (const lane of lanes) {
    const currentColumn = columns.at(-1)
    if (currentColumn && lane.stacksBelowPrevious) currentColumn.push(lane)
    else columns.push([lane])
  }
  return columns
}

const withStackFlag = (lane: SwimLane, stacksBelowPrevious: boolean): SwimLane =>
  Boolean(lane.stacksBelowPrevious) === stacksBelowPrevious ? lane : { ...lane, stacksBelowPrevious }

const isStackedAt = (lanes: SwimLane[], index: number) => index > 0 && Boolean(lanes[index].stacksBelowPrevious)

const lanesWithout = (lanes: SwimLane[], laneId: string): SwimLane[] => {
  const index = lanes.findIndex((lane) => lane.id === laneId)
  const remaining = lanes.filter((lane) => lane.id !== laneId)
  const leavesAsColumnTop = !isStackedAt(lanes, index)
  const successor = remaining[index]
  if (leavesAsColumnTop && successor) remaining[index] = withStackFlag(successor, false)
  return remaining
}

const sameSlot = (placed: SwimLane[], original: SwimLane[], index: number) =>
  placed[index].id === original[index]?.id && isStackedAt(placed, index) === isStackedAt(original, index)

const columnTopIndex = (lanes: SwimLane[], index: number) => {
  let topIndex = index
  while (isStackedAt(lanes, topIndex)) topIndex--
  return topIndex
}

const insertForPlacement = (lanes: SwimLane[], movingLane: SwimLane, placement: LanePlacement): SwimLane[] | null => {
  if (placement.kind === 'column') {
    const anchorIndex = lanes.findIndex((lane) => lane.id === placement.beforeLaneId)
    let insertAt = anchorIndex === -1 ? lanes.length : columnTopIndex(lanes, anchorIndex)
    if (placement.beforeLaneId === UNASSIGNED_LANE_ID) insertAt = 0
    const columnLane = withStackFlag(movingLane, false)
    const displacedColumnTop = lanes[insertAt] && withStackFlag(lanes[insertAt], false)
    const lanesAfter = displacedColumnTop ? [displacedColumnTop, ...lanes.slice(insertAt + 1)] : []
    return [...lanes.slice(0, insertAt), columnLane, ...lanesAfter]
  }
  const anchorIndex = lanes.findIndex((lane) => lane.id === placement.anchorLaneId)
  if (anchorIndex === -1) return null
  if (placement.side === 'below') {
    const stackedLane = withStackFlag(movingLane, true)
    return [...lanes.slice(0, anchorIndex + 1), stackedLane, ...lanes.slice(anchorIndex + 1)]
  }
  const takesAnchorSlot = withStackFlag(movingLane, isStackedAt(lanes, anchorIndex))
  const anchorBelow = withStackFlag(lanes[anchorIndex], true)
  return [...lanes.slice(0, anchorIndex), takesAnchorSlot, anchorBelow, ...lanes.slice(anchorIndex + 1)]
}

// Anchored on a lane id rather than an index: the board view only sees its
// visible lanes, and a hidden lane (e.g. GitHub Issues) would shift any index
// it handed over. An anchor id lands in the same place whatever is hidden.
// Returns the original board when nothing would move, so callers can skip the
// save. No status lives outside `lanes`, so it can neither move nor be passed:
// dropping before it means "first".
export const placeLaneInBoard = (board: ProjectBoard, laneId: string, placement: LanePlacement): ProjectBoard => {
  const movingLane = board.lanes.find((lane) => lane.id === laneId)
  const anchorIsMovingLane = placement.kind === 'stack' && placement.anchorLaneId === laneId
  if (!movingLane || anchorIsMovingLane) return board
  if (placement.kind === 'column' && placement.beforeLaneId === laneId) return board

  const remaining = lanesWithout(board.lanes, laneId)
  const placed = insertForPlacement(remaining, movingLane, placement)
  if (!placed) return board
  const [firstLane] = placed
  if (firstLane) placed[0] = withStackFlag(firstLane, false)

  const unchanged = placed.every((_, index) => sameSlot(placed, board.lanes, index))
  return unchanged ? board : { ...board, lanes: placed }
}

export const lanePlacementIn = (lanes: SwimLane[], laneId: string): LanePlacement => {
  const index = lanes.findIndex((lane) => lane.id === laneId)
  const nextLane = lanes[index + 1]
  if (isStackedAt(lanes, index)) return { kind: 'stack', anchorLaneId: lanes[index - 1].id, side: 'below' }
  if (nextLane?.stacksBelowPrevious) return { kind: 'stack', anchorLaneId: nextLane.id, side: 'above' }
  return { kind: 'column', beforeLaneId: nextLane?.id ?? null }
}

export const createDefaultBoard = (): ProjectBoard => ({
  lanes: DEFAULT_LANE_NAMES.map((name) => ({
    id: laneIdFromName(name),
    name,
    agentPrompt: '',
    agentFilePath: '',
    closesTicket: SEEDED_CLOSING_LANE_IDS.includes(laneIdFromName(name))
  })),
  tickets: []
})

// Comparing against undefined yields false, so tickets saved before numbering
// existed are simply skipped rather than poisoning the result with NaN.
const highestTicketNumber = (tickets: Ticket[]) =>
  tickets.reduce((highest, ticket) => (ticket.number > highest ? ticket.number : highest), 0)

export const nextTicketNumber = (board: ProjectBoard) => highestTicketNumber(board.tickets) + 1

// Repairs a board on read: tickets whose lane no longer exists fall back to the
// unassigned column rather than rendering nowhere, and tickets saved before
// numbers existed are backfilled. Saving afterwards persists the number repair;
// the lane fallback is display-only (see keepParkedLaneIds).
export const normalizeBoard = (board: ProjectBoard): ProjectBoard => {
  const knownLaneIds = new Set([...board.lanes.map((lane) => lane.id), UNASSIGNED_LANE_ID])
  const hasOrphans = board.tickets.some((ticket) => !knownLaneIds.has(ticket.laneId))
  const hasUnnumbered = board.tickets.some((ticket) => !(ticket.number > 0))
  if (!hasOrphans && !hasUnnumbered) return board

  let numberToAssign = nextTicketNumber(board)
  const tickets = board.tickets.map((ticket) => {
    const laneId = knownLaneIds.has(ticket.laneId) ? ticket.laneId : UNASSIGNED_LANE_ID
    const number = ticket.number > 0 ? ticket.number : numberToAssign++
    if (laneId === ticket.laneId && number === ticket.number) return ticket
    return { ...ticket, laneId, number }
  })
  return { ...board, tickets }
}

// A ticket whose lane belongs to another workflow is parked: it shows in No
// status, but keeps its stored lane so swapping back puts it where it was.
// Undoes normalizeBoard's fallback on an edited board before it is written,
// for every ticket the edit itself left in No status.
export const keepParkedLaneIds = (stored: ProjectBoard | undefined, edited: ProjectBoard): ProjectBoard => {
  if (!stored) return edited
  const storedLaneIds = new Set([...stored.lanes.map((lane) => lane.id), UNASSIGNED_LANE_ID])
  const parkedTickets = stored.tickets.filter((ticket) => !storedLaneIds.has(ticket.laneId))
  const parkedLaneById = new Map(parkedTickets.map((ticket) => [ticket.id, ticket.laneId]))
  if (parkedLaneById.size === 0) return edited
  const tickets = edited.tickets.map((ticket) => {
    const parkedLaneId = parkedLaneById.get(ticket.id)
    const isStillParked = parkedLaneId !== undefined && ticket.laneId === UNASSIGNED_LANE_ID
    return isStillParked ? { ...ticket, laneId: parkedLaneId } : ticket
  })
  return { ...edited, tickets }
}

export const addTicketToBoard = (
  board: ProjectBoard,
  input: { id?: string; laneId: string; title: string; description: string; moveToLaneId?: string; moveOnComplete?: boolean }
): ProjectBoard => {
  const { id = crypto.randomUUID(), ...fields } = input
  const ticket = { id, number: nextTicketNumber(board), createdAt: new Date().toISOString(), ...fields }
  return { ...board, tickets: [...board.tickets, ticket] }
}

const cloneTitleOf = (ticket: Pick<Ticket, 'number' | 'title'>) => `CLONE OF T#${ticket.number} ${ticket.title.trim()}`

export const cloneTicketOnBoard = (
  board: ProjectBoard,
  sourceId: string,
  cloneId: string,
  storedLaneId?: string
): ProjectBoard => {
  const source = board.tickets.find((ticket) => ticket.id === sourceId)
  if (!source) return board
  const {
    updatedAt,
    branchName,
    worktreePath,
    pullRequestUrl,
    pullRequestState,
    pullRequestMergedAt,
    agentRun,
    externalId,
    images,
    moveRulesPassedLaneId,
    readyLaneId,
    ...copiedFields
  } = source
  const clone: Ticket = {
    ...copiedFields,
    ...(copiedFields.labels && { labels: [...copiedFields.labels] }),
    ...(copiedFields.checklist && { checklist: copiedFields.checklist.map((item) => ({ ...item })) }),
    ...(copiedFields.externalLinks && { externalLinks: [...copiedFields.externalLinks] }),
    id: cloneId,
    laneId: storedLaneId ?? source.laneId,
    number: nextTicketNumber(board),
    createdAt: new Date().toISOString(),
    title: cloneTitleOf(source),
    moveOnComplete: false
  }
  return { ...board, tickets: [...board.tickets, clone] }
}

export const getBoard = (state: ProjectTrackerState, projectPath: string): ProjectBoard =>
  normalizeBoard(state.boards?.[projectPath] ?? createDefaultBoard())

// Deleting a lane never deletes work: its tickets move to the unassigned column,
// which always exists, so this holds even when the last lane is removed.
// Tickets and lanes whose Next Lane was the deleted lane lose that target. A
// ticket whose resolved Next Lane changes is disarmed: it never starts moving
// to a lane the user didn't pick (e.g. the No status lane's default).
const withoutLane = (ticket: Ticket, laneId: string): Ticket => {
  const laneFixed = ticket.laneId === laneId ? { ...ticket, laneId: UNASSIGNED_LANE_ID } : ticket
  if (ticket.moveToLaneId !== laneId) return laneFixed
  return { ...laneFixed, moveToLaneId: undefined }
}

const withoutNextLane = (lane: SwimLane, laneId: string): SwimLane =>
  lane.nextLaneId === laneId ? { ...lane, nextLaneId: undefined } : lane

export const removeLaneFromBoard = (board: ProjectBoard, laneId: string): ProjectBoard => {
  const lanes = lanesWithout(board.lanes, laneId).map((lane) => withoutNextLane(lane, laneId))
  const laneBoard: ProjectBoard = {
    ...board,
    lanes,
    ...(board.unassignedLane && { unassignedLane: withoutNextLane(board.unassignedLane, laneId) })
  }
  // Another workflow may still hold this lane, so with several workflows its
  // tickets are parked like on a swap: No status now, back in it on swap back.
  const parksTickets = boardWorkflows(board).length > 1
  const tickets = board.tickets.map((ticket) => {
    const targetBefore = effectiveNextLaneId(ticket, boardLaneById(board, ticket.laneId))
    const fixed = parksTickets ? ticket : withoutLane(ticket, laneId)
    const targetAfter = effectiveNextLaneId(fixed, boardLaneById(laneBoard, fixed.laneId))
    return targetAfter === targetBefore ? fixed : { ...fixed, moveOnComplete: false }
  })
  return { ...laneBoard, tickets }
}

export const githubIssueExternalId = (issue: GithubIssue) => `github:${issue.number}`

export const GITHUB_IMPORT_LANE_ID = 'github-issues'
export const GITHUB_IMPORT_LANE_NAME = 'GitHub Issues'

// Where tickets closed as completed on GitHub go: the rightmost lane that closes tickets.
export const productionLane = (board: ProjectBoard): SwimLane | undefined =>
  [...board.lanes].reverse().find((lane) => lane.closesTicket)

const hasLocalWork = (ticket: Ticket) => Boolean(ticket.worktreePath || ticket.pullRequestUrl)

export interface GithubSyncResult {
  board: ProjectBoard
  added: number
  moved: number
  removed: number
  keptWithWork: number
}

// Kept-with-work tickets don't count: nothing on the board changed for them.
export const githubSyncChangeCount = (result: GithubSyncResult) => result.added + result.moved + result.removed

// A GitHub issue carries no swim-lane status, so imports land in a dedicated
// lane at the far left instead of guessing. Already-imported tickets keep every
// local edit; only GitHub's closed state reaches them: completed → production
// lane, closed for any other reason → removed unless the ticket has local work.
// Open or unlisted issues leave their ticket untouched.
export const syncGithubIssuesToBoard = (board: ProjectBoard, issues: GithubIssueLists): GithubSyncResult => {
  const closedById = new Map(issues.closed.map((issue) => [githubIssueExternalId(issue), issue]))
  const targetLane = productionLane(board)
  const movedAt = new Date().toISOString()
  let moved = 0
  let removed = 0
  let keptWithWork = 0

  const syncedTickets: Ticket[] = []
  for (const ticket of board.tickets) {
    const closedIssue = ticket.externalId ? closedById.get(ticket.externalId) : undefined
    if (!closedIssue) {
      syncedTickets.push(ticket)
      continue
    }
    const isCompleted = closedIssue.stateReason === 'completed'
    if (isCompleted) {
      const shouldMove = targetLane !== undefined && ticket.laneId !== targetLane.id
      if (shouldMove) moved += 1
      syncedTickets.push(shouldMove ? { ...ticket, laneId: targetLane.id, updatedAt: movedAt } : ticket)
      continue
    }
    if (hasLocalWork(ticket)) {
      keptWithWork += 1
      syncedTickets.push(ticket)
      continue
    }
    removed += 1
  }

  const importedIds = new Set(board.tickets.map((ticket) => ticket.externalId).filter(Boolean))
  const newIssues = issues.open.filter((issue) => !importedIds.has(githubIssueExternalId(issue)))
  // ponytail: no new issues → no import lane, so a sync-only pull doesn't add an empty lane.
  const importLaneExists = board.lanes.some((lane) => lane.id === GITHUB_IMPORT_LANE_ID)
  const needsImportLane = newIssues.length > 0 && !importLaneExists
  const importLane: SwimLane = { id: GITHUB_IMPORT_LANE_ID, name: GITHUB_IMPORT_LANE_NAME, agentPrompt: '', agentFilePath: '' }
  const lanes = needsImportLane ? insertForPlacement(board.lanes, importLane, { kind: 'column', beforeLaneId: UNASSIGNED_LANE_ID }) ?? board.lanes : board.lanes

  const createdAt = new Date().toISOString()
  const firstNumber = nextTicketNumber(board)
  const newTickets: Ticket[] = newIssues.map((issue, index) => ({
    id: crypto.randomUUID(),
    number: firstNumber + index,
    laneId: GITHUB_IMPORT_LANE_ID,
    title: issue.title,
    description: issue.body,
    createdAt,
    externalId: githubIssueExternalId(issue),
    externalUrl: issue.htmlUrl
  }))

  return {
    board: { ...board, lanes, tickets: [...syncedTickets, ...newTickets] },
    added: newTickets.length,
    moved,
    removed,
    keptWithWork
  }
}

// Closed issues older than every imported ticket can't match one, so the closed
// fetch starts there. Undefined means nothing is imported and the fetch is skipped.
export const oldestImportedCreatedAt = (board: ProjectBoard): string | undefined => {
  const importedCreatedAts = board.tickets
    .filter((ticket) => ticket.externalId?.startsWith('github:'))
    .map((ticket) => ticket.createdAt)
  // ISO-8601 UTC strings sort chronologically.
  return importedCreatedAts.sort()[0]
}

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

interface GithubSyncNoticeContext {
  openCount: number
  productionLaneName: string
  projectName: string
}

// Names the project, since the banner can show while another board is open.
export const githubSyncNotice = (result: GithubSyncResult, context: GithubSyncNoticeContext): string => {
  const skipped = context.openCount - result.added
  const skippedNote = skipped > 0 ? ` (${skipped} already on the board)` : ''
  const nothingChanged = githubSyncChangeCount(result) === 0
  const showsImport = result.added > 0 || nothingChanged
  const parts = [
    showsImport ? `Imported ${plural(result.added, 'issue')} into ${context.projectName}${skippedNote}` : '',
    result.moved > 0 ? `moved ${result.moved} to ${context.productionLaneName}` : '',
    result.removed > 0 ? `removed ${result.removed} closed` : '',
    result.keptWithWork > 0 ? `kept ${result.keptWithWork} closed with local work` : ''
  ].filter(Boolean)
  const sentence = parts.join(', ')
  const capitalized = `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
  return showsImport ? capitalized : `${context.projectName}: ${capitalized}`
}

// What a ticket card can show on the board. Ids are persisted, so renaming one
// silently drops that field from every saved preference — add, never rename.
export const TICKET_CARD_FIELDS = [
  { id: 'number', label: 'Ticket number' },
  { id: 'description', label: 'Description' },
  { id: 'assignee', label: 'Assignee' },
  { id: 'labels', label: 'Labels' },
  { id: 'checklist', label: 'Checklist progress' },
  { id: 'branch', label: 'Branch' },
  { id: 'worktree', label: 'Worktree' },
  { id: 'pullRequest', label: 'GitHub PR' },
  { id: 'version', label: 'Semantic version' }
] as const

export type TicketCardField = (typeof TICKET_CARD_FIELDS)[number]['id']

export const BOARD_FILTER_CONTROLS = [
  { id: 'query', label: 'Ticket filter box' },
  { id: 'lanes', label: 'Swim lane filter' },
  { id: 'mine', label: 'Assigned to me' },
  { id: 'noStatus', label: 'No status toggle' },
  { id: 'githubIssues', label: 'GitHub Issues toggle' }
] as const

export type BoardFilterControl = (typeof BOARD_FILTER_CONTROLS)[number]['id']

// Display-only: hiding a field here never changes what the agent prompt sends.
export const TICKET_MODAL_FIELDS = [
  { id: 'status', label: 'Status', section: 'details' },
  { id: 'assignee', label: 'Assignee', section: 'details' },
  { id: 'description', label: 'Description', section: 'details' },
  { id: 'labels', label: 'Labels', section: 'details' },
  { id: 'version', label: 'Version', section: 'details' },
  { id: 'branch', label: 'Branch', section: 'git' },
  { id: 'worktree', label: 'Worktree', section: 'git' },
  { id: 'pullRequest', label: 'Merge Request', section: 'git' },
  { id: 'externalLinks', label: 'External Links', section: 'links' },
  { id: 'images', label: 'Images', section: 'links' },
  { id: 'checklist', label: 'Checklist', section: 'checklist' },
  { id: 'agent', label: 'Agent', section: 'agent' },
  { id: 'model', label: 'Model', section: 'agent' },
  { id: 'fullAuto', label: 'Full auto', section: 'agent' },
  { id: 'nextLane', label: 'Next Lane', section: 'agent' },
  { id: 'lastAgentRun', label: 'Last agent run', section: 'agent' }
] as const

export type TicketModalField = (typeof TICKET_MODAL_FIELDS)[number]['id']
export type TicketModalSection = (typeof TICKET_MODAL_FIELDS)[number]['section']

// Display-only, like TICKET_MODAL_FIELDS: a hidden lane setting keeps its value
// and the agent still gets it. The lane name always shows.
export const LANE_MODAL_FIELDS = [
  { id: 'agentPrompt', label: 'Agent prompt', section: 'agent' },
  { id: 'agentFile', label: 'Agent markdown file', section: 'agent' },
  { id: 'output', label: 'Output', section: 'agent' },
  { id: 'orchestratorPrompt', label: 'Orchestrator prompt', section: 'orchestrator' },
  { id: 'orchestratorFile', label: 'Agent Orchestrator markdown file', section: 'orchestrator' },
  { id: 'orchestratorPoll', label: 'Orchestrator poll', section: 'orchestrator' },
  { id: 'orchestratorAgent', label: 'Orchestrator agent', section: 'orchestrator' },
  { id: 'orchestratorModel', label: 'Orchestrator model', section: 'orchestrator' },
  { id: 'autoRunAgent', label: 'Agent', section: 'autoRun' },
  { id: 'autoRunShell', label: 'Shell', section: 'autoRun' },
  { id: 'autoRunModel', label: 'Model', section: 'autoRun' },
  { id: 'worktrees', label: 'Worktree and branch per ticket', section: 'autoRun' },
  { id: 'fullAuto', label: 'Full auto', section: 'autoRun' },
  { id: 'nextLane', label: 'Next Lane', section: 'autoRun' },
  { id: 'agentSetsVersion', label: 'Agent sets semantic version', section: 'autoRun' },
  { id: 'closesTicket', label: 'Counts as closed', section: 'autoRun' }
] as const

export type LaneModalField = (typeof LANE_MODAL_FIELDS)[number]['id']
export type LaneModalSection = (typeof LANE_MODAL_FIELDS)[number]['section']

// A card is too narrow for a full path; the last segment is what tells
// sibling worktrees apart.
export const worktreeFolderName = (worktreePath: string) => {
  const segments = worktreePath.split('/').filter(Boolean)
  return segments.at(-1) ?? worktreePath
}

// A scheme-less href would resolve against the app's own origin instead of
// opening in the OS browser, so only absolute http(s) URLs become links.
export const isWebUrl = (url: string | undefined): url is string => /^https?:\/\//.test(url ?? '')

// GitHub PR URLs end in /pull/<number>; anything else still gets a link, just
// without the number.
export const pullRequestNumber = (pullRequestUrl: string): number | undefined => {
  const pullNumber = pullRequestUrl.match(/\/pull\/(\d+)/)?.[1]
  return pullNumber ? Number(pullNumber) : undefined
}

export const pullRequestLabel = (pullRequestUrl: string) => {
  const pullNumber = pullRequestNumber(pullRequestUrl)
  return pullNumber ? `PR #${pullNumber}` : 'PR'
}

export type PullRequestState = 'open' | 'draft' | 'merged' | 'closed'

export interface PullRequestStatus {
  url: string
  number: number
  state: PullRequestState
  mergedAt?: string
}

// The slice of GitHub's pull request payload the status is read from.
export interface GithubPullRequest {
  html_url: string
  number: number
  state: 'open' | 'closed'
  draft?: boolean
  merged_at?: string | null
  head?: { ref: string }
}

// GitHub reports a merged PR as state "closed"; merged_at is what tells the two
// apart. Draft only means something while the PR is still open.
const pullRequestStateOf = (pullRequest: GithubPullRequest): PullRequestState => {
  if (pullRequest.merged_at) return 'merged'
  if (pullRequest.state === 'closed') return 'closed'
  return pullRequest.draft ? 'draft' : 'open'
}

export const toPullRequestStatus = (pullRequest: GithubPullRequest): PullRequestStatus => ({
  url: pullRequest.html_url,
  number: pullRequest.number,
  state: pullRequestStateOf(pullRequest),
  mergedAt: pullRequest.merged_at ?? undefined
})

const PULL_REQUEST_STATE_LABELS: Record<PullRequestState, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed'
}

export const pullRequestStatusLabel = (state: PullRequestState | undefined) =>
  state ? PULL_REQUEST_STATE_LABELS[state] : 'No merge request'

// Only a merge is final: a closed PR can be reopened, or replaced by a new PR
// from the same branch.
export const isPullRequestSettled = (state: PullRequestState | undefined) => state === 'merged'

export const GITHUB_UNREACHABLE_MESSAGE = 'Offline Mode'

// Matched by substring because IPC rewraps main-process errors as
// "Error invoking remote method '…': Error: <message>".
export const isGithubUnreachableError = (error: unknown) =>
  error instanceof Error && error.message.includes(GITHUB_UNREACHABLE_MESSAGE)

// What a GitHub failure shows the user: offline collapses to the bare label,
// without the IPC wrapper text around it.
export const githubErrorMessage = (error: unknown) => {
  if (isGithubUnreachableError(error)) return GITHUB_UNREACHABLE_MESSAGE
  return error instanceof Error ? error.message : String(error)
}

export const DEFAULT_LANE_WIDTH = 260
export const MIN_LANE_WIDTH = 200
export const MAX_LANE_WIDTH = 900

// How one person looks at a shared board: column widths, which columns are
// collapsed away, what a card shows. Kept out of ProjectBoard because none of it
// is the work itself — two people can view the same board differently.
export interface BoardPreferences {
  laneWidths: Record<string, number>
  hiddenLaneIds: string[]
  cardFields: TicketCardField[]
  // Every card field that existed when these preferences were saved. A field
  // missing from it shipped later, so it starts shown rather than looking
  // switched off.
  knownCardFields?: TicketCardField[]
  // The hidden list, not the shown one, so modal fields added later show by default.
  hiddenModalFields: TicketModalField[]
  // Lane settings modal fields hidden in every lane (Display modal). Hidden list
  // for the same reason as hiddenModalFields.
  hiddenLaneModalFields: LaneModalField[]
  // laneId → lane settings fields hidden in that lane only, on top of
  // hiddenLaneModalFields (the eye button in that lane's settings).
  hiddenLaneModalFieldsByLane: Record<string, LaneModalField[]>
  hiddenFilterControls: BoardFilterControl[]
}

const ALL_CARD_FIELDS = TICKET_CARD_FIELDS.map((field) => field.id)

// ponytail: the card fields that shipped before knownCardFields was recorded.
const CARD_FIELDS_BEFORE_TRACKING: TicketCardField[] = [
  'number',
  'description',
  'assignee',
  'labels',
  'checklist',
  'branch'
]

export const createDefaultBoardPreferences = (): BoardPreferences => ({
  laneWidths: {},
  hiddenLaneIds: [],
  cardFields: [...ALL_CARD_FIELDS],
  knownCardFields: [...ALL_CARD_FIELDS],
  hiddenModalFields: [],
  hiddenLaneModalFields: [],
  hiddenLaneModalFieldsByLane: {},
  hiddenFilterControls: []
})

// Spread over the defaults rather than returned as-is, so preferences saved
// before a field existed read back complete instead of undefined.
export const getBoardPreferences = (state: ProjectTrackerState, projectPath: string): BoardPreferences => {
  const saved = state.boardPreferences?.[projectPath]
  const preferences = { ...createDefaultBoardPreferences(), ...saved }
  if (!saved?.cardFields) return preferences

  const knownWhenSaved = saved.knownCardFields ?? CARD_FIELDS_BEFORE_TRACKING
  const fieldsAddedSinceSave = ALL_CARD_FIELDS.filter((field) => !knownWhenSaved.includes(field))
  return {
    ...preferences,
    cardFields: [...saved.cardFields, ...fieldsAddedSinceSave],
    knownCardFields: [...ALL_CARD_FIELDS]
  }
}

export const clampLaneWidth = (width: number) =>
  Math.min(MAX_LANE_WIDTH, Math.max(MIN_LANE_WIDTH, Math.round(width)))

const toggleInList = <T>(values: T[], value: T): T[] =>
  values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]

export const toggleHiddenLane = (preferences: BoardPreferences, laneId: string): BoardPreferences => ({
  ...preferences,
  hiddenLaneIds: toggleInList(preferences.hiddenLaneIds, laneId)
})

export const toggleCardField = (preferences: BoardPreferences, field: TicketCardField): BoardPreferences => ({
  ...preferences,
  cardFields: toggleInList(preferences.cardFields, field)
})

export const toggleModalField = (preferences: BoardPreferences, field: TicketModalField): BoardPreferences => ({
  ...preferences,
  hiddenModalFields: toggleInList(preferences.hiddenModalFields, field)
})

export const toggleFilterControl = (
  preferences: BoardPreferences,
  control: BoardFilterControl
): BoardPreferences => ({
  ...preferences,
  hiddenFilterControls: toggleInList(preferences.hiddenFilterControls, control)
})

export const toggleLaneModalField = (preferences: BoardPreferences, field: LaneModalField): BoardPreferences => ({
  ...preferences,
  hiddenLaneModalFields: toggleInList(preferences.hiddenLaneModalFields, field)
})

export const toggleLaneModalFieldInLane = (
  preferences: BoardPreferences,
  laneId: string,
  field: LaneModalField
): BoardPreferences => {
  const hiddenInLane = preferences.hiddenLaneModalFieldsByLane[laneId] ?? []
  const nextHiddenInLane = toggleInList(hiddenInLane, field)
  const hiddenLaneModalFieldsByLane = { ...preferences.hiddenLaneModalFieldsByLane, [laneId]: nextHiddenInLane }
  return { ...preferences, hiddenLaneModalFieldsByLane }
}

export const setLaneWidth = (
  preferences: BoardPreferences,
  laneId: string,
  width: number
): BoardPreferences => ({
  ...preferences,
  laneWidths: { ...preferences.laneWidths, [laneId]: clampLaneWidth(width) }
})

// Each lane decides on its own: checked tickets in this set narrow the run to
// just those; with none checked here the whole set runs, whatever is checked
// in other lanes.
export const ticketsToRun = (tickets: Ticket[], selectedTicketIds: ReadonlySet<string>): Ticket[] => {
  const selectedTickets = tickets.filter((ticket) => selectedTicketIds.has(ticket.id))
  const nothingSelectedHere = selectedTickets.length === 0
  return nothingSelectedHere ? tickets : selectedTickets
}

// Two agents on one ticket race each other (#121: one merged while the
// other's review ran). A checked ticket still runs: that is how a stale
// `running` record from a closed tab gets overridden.
export const splitRunnable = (
  tickets: Ticket[],
  laneId: string,
  checkedTicketIds: ReadonlySet<string> = new Set()
): { runnable: Ticket[]; skipped: Ticket[] } => {
  const isAlreadyRunningHere = (ticket: Ticket) =>
    ticket.agentRun?.status === 'running' && ticket.agentRun.laneId === laneId && !checkedTicketIds.has(ticket.id)
  const skipped = tickets.filter(isAlreadyRunningHere)
  const runnable = tickets.filter((ticket) => !isAlreadyRunningHere(ticket))
  return { runnable, skipped }
}

export const skippedRunsNotice = (skipped: Ticket[], laneName: string): string | null => {
  if (skipped.length === 0) return null
  const ticketNumbers = skipped.map((ticket) => `#${ticket.number}`).join(', ')
  return `Skipped ${ticketNumbers}: agent already running in ${laneName}`
}

export const joinNotices = (...notices: (string | null)[]): string | null => {
  const shown = notices.filter((notice): notice is string => Boolean(notice))
  return shown.length > 0 ? shown.join(' ') : null
}

// Dragging a checked card carries every checked ticket the user can see;
// dragging an unchecked one carries just that card.
export const carriedTickets = (
  draggedTicketId: string,
  selectedTicketIds: ReadonlySet<string>,
  visibleTickets: Ticket[]
): Ticket[] => {
  const draggedIsSelected = selectedTicketIds.has(draggedTicketId)
  const isCarried = (ticket: Ticket) =>
    draggedIsSelected ? selectedTicketIds.has(ticket.id) : ticket.id === draggedTicketId
  return visibleTickets.filter(isCarried)
}

export const carriedTicketIds = (
  draggedTicketId: string,
  selectedTicketIds: ReadonlySet<string>,
  visibleTickets: Ticket[]
): string[] => carriedTickets(draggedTicketId, selectedTicketIds, visibleTickets).map((ticket) => ticket.id)

// Per-entity patches cross IPC as JSON, which drops undefined keys, so an
// explicit clear travels as null.
export type Clearable<T> = { [K in keyof T]?: T[K] | null }
export type TicketWritePatch = Clearable<Omit<Ticket, 'id' | 'number' | 'createdAt'>>
export type LaneWritePatch = Clearable<Omit<SwimLane, 'id'>>
export type ProjectWritePatch = Partial<Pick<ProjectRecord, 'notes' | 'priority' | 'status'>>

// One per-entity write. The store turns a board edit into a list of these and
// sends each over its own IPC channel instead of shipping the whole state.
export type BoardWrite =
  | { kind: 'lane:create'; lane: SwimLane }
  | { kind: 'lane:update'; laneId: string; patch: Partial<Omit<SwimLane, 'id'>> }
  | { kind: 'ticket:create'; ticket: Ticket }
  | { kind: 'ticket:update'; id: string; patch: Partial<Omit<Ticket, 'id' | 'number' | 'createdAt'>> }
  | { kind: 'lane:reorder'; laneIds: string[] }
  | { kind: 'ticket:delete'; id: string }
  | { kind: 'lane:delete'; laneId: string }

// Key order differs between objects read from the database and objects the
// renderer rebuilt with a spread, so values are compared with sorted keys.
const canonicalJson = (value: unknown) =>
  JSON.stringify(value, (_key, nested: unknown) => {
    const isPlainObject = nested !== null && typeof nested === 'object' && !Array.isArray(nested)
    if (!isPlainObject) return nested
    const sortedEntries = Object.entries(nested).sort(([left], [right]) => left.localeCompare(right))
    return Object.fromEntries(sortedEntries)
  })
export const sameRow = (left: unknown, right: unknown) => canonicalJson(left) === canonicalJson(right)

// Keys present on either side whose values differ; a key now absent stays in
// the result as undefined, which is how a cleared field is written.
export const changedFields = <T extends object>(next: T, previous: T): Partial<T> => {
  const nextRecord = next as Record<string, unknown>
  const previousRecord = previous as Record<string, unknown>
  const allKeys = new Set([...Object.keys(nextRecord), ...Object.keys(previousRecord)])
  const changedKeys = [...allKeys].filter((key) => !sameRow(nextRecord[key], previousRecord[key]))
  const changedEntries = changedKeys.map((key) => [key, nextRecord[key]])
  return Object.fromEntries(changedEntries) as Partial<T>
}

// Listed ids first, in the given order, then every other stored id in its old
// order. Shared by the repository's lane reorder and the browser fallback.
export const orderedIds = (storedIds: string[], listedIds: string[]) => {
  const listed = listedIds.filter((laneId) => storedIds.includes(laneId))
  const unlisted = storedIds.filter((laneId) => !listedIds.includes(laneId))
  return [...listed, ...unlisted]
}

const isEmptyPatch = (patch: object) => Object.keys(patch).length === 0

// Order matters: lanes exist before tickets point at them, and deletes come
// last so a removed lane's tickets have already moved out. A ticket patch
// always carries updatedAt, so the repository keeps this window's value
// (marking a run seen stays unstamped) instead of stamping its own.
export const boardWrites = (before: ProjectBoard, after: ProjectBoard): BoardWrite[] => {
  const beforeLaneById = new Map(before.lanes.map((lane) => [lane.id, lane]))
  const afterLaneIds = new Set(after.lanes.map((lane) => lane.id))
  const beforeTicketById = new Map(before.tickets.map((ticket) => [ticket.id, ticket]))
  const afterTicketIds = new Set(after.tickets.map((ticket) => ticket.id))

  const createdLanes = after.lanes.filter((lane) => !beforeLaneById.has(lane.id))
  const laneCreates: BoardWrite[] = createdLanes.map((lane) => ({ kind: 'lane:create', lane }))

  const laneUpdates: BoardWrite[] = []
  for (const lane of after.lanes) {
    const previous = beforeLaneById.get(lane.id)
    if (!previous) continue
    const { id: _id, ...patch } = changedFields(lane, previous)
    if (!isEmptyPatch(patch)) laneUpdates.push({ kind: 'lane:update', laneId: lane.id, patch })
  }
  if (after.unassignedLane) {
    const previous = before.unassignedLane ?? createUnassignedLane()
    const { id: _id, ...patch } = changedFields(after.unassignedLane, previous)
    if (!isEmptyPatch(patch)) laneUpdates.push({ kind: 'lane:update', laneId: UNASSIGNED_LANE_ID, patch })
  }

  const ticketCreates: BoardWrite[] = []
  const ticketUpdates: BoardWrite[] = []
  for (const ticket of after.tickets) {
    const previous = beforeTicketById.get(ticket.id)
    if (!previous) {
      ticketCreates.push({ kind: 'ticket:create', ticket })
      continue
    }
    if (ticket === previous) continue
    const { id: _id, number: _number, createdAt: _createdAt, ...patch } = changedFields(ticket, previous)
    if (isEmptyPatch(patch)) continue
    ticketUpdates.push({ kind: 'ticket:update', id: ticket.id, patch: { ...patch, updatedAt: ticket.updatedAt } })
  }

  // Creates are appended last, so that is the order the store would hold
  // without a reorder.
  const orderAfterCreates = [...before.lanes.map((lane) => lane.id), ...createdLanes.map((lane) => lane.id)]
  const expectedOrder = orderAfterCreates.filter((laneId) => afterLaneIds.has(laneId))
  const afterOrder = after.lanes.map((lane) => lane.id)
  const orderChanged = afterOrder.some((laneId, index) => laneId !== expectedOrder[index])
  const reorder: BoardWrite[] = orderChanged ? [{ kind: 'lane:reorder', laneIds: afterOrder }] : []

  const ticketDeletes: BoardWrite[] = before.tickets
    .filter((ticket) => !afterTicketIds.has(ticket.id))
    .map((ticket) => ({ kind: 'ticket:delete', id: ticket.id }))
  const laneDeletes: BoardWrite[] = before.lanes
    .filter((lane) => !afterLaneIds.has(lane.id))
    .map((lane) => ({ kind: 'lane:delete', laneId: lane.id }))

  return [...laneCreates, ...laneUpdates, ...ticketCreates, ...ticketUpdates, ...reorder, ...ticketDeletes, ...laneDeletes]
}

export interface LaneTransition {
  from: string
  to: string
  // 'lane' = the source lane's own Next Lane; 'override' = tickets whose own
  // Next Lane differs from their lane's, merged per target.
  kind: 'lane' | 'override'
  ticketIds: string[]
}

// Edges for the graph view's lane state diagram. Targets outside `lanes`
// (hidden, filtered out, or deleted) and self-loops are dropped.
export const laneTransitions = (lanes: SwimLane[], tickets: Ticket[]): LaneTransition[] => {
  const lanesById = new Map(lanes.map((lane) => [lane.id, lane]))
  const isDrawableTarget = (from: string, to: string | undefined): to is string =>
    to !== undefined && to !== from && lanesById.has(to)

  const laneEdges: LaneTransition[] = lanes
    .filter((lane) => isDrawableTarget(lane.id, lane.nextLaneId))
    .map((lane) => ({ from: lane.id, to: lane.nextLaneId!, kind: 'lane', ticketIds: [] }))

  const overrideEdges = new Map<string, LaneTransition>()
  for (const ticket of tickets) {
    const lane = lanesById.get(ticket.laneId)
    if (!lane) continue
    const target = effectiveNextLaneId(ticket, lane)
    const inheritsLaneDefault = target === lane.nextLaneId
    if (inheritsLaneDefault || !isDrawableTarget(lane.id, target)) continue
    const key = `${lane.id}->${target}`
    const edge = overrideEdges.get(key) ?? { from: lane.id, to: target, kind: 'override' as const, ticketIds: [] }
    edge.ticketIds.push(ticket.id)
    overrideEdges.set(key, edge)
  }
  return [...laneEdges, ...overrideEdges.values()]
}

// Graph view (#131): node x is its left edge, y its vertical center.
export const GRAPH_LEFT_MARGIN = 50
export const GRAPH_COLUMN_WIDTH = 220
export const GRAPH_ROW_Y = 70

export type GraphPosition = NonNullable<SwimLane['graphPosition']>

// The stored JSON can be hand- or agent-edited, so anything but two finite numbers counts as unset.
const isValidGraphPosition = (position: unknown): position is GraphPosition => {
  if (typeof position !== 'object' || position === null) return false
  const { x, y } = position as Record<string, unknown>
  return Number.isFinite(x) && Number.isFinite(y)
}

// A lane never dragged keeps the #71 row slot, so untouched boards look the same.
export const laneGraphPosition = (lane: SwimLane, index: number): GraphPosition => {
  const savedPosition = lane.graphPosition
  if (isValidGraphPosition(savedPosition)) return { x: savedPosition.x, y: savedPosition.y }
  return { x: GRAPH_LEFT_MARGIN + index * GRAPH_COLUMN_WIDTH, y: GRAPH_ROW_Y }
}

// Where a lane added from the graph lands: one column right of the rightmost node.
export const graphPositionRightOf = (positions: GraphPosition[]): GraphPosition => {
  const nodeXs = positions.map((position) => position.x)
  const rightmostX = Math.max(GRAPH_LEFT_MARGIN - GRAPH_COLUMN_WIDTH, ...nodeXs)
  return { x: rightmostX + GRAPH_COLUMN_WIDTH, y: GRAPH_ROW_Y }
}
