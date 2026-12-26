import type {
  AgentRetryEvent,
  AgentSessionKill,
  AutoRunTicketLaunch,
  BackgroundAgentLaunch,
  BackgroundAgentStart,
  TicketWorktreeRequest,
  GithubIssueLists,
  LaneStoreEntry,
  LaneStoreVersion,
  LaneWritePatch,
  LaneMarkdownContext,
  LaneMarkdownKind,
  LeadOrchestratorSettings,
  MachineSettings,
  NewProjectRequest,
  MachineTestResult,
  ProjectGithubData,
  ProjectMetrics,
  ProjectRecord,
  Project999State,
  ProjectWritePatch,
  PullRequestStatus,
  RemoteTarget,
  SavedMachine,
  ScanProgress,
  ScanResult,
  SwimLane,
  TabFocusResult,
  TabLiveness,
  TerminalTab,
  PublishMode,
  Ticket,
  TicketWritePatch,
  WorkflowStoreEntry,
  WorkflowStoreVersion,
  WorkflowSummary
} from './projectTypes.js'
import type { ReportRequest, ReportResult } from './metricsReport.js'
import type { ApiKeyProvider, ApiKeyStatus } from './apiKeys.js'
import type { ModelDetection } from './agents.js'
import type { ReleaseCheck, ReleaseRun, ReleaseStatus } from './release.js'

// Channels both transports carry: Electron IPC (preload.cts) and the local web
// server (electron/web/server.ts). The handlers for them live in
// electron/ipcHandlers.ts, typed as a Record over this list, so a channel added
// here without a handler (or the reverse) fails typecheck.
export const IPC_CHANNELS = [
  'project-state:get',
  'project-state:refresh',
  'project-state:save',
  'ticket:create',
  'ticket:update',
  'ticket:delete',
  'ticket-images:save-bytes',
  'ticket-images:remove',
  'ticket-images:copy',
  'ticket-images:open',
  'lane:create',
  'lane:update',
  'lane:reorder',
  'lane:delete',
  'lane:prompt-folder-status',
  'lane:trash-prompt-folder',
  'workflow:activate',
  'workflow:createEmpty',
  'workflow:clone',
  'workflow:delete',
  'workflow:setDefault',
  'project:set-global-rules',
  'project:set-lead-orchestrator-prompt',
  'project:update-lead-orchestrator-settings',
  'workflow:rename',
  'workflow:summaries',
  'lane-store:list',
  'lane-store:publish',
  'lane-store:delete',
  'lane-store:add',
  'lane-store:history',
  'lane-store:restore',
  'lane-store:get-update',
  'workflow-store:list',
  'workflow-store:publish',
  'workflow-store:delete',
  'workflow-store:add',
  'workflow-store:get-update',
  'workflow-store:history',
  'workflow-store:restore',
  'project:update',
  'projects:scan',
  'projects:scan-cancel',
  'dialog:pick-scan-directory',
  'project:create',
  'project:open-in',
  'lane:auto-run',
  'lane:prepare-worktrees',
  'machines:list',
  'machines:save',
  'machines:remove',
  'machines:set-config',
  'machines:set-remote-path',
  'machines:test',
  'ticket:run-agent',
  'agent:start-background',
  'agent:stop-background',
  'agent:kill-ticket-run',
  'agent:running-background',
  'app:started-at',
  'app:database-path',
  'terminal:tabs-alive',
  'terminal:focus-tab',
  'metrics:get',
  'metrics:report',
  'project:fetch-github',
  'ticket:fetch-pull-request',
  'project:fetch-github-issues',
  'project:read-readme',
  'lane:read-markdown-context',
  'lane:ensure-markdown-files'
] as const

export type IpcChannel = (typeof IPC_CHANNELS)[number]

export interface LanePromptFolderUser {
  kind: 'workflow' | 'lane'
  name: string
}

export interface LanePromptFolderStatus {
  folder: string
  exists: boolean
  sharedWith?: LanePromptFolderUser
}

export type PageFindResult = { activeMatchOrdinal: number; matches: number; finalUpdate: boolean }

