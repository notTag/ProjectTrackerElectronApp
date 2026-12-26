import { contextBridge, ipcRenderer } from 'electron'

import type {
  AgentRetryEvent,
  AutoRunTicketLaunch,
  BackgroundAgentLaunch,
  TicketWorktreeRequest,
  LaneMarkdownKind,
  LaneWritePatch,
  LeadOrchestratorSettings,
  Project999State,
  ProjectWritePatch,
  RemoteTarget,
  SavedMachine,
  NewProjectRequest,
  ScanProgress,
  SwimLane,
  TerminalTab,
  Ticket,
  TicketWritePatch
} from '../src/shared/projectTypes.js'
import type { IpcChannel, PageFindResult, Project999Bridge } from '../src/shared/bridgeApi.js'
import type { ReportRequest } from '../src/shared/metricsReport.js'
import type { ApiKeyProvider } from '../src/shared/apiKeys.js'
import type { ReleaseRun } from '../src/shared/release.js'

// Copy of src/shared/plainJson.ts: a sandboxed preload can only require('electron').
const toPlainJson = <T,>(value: T): T => {
  const serialized = JSON.stringify(value)
  return serialized === undefined ? (undefined as T) : (JSON.parse(serialized) as T)
}

const invokePlain = async <T,>(channel: IpcChannel, payload?: unknown): Promise<T> => {
  const result =
    payload === undefined
      ? await ipcRenderer.invoke(channel)
      : await ipcRenderer.invoke(channel, toPlainJson(payload))
  return toPlainJson(result) as T
}

