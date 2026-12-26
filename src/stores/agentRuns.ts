import { projectTrackerApi } from '@/services/projectTrackerApi'
import { ipcErrorMessage } from '@/shared/ipcError'
import {
  autoRunAgentFor,
  autoRunModelFor,
  autoRunOrchestratorFor,
  autoRunTerminalFor,
  knownAutoRunDefaults
} from '@/shared/autoRun'
import { resolveAutoRunTerminal, TERMINAL_TARGETS } from '@/shared/openInTargets'
import { useMachinesStore } from '@/stores/machines'
import { useOpenInStore } from '@/stores/openIn'
import type { ProjectHandoffs, ProjectsStore } from '@/stores/projects'
import {
  agentResumeCommand,
  autoRunUsesWorktrees,
  availableAgents,
  boardLaneById,
  buildAutoRunLaunch,
  buildOrchestratorLaunch,
  canResume,
  currentLaneOf,
  effectiveMachine,
  isRemoteMachine,
  launchOnMachine,
  LOCAL_MACHINE,
  orchestratorSessionName,
  findAgent,
  homeRelativeRemotePath,
  finishedRunStatus,
  getBoard,
  hasKillableAgentRun,
  isFullAuto,
  joinNotices,
  laneHasAgentWork,
  leadOrchestratorTabTitle,
  LEAD_ORCHESTRATOR_RUN_KEY,
  newAgentSessionId,
  orchestratorAgentChoice,
  orchestratorPromptContext,
  ticketMachinesHost,
  RESUME_PROMPT,
  reportedNextLaneId,
  routedNextLaneRules,
  leftLaneAgentRuns,
  runningAgentRuns,
  runsToCloseOut,
  runsToInterrupt,
  skippedRunsNotice,
  splitRunnable,
  ticketTabTitle,
  type AgentRetryEvent,
  type AutoRunLaunchEntry,
  type FullAutoHandoff,
  type HeadlessAutoRunEntry,
  type HeadlessOrchestratorLaunch,
  type HeadlessOrchestratorRun,
  type ProjectBoard,
  type RemoteTarget,
  type TabLiveness,
  type TerminalTab,
  type Ticket,
  type TicketAgentRun
} from '@/shared/projectTypes'

// One autoRunLane call per lane and worktree choice, so a lane with worktrees
// off only creates worktrees for tickets that already have one.
const groupByLaunch = (toLaneHandoffs: FullAutoHandoff[]): FullAutoHandoff[][] => {
  const groups = new Map<string, FullAutoHandoff[]>()
  for (const handoff of toLaneHandoffs) {
    const useWorktrees = autoRunUsesWorktrees(handoff.toLane, handoff.ticket)
    const groupKey = `${handoff.toLane.id}:${useWorktrees}`
    const group = groups.get(groupKey) ?? []
    group.push(handoff)
    groups.set(groupKey, group)
  }
  return [...groups.values()]
}

const assertMachinesReachable = async (machineRefs: string[]) => {
  const machines = useMachinesStore()
  const remoteRefs = [...new Set(machineRefs.filter(isRemoteMachine))]
  const connectionTests = remoteRefs.map((machineRef) => machines.testMachine(machineRef))
  const results = await Promise.all(connectionTests)
  const failedTest = results.find((result) => !result.ok)
  if (failedTest) throw new Error(failedTest.message)
}

const remoteMachinesNote = (machineRefs: string[]) => {
  const machines = useMachinesStore()
  const remoteRefs = [...new Set(machineRefs.filter(isRemoteMachine))]
  const remoteLabels = remoteRefs.map((machineRef) => machines.labelOf(machineRef))
  return remoteLabels.length > 0 ? ` on ${remoteLabels.join(', ')}` : ''
}

const groupByMachine = (entries: HeadlessAutoRunEntry[]) => {
  const groups = new Map<string, HeadlessAutoRunEntry[]>()
  for (const entry of entries) {
    const machineRef = entry.machine ?? LOCAL_MACHINE
    groups.set(machineRef, [...(groups.get(machineRef) ?? []), entry])
  }
  return groups
}

// Lane ids repeat across projects (every board has `in-pr`), so a run is keyed by both.
const autoRunKey = (projectPath: string, laneId: string) => `${projectPath}\n${laneId}`

// Handoffs that arrived while their lane was launching. The move is already in
// state, so no later diff would see it again: they run when the lane frees up.
const deferredHandoffs = new Map<string, ProjectHandoffs>()

const deferHandoffs = (projectPath: string, handoffs: FullAutoHandoff[]) => {
  const runKey = autoRunKey(projectPath, handoffs[0].toLane.id)
  const deferred = deferredHandoffs.get(runKey) ?? { projectPath, handoffs: [] }
  deferred.handoffs.push(...handoffs)
  deferredHandoffs.set(runKey, deferred)
}

const takeDeferredHandoffs = (runKey: string): ProjectHandoffs | undefined => {
  const deferred = deferredHandoffs.get(runKey)
  deferredHandoffs.delete(runKey)
  return deferred
}

const agentRunsUpdate =
  (runByTicketId: Map<string, TicketAgentRun>) =>
  (board: ProjectBoard): ProjectBoard => ({
    ...board,
    tickets: board.tickets.map((ticket) => {
      const agentRun = runByTicketId.get(ticket.id)
      return agentRun ? { ...ticket, agentRun } : ticket
    })
  })

type WorktreePlacement = Pick<Ticket, 'branchName' | 'worktreePath'>

const withWorktreePlacement = (ticket: Ticket, placement: WorktreePlacement, updatedAt: string): Ticket => {
  const isUnchanged = ticket.branchName === placement.branchName && ticket.worktreePath === placement.worktreePath
  return isUnchanged ? ticket : { ...ticket, ...placement, updatedAt }
}

