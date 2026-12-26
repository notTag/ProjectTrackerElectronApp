import type { ApiKeyProvider } from '@/shared/apiKeys'
import type { LanePromptFolderStatus } from '@/shared/bridgeApi'
import type { ReportRequest } from '@/shared/metricsReport'
import { toPlainJson } from '@/shared/plainJson'
import type { ReleaseRun } from '@/shared/release'
import type {
  AgentRetryEvent,
  AutoRunTicketLaunch,
  BackgroundAgentLaunch,
  TicketWorktreeRequest,
  Clearable,
  LaneMarkdownKind,
  LeadOrchestratorSettings,
  LaneStoreEntry,
  LaneStoreVersion,
  NewProjectRequest,
  ProjectRecord,
  Project999State,
  ProjectWritePatch,
  RemoteTarget,
  SavedMachine,
  ScanProgress,
  ScanResult,
  SwimLane,
  PublishMode,
  TerminalTab,
  Ticket,
  WorkflowStoreEntry,
  WorkflowStoreVersion,
  WorkflowSummary
} from '@/shared/projectTypes'

// JSON drops undefined keys, so a cleared field has to cross IPC as null.
const withNullClears = <T extends object>(patch: T): Clearable<T> => {
  const entries = Object.entries(patch).map(([key, value]) => [key, value === undefined ? null : value])
  return Object.fromEntries(entries) as Clearable<T>
}

type TicketPatch = Partial<Omit<Ticket, 'id' | 'number' | 'createdAt'>>
type LanePatch = Partial<Omit<SwimLane, 'id'>>

const outdatedBridgeError = (method: string) =>
  new Error(`App bridge is out of date (missing "${method}") — restart Project999.`)

const failOnMissingMethods = <Bridge extends object>(installedBridge: Bridge): Bridge =>
  new Proxy(installedBridge, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver)
      const isGuardedKey = typeof key === 'string' && key !== 'then'
      if (value === undefined && isGuardedKey) throw outdatedBridgeError(key)
      return value
    }
  })

// Installed by the Electron preload, or by src/main.ts in the web build.
const bridge = () => {
  if (!window.project999) throw new Error('Project999 bridge is not installed.')
  return failOnMissingMethods(window.project999)
}