// window.project999. The preload and src/services/webBridge.ts both
// `satisfies` this, so neither can drift from what the renderer calls.
export interface Project999Bridge {
  // Electron-only: the web build leaves them out and the browser's own find and
  // theme handling take over.
  findInPage?(text: string, forward?: boolean, newSession?: boolean): Promise<void>
  stopFindInPage?(): Promise<void>
  onFindResult?(callback: (result: PageFindResult) => void): () => void
  setNativeTheme?(type: 'light' | 'dark'): Promise<void>
  focusTerminalTab?(targetId: string, title: string): Promise<TabFocusResult>
  activeSpaceId?(): Promise<number | null>
  generateMetricsReport?(request: ReportRequest): Promise<ReportResult>
  detectedModels?(): Promise<ModelDetection>
  refreshModels?(): Promise<ModelDetection>
  apiKeyStatuses?(): Promise<ApiKeyStatus[]>
  setApiKey?(provider: ApiKeyProvider, key: string): Promise<ApiKeyStatus[]>
  clearApiKey?(provider: ApiKeyProvider): Promise<ApiKeyStatus[]>
  releaseStatus?(projectPath: string): Promise<ReleaseStatus>
  checkRelease?(projectPath: string): Promise<ReleaseCheck>
  runRelease?(projectPath: string, checkId: string): Promise<void>
  onReleaseProgress?(callback: (run: ReleaseRun) => void): () => void