// Only touches a run that is still the one the caller saw: a run restarted or
// resumed in between keeps its own record.
const isSameRun = (ticket: Ticket, run: TicketAgentRun) =>
  ticket.agentRun?.startedAt === run.startedAt && ticket.agentRun?.sessionId === run.sessionId

const INTERRUPTED_OUTPUT = 'The agent session ended before the run finished. Resume picks it back up; Run starts over.'

const interruptedRun = (run: TicketAgentRun, at: string): TicketAgentRun => ({
  ...run,
  at,
  status: 'interrupted',
  succeeded: false,
  seenAt: undefined,
  output: run.output || INTERRUPTED_OUTPUT
})

const KILLED_OUTPUT = 'Killed from Project Tracker. Resume picks it back up; Run starts over.'

const killedRun = (run: TicketAgentRun, at: string): TicketAgentRun => ({
  ...interruptedRun(run, at),
  output: run.output || KILLED_OUTPUT
})

const closedOutRun = (run: TicketAgentRun, at: string): TicketAgentRun => ({
  ...run,
  at,
  status: 'succeeded',
  succeeded: true
})

// Fetched once: main's start time never changes while the renderer lives.
let appStartedAtPromise: Promise<number> | undefined
const appStartedAt = () => {
  // A failed fetch is forgotten, or one early IPC error would stop every later reconcile.
  appStartedAtPromise ??= projectTrackerApi
    .appStartedAt()
    .then((startedAt) => Date.parse(startedAt))
    .catch((error: unknown) => {
      appStartedAtPromise = undefined
      throw error
    })
  return appStartedAtPromise
}

// Launched after the queue settles rather than inside it, so a slow
// worktree fetch never holds up saves.
export async function startFullAutoHandoffs(store: ProjectsStore, projectHandoffs: ProjectHandoffs[]): Promise<void> {
  if (projectHandoffs.length === 0) return
  const agents = availableAgents(store.state)
  const pickerTargetId = useOpenInStore().selectedId
  const machines = useMachinesStore()
  await machines.loadOnce().catch(() => undefined)
  for (const { projectPath, handoffs } of projectHandoffs) {
    for (const groupedHandoffs of groupByLaunch(handoffs)) {
      const toLane = groupedHandoffs[0].toLane
      const agentFileContext = await store.readLaneMarkdownContext(projectPath, toLane, 'agent')
      const groupTickets = groupedHandoffs.map(({ ticket }) => ticket)
      const { skipped } = splitRunnable(groupTickets, toLane.id)
      const skippedIds = new Set(skipped.map((ticket) => ticket.id))
      const reachableLastRunHost = (ticket: Ticket) => {
        const lastRunHost = ticket.agentRun?.host
        return lastRunHost && !machines.launchBlocker(projectPath, lastRunHost) ? lastRunHost : undefined
      }
      const machineOf = (ticket: Ticket) => {
        const laneOrLastRunHost = toLane.autoRunHost || reachableLastRunHost(ticket)
        return effectiveMachine(ticket, { autoRunHost: laneOrLastRunHost })
      }
      const blockerOf = (ticket: Ticket) => machines.launchBlocker(projectPath, machineOf(ticket))
      const machineBlockers = groupedHandoffs.flatMap(({ ticket }) => {
        const blocker = blockerOf(ticket)
        return blocker ? [`#${ticket.number}: ${blocker}`] : []
      })
      if (machineBlockers.length > 0) store.error = `Full auto did not start ${machineBlockers.join(' ')}`
      // Dropped, not deferred: the running agent owns the ticket.
      const laneHandoffs = groupedHandoffs.filter(({ ticket }) => !skippedIds.has(ticket.id) && !blockerOf(ticket))
      const skippedNotice = skippedRunsNotice(skipped, toLane.name)
      if (laneHandoffs.length === 0) {
        store.notice = skippedNotice
        continue
      }
      if (!laneHasAgentWork(toLane, agentFileContext !== undefined)) continue
      const ticketNumbers = laneHandoffs.map(({ ticket }) => `#${ticket.number}`).join(', ')
      if (store.autoRunning[autoRunKey(projectPath, toLane.id)]) {
        deferHandoffs(projectPath, laneHandoffs)
        const queuedNotice = `Full auto queued ${ticketNumbers}: ${toLane.name} Auto Run already running`
        store.notice = joinNotices(queuedNotice, skippedNotice)
        continue
      }
      const savedAutoRunDefaults = store.boardPreferences(projectPath).autoRunDefaults
      const autoRunDefaults = knownAutoRunDefaults(savedAutoRunDefaults, agents, (machineRef) => machines.isKnown(machineRef))
      const agent = autoRunAgentFor(toLane, autoRunDefaults, agents)
      const model = autoRunModelFor(toLane, autoRunDefaults, agents)
      const terminal = autoRunTerminalFor(toLane, autoRunDefaults, pickerTargetId)
      const useWorktrees = autoRunUsesWorktrees(toLane, laneHandoffs[0].ticket)
      const orchestratorPicks = autoRunOrchestratorFor(toLane, autoRunDefaults, agents)
      const orchestratorSettings = {
        orchestratorAgentId: orchestratorPicks.orchestratorAgentId || undefined,
        orchestratorModel: orchestratorPicks.orchestratorModel
      }
      const orchestratorChoice = orchestratorAgentChoice(orchestratorSettings, { agent, model }, agents)
      const orchestratorName = orchestratorSessionName(orchestratorChoice.agent, toLane, projectPath)
      const launches = laneHandoffs.map(({ ticket }) => {
        const machineRef = machineOf(ticket)
        const remoteHost = isRemoteMachine(machineRef) ? machines.labelOf(machineRef) : undefined
        const promptContext = { ...store.promptContextFor(ticket, projectPath), agentFileContext, remoteHost, orchestratorName }
        const launch = buildAutoRunLaunch(ticket, toLane, agent, promptContext, useWorktrees, model)
        return launchOnMachine(launch, machineRef)
      })
      const machineRefs = launches.map(({ launch }) => launch.machine ?? LOCAL_MACHINE)
      const remotePaths = machines.remotePathsFor(projectPath, machineRefs)
      const remoteHostLabels = machineRefs.map((machineRef) => (isRemoteMachine(machineRef) ? machines.labelOf(machineRef) : undefined))
      const ticketHost = ticketMachinesHost(remoteHostLabels)
      const orchestratorLane = ticketHost ? { ...toLane, orchestratorPollActive: true } : toLane
      const boardContext = orchestratorPromptContext(store.board(projectPath), projectPath, terminal, store.state.defaultAgentOrchestratorPrompt ?? '', store.databasePath)
      const generatedContext = { ...boardContext, projectName: store.projectName(projectPath), placement: { ticketHost } }
      const orchestratorFileReads = Promise.all([
        store.readLaneMarkdownContext(projectPath, toLane, 'orchestrator'),
        store.lanesWithAgentFileText(projectPath, generatedContext.lanes)
      ])
      const orchestrator = orchestratorFileReads.then(([additionalContext, lanesWithAgentFileText]) =>
        buildOrchestratorLaunch(
          orchestratorLane,
          launches,
          orchestratorChoice.agent,
          { ...generatedContext, additionalContext, lanesWithAgentFileText },
          orchestratorChoice.model
        )
      )
      const launch = store.autoRunLane(
        projectPath,
        toLane.id,
        terminal.id,
        terminal.label,
        launches,
        useWorktrees,
        orchestrator,
        LOCAL_MACHINE,
        remotePaths
      )
      void launch.then((launched) => {
        if (launched) store.notice = joinNotices(`Full auto: ${ticketNumbers} → ${toLane.name}`, skippedNotice)
      })
    }
  }
}