export const project999Api = {
  getProjectState() {
    return bridge().getProjectState()
  },

  saveProjectState(state: Project999State) {
    return bridge().saveProjectState(toPlainJson(state))
  },

  createTicket(projectPath: string, ticket: Ticket): Promise<Ticket> {
    const { number: _provisionalNumber, ...unnumbered } = ticket
    return bridge().createTicket(projectPath, toPlainJson(unnumbered))
  },

  // The repository stamps updatedAt unless the patch names it.
  updateTicket(id: string, patch: TicketPatch): Promise<Ticket> {
    return bridge().updateTicket(id, toPlainJson(withNullClears(patch)))
  },

  deleteTicket(id: string): Promise<void> {
    return bridge().deleteTicket(id)
  },

  createLane(projectPath: string, lane: SwimLane): Promise<SwimLane> {
    return bridge().createLane(projectPath, toPlainJson(lane))
  },

  updateLane(projectPath: string, laneId: string, patch: LanePatch, workflowId?: string): Promise<SwimLane | null> {
    return bridge().updateLane(projectPath, laneId, toPlainJson(withNullClears(patch)), workflowId)
  },

  reorderLanes(projectPath: string, laneIds: string[]): Promise<void> {
    return bridge().reorderLanes(projectPath, [...laneIds])
  },

  deleteLane(projectPath: string, laneId: string): Promise<void> {
    return bridge().deleteLane(projectPath, laneId)
  },

  lanePromptFolderStatus(projectPath: string, laneId: string): Promise<LanePromptFolderStatus | null> {
    return bridge().lanePromptFolderStatus(projectPath, laneId)
  },

  trashLanePromptFolder(projectPath: string, laneName: string): Promise<void> {
    return bridge().trashLanePromptFolder(projectPath, laneName)
  },

  activateWorkflow(projectPath: string, workflowId: string): Promise<Project999State> {
    return bridge().activateWorkflow(projectPath, workflowId)
  },

  createEmptyWorkflow(projectPath: string, name: string): Promise<Project999State> {
    return bridge().createEmptyWorkflow(projectPath, name)
  },

  cloneWorkflow(projectPath: string, name: string): Promise<Project999State> {
    return bridge().cloneWorkflow(projectPath, name)
  },

  workflowSummaries(projectPath: string): Promise<WorkflowSummary[]> {
    return bridge().workflowSummaries(projectPath)
  },

  listLaneStore(): Promise<LaneStoreEntry[]> {
    return bridge().listLaneStore()
  },

  publishLane(projectPath: string, laneId: string): Promise<Project999State> {
    return bridge().publishLane(projectPath, laneId)
  },

  deleteLaneStoreEntry(entryId: string): Promise<Project999State> {
    return bridge().deleteLaneStoreEntry(entryId)
  },

  laneStoreHistory(entryId: string): Promise<LaneStoreVersion[]> {
    return bridge().laneStoreHistory(entryId)
  },

  restoreLaneStoreVersion(projectPath: string, entryId: string, versionId: string): Promise<Project999State> {
    return bridge().restoreLaneStoreVersion(projectPath, entryId, versionId)
  },

  getLaneUpdate(projectPath: string, laneId: string): Promise<Project999State> {
    return bridge().getLaneUpdate(projectPath, laneId)
  },

  addLaneFromStore(projectPath: string, entryId: string, versionId?: string): Promise<Project999State> {
    return bridge().addLaneFromStore(projectPath, entryId, versionId)
  },

  listWorkflowStore(): Promise<WorkflowStoreEntry[]> {
    return bridge().listWorkflowStore()
  },

  publishWorkflow(projectPath: string, workflowId: string, mode: PublishMode): Promise<Project999State> {
    return bridge().publishWorkflow(projectPath, workflowId, mode)
  },

  deleteWorkflowStoreEntry(entryId: string): Promise<Project999State> {
    return bridge().deleteWorkflowStoreEntry(entryId)
  },

  addWorkflowFromStore(projectPath: string, entryId: string, versionId?: string): Promise<Project999State> {
    return bridge().addWorkflowFromStore(projectPath, entryId, versionId)
  },

  listWorkflowStoreHistory(entryId: string): Promise<WorkflowStoreVersion[]> {
    return bridge().listWorkflowStoreHistory(entryId)
  },

  restoreWorkflowStoreVersion(projectPath: string, workflowId: string, versionId: string): Promise<Project999State> {
    return bridge().restoreWorkflowStoreVersion(projectPath, workflowId, versionId)
  },

  getWorkflowUpdate(projectPath: string, workflowId: string): Promise<Project999State> {
    return bridge().getWorkflowUpdate(projectPath, workflowId)
  },

  deleteWorkflow(projectPath: string, workflowId: string): Promise<Project999State> {
    return bridge().deleteWorkflow(projectPath, workflowId)
  },

  setDefaultWorkflow(projectPath: string, workflowId: string | null): Promise<Project999State> {
    return bridge().setDefaultWorkflow(projectPath, workflowId)
  },

  setGlobalRules(projectPath: string, kind: LaneMarkdownKind, rules: string[]): Promise<Project999State> {
    return bridge().setGlobalRules(projectPath, kind, rules)
  },

  setLeadOrchestratorPrompt(projectPath: string, prompt: string): Promise<Project999State> {
    return bridge().setLeadOrchestratorPrompt(projectPath, prompt)
  },

  updateLeadOrchestratorSettings(projectPath: string, patch: LeadOrchestratorSettings): Promise<Project999State> {
    return bridge().updateLeadOrchestratorSettings(projectPath, patch)
  },

  renameWorkflow(projectPath: string, workflowId: string, name: string): Promise<Project999State> {
    return bridge().renameWorkflow(projectPath, workflowId, name)
  },

  updateProject(path: string, patch: ProjectWritePatch): Promise<ProjectRecord> {
    return bridge().updateProject(path, toPlainJson(patch))
  },

  refreshProjectState(): Promise<Project999State | null> {
    return bridge().refreshProjectState()
  },

  onExternalChange(callback: () => void): () => void {
    return bridge().onExternalChange(callback)
  },

  scanProjectDirectories(scanDirectories: string[], hiddenPaths: string[], thirdPartyPaths: string[]): Promise<ScanResult> {
    return bridge().scanProjectDirectories([...scanDirectories], [...hiddenPaths], [...thirdPartyPaths])
  },

  onScanProgress(callback: (progress: ScanProgress) => void): () => void {
    return bridge().onScanProgress(callback)
  },

  cancelScan(): Promise<void> {
    return bridge().cancelScan()
  },

  pickScanDirectory() {
    return bridge().pickScanDirectory()
  },

  createProject(request: NewProjectRequest) {
    return bridge().createProject(toPlainJson(request))
  },

  pickTicketImages(ticketId: string) {
    return bridge().pickTicketImages(ticketId)
  },

  saveTicketImageBytes(ticketId: string, bytes: Uint8Array, fileName: string, mimeType: string) {
    return bridge().saveTicketImageBytes(ticketId, bytes, fileName, mimeType)
  },

  removeTicketImage(ticketId: string, imagePath: string) {
    return bridge().removeTicketImage(ticketId, imagePath)
  },

  copyTicketImages(ticketId: string, imagePaths: string[]) {
    return bridge().copyTicketImages(ticketId, toPlainJson(imagePaths))
  },

  openTicketImage(imagePath: string) {
    return bridge().openTicketImage(imagePath)
  },

  ticketImageUrl(imagePath: string) {
    return bridge().ticketImageUrl(imagePath)
  },

  openProjectIn(path: string, targetId: string, command?: string, title?: string, remote?: RemoteTarget) {
    return bridge().openProjectIn(path, targetId, command, title, remote)
  },

  listMachines() {
    return bridge().listMachines()
  },

  saveMachine(machine: Omit<SavedMachine, 'id'> & { id?: string }) {
    return bridge().saveMachine(toPlainJson(machine))
  },

  removeMachine(machineId: string) {
    return bridge().removeMachine(machineId)
  },

  setSshConfigPath(configPath: string) {
    return bridge().setSshConfigPath(configPath)
  },

  setRemoteRepoPath(projectPath: string, machineRef: string, remotePath: string) {
    return bridge().setRemoteRepoPath(projectPath, machineRef, remotePath)
  },

  testMachine(machineRef: string) {
    return bridge().testMachine(machineRef)
  },

  autoRunLane(
    path: string,
    targetId: string,
    tickets: AutoRunTicketLaunch[],
    useWorktrees: boolean,
    orchestrator?: TerminalTab,
    orchestratorMachine?: string,
    remotePaths?: Record<string, string>,
    leadOrchestrator?: TerminalTab
  ) {
    return bridge().autoRunLane(path, targetId, tickets, useWorktrees, orchestrator, orchestratorMachine, remotePaths, leadOrchestrator)
  },

  prepareTicketWorktrees(path: string, tickets: TicketWorktreeRequest[], remote?: RemoteTarget) {
    return bridge().prepareTicketWorktrees(path, tickets, remote)
  },

  runTicketAgent(
    path: string,
    agentId: string,
    prompt: string,
    model?: string,
    sessionId?: string,
    cwd?: string,
    remote?: RemoteTarget,
    sessionName?: string
  ) {
    return bridge().runTicketAgent(path, agentId, prompt, model, sessionId, cwd, remote, sessionName)
  },

  startBackgroundAgent(path: string, launch: BackgroundAgentLaunch, remote?: RemoteTarget) {
    return bridge().startBackgroundAgent(path, launch, remote)
  },

  stopBackgroundAgent(path: string, agentId: string, backgroundId: string, remote?: RemoteTarget) {
    return bridge().stopBackgroundAgent(path, agentId, backgroundId, remote)
  },

  killTicketAgentRun(path: string, sessionId: string, remote?: RemoteTarget) {
    return bridge().killTicketAgentRun(path, sessionId, remote)
  },

  runningBackgroundAgents(path: string, agentId: string, remote?: RemoteTarget) {
    return bridge().runningBackgroundAgents(path, agentId, remote)
  },

  onAgentRetry(callback: (notice: AgentRetryEvent) => void): () => void {
    return bridge().onAgentRetry(callback)
  },

  appStartedAt(): Promise<string> {
    return bridge().appStartedAt()
  },
  getDatabasePath(): Promise<string> {
    return bridge().getDatabasePath()
  },

  terminalTabsAlive(targetId: string, titles: string[]) {
    return bridge().terminalTabsAlive(targetId, titles)
  },
  canFocusTerminalTab(): boolean {
    return Boolean(window.project999?.focusTerminalTab)
  },
  focusTerminalTab(targetId: string, title: string) {
    return bridge().focusTerminalTab!(targetId, title)
  },

  readProjectReadme(path: string) {
    return bridge().readProjectReadme(path)
  },

  readLaneMarkdownContext(kind: LaneMarkdownKind, projectPath: string, laneName: string, filePath: string) {
    return bridge().readLaneMarkdownContext(kind, projectPath, laneName, filePath)
  },

  ensureLaneMarkdownFiles(projectPath: string, laneId: string) {
    return bridge().ensureLaneMarkdownFiles(projectPath, laneId)
  },

  fetchProjectGithub(githubUrl: string) {
    return bridge().fetchProjectGithub(githubUrl)
  },

  getMetrics(projectPaths: string[]) {
    return bridge().getMetrics(projectPaths)
  },

  async activeSpaceId(): Promise<number | null> {
    return (await window.project999?.activeSpaceId?.()) ?? null
  },

  canGenerateMetricsReport() {
    return Boolean(window.project999?.generateMetricsReport)
  },

  generateMetricsReport(request: ReportRequest) {
    return bridge().generateMetricsReport!(toPlainJson(request))
  },

  fetchProjectGithubIssues(githubUrl: string, since?: string) {
    return bridge().fetchProjectGithubIssues(githubUrl, since)
  },

  fetchTicketPullRequest(githubUrl: string, branchName: string, pullRequestUrl?: string) {
    return bridge().fetchTicketPullRequest(githubUrl, branchName, pullRequestUrl)
  },

  canRelease() {
    return Boolean(window.project999?.releaseStatus)
  },

  releaseStatus(projectPath: string) {
    return bridge().releaseStatus!(projectPath)
  },

  checkRelease(projectPath: string) {
    return bridge().checkRelease!(projectPath)
  },

  runRelease(projectPath: string, checkId: string) {
    return bridge().runRelease!(projectPath, checkId)
  },

  onReleaseProgress(callback: (run: ReleaseRun) => void) {
    return bridge().onReleaseProgress!(callback)
  },

  canManageApiKeys() {
    return Boolean(window.project999?.apiKeyStatuses)
  },

  detectedModels() {
    return window.project999?.detectedModels?.()
  },

  refreshModels() {
    return bridge().refreshModels!()
  },

  apiKeyStatuses() {
    return bridge().apiKeyStatuses!()
  },

  setApiKey(provider: ApiKeyProvider, key: string) {
    return bridge().setApiKey!(provider, key)
  },

  clearApiKey(provider: ApiKeyProvider) {
    return bridge().clearApiKey!(provider)
  }
}