contextBridge.exposeInMainWorld('project999', {
  findInPage: (text: string, forward = true, newSession = true) => ipcRenderer.invoke('page-find:search', text, forward, newSession),
  stopFindInPage: () => ipcRenderer.invoke('page-find:stop'),
  onFindResult: (callback: (result: PageFindResult) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, result: PageFindResult) => callback(result)
    ipcRenderer.on('page-find:result', listener)
    return () => ipcRenderer.removeListener('page-find:result', listener)
  },
  getProjectState: () => invokePlain('project-state:get'),
  saveProjectState: (state: Project999State) => invokePlain('project-state:save', state),
  refreshProjectState: () => invokePlain('project-state:refresh'),
  createTicket: (projectPath: string, ticket: Omit<Ticket, 'number'>) => invokePlain('ticket:create', { projectPath, ticket }),
  updateTicket: (id: string, patch: TicketWritePatch) => invokePlain('ticket:update', { id, patch }),
  deleteTicket: (id: string) => invokePlain('ticket:delete', { id }),
  // Electron-only channel: the web bridge picks files in the browser and sends their bytes.
  pickTicketImages: (ticketId: string) => ipcRenderer.invoke('ticket-images:pick', { ticketId }),
  saveTicketImageBytes: (ticketId: string, bytes: Uint8Array, fileName: string, mimeType: string) =>
    ipcRenderer.invoke('ticket-images:save-bytes', { ticketId, bytes, fileName, mimeType }),
  removeTicketImage: (ticketId: string, imagePath: string) =>
    invokePlain('ticket-images:remove', { ticketId, imagePath }),
  copyTicketImages: (ticketId: string, imagePaths: string[]) =>
    invokePlain('ticket-images:copy', { ticketId, imagePaths }),
  openTicketImage: (imagePath: string) => invokePlain('ticket-images:open', imagePath),
  ticketImageUrl: (imagePath: string) => `ticket-image://local/${encodeURIComponent(imagePath)}`,
  createLane: (projectPath: string, lane: SwimLane) => invokePlain('lane:create', { projectPath, lane }),
  updateLane: (projectPath: string, laneId: string, patch: LaneWritePatch, workflowId?: string) =>
    invokePlain('lane:update', { projectPath, laneId, patch, workflowId }),
  reorderLanes: (projectPath: string, laneIds: string[]) => invokePlain('lane:reorder', { projectPath, laneIds }),
  deleteLane: (projectPath: string, laneId: string) => invokePlain('lane:delete', { projectPath, laneId }),
  lanePromptFolderStatus: (projectPath: string, laneId: string) =>
    invokePlain('lane:prompt-folder-status', { projectPath, laneId }),
  trashLanePromptFolder: (projectPath: string, laneName: string) =>
    invokePlain('lane:trash-prompt-folder', { projectPath, laneName }),
  activateWorkflow: (projectPath: string, workflowId: string) =>
    invokePlain('workflow:activate', { projectPath, workflowId }),
  createEmptyWorkflow: (projectPath: string, name: string) =>
    invokePlain('workflow:createEmpty', { projectPath, name }),
  cloneWorkflow: (projectPath: string, name: string) => invokePlain('workflow:clone', { projectPath, name }),
  workflowSummaries: (projectPath: string) => invokePlain('workflow:summaries', { projectPath }),
  listLaneStore: () => invokePlain('lane-store:list'),
  publishLane: (projectPath: string, laneId: string) => invokePlain('lane-store:publish', { projectPath, laneId }),
  deleteLaneStoreEntry: (entryId: string) => invokePlain('lane-store:delete', { entryId }),
  laneStoreHistory: (entryId: string) => invokePlain('lane-store:history', { entryId }),
  restoreLaneStoreVersion: (projectPath: string, entryId: string, versionId: string) =>
    invokePlain('lane-store:restore', { projectPath, entryId, versionId }),
  getLaneUpdate: (projectPath: string, laneId: string) => invokePlain('lane-store:get-update', { projectPath, laneId }),
  addLaneFromStore: (projectPath: string, entryId: string, versionId?: string) =>
    invokePlain('lane-store:add', { projectPath, entryId, versionId }),
  listWorkflowStore: () => invokePlain('workflow-store:list'),
  publishWorkflow: (projectPath: string, workflowId: string, mode: string) =>
    invokePlain('workflow-store:publish', { projectPath, workflowId, mode }),
  deleteWorkflowStoreEntry: (entryId: string) => invokePlain('workflow-store:delete', { entryId }),
  addWorkflowFromStore: (projectPath: string, entryId: string, versionId?: string) =>
    invokePlain('workflow-store:add', { projectPath, entryId, versionId }),
  listWorkflowStoreHistory: (entryId: string) => invokePlain('workflow-store:history', { entryId }),
  restoreWorkflowStoreVersion: (projectPath: string, workflowId: string, versionId: string) =>
    invokePlain('workflow-store:restore', { projectPath, workflowId, versionId }),
  getWorkflowUpdate: (projectPath: string, workflowId: string) =>
    invokePlain('workflow-store:get-update', { projectPath, workflowId }),
  deleteWorkflow: (projectPath: string, workflowId: string) => invokePlain('workflow:delete', { projectPath, workflowId }),
  setDefaultWorkflow: (projectPath: string, workflowId: string | null) =>
    invokePlain('workflow:setDefault', { projectPath, workflowId }),
  setGlobalRules: (projectPath: string, kind: LaneMarkdownKind, rules: string[]) =>
    invokePlain('project:set-global-rules', { projectPath, kind, rules }),
  setLeadOrchestratorPrompt: (projectPath: string, prompt: string) =>
    invokePlain('project:set-lead-orchestrator-prompt', { projectPath, prompt }),
  updateLeadOrchestratorSettings: (projectPath: string, patch: LeadOrchestratorSettings) =>
    invokePlain('project:update-lead-orchestrator-settings', { projectPath, patch }),
  renameWorkflow: (projectPath: string, workflowId: string, name: string) =>
    invokePlain('workflow:rename', { projectPath, workflowId, name }),
  updateProject: (path: string, patch: ProjectWritePatch) => invokePlain('project:update', { path, patch }),
  // The IPC event object is withheld so the renderer never gets ipcRenderer access.
  onExternalChange: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('project-state:external-change', listener)
    return () => {
      ipcRenderer.removeListener('project-state:external-change', listener)
    }
  },
  scanProjectDirectories: (scanDirectories: string[], hiddenPaths: string[], thirdPartyPaths: string[]) =>
    invokePlain('projects:scan', { scanDirectories, hiddenPaths, thirdPartyPaths }),
  onScanProgress: (callback: (progress: ScanProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ScanProgress) => callback(progress)
    ipcRenderer.on('projects:scan-progress', listener)
    return () => ipcRenderer.removeListener('projects:scan-progress', listener)
  },
  cancelScan: () => invokePlain('projects:scan-cancel'),
  pickScanDirectory: () => invokePlain('dialog:pick-scan-directory'),
  createProject: (request: NewProjectRequest) => invokePlain('project:create', request),
  openProjectIn: (projectPath: string, targetId: string, command?: string, title?: string, remote?: RemoteTarget) =>
    invokePlain('project:open-in', { projectPath, targetId, command, title, ...remote }),
  autoRunLane: (
    projectPath: string,
    targetId: string,
    tickets: AutoRunTicketLaunch[],
    useWorktrees: boolean,
    orchestrator?: TerminalTab,
    orchestratorMachine?: string,
    remotePaths?: Record<string, string>,
    leadOrchestrator?: TerminalTab
  ) =>
    invokePlain('lane:auto-run', { projectPath, targetId, tickets, useWorktrees, orchestrator, orchestratorMachine, remotePaths, leadOrchestrator }),
  listMachines: () => invokePlain('machines:list'),
  saveMachine: (machine: Omit<SavedMachine, 'id'> & { id?: string }) => invokePlain('machines:save', machine),
  removeMachine: (machineId: string) => invokePlain('machines:remove', machineId),
  setSshConfigPath: (configPath: string) => invokePlain('machines:set-config', configPath),
  setRemoteRepoPath: (projectPath: string, machineRef: string, remotePath: string) =>
    invokePlain('machines:set-remote-path', { projectPath, machineRef, remotePath }),
  testMachine: (machineRef: string) => invokePlain('machines:test', machineRef),
  prepareTicketWorktrees: (projectPath: string, tickets: TicketWorktreeRequest[], remote?: RemoteTarget) =>
    invokePlain('lane:prepare-worktrees', { projectPath, tickets, ...remote }),
  runTicketAgent: (
    projectPath: string,
    agentId: string,
    prompt: string,
    model?: string,
    sessionId?: string,
    cwd?: string,
    remote?: RemoteTarget,
    sessionName?: string
  ) => invokePlain('ticket:run-agent', { projectPath, agentId, prompt, model, sessionId, sessionName, cwd, ...remote }),
  startBackgroundAgent: (projectPath: string, launch: BackgroundAgentLaunch, remote?: RemoteTarget) =>
    invokePlain('agent:start-background', { projectPath, ...launch, ...remote }),
  stopBackgroundAgent: (projectPath: string, agentId: string, backgroundId: string, remote?: RemoteTarget) =>
    invokePlain('agent:stop-background', { projectPath, agentId, backgroundId, ...remote }),
  killTicketAgentRun: (projectPath: string, sessionId: string, remote?: RemoteTarget) =>
    invokePlain('agent:kill-ticket-run', { projectPath, sessionId, ...remote }),
  runningBackgroundAgents: (projectPath: string, agentId: string, remote?: RemoteTarget) =>
    invokePlain('agent:running-background', { projectPath, agentId, ...remote }),
  onAgentRetry: (callback: (notice: AgentRetryEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, notice: AgentRetryEvent) => callback(notice)
    ipcRenderer.on('ticket:agent-retry', listener)
    return () => ipcRenderer.removeListener('ticket:agent-retry', listener)
  },
  appStartedAt: () => invokePlain('app:started-at'),
  getDatabasePath: () => invokePlain('app:database-path'),
  terminalTabsAlive: (targetId: string, titles: string[]) => invokePlain('terminal:tabs-alive', { targetId, titles }),
  focusTerminalTab: (targetId: string, title: string) => invokePlain('terminal:focus-tab', { targetId, title }),
  readProjectReadme: (projectPath: string) => invokePlain('project:read-readme', projectPath),
  readLaneMarkdownContext: (kind: string, projectPath: string, laneName: string, filePath: string) =>
    invokePlain('lane:read-markdown-context', { kind, projectPath, laneName, filePath }),
  ensureLaneMarkdownFiles: (projectPath: string, laneId: string) =>
    invokePlain('lane:ensure-markdown-files', { projectPath, laneId }),
  fetchProjectGithub: (githubUrl: string) => invokePlain('project:fetch-github', githubUrl),
  getMetrics: (projectPaths: string[]) => invokePlain('metrics:get', { projectPaths }),
  generateMetricsReport: (request: ReportRequest) => invokePlain('metrics:report', request),
  fetchProjectGithubIssues: (githubUrl: string, since?: string) =>
    invokePlain('project:fetch-github-issues', { githubUrl, since }),
  fetchTicketPullRequest: (githubUrl: string, branchName: string, pullRequestUrl?: string) =>
    invokePlain('ticket:fetch-pull-request', { githubUrl, branchName, pullRequestUrl }),
  setNativeTheme: (type: 'light' | 'dark') => ipcRenderer.invoke('theme:set-native', type),
  detectedModels: () => ipcRenderer.invoke('models:detected'),
  refreshModels: () => ipcRenderer.invoke('models:refresh'),
  apiKeyStatuses: () => ipcRenderer.invoke('api-keys:status'),
  setApiKey: (provider: ApiKeyProvider, key: string) => ipcRenderer.invoke('api-keys:set', provider, key),
  clearApiKey: (provider: ApiKeyProvider) => ipcRenderer.invoke('api-keys:clear', provider),
  releaseStatus: (projectPath: string) => ipcRenderer.invoke('release:status', projectPath),
  checkRelease: (projectPath: string) => ipcRenderer.invoke('release:check', projectPath),
  runRelease: (projectPath: string, checkId: string) => ipcRenderer.invoke('release:run', projectPath, checkId),
  onReleaseProgress: (callback: (run: ReleaseRun) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, run: ReleaseRun) => callback(run)
    ipcRenderer.on('release:progress', listener)
    return () => ipcRenderer.removeListener('release:progress', listener)
  },
  activeSpaceId: () => ipcRenderer.invoke('app:active-space')
} satisfies Project999Bridge)