const tabLiveness = async (terminalId: string, title: string | undefined): Promise<TabLiveness> => {
  if (!title) return 'gone'
  try {
    const liveness = await projectTrackerApi.terminalTabsAlive(terminalId, [title])
    return liveness?.[0] === 'alive' ? 'alive' : 'gone'
  } catch {
    return 'unknown'
  }
}

export const originSpaceId = async (): Promise<number | undefined> => {
  const spaceId = await projectTrackerApi.activeSpaceId().catch(() => null)
  return spaceId ?? undefined
}

const leadLaunchesInFlight = new Set<string>()

const claimLeadLaunch = (path: string, wantsLead: boolean): boolean => {
  if (!wantsLead || leadLaunchesInFlight.has(path)) return false
  leadLaunchesInFlight.add(path)
  return true
}

const releaseLeadLaunch = (path: string, claimed: boolean) => {
  if (claimed) leadLaunchesInFlight.delete(path)
}

const LEAD_ALREADY_RUNNING_NOTE = ' The Lead orchestrator was already running.'

const orchestratorNoteFor = (liveness: TabLiveness, launchedOnMachine: string): string => {
  if (liveness === 'alive') return ' (handed to the lane orchestrator already open)'
  if (liveness === 'unknown') return ` plus an orchestrator tab${launchedOnMachine} (couldn't check for an open one)`
  return ` plus an orchestrator tab${launchedOnMachine}`
}

const orchestratorOnlyNotice = (liveness: TabLiveness, laneName: string, terminalLabel: string, launchedOnMachine: string): string => {
  if (liveness === 'alive') return `The ${laneName} orchestrator is already open in ${terminalLabel}.`
  const uncheckedNote = liveness === 'unknown' ? " (couldn't check for an open one)" : ''
  return `Auto Run opened the orchestrator in ${terminalLabel}${launchedOnMachine}${uncheckedNote}.`
}