  getProjectState(): Promise<Project999State>
  saveProjectState(state: Project999State): Promise<Project999State>
  // Null when nothing outside this app has written since the last read.
  refreshProjectState(): Promise<Project999State | null>
  createTicket(projectPath: string, ticket: Omit<Ticket, 'number'>): Promise<Ticket>
  updateTicket(id: string, patch: TicketWritePatch): Promise<Ticket>
  deleteTicket(id: string): Promise<void>
  // Each returns/accepts absolute paths of the copies under <userData>/attachments.
  pickTicketImages(ticketId: string): Promise<string[]>
  saveTicketImageBytes(ticketId: string, bytes: Uint8Array, fileName: string, mimeType: string): Promise<string>
  removeTicketImage(ticketId: string, imagePath: string): Promise<void>
  copyTicketImages(ticketId: string, imagePaths: string[]): Promise<string[]>
  openTicketImage(imagePath: string): Promise<void>
  // Where an <img> loads an attachment: a custom scheme in Electron, a server route on the web.
  ticketImageUrl(imagePath: string): string
  createLane(projectPath: string, lane: SwimLane): Promise<SwimLane>
  updateLane(projectPath: string, laneId: string, patch: LaneWritePatch, workflowId?: string): Promise<SwimLane | null>
  reorderLanes(projectPath: string, laneIds: string[]): Promise<void>
  deleteLane(projectPath: string, laneId: string): Promise<void>
  lanePromptFolderStatus(projectPath: string, laneId: string): Promise<LanePromptFolderStatus | null>
  trashLanePromptFolder(projectPath: string, laneName: string): Promise<void>
  // Both return a fresh read: the board's lanes are replaced wholesale.
  activateWorkflow(projectPath: string, workflowId: string): Promise<Project999State>
  createEmptyWorkflow(projectPath: string, name: string): Promise<Project999State>
  cloneWorkflow(projectPath: string, name: string): Promise<Project999State>
  workflowSummaries(projectPath: string): Promise<WorkflowSummary[]>
  listLaneStore(): Promise<LaneStoreEntry[]>
  publishLane(projectPath: string, laneId: string): Promise<Project999State>
  deleteLaneStoreEntry(entryId: string): Promise<Project999State>
  laneStoreHistory(entryId: string): Promise<LaneStoreVersion[]>
  restoreLaneStoreVersion(projectPath: string, entryId: string, versionId: string): Promise<Project999State>
  getLaneUpdate(projectPath: string, laneId: string): Promise<Project999State>
  listWorkflowStore(): Promise<WorkflowStoreEntry[]>
  publishWorkflow(projectPath: string, workflowId: string, mode: PublishMode): Promise<Project999State>
  deleteWorkflowStoreEntry(entryId: string): Promise<Project999State>
  addWorkflowFromStore(projectPath: string, entryId: string, versionId?: string): Promise<Project999State>
  listWorkflowStoreHistory(entryId: string): Promise<WorkflowStoreVersion[]>
  restoreWorkflowStoreVersion(projectPath: string, workflowId: string, versionId: string): Promise<Project999State>
  getWorkflowUpdate(projectPath: string, workflowId: string): Promise<Project999State>
  deleteWorkflow(projectPath: string, workflowId: string): Promise<Project999State>
  setDefaultWorkflow(projectPath: string, workflowId: string | null): Promise<Project999State>
  setGlobalRules(projectPath: string, kind: LaneMarkdownKind, rules: string[]): Promise<Project999State>
  setLeadOrchestratorPrompt(projectPath: string, prompt: string): Promise<Project999State>
  updateLeadOrchestratorSettings(projectPath: string, patch: LeadOrchestratorSettings): Promise<Project999State>
  renameWorkflow(projectPath: string, workflowId: string, name: string): Promise<Project999State>
  addLaneFromStore(projectPath: string, entryId: string, versionId?: string): Promise<Project999State>
  updateProject(path: string, patch: ProjectWritePatch): Promise<ProjectRecord>
  onExternalChange(callback: () => void): () => void
  scanProjectDirectories(scanDirectories: string[], hiddenPaths: string[], thirdPartyPaths: string[]): Promise<ScanResult>
  onScanProgress(callback: (progress: ScanProgress) => void): () => void
  cancelScan(): Promise<void>
  pickScanDirectory(): Promise<string | null>
  createProject(request: NewProjectRequest): Promise<{ path: string }>
  openProjectIn(
    path: string,
    targetId: string,
    command?: string,
    title?: string,
    remote?: RemoteTarget
  ): Promise<{
    ok: true
    appLabel: string
    fallbackCommand?: string
    copiedCommand?: string
    ranCommand?: string
  }>
  autoRunLane(
    path: string,
    targetId: string,
    tickets: AutoRunTicketLaunch[],
    useWorktrees: boolean,
    orchestrator?: TerminalTab,
    orchestratorMachine?: string,
    remotePaths?: Record<string, string>,
    leadOrchestrator?: TerminalTab
  ): Promise<{ runDirectories: string[] }>
  listMachines(): Promise<MachineSettings>
  saveMachine(machine: Omit<SavedMachine, 'id'> & { id?: string }): Promise<MachineSettings>
  removeMachine(machineId: string): Promise<MachineSettings>
  setSshConfigPath(configPath: string): Promise<MachineSettings>
  setRemoteRepoPath(projectPath: string, machineRef: string, remotePath: string): Promise<MachineSettings>
  testMachine(machineRef: string): Promise<MachineTestResult>
  prepareTicketWorktrees(
    path: string,
    tickets: TicketWorktreeRequest[],
    remote?: RemoteTarget
  ): Promise<{ worktreePaths: string[] }>
  runTicketAgent(
    path: string,
    agentId: string,
    prompt: string,
    model?: string,
    sessionId?: string,
    cwd?: string,
    remote?: RemoteTarget,
    sessionName?: string
  ): Promise<{ succeeded: boolean; blocked?: boolean; output: string; attempts?: number; killed?: boolean }>
  startBackgroundAgent(path: string, launch: BackgroundAgentLaunch, remote?: RemoteTarget): Promise<BackgroundAgentStart>
  stopBackgroundAgent(path: string, agentId: string, backgroundId: string, remote?: RemoteTarget): Promise<{ stopped: boolean; output: string }>
  killTicketAgentRun(path: string, sessionId: string, remote?: RemoteTarget): Promise<AgentSessionKill>
  runningBackgroundAgents(path: string, agentId: string, remote?: RemoteTarget): Promise<string[]>
  onAgentRetry(callback: (notice: AgentRetryEvent) => void): () => void
  appStartedAt(): Promise<string>
  getDatabasePath(): Promise<string>
  terminalTabsAlive(targetId: string, titles: string[]): Promise<TabLiveness[]>
  readProjectReadme(path: string): Promise<{ content: string | null; fileName: string | null }>
  readLaneMarkdownContext(
    kind: LaneMarkdownKind,
    projectPath: string,
    laneName: string,
    filePath: string
  ): Promise<LaneMarkdownContext | null>
  ensureLaneMarkdownFiles(projectPath: string, laneId: string): Promise<SwimLane>
  fetchProjectGithub(githubUrl: string): Promise<ProjectGithubData>
  fetchProjectGithubIssues(githubUrl: string, since?: string): Promise<GithubIssueLists>
  getMetrics(projectPaths: string[]): Promise<ProjectMetrics[]>
  fetchTicketPullRequest(githubUrl: string, branchName: string, pullRequestUrl?: string): Promise<PullRequestStatus | null>
}
