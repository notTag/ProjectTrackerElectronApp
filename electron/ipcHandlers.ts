/**
 * Request handling for every channel in IPC_CHANNELS, shared by the two
 * transports: Electron IPC (main.ts) and the local web server (web/server.ts).
 * Each transport authenticates the caller first (trusted sender frame / origin
 * guard), then hands the payload here. Nothing in this file imports Electron;
 * the few platform pieces arrive through HandlerDependencies.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  ensureDefaultLaneMarkdown,
  readLaneMarkdownContext,
  resolveAgentMarkdownPath
} from './agentMarkdown.js'
import { killHeadlessRun, runAgentHeadlessWithRetry } from './agentRun.js'
import { killAgentSession, localProcessHost, remoteProcessHost } from './agentSessionKill.js'
import { isBackgroundId, runningBackgroundIds, startBackgroundAgent, stopBackgroundAgent } from './backgroundAgent.js'
import { parseGithubRepo, resolveGithubToken } from './github.js'
import { promptFolderStatus, trashPromptFolder, type TrashItem } from './lanePromptFolder.js'
import { createGithubRequest } from './githubRequest.js'
import {
  LANE_PATCH_KEYS,
  TICKET_PATCH_KEYS,
  invalidPatchError,
  isAutoRunTicketLaunch,
  isNewProjectRequest,
  isProjectPatch,
  isProjectTrackerState,
  isStringArray,
  isSwimLane,
  isTicket,
  isTicketWorktreeRequest,
  patchRejection
} from './ipcValidators.js'
import {
  openGhosttyWithCommands,
  openItermWithCommands,
  openTerminalWithCommands,
  openUri,
  openWithApp,
  run
} from './launchers.js'
import { firstCommitDay, metricWindows, prCounts, pullRequestTimestamps, runningAgentsByProject } from './metrics.js'
import { createProject } from './newProject.js'
import { openProjectIn } from './openIn.js'
import { TERMINAL_TARGETS } from '../src/shared/openInTargets.js'
import {
  defaultConfigHostLister,
  readMachineSettings,
  removeMachine,
  resolveMachine,
  resolveRemoteRun,
  saveMachine,
  setRemoteRepoPath,
  setSshConfigPath,
  type ConfigHostLister
} from './machines.js'
import {
  assertReachable,
  prepareRemoteRun,
  remoteRepositoryRoot,
  remoteRunDirectory,
  remoteTab,
  sshCommand,
  sshTabCommand,
  testConnection
} from './sshHosts.js'
import { scanProjectDirectories } from './scanner/projectScanner.js'
import { clearExitMarkers, commandMarkingExit, withExitMarkers } from './tabExitMarkers.js'
import type {
  CopiedPromptPaths,
  CopyLanePrompts,
  LanePrompts,
  StateRepository,
  WorkflowPromptFiles
} from './storage/stateRepository.js'
import {
  WARP_LAUNCH_CONFIG_PREFIX,
  WARP_TAB_CONFIG_PREFIX,
  WARP_WINDOW_COUNT_ARGS,
  appRunningOsascriptArgs,
  focusTabOsascriptArgs,
  orchestratorTab,
  missingTitleMeansGone,
  tabLiveness,
  tabTitlesOsascriptArgs,
  usableTabTitle,
  warpLaunchConfigYaml,
  warpTabConfigToml
} from './terminalLaunch.js'
import { isWorktreeOf, prepareTicketWorktrees, readOriginUrl } from './ticketWorktree.js'
import {
  copyTicketImages,
  removeTicketImage,
  removeTicketImages,
  resolveAttachmentPath,
  saveTicketImageBytes
} from './ticketImages.js'
import type { IpcChannel } from '../src/shared/bridgeApi.js'
import {
  buildReportData,
  isReportDay,
  localDay,
  reportCsv,
  reportFileName,
  reportHtml,
  reportRange,
  type PullRequestTimestamps,
  type ReportFormat,
  type ReportRange,
  type ReportRequest,
  type ReportResult
} from '../src/shared/metricsReport.js'
import { toPlainJson } from '../src/shared/plainJson.js'
import {
  AGENT_PROMPT_FILE_NAME,
  ORCHESTRATOR_PROMPT_FILE_NAME,
  SWIMLANE_PROMPT_DIRECTORY,
  agentResumeWords,
  agentSessionWords,
  availableAgents,
  canRunInBackground,
  homeRelativeRemotePath,
  isAppWrittenAgentCopy,
  isAppWrittenOrchestratorCopy,
  isRemoteMachine,
  LOCAL_MACHINE,
  isUuid,
  pullRequestNumber,
  shellQuote,
  toPullRequestStatus,
  type Agent,
  type AgentRetryEvent,
  type AutoRunTicketLaunch,
  type GithubPullRequest,
  type TabFocusResult,
  type TerminalTab,
  type SwimLane,
  type TicketWritePatch,
  type LaneWritePatch,
  type ScanProgress,
  type LaneMarkdownKind,
  type WorkflowAction,
  isPublishMode,
  laneFolderName,
  workflowBlockedTitle
} from '../src/shared/projectTypes.js'

const realPathOrSelf = (directory: string) => {
  try {
    return realpathSync(directory)
  } catch {
    return directory
  }
}

export const APP_NAME = 'Project Tracker'

// ponytail: slow fixed poll for writes from other processes (a second app
// instance, the sqlite3 CLI, another browser tab). The renderer also refreshes
// on window focus and when a ticket field gains focus, so this only covers the
// idle case.
export const EXTERNAL_CHANGE_POLL_MS = 10_000

export interface HandlerDependencies {
  homeDirectory: string
  attachmentsRoot: string
  // Runs recorded as running before this moment belong to a process that is gone.
  startedAt: string
  databasePath: string
  tabExitMarkerDirectory: string
  // Absolute path of the chosen folder, or null when the user cancels.
  pickDirectory: (caller: CallContext) => Promise<string | null>
  writeClipboard: (text: string) => void | Promise<void>
  // Opens a file or folder in its default app: Open In on non-mac, and ticket
  // images. Resolves to an error message, empty on success (shell.openPath's shape).
  openPath: (targetPath: string) => Promise<string>
  trashItem: TrashItem
  listSshConfigHosts?: ConfigHostLister
  commandRunners?: Record<string, TerminalCommandRunner>
  keepCallerWindowInFront?: <T>(caller: CallContext, launch: () => Promise<T>) => Promise<T>
  pickSavePath?: (defaultName: string, format: ReportFormat, caller: CallContext) => Promise<string | null>
  renderPdf?: (html: string) => Promise<Uint8Array>
}

type TerminalCommandRunner = (projectPath: string, tabs: TerminalTab[]) => Promise<unknown>

export interface CallContext {
  repository: StateRepository
  onAgentRetry: (notice: AgentRetryEvent) => void
  onScanProgress: (progress: ScanProgress) => void
  // Runs the listener when the caller's page reloads or closes; returns an unsubscribe.
  onPageGone: (listener: () => void) => () => void
}

export type IpcHandler = (payload: unknown, context: CallContext) => unknown

export const normalizePath = (value: string) => path.resolve(value).split(path.sep).join(path.posix.sep)

const WARP_CONFIG_LIFETIME_MS = 60_000

const requestGithub = createGithubRequest(fetch, resolveGithubToken, APP_NAME)

const isOptionalReportDay = (value: unknown): value is string | undefined => value === undefined || isReportDay(value)

const parseReportRequest = (payload: unknown): ReportRequest => {
  const { projectPath, format, start, end } = (payload ?? {}) as Record<string, unknown>
  if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
  if (format !== 'csv' && format !== 'pdf') throw new Error('Invalid report format.')
  if (!isOptionalReportDay(start) || !isOptionalReportDay(end)) throw new Error('Invalid report date.')
  if (start && end && start > end) throw new Error('Report start date is after its end date.')
  return { projectPath, format, start, end }
}

type ReportPullRequests = { pullRequests: PullRequestTimestamps } | { pullRequests?: undefined; unavailableReason: string }

const reportPullRequests = async (githubUrl: string | undefined, range: ReportRange): Promise<ReportPullRequests> => {
  if (!githubUrl) return { unavailableReason: 'No GitHub repo' }
  if (!range.start) return { pullRequests: { openedAt: [], mergedAt: [] } }
  try {
    const { owner, repo } = parseGithubRepo(githubUrl)
    const pullRequests = await pullRequestTimestamps(owner, repo, range.start, range.end, requestGithub)
    return { pullRequests }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { unavailableReason: message || 'PR fetch failed' }
  }
}

const isInsideAny = (target: string, parents: string[]) =>
  parents.some((parent) => target === parent || target.startsWith(`${parent}/`))

const scanDirectoriesOf = (repository: StateRepository) => repository.getState().scanDirectories.map(normalizePath)

export const assertScannedProjectPath = (repository: StateRepository, projectPath: string) => {
  const normalized = normalizePath(projectPath)
  if (!isInsideAny(normalized, scanDirectoriesOf(repository))) {
    throw new Error('Project path is outside configured scan directories.')
  }
  return normalized
}

const PROMPT_FILE_LABELS: Record<LaneMarkdownKind, string> = { agent: 'Agent', orchestrator: 'Agent Orchestrator' }

const PROMPT_FILE_NAMES: Record<LaneMarkdownKind, string> = {
  agent: AGENT_PROMPT_FILE_NAME,
  orchestrator: ORCHESTRATOR_PROMPT_FILE_NAME
}

const errorCodeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? String(error)

const promptFilePathOf = (lane: SwimLane, kind: LaneMarkdownKind) =>
  kind === 'agent' ? lane.agentFilePath : (lane.orchestratorFilePath ?? '')

const readLanePrompt = (
  scanDirectories: string[],
  projectPath: string,
  lane: SwimLane,
  kind: LaneMarkdownKind,
  action: 'publish' | 'clone' = 'publish'
): string => {
  const unshareable = (problem: string) => new Error(`Can't ${action} "${lane.name}": ${problem}`)
  let promptPath: string
  try {
    promptPath = resolveAgentMarkdownPath({ kind, projectPath, laneName: lane.name, filePath: promptFilePathOf(lane, kind) })
  } catch (error) {
    throw unshareable(error instanceof Error ? error.message : String(error))
  }
  if (!isInsideAny(promptPath, scanDirectories)) {
    throw unshareable(`its ${PROMPT_FILE_LABELS[kind]} markdown file is outside the scan directories (${promptPath}).`)
  }
  if (!existsSync(promptPath)) return ''
  const realScanDirectories = scanDirectories.map(realPathOrSelf)
  if (!isInsideAny(realPathOrSelf(promptPath), realScanDirectories)) {
    throw unshareable(`its ${PROMPT_FILE_LABELS[kind]} markdown file links outside the scan directories (${promptPath}).`)
  }
  try {
    return readFileSync(promptPath, 'utf8')
  } catch (error) {
    throw unshareable(`couldn't read ${promptPath} (${errorCodeOf(error)}).`)
  }
}

const readLanePrompts = (scanDirectories: string[], projectPath: string, lane: SwimLane, failWhenUnshareable = false): LanePrompts => {
  const readMarkdown = (kind: LaneMarkdownKind) => {
    try {
      return readLanePrompt(scanDirectories, projectPath, lane, kind)
    } catch (error) {
      if (failWhenUnshareable) throw error
      return ''
    }
  }
  return { agent: readMarkdown('agent'), orchestrator: readMarkdown('orchestrator') }
}

const wasDroppedByPreVerbatimPublish = (kind: LaneMarkdownKind, prompt: string, lane: SwimLane) =>
  kind === 'orchestrator' ? isAppWrittenOrchestratorCopy(prompt) : isAppWrittenAgentCopy(prompt, lane)

const publishPromptFiles = (repository: StateRepository, projectPath: string): Pick<WorkflowPromptFiles, 'read'> => {
  const scanDirectories = scanDirectoriesOf(repository)
  const readPublishable = (lane: SwimLane): [string, LanePrompts] => [lane.id, readLanePrompts(scanDirectories, projectPath, lane, true)]
  return { read: (lanes) => Object.fromEntries(lanes.map(readPublishable)) }
}

const workflowPromptFiles = (repository: StateRepository, projectPath: string) => {
  const scanDirectories = scanDirectoriesOf(repository)
  const contentBeforeWrite = new Map<string, string | null>()
  const createdFolders: string[] = []

  const writePrompt = (lane: SwimLane, kind: LaneMarkdownKind, content: string, ownedFolders: Set<string>) => {
    const promptPath = resolveAgentMarkdownPath({ kind, projectPath, laneName: lane.name, filePath: promptFilePathOf(lane, kind) })
    if (!isInsideAny(promptPath, scanDirectories)) throw new Error('Prompt file is outside configured scan directories.')
    const currentPrompt = readLanePrompts(scanDirectories, projectPath, lane)[kind]
    if (currentPrompt === content) return
    if (content === '' && wasDroppedByPreVerbatimPublish(kind, currentPrompt, lane)) return
    const folder = laneFolderName(lane.name)
    const isAppWrittenCopy = kind === 'agent' && isAppWrittenAgentCopy(currentPrompt, lane)
    const takesOverAnotherPrompt = Boolean(currentPrompt.trim()) && !isAppWrittenCopy && !ownedFolders.has(folder)
    if (takesOverAnotherPrompt) {
      throw new Error(`Another lane here already has a different prompt in the "${folder}" folder.`)
    }
    const existingContent = existsSync(promptPath) ? readFileSync(promptPath, 'utf8') : null
    if (!contentBeforeWrite.has(promptPath)) contentBeforeWrite.set(promptPath, existingContent)
    const createdFolder = mkdirSync(path.dirname(promptPath), { recursive: true })
    if (createdFolder) createdFolders.push(createdFolder)
    writeFileSync(promptPath, content, 'utf8')
  }

  const readPrompts = (lanes: SwimLane[]) => {
    const promptsByLane = lanes.map((lane): [string, LanePrompts] => [lane.id, readLanePrompts(scanDirectories, projectPath, lane)])
    return Object.fromEntries(promptsByLane)
  }

  const promptFiles: WorkflowPromptFiles = {
    read: readPrompts,
    write: (lanes, prompts, replacedLanes) => {
      const ownedFolders = new Set(replacedLanes.map((lane) => laneFolderName(lane.name)))
      for (const lane of lanes) {
        const published = prompts[lane.id] ?? { agent: '', orchestrator: '' }
        writePrompt(lane, 'agent', published.agent, ownedFolders)
        writePrompt(lane, 'orchestrator', published.orchestrator, ownedFolders)
      }
    }
  }

  const restore = () => {
    for (const [promptPath, previousContent] of contentBeforeWrite) {
      if (previousContent === null) rmSync(promptPath, { force: true })
      else writeFileSync(promptPath, previousContent, 'utf8')
    }
    for (const folder of createdFolders) rmSync(folder, { recursive: true, force: true })
  }

  return { promptFiles, restore }
}

const withPromptFiles = <Result>(
  repository: StateRepository,
  projectPath: string,
  apply: (promptFiles: WorkflowPromptFiles) => Result
): Result => {
  const { promptFiles, restore } = workflowPromptFiles(repository, projectPath)
  try {
    return apply(promptFiles)
  } catch (error) {
    restore()
    throw error
  }
}

const freePromptCopyFolder = (projectPath: string, laneName: string, workflowName: string) => {
  const promptDirectory = path.join(path.resolve(projectPath), SWIMLANE_PROMPT_DIRECTORY)
  const baseName = `${laneFolderName(laneName)}-${laneFolderName(workflowName)}`
  let folderPath = path.join(promptDirectory, baseName)
  for (let suffix = 2; existsSync(folderPath); suffix++) {
    folderPath = path.join(promptDirectory, `${baseName}-${suffix}`)
  }
  return folderPath
}

const lanePromptCopier = (repository: StateRepository, projectPath: string) => {
  const scanDirectories = scanDirectoriesOf(repository)
  const createdFolders: string[] = []

  const readCopyable = (lane: SwimLane, kind: LaneMarkdownKind) => readLanePrompt(scanDirectories, projectPath, lane, kind, 'clone')

  const copyPrompt = (kind: LaneMarkdownKind, prompt: string, folderPath: string) => {
    const copyPath = path.join(folderPath, PROMPT_FILE_NAMES[kind])
    if (prompt) writeFileSync(copyPath, prompt, 'utf8')
    return copyPath
  }

  const copyLane = (lane: SwimLane, workflowName: string): CopiedPromptPaths | undefined => {
    const agentPrompt = readCopyable(lane, 'agent')
    const orchestratorPrompt = readCopyable(lane, 'orchestrator')
    if (!agentPrompt && !orchestratorPrompt) return undefined
    const folderPath = freePromptCopyFolder(projectPath, lane.name, workflowName)
    const createdFolder = mkdirSync(folderPath, { recursive: true })
    if (createdFolder) createdFolders.push(createdFolder)
    return {
      agentFilePath: copyPrompt('agent', agentPrompt, folderPath),
      orchestratorFilePath: copyPrompt('orchestrator', orchestratorPrompt, folderPath)
    }
  }

  const copyPrompts: CopyLanePrompts = (lanes, workflowName) => {
    const copies = lanes.map((lane): [string, CopiedPromptPaths | undefined] => [lane.id, copyLane(lane, workflowName)])
    const copiedLanes = copies.filter((copy): copy is [string, CopiedPromptPaths] => copy[1] !== undefined)
    return Object.fromEntries(copiedLanes)
  }

  const removeCopies = () => {
    for (const folder of createdFolders) rmSync(folder, { recursive: true, force: true })
  }

  return { copyPrompts, removeCopies }
}

const pullSharedWorkflowUpdates = (repository: StateRepository, projectPaths: string[]) =>
  pullSharedUpdates(repository, projectPaths, (projectPath) =>
    withPromptFiles(repository, projectPath, (promptFiles) => repository.pullWorkflowUpdates(projectPath, promptFiles))
  )

const pullEachLaneUpdate = (repository: StateRepository, projectPath: string) => {
  for (const laneId of repository.outdatedLinkedLaneIds(projectPath)) {
    try {
      withPromptFiles(repository, projectPath, (promptFiles) => repository.pullLaneUpdate(projectPath, laneId, promptFiles))
    } catch {
      continue
    }
  }
}

const pullSharedLaneUpdates = (repository: StateRepository, projectPaths: string[]) =>
  pullSharedUpdates(repository, projectPaths, (projectPath) => pullEachLaneUpdate(repository, projectPath))

const assertNoAgentsRunning = async (projectPath: string, action: WorkflowAction) => {
  const runningAgents = await runningAgentsByProject([projectPath])
  if (runningAgents[projectPath]) throw new Error(workflowBlockedTitle(action, []))
}

type SharedUpdatePull = (projectPath: string) => void

const pullSharedUpdates = async (repository: StateRepository, projectPaths: string[], pull: SharedUpdatePull) => {
  const scanDirectories = scanDirectoriesOf(repository)
  const scannedPaths = projectPaths.filter((projectPath) => isInsideAny(projectPath, scanDirectories))
  if (scannedPaths.length === 0) return
  const runningAgents = await runningAgentsByProject(scannedPaths).catch(() => undefined)
  if (!runningAgents) return
  const idlePaths = scannedPaths.filter((projectPath) => !runningAgents[projectPath])
  for (const projectPath of idlePaths) {
    try {
      pull(projectPath)
    } catch {
      continue
    }
  }
}

const withDefaultLaneMarkdownFiles = (repository: StateRepository, projectPath: string, lane: SwimLane): SwimLane => {
  if (!existsSync(projectPath)) return lane
  const laneFolder = { projectPath, laneName: lane.name }
  const patch: LaneWritePatch = {}
  if (!lane.agentFilePath.trim()) {
    patch.agentFilePath = ensureDefaultLaneMarkdown({ ...laneFolder, kind: 'agent' })
  }
  if (!lane.orchestratorFilePath?.trim()) {
    patch.orchestratorFilePath = ensureDefaultLaneMarkdown({ ...laneFolder, kind: 'orchestrator' })
  }
  const hasMissingPaths = Object.keys(patch).length > 0
  return hasMissingPaths ? repository.updateSwimLane(projectPath, lane.id, patch) : lane
}

const SESSION_NAME_MAX_LENGTH = 200

const isSessionName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= SESSION_NAME_MAX_LENGTH && !/\p{Cc}/u.test(value)

const backgroundAgentOf = (repository: StateRepository, agentId: unknown): Agent => {
  const agent = availableAgents(repository.getState()).find((entry) => entry.id === agentId)
  if (!agent) throw new Error(`Unknown agent: ${String(agentId)}`)
  if (!canRunInBackground(agent)) throw new Error(`${agent.name} cannot run in the background.`)
  return agent
}

const agentRunDirectory = async (repository: StateRepository, projectPath: string, cwd: string | undefined) => {
  if (cwd === undefined) return projectPath
  if (normalizePath(cwd) === projectPath) return projectPath
  assertScannedProjectPath(repository, cwd)
  const requestedDirectory = realpathSync(cwd)
  const isProjectWorktree = await isWorktreeOf(projectPath, requestedDirectory)
  if (!isProjectWorktree) throw new Error('Agent directory is not a worktree of this project.')
  return requestedDirectory
}

// Two lanes started back to back hand Warp two URIs at once, and Warp dropped
// one of them in the #116 repro, so launches are queued the same way Ghostty's
// are. A failed launch rejects to its caller without stalling the queue.
let warpLaunchQueue: Promise<unknown> = Promise.resolve()

export const createIpcHandlers = (dependencies: HandlerDependencies): Record<IpcChannel, IpcHandler> => {
  const { tabExitMarkerDirectory } = dependencies
  const listConfigHosts = dependencies.listSshConfigHosts ?? defaultConfigHostLister
  const machineSettingsOf = (repository: StateRepository) => readMachineSettings(repository, listConfigHosts)
  const backgroundRunPlace = async (repository: StateRepository, projectPath: unknown, machine: unknown, remotePath: unknown) => {
    if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
    const normalized = assertScannedProjectPath(repository, projectPath)
    const isRemote = typeof machine === 'string' && isRemoteMachine(machine)
    if (!isRemote) return { directory: normalized, remote: undefined }
    const remote = resolveRemoteRun(machine, remotePath, machineSettingsOf(repository))
    const { remoteRoot } = await prepareRemoteRun(remote, [], false, () => readOriginUrl(normalized))
    return { directory: remoteRunDirectory(remoteRoot, undefined), remote: remote.machine }
  }
  // This executes the command rather than pasting it. What makes that safe is the
  // single-quote wrapping applied in ticketShellCommand: ticket text — which can
  // arrive from a GitHub issue — lands as one literal argument to the agent, never
  // as shell code.
  const sweptWarpConfigDirectory = (directoryName: string, prefix: string, extension: string) => {
    const configDirectory = path.join(dependencies.homeDirectory, '.warp', directoryName)
    mkdirSync(configDirectory, { recursive: true })
    const staleBefore = Date.now() - WARP_CONFIG_LIFETIME_MS
    for (const fileName of readdirSync(configDirectory)) {
      if (!fileName.startsWith(prefix) || !fileName.endsWith(extension)) continue
      const filePath = path.join(configDirectory, fileName)
      const fileStats = statSync(filePath, { throwIfNoEntry: false })
      if (fileStats && fileStats.mtimeMs < staleBefore) rmSync(filePath, { force: true })
    }
    return configDirectory
  }

  const removeAfterWarpReadsIt = (configPath: string) =>
    setTimeout(() => rmSync(configPath, { force: true }), WARP_CONFIG_LIFETIME_MS).unref()

  const uniqueStem = (prefix: string) => prefix + randomUUID().replaceAll('-', '_')

  const warpHasWindow = async () => {
    try {
      const windowCount = await run('osascript', WARP_WINDOW_COUNT_ARGS)
      return Number(windowCount) !== 0
    } catch {
      return true
    }
  }

  const openWarpTabConfigs = async (projectPath: string, tabs: TerminalTab[]) => {
    const configDirectory = sweptWarpConfigDirectory('tab_configs', WARP_TAB_CONFIG_PREFIX, '.toml')
    for (const tab of tabs) {
      const stem = uniqueStem(WARP_TAB_CONFIG_PREFIX)
      const configPath = path.join(configDirectory, `${stem}.toml`)
      writeFileSync(configPath, warpTabConfigToml(projectPath, tab), 'utf8')
      await openUri(`warp://tab_config/${stem}`)
      removeAfterWarpReadsIt(configPath)
    }
  }

  const openWarpLaunchConfig = async (projectPath: string, tabs: TerminalTab[]) => {
    const configDirectory = sweptWarpConfigDirectory('launch_configurations', WARP_LAUNCH_CONFIG_PREFIX, '.yaml')
    const stem = uniqueStem(WARP_LAUNCH_CONFIG_PREFIX)
    const configPath = path.join(configDirectory, `${stem}.yaml`)
    writeFileSync(configPath, warpLaunchConfigYaml(stem, projectPath, tabs), 'utf8')
    await openUri(`warp://launch/${stem}`)
    removeAfterWarpReadsIt(configPath)
  }

  const openWarpWithCommands = (projectPath: string, tabs: TerminalTab[]) => {
    const launch = warpLaunchQueue.then(async () => {
      const openWarpTabs = (await warpHasWindow()) ? openWarpTabConfigs : openWarpLaunchConfig
      await openWarpTabs(projectPath, tabs)
    })
    warpLaunchQueue = launch.catch(() => undefined)
    return launch
  }

  // Only the terminals can run a ticket's command; the editors in the allowlist
  // have no shell to run it in and keep the clipboard hand-off. Warp adds its
  // tabs to the focused Warp window, or opens one when none is; Ghostty to one
  // window per project, Space and role (ticket agents or orchestrators) while
  // that window is still open; Terminal and iTerm2 open
  // one new window per launch with a tab per command.
  const MAC_COMMAND_RUNNERS: Record<string, TerminalCommandRunner> = {
    warp: openWarpWithCommands,
    terminal: openTerminalWithCommands,
    iterm2: openItermWithCommands,
    ghostty: openGhosttyWithCommands
  }
  const platformCommandRunners = process.platform === 'darwin' ? MAC_COMMAND_RUNNERS : {}
  const launchingRunners = dependencies.commandRunners ?? platformCommandRunners
  const clearingExitMarkers = (runCommands: TerminalCommandRunner): TerminalCommandRunner => (projectPath, tabs) => {
    clearExitMarkers(tabExitMarkerDirectory, tabs)
    return runCommands(projectPath, tabs)
  }
  const COMMAND_RUNNERS = Object.fromEntries(
    Object.entries(launchingRunners).map(([targetId, runCommands]) => [targetId, clearingExitMarkers(runCommands)])
  )
  const RUNNERS_THAT_HAND_FOCUS_BACK = new Set(['ghostty'])
  const launchInFrontOf = <T>(caller: CallContext, targetId: string, launch: () => Promise<T>) => {
    const keepInFront = dependencies.keepCallerWindowInFront
    if (!keepInFront || !RUNNERS_THAT_HAND_FOCUS_BACK.has(targetId)) return launch()
    return keepInFront(caller, launch)
  }

  const { attachmentsRoot } = dependencies
  const activeScans = new Map<StateRepository, AbortController>()

  return {
    'project-state:get': async (_payload, { repository }) => {
      await pullSharedWorkflowUpdates(repository, repository.boardsWithWorkflowUpdates())
      await pullSharedLaneUpdates(repository, repository.boardsWithLaneUpdates())
      return toPlainJson(repository.getState())
    },

    // Null when nothing outside this caller wrote since its last read, so the
    // renderer can call this freely without re-reading the whole database.
    'project-state:refresh': (_payload, { repository }) => {
      if (!repository.hasExternalChanges()) return null
      return toPlainJson(repository.getState())
    },

    'project-state:save': (state, { repository }) => {
      if (!isProjectTrackerState(state)) throw new Error('Invalid project state payload.')
      return toPlainJson(repository.saveState({
        ...state,
        scanDirectories: state.scanDirectories.map(normalizePath),
        hiddenPaths: state.hiddenPaths.map(normalizePath),
        thirdPartyPaths: state.thirdPartyPaths.map(normalizePath)
      }))
    },

    // Per-entity writes: ordinary edits send only the entity they touch. Each
    // returns the row as stored, never a state re-read; outside changes still
    // arrive through project-state:refresh.
    'ticket:create': (payload, { repository }) => {
      const { projectPath, ticket } = (payload ?? {}) as { projectPath?: unknown; ticket?: unknown }
      if (typeof projectPath !== 'string' || !isTicket(ticket)) throw new Error('Invalid ticket create payload.')
      return toPlainJson(repository.createTicket(normalizePath(projectPath), ticket))
    },

    'ticket:update': (payload, { repository }) => {
      const { id, patch } = (payload ?? {}) as { id?: unknown; patch?: unknown }
      if (typeof id !== 'string') throw new Error('Invalid ticket update payload.')
      const rejection = patchRejection(TICKET_PATCH_KEYS, patch)
      if (rejection !== undefined) throw invalidPatchError('ticket', rejection)
      return toPlainJson(repository.updateTicket(id, patch as TicketWritePatch))
    },

    'ticket:delete': (payload, { repository }) => {
      const { id } = (payload ?? {}) as { id?: unknown }
      if (typeof id !== 'string') throw new Error('Invalid ticket delete payload.')
      repository.deleteTicket(id)
      // The row is already gone, so a cleanup failure must not report a failed delete.
      try {
        removeTicketImages(attachmentsRoot, id)
      } catch (error) {
        console.warn(`Could not remove attachments for ticket ${id}:`, error)
      }
    },

    // Pasted, dropped or (on the web) browser-picked image data, which has bytes
    // but no file path. IPC structured-clones a Uint8Array; the web server's JSON
    // body carries the same bytes as a base64 string.
    'ticket-images:save-bytes': (payload) => {
      const { ticketId, bytes, fileName, mimeType } = (payload ?? {}) as {
        ticketId?: unknown
        bytes?: unknown
        fileName?: unknown
        mimeType?: unknown
      }
      const fileBytes = typeof bytes === 'string' ? Buffer.from(bytes, 'base64') : bytes
      const isValidPayload =
        typeof ticketId === 'string' &&
        fileBytes instanceof Uint8Array &&
        typeof fileName === 'string' &&
        typeof mimeType === 'string'
      if (!isValidPayload) throw new Error('Invalid ticket image payload.')
      return saveTicketImageBytes(attachmentsRoot, ticketId, fileBytes, fileName, mimeType)
    },

    'ticket-images:remove': (payload) => {
      const { ticketId, imagePath } = (payload ?? {}) as { ticketId?: unknown; imagePath?: unknown }
      if (typeof ticketId !== 'string' || typeof imagePath !== 'string') throw new Error('Invalid ticket image payload.')
      removeTicketImage(attachmentsRoot, ticketId, imagePath)
    },

    'ticket-images:copy': (payload) => {
      const { ticketId, imagePaths } = (payload ?? {}) as { ticketId?: unknown; imagePaths?: unknown }
      if (typeof ticketId !== 'string' || !isStringArray(imagePaths)) throw new Error('Invalid ticket image payload.')
      return copyTicketImages(attachmentsRoot, ticketId, imagePaths)
    },

    'ticket-images:open': async (payload) => {
      const imagePath = resolveAttachmentPath(attachmentsRoot, String(payload))
      if (!imagePath) throw new Error('Not a ticket attachment.')
      const failureMessage = await dependencies.openPath(imagePath)
      if (failureMessage) throw new Error(failureMessage)
    },

    'lane:create': (payload, { repository }) => {
      const { projectPath, lane } = (payload ?? {}) as { projectPath?: unknown; lane?: unknown }
      if (typeof projectPath !== 'string' || !isSwimLane(lane)) throw new Error('Invalid lane create payload.')
      const normalized = normalizePath(projectPath)
      const created = repository.createSwimLane(normalized, lane)
      const projectIsScanned = isInsideAny(normalized, scanDirectoriesOf(repository))
      if (!projectIsScanned) return toPlainJson(created)
      try {
        return toPlainJson(withDefaultLaneMarkdownFiles(repository, normalized, created))
      } catch {
        return toPlainJson(created)
      }
    },

    'lane:ensure-markdown-files': (payload, { repository }) => {
      const { projectPath, laneId } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid lane markdown payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      const lane = repository.lane(normalized, laneId)
      if (!lane) return null
      return toPlainJson(withDefaultLaneMarkdownFiles(repository, normalized, lane))
    },

    'lane:update': (payload, { repository }) => {
      const { projectPath, laneId, patch } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown; patch?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid lane update payload.')
      const rejection = patchRejection(LANE_PATCH_KEYS, patch)
      if (rejection !== undefined) throw invalidPatchError('lane', rejection)
      return toPlainJson(repository.updateSwimLane(normalizePath(projectPath), laneId, patch as LaneWritePatch))
    },

    'lane:reorder': (payload, { repository }) => {
      const { projectPath, laneIds } = (payload ?? {}) as { projectPath?: unknown; laneIds?: unknown }
      if (typeof projectPath !== 'string' || !isStringArray(laneIds)) throw new Error('Invalid lane reorder payload.')
      repository.reorderSwimLanes(normalizePath(projectPath), laneIds)
    },

    'lane:delete': (payload, { repository }) => {
      const { projectPath, laneId } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid lane delete payload.')
      repository.deleteSwimLane(normalizePath(projectPath), laneId)
    },

    'lane:prompt-folder-status': (payload, { repository }) => {
      const { projectPath, laneId } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid prompt folder payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      const lane = repository.lane(normalized, laneId)
      if (!lane) return null
      return toPlainJson(promptFolderStatus(repository, normalized, lane.name, lane.id))
    },

    'lane:trash-prompt-folder': async (payload, { repository }) => {
      const { projectPath, laneName } = (payload ?? {}) as { projectPath?: unknown; laneName?: unknown }
      if (typeof projectPath !== 'string' || typeof laneName !== 'string') throw new Error('Invalid prompt folder payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      await trashPromptFolder(repository, normalized, laneName, dependencies.trashItem)
    },

    'workflow:activate': async (payload, { repository }) => {
      const { projectPath, workflowId, saveFirst } = (payload ?? {}) as {
        projectPath?: unknown
        workflowId?: unknown
        saveFirst?: unknown
      }
      if (typeof projectPath !== 'string' || typeof workflowId !== 'string') throw new Error('Invalid workflow activate payload.')
      const normalized = normalizePath(projectPath)
      const boardHasUpdates = repository.boardsWithWorkflowUpdates().includes(normalized)
      if (boardHasUpdates) await pullSharedWorkflowUpdates(repository, [normalized])
      const activated = repository.activateWorkflow(normalized, workflowId, saveFirst === true)
      const laneUpdatesWaiting = repository.boardsWithLaneUpdates().includes(normalized)
      if (!laneUpdatesWaiting) return toPlainJson(activated)
      await pullSharedLaneUpdates(repository, [normalized])
      return toPlainJson(repository.getState())
    },

    'workflow:createEmpty': (payload, { repository }) => {
      const { projectPath, name } = (payload ?? {}) as { projectPath?: unknown; name?: unknown }
      if (typeof projectPath !== 'string' || typeof name !== 'string') throw new Error('Invalid workflow create payload.')
      return toPlainJson(repository.createEmptyWorkflow(normalizePath(projectPath), name))
    },

    'workflow:save': (payload, { repository }) => {
      const { projectPath } = (payload ?? {}) as { projectPath?: unknown }
      if (typeof projectPath !== 'string') throw new Error('Invalid workflow save payload.')
      return toPlainJson(repository.saveActiveWorkflow(normalizePath(projectPath)))
    },

    'workflow:clone': (payload, { repository }) => {
      const { projectPath, name } = (payload ?? {}) as { projectPath?: unknown; name?: unknown }
      if (typeof projectPath !== 'string' || typeof name !== 'string') throw new Error('Invalid workflow clone payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      const { copyPrompts, removeCopies } = lanePromptCopier(repository, normalized)
      try {
        return toPlainJson(repository.cloneWorkflow(normalized, name, copyPrompts))
      } catch (error) {
        removeCopies()
        throw error
      }
    },

    'workflow:delete': async (payload, { repository }) => {
      const { projectPath, workflowId } = (payload ?? {}) as { projectPath?: unknown; workflowId?: unknown }
      if (typeof projectPath !== 'string' || typeof workflowId !== 'string') throw new Error('Invalid workflow delete payload.')
      const normalized = normalizePath(projectPath)
      await assertNoAgentsRunning(normalized, 'Deleting a workflow')
      return toPlainJson(repository.deleteWorkflow(normalized, workflowId))
    },

    'workflow:setDefault': (payload, { repository }) => {
      const { projectPath, workflowId } = (payload ?? {}) as { projectPath?: unknown; workflowId?: unknown }
      const isValidWorkflowId = workflowId === null || typeof workflowId === 'string'
      if (typeof projectPath !== 'string' || !isValidWorkflowId) throw new Error('Invalid default workflow payload.')
      return toPlainJson(repository.setDefaultWorkflow(normalizePath(projectPath), workflowId))
    },

    'project:set-global-rules': (payload, { repository }) => {
      const { projectPath, kind, rules } = (payload ?? {}) as { projectPath?: unknown; kind?: unknown; rules?: unknown }
      const isRuleKind = kind === 'agent' || kind === 'orchestrator'
      const isRuleList = Array.isArray(rules) && rules.every((rule) => typeof rule === 'string')
      if (typeof projectPath !== 'string' || !isRuleKind || !isRuleList) throw new Error('Invalid global rules payload.')
      return toPlainJson(repository.setGlobalRules(normalizePath(projectPath), kind, rules))
    },

    'project:set-lead-orchestrator-prompt': (payload, { repository }) => {
      const { projectPath, prompt } = (payload ?? {}) as { projectPath?: unknown; prompt?: unknown }
      if (typeof projectPath !== 'string' || typeof prompt !== 'string') throw new Error('Invalid Lead orchestrator prompt payload.')
      return toPlainJson(repository.setLeadOrchestratorPrompt(normalizePath(projectPath), prompt))
    },

    'workflow:rename': (payload, { repository }) => {
      const { projectPath, workflowId, name } = (payload ?? {}) as {
        projectPath?: unknown
        workflowId?: unknown
        name?: unknown
      }
      const isValidPayload = typeof projectPath === 'string' && typeof workflowId === 'string' && typeof name === 'string'
      if (!isValidPayload) throw new Error('Invalid workflow rename payload.')
      return toPlainJson(repository.renameWorkflow(normalizePath(projectPath), workflowId, name))
    },

    'workflow:summaries': (payload, { repository }) => {
      const { projectPath } = (payload ?? {}) as { projectPath?: unknown }
      if (typeof projectPath !== 'string') throw new Error('Invalid workflow summaries payload.')
      return toPlainJson(repository.workflowSummaries(normalizePath(projectPath)))
    },

    'lane-store:list': (_payload, { repository }) => toPlainJson(repository.listLaneStore()),

    'lane-store:publish': (payload, { repository }) => {
      const { projectPath, laneId } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid lane publish payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      return toPlainJson(repository.publishLane(normalized, laneId, publishPromptFiles(repository, normalized)))
    },

    'lane-store:delete': (payload, { repository }) => {
      const { entryId } = (payload ?? {}) as { entryId?: unknown }
      if (typeof entryId !== 'string') throw new Error('Invalid lane store delete payload.')
      return toPlainJson(repository.deleteLaneStoreEntry(entryId))
    },

    'lane-store:add': async (payload, { repository }) => {
      const { projectPath, entryId, versionId } = (payload ?? {}) as { projectPath?: unknown; entryId?: unknown; versionId?: unknown }
      const versionIdValid = versionId === undefined || typeof versionId === 'string'
      if (typeof projectPath !== 'string' || typeof entryId !== 'string' || !versionIdValid) {
        throw new Error('Invalid lane store add payload.')
      }
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Adding a lane')
      return toPlainJson(
        withPromptFiles(repository, normalized, (promptFiles) =>
          repository.addLaneFromStore(normalized, entryId, promptFiles, versionId)
        )
      )
    },

    'lane-store:history': (payload, { repository }) => {
      const { entryId } = (payload ?? {}) as { entryId?: unknown }
      if (typeof entryId !== 'string') throw new Error('Invalid lane store history payload.')
      return toPlainJson(repository.laneStoreHistory(entryId))
    },

    'lane-store:restore': async (payload, { repository }) => {
      const { projectPath, entryId, versionId } = (payload ?? {}) as { projectPath?: unknown; entryId?: unknown; versionId?: unknown }
      if (typeof projectPath !== 'string' || typeof entryId !== 'string' || typeof versionId !== 'string') {
        throw new Error('Invalid lane store restore payload.')
      }
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Restore')
      repository.restoreLaneStoreVersion(normalized, entryId, versionId)
      await pullSharedLaneUpdates(repository, [normalized])
      return toPlainJson(repository.getState())
    },

    'lane-store:get-update': async (payload, { repository }) => {
      const { projectPath, laneId } = (payload ?? {}) as { projectPath?: unknown; laneId?: unknown }
      if (typeof projectPath !== 'string' || typeof laneId !== 'string') throw new Error('Invalid lane update payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Get update')
      return toPlainJson(
        withPromptFiles(repository, normalized, (promptFiles) => repository.forceLaneUpdate(normalized, laneId, promptFiles))
      )
    },

    'workflow-store:list': (_payload, { repository }) => toPlainJson(repository.listWorkflowStore()),

    'workflow-store:publish': (payload, { repository }) => {
      const { projectPath, workflowId, mode = 'overwrite' } = (payload ?? {}) as {
        projectPath?: unknown
        workflowId?: unknown
        mode?: unknown
      }
      const validPayload = typeof projectPath === 'string' && typeof workflowId === 'string' && isPublishMode(mode)
      if (!validPayload) throw new Error('Invalid workflow publish payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      const promptFiles = publishPromptFiles(repository, normalized)
      return toPlainJson(repository.publishWorkflow(normalized, workflowId, promptFiles, mode))
    },

    'workflow-store:delete': (payload, { repository }) => {
      const { entryId } = (payload ?? {}) as { entryId?: unknown }
      if (typeof entryId !== 'string') throw new Error('Invalid workflow store delete payload.')
      return toPlainJson(repository.deleteWorkflowStoreEntry(entryId))
    },

    'workflow-store:add': async (payload, { repository }) => {
      const { projectPath, entryId, versionId } = (payload ?? {}) as {
        projectPath?: unknown
        entryId?: unknown
        versionId?: unknown
      }
      const versionIdValid = versionId === undefined || typeof versionId === 'string'
      if (typeof projectPath !== 'string' || typeof entryId !== 'string' || !versionIdValid) {
        throw new Error('Invalid workflow store add payload.')
      }
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Adding a workflow')
      return toPlainJson(
        withPromptFiles(repository, normalized, (promptFiles) =>
          repository.addWorkflowFromStore(normalized, entryId, promptFiles, versionId)
        )
      )
    },

    'workflow-store:history': (payload, { repository }) => {
      const { entryId } = (payload ?? {}) as { entryId?: unknown }
      if (typeof entryId !== 'string') throw new Error('Invalid workflow history payload.')
      return toPlainJson(repository.listWorkflowStoreHistory(entryId))
    },

    'workflow-store:restore': async (payload, { repository }) => {
      const { projectPath, workflowId, versionId } = (payload ?? {}) as {
        projectPath?: unknown
        workflowId?: unknown
        versionId?: unknown
      }
      if (typeof projectPath !== 'string' || typeof workflowId !== 'string' || typeof versionId !== 'string') {
        throw new Error('Invalid workflow restore payload.')
      }
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Restore')
      return toPlainJson(
        withPromptFiles(repository, normalized, (promptFiles) =>
          repository.restoreWorkflowStoreVersion(normalized, workflowId, versionId, promptFiles)
        )
      )
    },

    'workflow-store:get-update': async (payload, { repository }) => {
      const { projectPath, workflowId } = (payload ?? {}) as { projectPath?: unknown; workflowId?: unknown }
      if (typeof projectPath !== 'string' || typeof workflowId !== 'string') throw new Error('Invalid workflow update payload.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      await assertNoAgentsRunning(normalized, 'Get update')
      return toPlainJson(
        withPromptFiles(repository, normalized, (promptFiles) =>
          repository.forceWorkflowUpdate(normalized, workflowId, promptFiles)
        )
      )
    },

    'project:update': (payload, { repository }) => {
      const { path: projectPath, patch } = (payload ?? {}) as { path?: unknown; patch?: unknown }
      if (typeof projectPath !== 'string' || !isProjectPatch(patch)) throw new Error('Invalid project update payload.')
      return toPlainJson(repository.updateProject(normalizePath(projectPath), patch))
    },

    'projects:scan': async (payload, { repository, onScanProgress, onPageGone }) => {
      const candidate = (payload ?? {}) as {
        scanDirectories?: unknown
        hiddenPaths?: unknown
        thirdPartyPaths?: unknown
      }
      if (
        !isStringArray(candidate.scanDirectories) ||
        !isStringArray(candidate.hiddenPaths) ||
        !isStringArray(candidate.thirdPartyPaths)
      ) {
        throw new Error('Invalid scan payload.')
      }

      if (activeScans.has(repository)) throw new Error('A scan is already running.')

      const scan = new AbortController()
      activeScans.set(repository, scan)
      // A cancelled walk can still be finishing an fs call after a newer scan starts;
      // its progress must not show up in the newer scan.
      const sendProgress = (progress: ScanProgress) => {
        if (activeScans.get(repository) === scan) onScanProgress(progress)
      }
      // A reload or window close drops the renderer's scanning state and its Cancel button, so a hung
      // scan would otherwise block every later scan until restart.
      const stopWatchingPage = onPageGone(() => scan.abort())
      try {
        const result = await scanProjectDirectories(
          candidate.scanDirectories.map(normalizePath),
          candidate.hiddenPaths.map(normalizePath),
          candidate.thirdPartyPaths.map(normalizePath),
          { signal: scan.signal, onProgress: sendProgress }
        )
        return toPlainJson(result)
      } finally {
        activeScans.delete(repository)
        stopWatchingPage()
      }
    },

    'projects:scan-cancel': (_payload, { repository }) => {
      activeScans.get(repository)?.abort()
    },

    'dialog:pick-scan-directory': async (_payload, caller) => {
      const picked = await dependencies.pickDirectory(caller)
      return picked === null ? null : normalizePath(picked)
    },

    'project:create': async (payload, { repository }) => {
      if (!isNewProjectRequest(payload)) throw new Error('Invalid new project payload.')
      const state = repository.getState()
      const projectPaths = state.snapshot.projects.map((project) => project.path)
      const scope = { scanDirectories: state.scanDirectories, projectPaths, hiddenPaths: state.hiddenPaths }
      return createProject(payload, scope)
    },

    'project:open-in': (payload, { repository }) => {
      const isMac = process.platform === 'darwin'
      return openProjectIn(payload, {
        assertScannedProjectPath: (projectPath) => assertScannedProjectPath(repository, projectPath),
        writeClipboard: (text) => void dependencies.writeClipboard(text),
        commandRunnerFor: (targetId) => (isMac ? COMMAND_RUNNERS[targetId] : undefined),
        openFolder: (appName, projectPath) => (isMac ? openWithApp(appName, projectPath) : dependencies.openPath(projectPath)),
        remoteCommandFor: (machineRef, remotePath, command) => {
          const settings = machineSettingsOf(repository)
          if (remotePath === undefined) return sshCommand(resolveMachine(machineRef, settings), command)
          const remote = resolveRemoteRun(machineRef, remotePath, settings)
          return sshTabCommand(remote.machine, homeRelativeRemotePath(remote.path), command)
        }
      })
    },

    // Commands come from the renderer, same trust as project:open-in: each one
    // carries its prompt single-quoted by ticketShellCommand. The target is
    // resolved against the runner table, so only a known terminal is launched.
    'lane:auto-run': async (payload, caller) => {
      const { repository } = caller
      const { projectPath, targetId, tickets, useWorktrees, orchestrator, orchestratorMachine, remotePaths, leadOrchestrator } = (payload ?? {}) as {
        projectPath?: unknown
        targetId?: unknown
        tickets?: unknown
        useWorktrees?: unknown
        orchestrator?: unknown
        orchestratorMachine?: unknown
        remotePaths?: unknown
        leadOrchestrator?: unknown
      }
      if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
      if (!Array.isArray(tickets) || tickets.length === 0) throw new Error('No tickets to run.')
      if (!tickets.every(isAutoRunTicketLaunch)) throw new Error('Invalid Auto Run ticket.')
      const orchestratorLaunch = orchestratorTab(orchestrator)
      const leadOrchestratorLaunch = orchestratorTab(leadOrchestrator)
      const orchestratorMachineRef = orchestratorMachine ?? LOCAL_MACHINE
      if (typeof orchestratorMachineRef !== 'string') throw new Error('Invalid Auto Run orchestrator.')
      const isOrchestratorRemote = isRemoteMachine(orchestratorMachineRef)
      if (isOrchestratorRemote && !orchestratorLaunch) throw new Error('Invalid Auto Run orchestrator.')
      // hasOwn, not a bare index: 'constructor' would otherwise resolve to Object.
      const isKnownTerminal = typeof targetId === 'string' && Object.hasOwn(COMMAND_RUNNERS, targetId)
      const runCommands = isKnownTerminal ? COMMAND_RUNNERS[targetId] : undefined
      if (!runCommands || typeof targetId !== 'string') throw new Error(`Auto Run cannot use terminal: ${targetId}`)
      const normalized = assertScannedProjectPath(repository, projectPath)
      const prefersWorktrees = useWorktrees === true
      const remotePathByMachine = (remotePaths ?? {}) as Record<string, unknown>
      const settings = machineSettingsOf(repository)

      const machineRefOf = (ticket: AutoRunTicketLaunch) =>
        ticket.machine && isRemoteMachine(ticket.machine) ? ticket.machine : LOCAL_MACHINE
      const ticketIndexesOn = (machineRef: string) =>
        tickets.flatMap((ticket, index) => (machineRefOf(ticket) === machineRef ? [index] : []))
      const ticketMachineRefs = new Set(tickets.map(machineRefOf))
      const remoteMachineRefs = [...ticketMachineRefs].filter(isRemoteMachine)
      const remoteRuns = remoteMachineRefs.map((machineRef) => ({
        machineRef,
        ...resolveRemoteRun(machineRef, remotePathByMachine[machineRef], settings)
      }))

      const orchestratorRemoteRun = isOrchestratorRemote
        ? resolveRemoteRun(orchestratorMachineRef, remotePathByMachine[orchestratorMachineRef], settings)
        : undefined
      const orchestratorSharesTicketMachine = remoteMachineRefs.includes(orchestratorMachineRef)
      const ownOrchestratorRoot =
        orchestratorRemoteRun && !orchestratorSharesTicketMachine ? await remoteRepositoryRoot(orchestratorRemoteRun) : undefined

      await Promise.all(remoteRuns.map((remoteRun) => assertReachable(remoteRun.machine)))
      const readCloneUrl = () => readOriginUrl(normalized)
      const remoteRootByRef = new Map<string, string>()
      const runDirectories = tickets.map(() => normalized)
      for (const remoteRun of remoteRuns) {
        const ticketIndexes = ticketIndexesOn(remoteRun.machineRef)
        const machineTickets = ticketIndexes.map((index) => tickets[index])
        const { remoteRoot, worktreePaths } = await prepareRemoteRun(remoteRun, machineTickets, prefersWorktrees, readCloneUrl)
        remoteRootByRef.set(remoteRun.machineRef, remoteRoot)
        ticketIndexes.forEach((ticketIndex, position) => {
          runDirectories[ticketIndex] = worktreePaths[position] ?? remoteRoot
        })
      }
      const localTicketIndexes = ticketIndexesOn(LOCAL_MACHINE)
      if (prefersWorktrees && localTicketIndexes.length > 0) {
        const localTickets = localTicketIndexes.map((index) => tickets[index])
        const worktreePaths = await prepareTicketWorktrees(normalized, localTickets)
        localTicketIndexes.forEach((ticketIndex, position) => {
          runDirectories[ticketIndex] = worktreePaths[position]
        })
      }

      const machineByRef = new Map(remoteRuns.map((remoteRun) => [remoteRun.machineRef, remoteRun.machine]))
      const tabCommandFor = (ticket: AutoRunTicketLaunch, directory: string, title?: string) => {
        const machine = machineByRef.get(machineRefOf(ticket))
        if (machine) return sshTabCommand(machine, directory, ticket.command)
        const localCommand = prefersWorktrees ? `cd ${shellQuote(directory)} && ${ticket.command}` : ticket.command
        return title ? commandMarkingExit(tabExitMarkerDirectory, title, localCommand) : localCommand
      }
      const ticketTabs = tickets.map((ticket, index) => {
        const title = usableTabTitle(ticket.title)
        return { command: tabCommandFor(ticket, runDirectories[index], title), title }
      })
      const orchestratorTabs = () => {
        const launches = [orchestratorLaunch, leadOrchestratorLaunch].filter((launch) => launch !== undefined)
        if (!orchestratorRemoteRun) return launches
        const orchestratorRoot = ownOrchestratorRoot ?? remoteRootByRef.get(orchestratorMachineRef) ?? orchestratorRemoteRun.path
        return launches.map((launch) => remoteTab(launch, orchestratorRemoteRun.machine, orchestratorRoot))
      }
      const allTabs = [...ticketTabs, ...orchestratorTabs()]
      await launchInFrontOf(caller, targetId, () => runCommands(normalized, allTabs))
      return { runDirectories }
    },

    'lane:prepare-worktrees': async (payload, { repository }) => {
      const { projectPath, tickets, machine, remotePath } = (payload ?? {}) as {
        projectPath?: unknown
        tickets?: unknown
        machine?: unknown
        remotePath?: unknown
      }
      if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
      if (!Array.isArray(tickets) || tickets.length === 0) throw new Error('No tickets to run.')
      if (!tickets.every(isTicketWorktreeRequest)) throw new Error('Invalid Auto Run ticket.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      const isRemote = typeof machine === 'string' && isRemoteMachine(machine)
      if (!isRemote) return { worktreePaths: await prepareTicketWorktrees(normalized, tickets) }
      const remote = resolveRemoteRun(machine, remotePath, machineSettingsOf(repository))
      const { worktreePaths } = await prepareRemoteRun(remote, tickets, true, () => readOriginUrl(normalized))
      return { worktreePaths }
    },

    'ticket:run-agent': async (payload, { repository, onAgentRetry }) => {
      const { projectPath, agentId, prompt, model, sessionId, sessionName, cwd, machine, remotePath } = (payload ?? {}) as {
        projectPath?: unknown
        agentId?: unknown
        prompt?: unknown
        model?: unknown
        sessionId?: unknown
        sessionName?: unknown
        cwd?: unknown
        machine?: unknown
        remotePath?: unknown
      }
      if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
      if (typeof agentId !== 'string') throw new Error('Invalid agent.')
      if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Invalid agent prompt.')
      if (model !== undefined && typeof model !== 'string') throw new Error('Invalid agent model.')
      if (sessionId !== undefined && !isUuid(sessionId)) throw new Error('Invalid agent session id.')
      if (cwd !== undefined && typeof cwd !== 'string') throw new Error('Invalid agent directory.')
      if (sessionName !== undefined && !isSessionName(sessionName)) throw new Error('Invalid agent session name.')
      // Resolved by id against known agents rather than taking a command from the
      // payload, so the renderer can pick which agent runs but never what binary.
      const agent = availableAgents(repository.getState()).find((entry) => entry.id === agentId)
      if (!agent) throw new Error(`Unknown agent: ${agentId}`)
      const normalized = assertScannedProjectPath(repository, projectPath)
      const onRetry = (notice: { attempt: number; of: number; delayMs: number }) => onAgentRetry({ sessionId, ...notice })
      const isRemote = typeof machine === 'string' && isRemoteMachine(machine)
      if (!isRemote) {
        const runDirectory = await agentRunDirectory(repository, normalized, cwd)
        const options = { model, sessionId, sessionName, onRetry }
        return toPlainJson(await runAgentHeadlessWithRetry(agent, prompt, runDirectory, dependencies.homeDirectory, options))
      }
      const remote = resolveRemoteRun(machine, remotePath, machineSettingsOf(repository))
      const { remoteRoot } = await prepareRemoteRun(remote, [], false, () => readOriginUrl(normalized))
      const remoteDirectory = remoteRunDirectory(remoteRoot, cwd)
      const remoteOptions = { model, sessionId, sessionName, onRetry, remote: remote.machine }
      const remoteResult = await runAgentHeadlessWithRetry(agent, prompt, remoteDirectory, dependencies.homeDirectory, remoteOptions)
      return toPlainJson(remoteResult)
    },

    'agent:start-background': async (payload, { repository }) => {
      const { projectPath, agentId, prompt, model, sessionName, machine, remotePath } = (payload ?? {}) as {
        projectPath?: unknown
        agentId?: unknown
        prompt?: unknown
        model?: unknown
        sessionName?: unknown
        machine?: unknown
        remotePath?: unknown
      }
      if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Invalid agent prompt.')
      if (model !== undefined && typeof model !== 'string') throw new Error('Invalid agent model.')
      if (!isSessionName(sessionName)) throw new Error('Invalid agent session name.')
      const agent = backgroundAgentOf(repository, agentId)
      const place = await backgroundRunPlace(repository, projectPath, machine, remotePath)
      const options = { model, sessionName, remote: place.remote }
      return toPlainJson(await startBackgroundAgent(agent, prompt, place.directory, dependencies.homeDirectory, options))
    },

    'agent:stop-background': async (payload, { repository }) => {
      const { projectPath, agentId, backgroundId, machine, remotePath } = (payload ?? {}) as {
        projectPath?: unknown
        agentId?: unknown
        backgroundId?: unknown
        machine?: unknown
        remotePath?: unknown
      }
      if (!isBackgroundId(backgroundId)) throw new Error('Invalid background session id.')
      const agent = backgroundAgentOf(repository, agentId)
      const place = await backgroundRunPlace(repository, projectPath, machine, remotePath)
      return toPlainJson(await stopBackgroundAgent(agent, backgroundId, place.directory, dependencies.homeDirectory, place.remote))
    },

    'agent:kill-ticket-run': async (payload, { repository }) => {
      const { projectPath, sessionId, machine } = (payload ?? {}) as {
        projectPath?: unknown
        sessionId?: unknown
        machine?: unknown
      }
      if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
      if (!isUuid(sessionId)) throw new Error('Invalid agent session id.')
      assertScannedProjectPath(repository, projectPath)
      const isRemote = typeof machine === 'string' && isRemoteMachine(machine)
      const host = isRemote ? remoteProcessHost(resolveMachine(machine, machineSettingsOf(repository))) : localProcessHost
      const agents = availableAgents(repository.getState())
      const sessionWordRuns = agents.flatMap((agent) => [agentSessionWords(agent, sessionId), agentResumeWords(agent, sessionId)])
      const kill = killAgentSession(host, sessionWordRuns)
      const sessionKilled = kill.then((result) => result.outcome !== 'failed')
      killHeadlessRun(sessionId, sessionKilled)
      return toPlainJson(await kill)
    },

    'agent:running-background': async (payload, { repository }) => {
      const { projectPath, agentId, machine, remotePath } = (payload ?? {}) as {
        projectPath?: unknown
        agentId?: unknown
        machine?: unknown
        remotePath?: unknown
      }
      const agent = backgroundAgentOf(repository, agentId)
      const place = await backgroundRunPlace(repository, projectPath, machine, remotePath)
      return runningBackgroundIds(agent, place.directory, dependencies.homeDirectory, place.remote)
    },

    'app:started-at': () => dependencies.startedAt,
    'app:database-path': () => dependencies.databasePath,

    'machines:list': (_payload, { repository }) => toPlainJson(machineSettingsOf(repository)),
    'machines:save': (machine, { repository }) => toPlainJson(saveMachine(repository, machine, listConfigHosts)),
    'machines:remove': (machineId, { repository }) => toPlainJson(removeMachine(repository, machineId, listConfigHosts)),
    'machines:set-config': (configPath, { repository }) =>
      toPlainJson(setSshConfigPath(repository, configPath, listConfigHosts)),
    'machines:set-remote-path': (request, { repository }) =>
      toPlainJson(setRemoteRepoPath(repository, request, listConfigHosts)),
    'machines:test': async (machineRef, { repository }) => {
      const machine = resolveMachine(machineRef, machineSettingsOf(repository))
      return testConnection(machine)
    },

    // Read-only: lists tab titles, never launches or touches a terminal.
    'terminal:tabs-alive': async (payload) => {
      const { targetId, titles } = (payload ?? {}) as { targetId?: unknown; titles?: unknown }
      if (typeof targetId !== 'string' || !isStringArray(titles)) throw new Error('Invalid tab check.')
      const listArgs = process.platform === 'darwin' ? tabTitlesOsascriptArgs(targetId) : undefined
      const listing = listArgs ? await run('osascript', listArgs).catch(() => undefined) : undefined
      const openTitles = listing === undefined ? undefined : listing.split('\n').filter(Boolean)
      const titleLiveness = tabLiveness(openTitles, titles, missingTitleMeansGone(targetId))
      return withExitMarkers(tabExitMarkerDirectory, titles.map(usableTabTitle), titleLiveness)
    },

    'terminal:focus-tab': async (payload): Promise<TabFocusResult> => {
      const { targetId, title } = (payload ?? {}) as { targetId?: unknown; title?: unknown }
      const isTerminalTarget = TERMINAL_TARGETS.some((target) => target.id === targetId)
      if (!isTerminalTarget || typeof targetId !== 'string' || typeof title !== 'string') {
        throw new Error('Invalid tab focus.')
      }
      if (process.platform !== 'darwin') return 'unsupported'
      if (targetId === 'warp') {
        const warpRunning = await run('osascript', appRunningOsascriptArgs('Warp'))
        if (warpRunning !== 'true') return 'not-found'
        await run('open', ['-a', 'Warp'])
        return 'focused'
      }
      const focusArgs = focusTabOsascriptArgs(targetId, title)
      if (!focusArgs) return 'unsupported'
      const focusResult = await run('osascript', focusArgs)
      return focusResult === 'focused' ? 'focused' : 'not-found'
    },

    // Computed live on every call: nothing is cached or stored, so an open of the
    // panel always shows current numbers. One repo failing only blanks its own row.
    'metrics:get': async (payload, { repository }) => {
      const requestedPaths = (payload as { projectPaths?: unknown } | null)?.projectPaths
      if (!isStringArray(requestedPaths)) throw new Error('Invalid project paths.')

      const windows = metricWindows(new Date())
      const normalizedPaths = requestedPaths.map(normalizePath)
      const projects = repository.closedTicketMetrics(normalizedPaths, windows)
      const projectPaths = projects.map((project) => project.projectPath)

      const prsFor = async (githubUrl: string | undefined) => {
        if (!githubUrl) return undefined
        try {
          const { owner, repo } = parseGithubRepo(githubUrl)
          return await prCounts(owner, repo, windows, requestGithub)
        } catch (error) {
          return { error: error instanceof Error ? error.message : String(error) }
        }
      }
      const agentCountsRequest = runningAgentsByProject(projectPaths).catch(() => undefined)
      const prRequests = Promise.all(projects.map((project) => prsFor(project.githubUrl)))
      const [agentCounts, prs] = await Promise.all([agentCountsRequest, prRequests])

      return projects.map(({ githubUrl: _githubUrl, ...project }, index) => ({
        ...project,
        prs: prs[index],
        agentsRunning: agentCounts ? agentCounts[project.projectPath] : null
      }))
    },

    'metrics:report': async (payload, caller): Promise<ReportResult> => {
      const { repository } = caller
      const request = parseReportRequest(payload)
      const projectPath = normalizePath(request.projectPath)
      const completedWork = repository.completedWorkOf(projectPath)
      if (!completedWork) throw new Error('Unknown project.')
      const { pickSavePath, renderPdf } = dependencies
      if (!pickSavePath || !renderPdf) throw new Error('Reports can only be saved from the desktop app.')

      const defaultName = reportFileName(completedWork.name, request.format, request.start, request.end)
      const savePath = await pickSavePath(defaultName, request.format, caller)
      if (!savePath) return { cancelled: true }

      const today = localDay(new Date())
      const reportInput = { items: completedWork.items, start: request.start, end: request.end, today }
      if (request.format === 'csv') {
        writeFileSync(savePath, reportCsv(buildReportData(reportInput)), 'utf8')
        return { path: savePath }
      }

      const range = reportRange(completedWork.items, today, request.start, request.end)
      const [pullRequestResult, sprintStartDay] = await Promise.all([
        reportPullRequests(completedWork.githubUrl, range),
        firstCommitDay(projectPath)
      ])
      const data = buildReportData({ ...reportInput, pullRequests: pullRequestResult.pullRequests, firstCommitDay: sprintStartDay })
      const unavailableReason = 'unavailableReason' in pullRequestResult ? pullRequestResult.unavailableReason : undefined
      const pdf = await renderPdf(reportHtml(data, completedWork.name, unavailableReason))
      writeFileSync(savePath, pdf)
      return { path: savePath }
    },

    'project:fetch-github': async (githubUrl) => {
      if (typeof githubUrl !== 'string') throw new Error('Invalid GitHub URL.')
      const { owner, repo } = parseGithubRepo(githubUrl)

      const data = await requestGithub<{
        default_branch?: string
        open_issues_count?: number
        stargazers_count?: number
        forks_count?: number
        description?: string | null
        pushed_at?: string
      }>(`/repos/${owner}/${repo}`)

      return toPlainJson({
        defaultBranch: data.default_branch ?? 'main',
        openIssues: data.open_issues_count ?? 0,
        stars: data.stargazers_count ?? 0,
        forks: data.forks_count ?? 0,
        description: data.description ?? undefined,
        pushedAt: data.pushed_at,
        fetchedAt: new Date().toISOString()
      })
    },

    // A pasted PR URL wins and is read against its own repo; otherwise the newest
    // PR opened from the ticket's branch. Assumes that branch lives in the same
    // repo — PRs from forks are not found. A saved URL is also what an earlier
    // branch lookup leaves behind, so a closed PR from the ticket's own branch
    // falls through to the lookup to pick up a newer PR reopened on that branch.
    'ticket:fetch-pull-request': async (payload) => {
      const { githubUrl, branchName, pullRequestUrl } = (payload ?? {}) as Record<string, unknown>
      if (typeof githubUrl !== 'string') throw new Error('Invalid GitHub URL.')
      if (typeof branchName !== 'string') throw new Error('Invalid branch name.')
      if (pullRequestUrl !== undefined && typeof pullRequestUrl !== 'string') {
        throw new Error('Invalid pull request URL.')
      }

      if (pullRequestUrl) {
        const pastedNumber = pullRequestNumber(pullRequestUrl)
        // ponytail: only github.com is looked up; GitLab or Enterprise URLs stay plain links.
        const isGithubDotCom = pullRequestUrl.trim().startsWith('https://github.com/')
        if (!pastedNumber || !isGithubDotCom) return null
        const pastedRepo = parseGithubRepo(pullRequestUrl)
        const pullRequest = await requestGithub<GithubPullRequest>(
          `/repos/${pastedRepo.owner}/${pastedRepo.repo}/pulls/${pastedNumber}`
        )
        const pastedStatus = toPullRequestStatus(pullRequest)
        const isFromTicketBranch = pullRequest.head?.ref === branchName
        const mayHaveSuccessor = pastedStatus.state === 'closed' && isFromTicketBranch
        if (!mayHaveSuccessor) return toPlainJson(pastedStatus)
      }

      const { owner, repo } = parseGithubRepo(githubUrl)
      const head = encodeURIComponent(`${owner}:${branchName}`)
      const query = `head=${head}&state=all&sort=created&direction=desc&per_page=1`
      const [newestPullRequest] = await requestGithub<GithubPullRequest[]>(`/repos/${owner}/${repo}/pulls?${query}`)
      return newestPullRequest ? toPlainJson(toPullRequestStatus(newestPullRequest)) : null
    },

    'project:fetch-github-issues': async (request) => {
      const { githubUrl, since } = (request ?? {}) as Record<string, unknown>
      if (typeof githubUrl !== 'string') throw new Error('Invalid GitHub URL.')
      const sinceIsValid = since === undefined || (typeof since === 'string' && !Number.isNaN(Date.parse(since)))
      if (!sinceIsValid) throw new Error('Invalid since date.')
      const { owner, repo } = parseGithubRepo(githubUrl)

      type GithubIssueResponse = {
        number: number
        title: string
        body?: string | null
        html_url: string
        state_reason?: string | null
        pull_request?: unknown
      }

      // ponytail: 5 pages (500 issues per state) is far past any board that stays
      // readable. Raise the cap if a real repo ever hits it.
      const MAX_PAGES = 5
      const PER_PAGE = 100
      const fetchIssuePages = async (stateQuery: string) => {
        const issues: GithubIssueResponse[] = []
        for (let page = 1; page <= MAX_PAGES; page += 1) {
          const query = `${stateQuery}&per_page=${PER_PAGE}&page=${page}`
          const batch = await requestGithub<GithubIssueResponse[]>(`/repos/${owner}/${repo}/issues?${query}`)
          issues.push(...batch)
          if (batch.length < PER_PAGE) break
        }
        // The issues endpoint returns pull requests too; only real issues become tickets.
        return issues.filter((issue) => !issue.pull_request)
      }
      const toIssue = (issue: GithubIssueResponse) => ({
        number: issue.number,
        title: issue.title,
        body: issue.body ?? '',
        htmlUrl: issue.html_url
      })

      // No `since` means no imported tickets yet, so there is nothing a closed issue could update.
      // Newest-updated first, so a recently closed old issue lands inside the page cap.
      const closedQuery = `state=closed&sort=updated&direction=desc&since=${encodeURIComponent(String(since))}`
      const [openIssues, closedIssues] = await Promise.all([
        fetchIssuePages('state=open'),
        since ? fetchIssuePages(closedQuery) : []
      ])
      return toPlainJson({
        open: openIssues.map(toIssue),
        closed: closedIssues.map((issue) => ({ ...toIssue(issue), stateReason: issue.state_reason ?? null }))
      })
    },

    'project:read-readme': (projectPath, { repository }) => {
      if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
      const normalized = assertScannedProjectPath(repository, projectPath)
      if (!statSync(normalized).isDirectory()) throw new Error('Project path is not a directory.')

      const readmeName = readdirSync(normalized).find((entry) => /^readme(\.|$)/i.test(entry))
      if (!readmeName) return { content: null, fileName: null }

      const readmePath = path.join(normalized, readmeName)
      if (!statSync(readmePath).isFile()) return { content: null, fileName: null }
      return toPlainJson({ content: readFileSync(readmePath, 'utf8'), fileName: readmeName })
    },

    'lane:read-markdown-context': (request, { repository }) => {
      const { kind, projectPath, laneName, filePath: requestedFilePath } = (request ?? {}) as Record<string, unknown>
      const fields = [projectPath, laneName, requestedFilePath]
      const fieldsAreStrings = fields.every((field) => typeof field === 'string')
      const kindIsKnown = kind === 'agent' || kind === 'orchestrator'
      if (!fieldsAreStrings || !kindIsKnown) throw new Error('Invalid read request.')

      const normalized = assertScannedProjectPath(repository, projectPath as string)
      const target = {
        kind: kind as LaneMarkdownKind,
        projectPath: normalized,
        laneName: laneName as string,
        filePath: requestedFilePath as string
      }
      let filePath: string
      try {
        filePath = resolveAgentMarkdownPath(target)
      } catch {
        return null
      }
      let realFilePath: string
      try {
        realFilePath = realpathSync(filePath)
      } catch {
        return null
      }
      const realScanDirectories = scanDirectoriesOf(repository).map(realPathOrSelf)
      if (!isInsideAny(realFilePath, realScanDirectories)) return null
      const content = readLaneMarkdownContext(target.kind, realFilePath)
      return content.trim() ? toPlainJson({ filePath, content }) : null
    }
  }
}