// With worktrees on, each ticket records the branch and worktree it now
// lives on, so its card and later prompts point at where the work is.
export async function autoRunLane(
  store: ProjectsStore,
  path: string,
  laneId: string,
  targetId: string,
  terminalLabel: string,
  launches: AutoRunLaunchEntry[],
  useWorktrees: boolean,
  orchestrator?: TerminalTab | Promise<TerminalTab>,
  orchestratorMachine: string = LOCAL_MACHINE,
  remotePaths: Record<string, string> = {},
  leadOrchestrator?: TerminalTab
): Promise<boolean> {
  const runKey = autoRunKey(path, laneId)
  if (store.autoRunning[runKey]) return false
  store.autoRunning[runKey] = true
  const claimsLead = claimLeadLaunch(path, Boolean(leadOrchestrator))
  // Recorded before any tab opens, so a session that dies straight away
  // still leaves its id behind to resume from.
  const startedAt = new Date().toISOString()
  const spaceId = await originSpaceId()
  const runByTicketId = new Map(
    launches.map(({ ticket, launch, agentId, sessionId }) => {
      const remoteMachine = isRemoteMachine(launch.machine ?? LOCAL_MACHINE) ? launch.machine : undefined
      const remotePath = remoteMachine ? remotePaths[remoteMachine] : undefined
      const localCwd = useWorktrees ? ticket.worktreePath ?? path : path
      const cwd = remotePath ? homeRelativeRemotePath(remotePath) : localCwd
      const agentRun: TicketAgentRun = {
        at: startedAt,
        startedAt,
        laneId,
        output: '',
        status: 'running',
        mode: 'terminal',
        sessionId,
        cwd,
        agentId,
        terminalId: targetId,
        tabTitle: launch.title,
        host: remoteMachine,
        spaceId
      }
      return [ticket.id, agentRun]
    })
  )
  try {
    if (runByTicketId.size > 0) await store.updateBoard(path, agentRunsUpdate(runByTicketId))
    const ticketLaunches = launches.map((entry) => entry.launch)
    const builtOrchestrator = await orchestrator
    const lane = store.board(path).lanes.find((boardLane) => boardLane.id === laneId)
    const ticketMachineRefs = launches.map(({ launch }) => launch.machine ?? LOCAL_MACHINE)
    const runsAllLocal = ![orchestratorMachine, ...ticketMachineRefs].some(isRemoteMachine)
    const canReuseOrchestrator = runsAllLocal && lane !== undefined
    const orchestratorLiveness = canReuseOrchestrator ? await tabLiveness(targetId, builtOrchestrator?.title) : 'gone'
    const orchestratorLaunch = orchestratorLiveness === 'alive' ? undefined : builtOrchestrator
    const launchesLead = claimsLead && !(await isLeadOrchestratorRunning(store, path).catch(() => false))
    const leadOrchestratorLaunch = launchesLead ? leadOrchestrator : undefined
    const launchesOnOrchestratorMachine = Boolean(orchestratorLaunch || leadOrchestratorLaunch)
    const launchedOrchestratorMachine = launchesOnOrchestratorMachine ? orchestratorMachine : LOCAL_MACHINE
    const opensOnlyOrchestrators = launches.length === 0 && builtOrchestrator !== undefined
    const hasNothingToOpen = opensOnlyOrchestrators && !launchesOnOrchestratorMachine
    const { runDirectories } = hasNothingToOpen
      ? { runDirectories: [] }
      : await projectTrackerApi.autoRunLane(
          path,
          targetId,
          ticketLaunches,
          useWorktrees,
          orchestratorLaunch,
          launchedOrchestratorMachine,
          remotePaths,
          leadOrchestratorLaunch
        )
    const tabWord = launches.length === 1 ? 'tab' : 'tabs'
    const worktreeNote = useWorktrees ? ', one worktree each' : ''
    const orchestratorOnMachine = remoteMachinesNote([orchestratorMachine])
    const orchestratorNote = builtOrchestrator ? orchestratorNoteFor(orchestratorLiveness, orchestratorOnMachine) : ''
    const machineNote = remoteMachinesNote(ticketLaunches.map((launch) => launch.machine ?? LOCAL_MACHINE))
    const leadLaunchNote = launchesLead ? ' Opened a Lead orchestrator tab.' : LEAD_ALREADY_RUNNING_NOTE
    const leadNote = leadOrchestrator ? leadLaunchNote : ''
    if (opensOnlyOrchestrators) {
      const laneName = lane?.name ?? laneId
      const orchestratorNotice = orchestratorOnlyNotice(orchestratorLiveness, laneName, terminalLabel, orchestratorOnMachine)
      store.notice = `${orchestratorNotice}${leadNote}`
      return true
    }
    store.notice = `Auto Run opened ${launches.length} ${tabWord}${orchestratorNote} in ${terminalLabel}${machineNote}${worktreeNote}.${leadNote}`
    const withRunIn = (ticket: Ticket, directory: string): Ticket => {
      const launchedRun = runByTicketId.get(ticket.id)
      const runIsOurs = launchedRun !== undefined && isSameRun(ticket, launchedRun)
      if (!runIsOurs || !ticket.agentRun) return ticket
      return { ...ticket, agentRun: { ...ticket.agentRun, cwd: directory } }
    }
    const updatedAt = new Date().toISOString()
    const launchedPlacementByTicketId = new Map(
      launches.map(({ ticket, launch }, index) => {
        const runDirectory = runDirectories[index]
        const runsRemotely = isRemoteMachine(launch.machine ?? LOCAL_MACHINE)
        const worktreePath = runsRemotely ? ticket.worktreePath : runDirectory
        const placement = useWorktrees ? { branchName: launch.branchName, worktreePath } : undefined
        return [ticket.id, { placement, runDirectory }]
      })
    )
    await store.updateBoard(path, (board) => ({
      ...board,
      tickets: board.tickets.map((ticket) => {
        const launchedPlacement = launchedPlacementByTicketId.get(ticket.id)
        if (!launchedPlacement) return ticket
        const { placement, runDirectory } = launchedPlacement
        const placed = placement ? withWorktreePlacement(ticket, placement, updatedAt) : ticket
        return withRunIn(placed, runDirectory)
      })
    }))
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // An earlier lane's success line would read as this lane's result.
    store.notice = null
    // No tab ever ran, so there is no session to resume.
    const at = new Date().toISOString()
    try {
      await store.updateBoard(path, (board) => ({
        ...board,
        tickets: board.tickets.map((ticket) => {
          const launchedRun = runByTicketId.get(ticket.id)
          if (!launchedRun || !isSameRun(ticket, launchedRun)) return ticket
          const failedRun: TicketAgentRun = {
            ...launchedRun,
            at,
            status: 'failed',
            succeeded: false,
            sessionId: undefined,
            output: message
          }
          return { ...ticket, agentRun: failedRun }
        })
      }))
    } finally {
      store.error = message
    }
    return false
  } finally {
    store.autoRunning[runKey] = false
    releaseLeadLaunch(path, claimsLead)
    store.startDeferredHandoffs(runKey)
  }
}

export async function autoRunLaneHeadless(
  store: ProjectsStore,
  path: string,
  laneId: string,
  agentId: string,
  model: string,
  entries: HeadlessAutoRunEntry[],
  useWorktrees: boolean,
  orchestrator?: HeadlessOrchestratorLaunch,
  leadOrchestrator?: HeadlessOrchestratorLaunch
): Promise<boolean> {
  const runKey = autoRunKey(path, laneId)
  if (store.autoRunning[runKey]) return false
  store.autoRunning[runKey] = true
  const alreadyRunning = entries.filter(({ ticket }) => store.agentRunning[ticket.id]).map(({ ticket }) => ticket)
  const startable = entries.filter(({ ticket }) => !store.agentRunning[ticket.id])
  const laneName = store.board(path).lanes.find((lane) => lane.id === laneId)?.name ?? laneId
  const skippedNotice = skippedRunsNotice(alreadyRunning, laneName)
  const claimsLead = claimLeadLaunch(path, Boolean(leadOrchestrator))
  const startsOnlyOrchestrators = entries.length === 0 && orchestrator !== undefined
  try {
    if (startable.length === 0 && !startsOnlyOrchestrators) {
      store.notice = skippedNotice
      return false
    }
    const spaceId = await originSpaceId()
    const machines = useMachinesStore()
    const startableMachines = startable.map(({ machine = LOCAL_MACHINE }) => machine)
    const orchestratorMachines = [orchestrator, leadOrchestrator].flatMap((launch) => (launch ? [launch.machine] : []))
    await assertMachinesReachable([...startableMachines, ...orchestratorMachines])
    const cwdByTicketId = new Map<string, string>()
    if (useWorktrees) {
      for (const [machineRef, machineEntries] of groupByMachine(startable)) {
        const remote = machines.remoteTarget(path, machineRef)
        const worktreePaths = await store.placeInTicketWorktrees(path, machineEntries, remote)
        machineEntries.forEach(({ ticket }, index) => cwdByTicketId.set(ticket.id, worktreePaths[index]))
      }
    }
    const orchestratorStart = orchestrator ? await headlessOrchestratorStart(store, path, laneId, orchestrator) : undefined
    const leadStart = await headlessLeadOrchestratorStart(store, path, leadOrchestrator, claimsLead)
    const orchestratorFailed = Boolean(orchestratorStart?.failure)
    for (const { ticket, prompt, orchestratorFailedPrompt, sessionName, machine = LOCAL_MACHINE } of startable) {
      const cwd = cwdByTicketId.get(ticket.id)
      const remote = machines.remoteTarget(path, machine)
      const ticketPrompt = orchestratorFailed && orchestratorFailedPrompt ? orchestratorFailedPrompt : prompt
      void store.runTicketAgent(path, ticket, agentId, ticketPrompt, { model, cwd, remote, sessionName, spaceId })
    }
    const runWord = startable.length === 1 ? 'run' : 'runs'
    const worktreeNote = useWorktrees ? ', one worktree each' : ''
    const machineNote = remoteMachinesNote(startable.map(({ machine = LOCAL_MACHINE }) => machine))
    const orchestratorNote = orchestratorStart?.note ?? ''
    const ticketRunsNotice = `Auto Run started ${startable.length} headless ${runWord}${orchestratorNote}${machineNote}${worktreeNote}.`
    const orchestratorNotice = orchestratorStart ? headlessOrchestratorOnlyNotice(orchestratorStart, laneName) : null
    const startedNotice = startsOnlyOrchestrators ? orchestratorNotice : ticketRunsNotice
    const leadNote = leadStart.note.trim()
    store.notice = joinNotices(startedNotice, leadNote, skippedNotice)
    const failures = [orchestratorStart?.failure, leadStart.failure].filter(Boolean)
    if (failures.length > 0) store.error = failures.join(' ')
    return true
  } catch (error) {
    store.error = error instanceof Error ? error.message : String(error)
    store.notice = null
    return false
  } finally {
    store.autoRunning[runKey] = false
    releaseLeadLaunch(path, claimsLead)
    store.startDeferredHandoffs(runKey)
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

const remoteOfRun = (path: string, run: Pick<HeadlessOrchestratorRun, 'host'>) =>
  useMachinesStore().remoteTarget(path, run.host ?? LOCAL_MACHINE)

const runningOrchestratorIds = async (path: string, run: HeadlessOrchestratorRun): Promise<string[]> =>
  projectTrackerApi.runningBackgroundAgents(path, run.agentId, remoteOfRun(path, run))

const isOrchestratorAlive = async (path: string, run: HeadlessOrchestratorRun | undefined): Promise<boolean> => {
  if (run?.status !== 'running' || !run.backgroundId) return false
  const runningIds = await runningOrchestratorIds(path, run)
  return runningIds.includes(run.backgroundId)
}

export async function startHeadlessOrchestrator(
  store: ProjectsStore,
  path: string,
  laneId: string,
  launch: HeadlessOrchestratorLaunch
): Promise<HeadlessOrchestratorRun> {
  const { machine, ...backgroundLaunch } = launch
  const remote = useMachinesStore().remoteTarget(path, machine)
  const startedAt = new Date().toISOString()
  const start = await projectTrackerApi
    .startBackgroundAgent(path, backgroundLaunch, remote)
    .catch((error: unknown) => ({ started: false, backgroundId: undefined, output: errorText(error) }))
  const run: HeadlessOrchestratorRun = {
    agentId: launch.agentId,
    backgroundId: start.backgroundId,
    sessionName: launch.sessionName,
    startedAt,
    at: new Date().toISOString(),
    status: start.started ? 'running' : 'failed',
    output: start.output,
    host: remote?.machine
  }
  await store.saveHeadlessOrchestratorRun(path, laneId, run)
  return run
}

interface HeadlessOrchestratorStart {
  note: string
  failure?: string
  wasAlreadyRunning?: boolean
}

const headlessOrchestratorOnlyNotice = (start: HeadlessOrchestratorStart, laneName: string): string | null => {
  if (start.failure) return null
  if (start.wasAlreadyRunning) return `The ${laneName} headless orchestrator is already running.`
  return 'Auto Run started the headless orchestrator.'
}

const headlessOrchestratorStart = async (
  store: ProjectsStore,
  path: string,
  laneId: string,
  launch: HeadlessOrchestratorLaunch
): Promise<HeadlessOrchestratorStart> => {
  const previousRun = store.headlessOrchestratorRun(path, laneId)
  try {
    const alreadyRunning = await isOrchestratorAlive(path, previousRun)
    if (alreadyRunning) return { note: ' (handed to the headless orchestrator already running)', wasAlreadyRunning: true }
  } catch (error) {
    return { note: '', failure: `Headless orchestrator not started: could not check the one already on this lane: ${errorText(error)}` }
  }
  const run = await startHeadlessOrchestrator(store, path, laneId, launch)
  if (run.status === 'running') return { note: ' plus a headless orchestrator' }
  return { note: '', failure: `Headless orchestrator did not start: ${run.output}` }
}

const headlessLeadOrchestratorStart = async (
  store: ProjectsStore,
  path: string,
  launch: HeadlessOrchestratorLaunch | undefined,
  claimsLead: boolean
): Promise<HeadlessOrchestratorStart> => {
  if (!launch) return { note: '' }
  if (!claimsLead) return { note: LEAD_ALREADY_RUNNING_NOTE }
  try {
    const alreadyRunning = await isLeadOrchestratorRunning(store, path)
    if (alreadyRunning) return { note: LEAD_ALREADY_RUNNING_NOTE }
  } catch (error) {
    return { note: '', failure: `Lead orchestrator not started: could not check the one already running: ${errorText(error)}` }
  }
  const run = await startHeadlessOrchestrator(store, path, LEAD_ORCHESTRATOR_RUN_KEY, launch)
  if (run.status === 'running') return { note: ' Started a headless Lead orchestrator.' }
  return { note: '', failure: `Lead orchestrator did not start: ${run.output}` }
}

const leadTabOpenInAnyTerminal = async (path: string): Promise<boolean> => {
  const title = leadOrchestratorTabTitle(path)
  const livenessByTerminal = await Promise.all(TERMINAL_TARGETS.map((terminal) => tabLiveness(terminal.id, title)))
  return livenessByTerminal.includes('alive')
}

export async function isLeadOrchestratorRunning(store: ProjectsStore, path: string): Promise<boolean> {
  const headlessLeadRun = store.headlessOrchestratorRun(path, LEAD_ORCHESTRATOR_RUN_KEY)
  const [headlessLeadAlive, leadTabOpen] = await Promise.all([
    isOrchestratorAlive(path, headlessLeadRun),
    leadTabOpenInAnyTerminal(path)
  ])
  return headlessLeadAlive || leadTabOpen
}

export async function stopHeadlessOrchestrator(store: ProjectsStore, path: string, laneId: string): Promise<void> {
  const run = store.headlessOrchestratorRun(path, laneId)
  if (!run?.backgroundId || run.status !== 'running') return
  try {
    const stop = await projectTrackerApi.stopBackgroundAgent(path, run.agentId, run.backgroundId, remoteOfRun(path, run))
    if (!stop.stopped) {
      store.error = `Headless orchestrator did not stop: ${stop.output}`
      return
    }
    await store.saveHeadlessOrchestratorRun(path, laneId, { ...run, status: 'stopped', at: new Date().toISOString() })
  } catch (error) {
    store.error = `Headless orchestrator did not stop: ${errorText(error)}`
  }
}

const reconcileHeadlessOrchestrators = async (store: ProjectsStore, path: string): Promise<void> => {
  const runsByLaneId = store.boardPreferences(path).headlessOrchestrators ?? {}
  for (const [laneId, run] of Object.entries(runsByLaneId)) {
    if (run.status !== 'running' || !run.backgroundId) continue
    const runningIds = await runningOrchestratorIds(path, run).catch(() => undefined)
    const hasEnded = runningIds !== undefined && !runningIds.includes(run.backgroundId)
    if (hasEnded) await store.saveHeadlessOrchestratorRun(path, laneId, { ...run, status: 'ended', at: new Date().toISOString() })
  }
}

export async function placeInTicketWorktrees(
  store: ProjectsStore,
  path: string,
  entries: HeadlessAutoRunEntry[],
  remote?: RemoteTarget
): Promise<string[]> {
  const requests = entries.map(({ ticket, branchName }) => ({ number: ticket.number, branchName }))
  const { worktreePaths } = await projectTrackerApi.prepareTicketWorktrees(path, requests, remote)
  const updatedAt = new Date().toISOString()
  const placementEntries = entries.map(({ ticket, branchName }, index) => {
    const worktreePath = remote ? ticket.worktreePath : worktreePaths[index]
    const placement = { branchName, worktreePath }
    return [ticket.id, placement] as const
  })
  const placementByTicketId = new Map(placementEntries)
  await store.updateBoard(path, (board) => ({
    ...board,
    tickets: board.tickets.map((ticket) => {
      const placement = placementByTicketId.get(ticket.id)
      return placement ? withWorktreePlacement(ticket, placement, updatedAt) : ticket
    })
  }))
  return worktreePaths
}

// A queued ticket may have moved on (or been dragged away) while it waited;
// only the ones still in the destination lane launch, as they are now.
export function startDeferredHandoffs(store: ProjectsStore, runKey: string): void {
  const deferred = takeDeferredHandoffs(runKey)
  if (!deferred) return
  const board = getBoard(store.state, deferred.projectPath)
  const stillWaiting = deferred.handoffs.flatMap((handoff) => {
    const currentTicket = board.tickets.find((ticket) => ticket.id === handoff.ticket.id)
    const isStillInLane = currentTicket?.laneId === handoff.toLane.id
    return isStillInLane ? [{ ...handoff, ticket: currentTicket }] : []
  })
  if (stillWaiting.length === 0) return
  void store.startFullAutoHandoffs([{ projectPath: deferred.projectPath, handoffs: stillWaiting }])
}

const remoteNextLanePick = (board: ProjectBoard, ticketId: string, agentRun: TicketAgentRun): string | undefined => {
  const ticketNow = board.tickets.find((entry) => entry.id === ticketId)
  if (ticketNow?.laneId !== agentRun.laneId) return undefined
  const runLane = boardLaneById(board, agentRun.laneId)
  const routedLaneIds = routedNextLaneRules(ticketNow, runLane, board).map((row) => row.laneId)
  return reportedNextLaneId(agentRun.output, routedLaneIds)
}

export interface TicketAgentRunOptions {
  model?: string
  cwd?: string
  remote?: RemoteTarget
  sessionName?: string
  spaceId?: number
}

// The lane is captured at start, not read back at the end: the ticket may be
// dragged to another column mid-run, and the record should say which lane's
// prompt actually produced the output. Run always starts a fresh session.
export async function runTicketAgent(
  store: ProjectsStore,
  projectPath: string,
  ticket: Ticket,
  agentId: string,
  prompt: string,
  { model = ticket.model, cwd, remote, sessionName, spaceId }: TicketAgentRunOptions = {}
): Promise<void> {
  if (store.agentRunning[ticket.id]) return
  const board = store.board(projectPath)
  const currentTicket = board.tickets.find((entry) => entry.id === ticket.id) ?? ticket
  const { skipped } = splitRunnable([currentTicket], currentTicket.laneId)
  if (skipped.length > 0) {
    const laneName = board.lanes.find((lane) => lane.id === currentTicket.laneId)?.name ?? currentTicket.laneId
    store.notice = skippedRunsNotice(skipped, laneName)
    return
  }
  store.agentRunning[ticket.id] = true
  store.error = null
  store.notice = `Agent running on #${ticket.number}…`
  const agent = findAgent(availableAgents(store.state), agentId)
  const startedAt = new Date().toISOString()
  const runningRecord: TicketAgentRun = {
    at: startedAt,
    startedAt,
    laneId: currentTicket.laneId,
    output: '',
    status: 'running',
    mode: 'headless',
    sessionId: newAgentSessionId(agent),
    cwd: cwd ?? (remote?.remotePath ? homeRelativeRemotePath(remote.remotePath) : projectPath),
    agentId: agent.id,
    attempts: 1,
    host: remote?.machine,
    spaceId
  }
  try {
    await store.updateTicket(projectPath, ticket.id, { agentRun: runningRecord })
    // A run that throws is still recorded as a failed run, so an older
    // success in this lane stops showing its checkmark.
    const result = await projectTrackerApi
      .runTicketAgent(projectPath, agentId, prompt, model, runningRecord.sessionId, cwd, remote, sessionName)
      .catch((error: unknown) => ({
        output: error instanceof Error ? error.message : String(error),
        succeeded: false,
        blocked: false,
        attempts: 1,
        killed: false,
        neverStarted: true
      }))
    // A rejected call never launched the agent, so no session exists to resume.
    const sessionId = 'neverStarted' in result ? undefined : runningRecord.sessionId
    const agentRun: TicketAgentRun = {
      ...runningRecord,
      sessionId,
      at: new Date().toISOString(),
      output: result.output,
      succeeded: result.succeeded,
      status: result.killed ? 'interrupted' : finishedRunStatus(result),
      attempts: result.attempts ?? 1
    }
    const storedTicket = () => store.board(projectPath).tickets.find((entry) => entry.id === ticket.id)
    const laneBeforeSave = storedTicket()?.laneId
    const appliesRemotePick = Boolean(remote) && result.succeeded
    const boardAfterRun = store.board(projectPath)
    const remotePick = appliesRemotePick ? remoteNextLanePick(boardAfterRun, ticket.id, agentRun) : undefined
    const nextLanePatch = remotePick ? { moveToLaneId: remotePick } : {}
    await store.updateTicket(projectPath, ticket.id, { agentRun, ...nextLanePatch }, result.succeeded)
    if (result.killed) return
    if (result.blocked) {
      store.error = `Agent on #${ticket.number} is blocked — see the ticket's last run.`
      return
    }
    if (!result.succeeded) {
      store.error = `Agent run on #${ticket.number} failed — see the ticket's last run.`
      return
    }
    // A Move to notice from that save is newer news than "finished".
    const movedOnCompletion = storedTicket()?.laneId !== laneBeforeSave
    if (!movedOnCompletion) store.notice = `Agent finished #${ticket.number}.`
  } catch (error) {
    store.error = error instanceof Error ? error.message : String(error)
  } finally {
    store.agentRunning[ticket.id] = false
  }
}

const killFailureNotice = (ticket: Ticket, reason: string) =>
  `Couldn't kill the agent on #${ticket.number}: ${reason.replace(/\.$/, '')}. The run is still marked running.`

export async function killTicketAgentRun(store: ProjectsStore, projectPath: string, ticket: Ticket): Promise<void> {
  const run = ticket.agentRun
  if (!run?.sessionId || !hasKillableAgentRun(ticket) || store.agentKilling[ticket.id]) return
  store.agentKilling[ticket.id] = true
  store.error = null
  try {
    const remote = run.host ? { machine: run.host } : undefined
    const kill = await projectTrackerApi.killTicketAgentRun(projectPath, run.sessionId, remote)
    if (kill.outcome === 'failed') {
      store.error = killFailureNotice(ticket, kill.error ?? 'unknown error')
      return
    }
    const at = new Date().toISOString()
    const isStillThisRun = (entry: Ticket) => isSameRun(entry, run) && entry.agentRun?.status === 'running'
    await store.updateBoard(projectPath, (board) => ({
      ...board,
      tickets: board.tickets.map((entry) => (isStillThisRun(entry) ? { ...entry, agentRun: killedRun(run, at) } : entry))
    }))
    store.notice = `Agent on #${ticket.number} killed.`
  } catch (error) {
    store.error = killFailureNotice(ticket, ipcErrorMessage(error))
  } finally {
    store.agentKilling[ticket.id] = false
  }
}

export function noteAgentRetry(store: ProjectsStore, retry: AgentRetryEvent): void {
  const boards = Object.values(store.state.boards ?? {})
  const tickets = boards.flatMap((board) => board.tickets)
  const ticket = tickets.find((entry) => retry.sessionId && entry.agentRun?.sessionId === retry.sessionId)
  const ticketLabel = ticket ? `#${ticket.number}` : 'a ticket'
  const delaySeconds = Math.round(retry.delayMs / 1000)
  const delayLabel = delaySeconds >= 60 ? `${Math.round(delaySeconds / 60)} min` : `${delaySeconds} s`
  store.notice = `Agent on ${ticketLabel} interrupted — retrying in ${delayLabel} (${retry.attempt}/${retry.of})`
}

// Asks each terminal once for all its candidate tabs. A terminal that
// can't answer leaves its runs to the stale threshold.
export async function tabLivenessFor(board: ProjectBoard, candidates: Ticket[]): Promise<Record<string, TabLiveness>> {
  const terminalCandidates = candidates.filter((ticket) => ticket.agentRun?.mode === 'terminal')
  const ticketsByTerminal = new Map<string, Ticket[]>()
  for (const ticket of terminalCandidates) {
    const terminalId = ticket.agentRun?.terminalId ?? ''
    const group = ticketsByTerminal.get(terminalId) ?? []
    group.push(ticket)
    ticketsByTerminal.set(terminalId, group)
  }
  const livenessByTicketId: Record<string, TabLiveness> = {}
  for (const [terminalId, tickets] of ticketsByTerminal) {
    // The title the tab opened with: a ticket renamed since would match nothing.
    // Only runs from before tabTitle was stored fall back, and their tabs never had a session suffix.
    const titles = tickets.map((ticket) => {
      const run = ticket.agentRun
      if (run?.tabTitle) return run.tabTitle
      // The lane the run launched for, not where the ticket sits now.
      const runLane = currentLaneOf(board, run ?? ticket)
      return ticketTabTitle(ticket, runLane)
    })
    const liveness = await projectTrackerApi
      .terminalTabsAlive(terminalId, titles)
      .catch((): TabLiveness[] => titles.map(() => 'unknown'))
    tickets.forEach((ticket, index) => {
      livenessByTicketId[ticket.id] = liveness[index] ?? 'unknown'
    })
  }
  return livenessByTicketId
}

// On app start, then on a timer: a run still marked running whose process
// or tab is gone becomes interrupted. Full auto needs nothing else to
// pause — a dead agent never moves its ticket, so no handoff fires — only
// the notice saying why the chain stopped.
export async function reconcileAgentRuns(store: ProjectsStore): Promise<void> {
  const startedAt = await appStartedAt()
  for (const projectPath of Object.keys(store.state.boards ?? {})) {
    await reconcileHeadlessOrchestrators(store, projectPath)
    const board = getBoard(store.state, projectPath)
    const markedRunning = [...runningAgentRuns(board.tickets), ...leftLaneAgentRuns(board.tickets)]
    const candidates = markedRunning.filter((ticket) => !store.agentRunning[ticket.id])
    if (candidates.length === 0) continue
    const livenessByTicketId = await store.tabLivenessFor(board, candidates)
    const now = Date.now()
    const toInterrupt = runsToInterrupt(candidates, livenessByTicketId, now, startedAt)
    const toCloseOut = runsToCloseOut(candidates, livenessByTicketId, now, startedAt)
    if (toInterrupt.length === 0 && toCloseOut.length === 0) continue

    const at = new Date().toISOString()
    const endRunByTicketId = new Map<string, (run: TicketAgentRun) => TicketAgentRun>()
    for (const ticket of toInterrupt) endRunByTicketId.set(ticket.id, (run) => interruptedRun(run, at))
    for (const ticket of toCloseOut) endRunByTicketId.set(ticket.id, (run) => closedOutRun(run, at))
    const seenRunByTicketId = new Map(candidates.map((ticket) => [ticket.id, ticket.agentRun as TicketAgentRun]))
    await store.updateBoard(projectPath, (currentBoard) => ({
      ...currentBoard,
      tickets: currentBoard.tickets.map((ticket) => {
        const endRun = endRunByTicketId.get(ticket.id)
        const seenRun = seenRunByTicketId.get(ticket.id)
        if (!endRun || !seenRun) return ticket
        const stillRunning = isSameRun(ticket, seenRun) && ticket.agentRun?.status === 'running'
        return stillRunning ? { ...ticket, agentRun: endRun(seenRun) } : ticket
      })
    }))
    const pausedNumbers = toInterrupt
      .filter((ticket) => {
        const lane = boardLaneById(board, ticket.laneId)
        return lane !== undefined && isFullAuto(ticket, lane)
      })
      .map((ticket) => `#${ticket.number}`)
    if (pausedNumbers.length > 0) store.notice = `Full auto paused on ${pausedNumbers.join(', ')}: agent interrupted`
  }
}

// Same session, same directory, in a tab someone can watch: the agent picks
// up its own transcript and checks git for what already landed.
export async function resumeTicketAgent(store: ProjectsStore, projectPath: string, ticket: Ticket): Promise<void> {
  const run = ticket.agentRun
  const agent = findAgent(availableAgents(store.state), run?.agentId ?? ticket.agentId)
  // Held across the openIn await (and disables Resume): a double click would
  // otherwise open two tabs resuming the same session.
  if (!run || !canResume(ticket, agent) || store.agentRunning[ticket.id]) return
  store.agentRunning[ticket.id] = true
  try {
    const command = agentResumeCommand(agent, run, RESUME_PROMPT)
    const terminal = resolveAutoRunTerminal(run.terminalId, useOpenInStore().selectedId)
    const ticketLane = currentLaneOf(getBoard(store.state, projectPath), ticket)
    const tabTitle = ticketTabTitle(ticket, ticketLane, run.sessionId)
    const remote = run.host ? { machine: run.host } : undefined
    const spaceId = await originSpaceId()
    const ranInTab = await store.openIn(projectPath, terminal.id, command, tabTitle, remote)
    if (!ranInTab) return
    const startedAt = new Date().toISOString()
    const resumedRun: TicketAgentRun = {
      ...run,
      at: startedAt,
      startedAt,
      status: 'running',
      mode: 'terminal',
      succeeded: undefined,
      seenAt: undefined,
      terminalId: terminal.id,
      tabTitle,
      spaceId
    }
    await store.updateTicket(projectPath, ticket.id, { agentRun: resumedRun })
  } finally {
    store.agentRunning[ticket.id] = false
  }
}
