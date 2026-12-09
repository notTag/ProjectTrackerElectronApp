import type { SwimLane } from './tickets.js'
import { type ProjectBoard, getUnassignedLane } from './board.js'
import { laneHasAgentWork } from './moveRules.js'
import { type Agent, type LaneMarkdownContext, agentShellCommand, filledMarkdownContext, fillTokens, findAgent, isUuid, NEXT_LANE_TOKENS, nextLaneTokenValues, shellQuote, sqlStringLiteral, quotedTrackerDatabasePath, withAdditionalContext } from './agents.js'
import { type AutoRunLaunchEntry, type TerminalTab, tabSessionSuffix, ticketTabTitle } from './autoRun.js'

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

const ORCHESTRATOR_TAB_TITLE_PREFIX = 'AUTORUN-ORCHESTRATOR-'

// main drops titles over 200 UTF-16 units; 100 code points stays under that
// even when every one is a surrogate pair.
const ORCHESTRATOR_TAB_TITLE_MAX_CODE_POINTS = 100

const PROJECT_FOLDER_MAX_CODE_POINTS = 30

const singleLine = (text: string): string => text.replace(/\p{Cc}/gu, ' ').trim()

const firstCodePoints = (text: string, count: number): string => Array.from(text).slice(0, count).join('')

const shortPathHash = (path: string): string => {
  let hash = 0x811c9dc5
  for (const character of path) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0').slice(0, 6)
}

const projectTitleSuffix = (projectPath: string): string => {
  const pathSegments = projectPath.split('/').filter(Boolean)
  const lastSegment = pathSegments.at(-1) ?? ''
  const projectFolder = firstCodePoints(singleLine(lastSegment), PROJECT_FOLDER_MAX_CODE_POINTS)
  if (!projectFolder) return ''
  return ` · ${projectFolder}#${shortPathHash(projectPath)}`
}

export const orchestratorTabTitle = (lane: Pick<SwimLane, 'name'>, projectPath: string): string => {
  const laneSlug = singleLine(lane.name).toUpperCase().replace(/\s+/g, '-') || 'LANE'
  const projectSuffix = projectTitleSuffix(projectPath)
  const reservedCodePoints = Array.from(`${ORCHESTRATOR_TAB_TITLE_PREFIX}${projectSuffix}`).length
  const laneSlugRoom = ORCHESTRATOR_TAB_TITLE_MAX_CODE_POINTS - reservedCodePoints
  return `${ORCHESTRATOR_TAB_TITLE_PREFIX}${firstCodePoints(laneSlug, laneSlugRoom)}${projectSuffix}`
}

interface TerminalTabRecipes {
  listTabs: string
  closeTab: string
  focusCheck?: string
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
    ].join(' '),
    focusCheck: `osascript -e 'tell application "Ghostty" to if frontmost then get name of selected tab of front window'`
  },
  iterm2: {
    listTabs: `osascript -e 'tell application "iTerm" to get name of every session of every tab of every window'`,
    closeTab: [
      `osascript -e 'tell application "iTerm"' -e 'repeat with w in windows' -e 'repeat with t in tabs of w'`,
      `-e 'repeat with s in sessions of t' -e 'if name of s is "<TAB>" then' -e 'close s' -e 'return' -e 'end if'`,
      `-e 'end repeat' -e 'end repeat' -e 'end repeat' -e 'end tell'`
    ].join(' '),
    focusCheck: `osascript -e 'tell application "iTerm" to if frontmost then get name of current session of current window'`
  },
  // Terminal has no close verb for a tab: it is selected and closed with ⌘W.
  terminal: {
    listTabs: `osascript -e 'tell application "Terminal" to get custom title of every tab of every window'`,
    closeTab: [
      `osascript -e 'tell application "Terminal"' -e 'repeat with w in windows' -e 'repeat with t in tabs of w'`,
      `-e 'if custom title of t is "<TAB>" then' -e 'set selected of t to true' -e 'set index of w to 1' -e 'activate'`,
      `-e 'if custom title of selected tab of front window is not "<TAB>" then return'`,
      `-e 'tell application "System Events" to keystroke "w" using command down' -e 'return' -e 'end if'`,
      `-e 'end repeat' -e 'end repeat' -e 'end tell'`
    ].join(' ')
  }
}

const TAB_CLOSE_IDLE_SECONDS = 30

const IDLE_CHECK = `ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1e9); exit}'`

const FRONTMOST_APP_CHECK = 'lsappinfo info -only bundleid "$(lsappinfo front)"'

const typingGuard = (checks: string[], userMayBeTyping: string): string =>
  [
    'Before each close, make sure the user isn\'t typing in that tab. Seconds since the last key or mouse input on this Mac:',
    IDLE_CHECK,
    ...checks,
    `${userMayBeTyping}: don't close it this pass. A skipped close stays pending: run these checks again next pass (with no poll loop, the next time a ticket agent messages you), and list each tab still open in your summary as "#N tab left open: you were typing in it".`,
    'A check that errors counts as the user typing.'
  ].join('\n')

const focusedTabGuard = (terminalLabel: string, focusCheck: string): string =>
  typingGuard(
    [`Title of the focused tab, empty when ${terminalLabel} isn't the frontmost app:`, focusCheck],
    `If idle is under ${TAB_CLOSE_IDLE_SECONDS} seconds and that title is exactly this tab's title, the user may be typing in it`
  )

const FOCUS_STEALING_CLOSE_GUARD = [
  typingGuard([], `Closing brings the terminal to the front, so if idle is under ${TAB_CLOSE_IDLE_SECONDS} seconds`),
  'If the close leaves the tab open, the front tab changed under it: count it as a skipped close and don\'t rerun it this pass.'
].join('\n')

const WARP_CLOSE_GUARD = typingGuard(
  ['Bundle id of the frontmost app:', FRONTMOST_APP_CHECK],
  `Warp can't say which of its tabs is focused, so if idle is under ${TAB_CLOSE_IDLE_SECONDS} seconds and that output contains "dev.warp."`
)

export interface MachinePlacement {
  orchestratorHost?: string
  ticketHost?: string
}

export interface OrchestratorPromptContext {
  projectPath: string
  // Every lane a ticket can reach, the unassigned one included.
  lanes: SwimLane[]
  terminalId: string
  terminalLabel: string
  additionalContext?: LaneMarkdownContext
  lanesWithAgentFileText?: string[]
  databasePath?: string
  placement?: MachinePlacement
}

const THIS_MAC = 'this Mac'

const machineName = (host: string | undefined): string => host || THIS_MAC

export const ticketMachinesHost = (remoteHostLabels: (string | undefined)[]): string | undefined => {
  if (!remoteHostLabels.some(Boolean)) return undefined
  const machineNames = new Set(remoteHostLabels.map(machineName))
  return [...machineNames].join(', ')
}

const orchestratorIsRemote = (placement: MachinePlacement | undefined): boolean => Boolean(placement?.orchestratorHost)

export const isLocalPlacement = (placement: MachinePlacement | undefined): boolean =>
  !placement?.orchestratorHost && !placement?.ticketHost

const reachableFromOrchestrator = (placement: MachinePlacement | undefined): string =>
  orchestratorIsRemote(placement) ? `not reachable from ${placement?.orchestratorHost}` : 'reachable'

const yesNo = (fact: boolean): string => (fact ? 'yes' : 'no')

export const placementFacts = (placement: MachinePlacement | undefined, terminalLabel: string): string => {
  const orchestratorMachine = machineName(placement?.orchestratorHost)
  const ticketMachine = machineName(placement?.ticketHost)
  const sharesMachine = orchestratorMachine === ticketMachine
  const ticketsAreLocal = !placement?.ticketHost
  return [
    `Orchestrator machine: ${orchestratorMachine}`,
    `Ticket agents machine: ${ticketMachine}`,
    `Ticket DB (sqlite at the app's path): ${reachableFromOrchestrator(placement)}`,
    `Ticket agents can message you: ${yesNo(sharesMachine)}`,
    `Tab list/close in ${terminalLabel}: ${reachableFromOrchestrator(placement)}`,
    `Ticket agents can write the ticket DB: ${yesNo(ticketsAreLocal)}`
  ].join('\n')
}

export const boardLanesWithUnassigned = (board: ProjectBoard): SwimLane[] => [...board.lanes, getUnassignedLane(board)]

export const orchestratorPromptContext = (
  board: ProjectBoard,
  projectPath: string,
  terminal: { id: string; label: string },
  databasePath?: string
): OrchestratorPromptContext => ({
  projectPath,
  lanes: boardLanesWithUnassigned(board),
  terminalId: terminal.id,
  terminalLabel: terminal.label,
  databasePath
})

// Warp tabs exit with their agent (`; exit`, warpTabConfigToml), so ending the
// agent closes the tab. The session id is a UUID, unique across projects and
// lanes, so no title or ticket number can match the wrong agent. The regex
// form keeps pgrep from matching the shell that runs it, whose argv holds the
// pattern rather than the plain `--session-id <uuid>`.
// An agent without session args (anything but Claude Code) can't be found in
// Warp, so its ticket keeps the old hands-off rule.
const WARP_NO_SESSION_NOTE = ' — no session id: report its agent as unknown and tell the user to close its tab by hand'

const FOLLOWED_TICKETS_PLACEHOLDER = '<FOLLOWED>'

const watchedTicketsWhere = (projectPath: string, laneId: string): string => {
  const laneLiteral = sqlStringLiteral(laneId)
  const runningInLane = `(lane_id = ${laneLiteral} AND json_extract(agent_run_json, '$.laneId') = ${laneLiteral})`
  return `WHERE project_path = ${sqlStringLiteral(projectPath)} AND (${runningInLane} OR number IN (${FOLLOWED_TICKETS_PLACEHOLDER}));`
}

const warpTabSection = (context: OrchestratorPromptContext, laneId: string): string => {
  const handoffSql = [
    "SELECT number, json_extract(agent_run_json, '$.laneId'), json_extract(agent_run_json, '$.sessionId') FROM tickets",
    watchedTicketsWhere(context.projectPath, laneId)
  ].join(' ')
  const handoffQuery = `sqlite3 -readonly ${quotedTrackerDatabasePath(context.databasePath)} ${shellQuote(handoffSql)}`
  return [
    'Warp tabs are found by their agent\'s session id, not by tab title. Each ticket tab closes itself when its agent exits.',
    'This lane\'s session id is the "session <uuid>" on the ticket\'s line above. A handoff tab\'s session id (number, lane id, session id; use it only when that lane id is not this lane). Each new handoff overwrites the last one\'s, so note every handoff session id the first time you see it:',
    handoffQuery,
    '',
    'A ticket\'s agent is running while exactly one pid matches its session id (replace <SESSION> with it):',
    "pgrep -f -- '--(session-id|resume) <SESSION>'",
    '',
    WARP_CLOSE_GUARD,
    '',
    'Close this lane\'s tab once the ticket has left this lane, and its handoff tabs only once the ticket is done; skip any session id more than one pid matches. Close by ending its agent, then rerun the check until no pid matches:',
    'kill -TERM <pid>'
  ].join('\n')
}

const tabSection = (context: OrchestratorPromptContext, laneId: string): string => {
  if (orchestratorIsRemote(context.placement)) {
    return `Tabs open in ${context.terminalLabel} on the user's Mac: ${reachableFromOrchestrator(context.placement)}`
  }
  if (context.terminalId === 'warp') return warpTabSection(context, laneId)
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
    'A ticket\'s agent is running while a tab with exactly its tab title (listed above, or for a ticket that arrived later the tab_title the ticket query shows) exists. Full auto handoffs',
    'open new tabs titled with the later lane and a new session id; only the title listed above counts. Match the whole title: other projects reuse ticket numbers.',
    'A ticket\'s handoff tabs: open tabs titled with a handoff tab listed above, or that title followed by " · " and an 8-character session id, plus any tab_title the ticket query shows and any tab title its agents report to you. Close each by the exact title the tab list shows.',
    '',
    recipes.focusCheck ? focusedTabGuard(context.terminalLabel, recipes.focusCheck) : FOCUS_STEALING_CLOSE_GUARD,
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
  databasePath: '{{database_path}}',
  machine: '{{machine}}',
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
  databasePath: 'the shell-quoted path of the database the app opened',
  machine: 'where the orchestrator and ticket agents run, and what each can reach (facts only)',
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
    watchedTicketsWhere(context.projectPath, lane.id)
  ].join(' ')
  const followedTickets = [
    `Followed tickets: start with ${parts.ticketNumbers}. Every pass, each ticket the ticket query shows in the ${parts.laneId} lane joins them, including ones handed in after you started.`,
    `Keep following a ticket after it leaves this lane until it is done. In each query, replace ${FOLLOWED_TICKETS_PLACEHOLDER} with the followed tickets that are not done yet (0 when none).`
  ].join('\n')
  const ticketQuery = `sqlite3 -readonly ${parts.databasePath} ${shellQuote(ticketSql)}`
  const ticketStateSection = orchestratorIsRemote(context.placement)
    ? `Ticket state: ${reachableFromOrchestrator(context.placement)}`
    : ['Ticket state (read-only):', ticketQuery].join('\n')
  const machineSection = isLocalPlacement(context.placement) ? '' : parts.machine

  return [
    `You are the Auto Run orchestrator for the "${parts.laneName}" lane of ${context.projectPath}.`,
    machineSection,
    'You report only. Never write to the database, never move tickets, never edit files, never answer or message the ticket agents.',
    ['Watch this lane, not a fixed list. Launched with:', parts.tickets].join('\n'),
    followedTickets,
    ['Board lanes (id — name — agent work):', parts.lanes].join('\n'),
    ticketStateSection,
    [
      'PR state per ticket (use the branch_name from the database when it differs from the one above):',
      'gh pr list --head <branch> --state all --json number,url,state'
    ].join('\n'),
    parts.terminal,
    [
      'Loop:',
      parts.pollStep,
      '2. On the first pass, and whenever a ticket changed or joined since the last one, print one line per followed ticket:',
      '   #<N> <title> — lane: <name> — agent: running | not running | unknown — open PRs: <urls> — closed/merged PRs: <urls> — needs you: <question or no>',
      '3. Needs you = its description has a "## Open questions" section that is not empty and not "None",',
      `   or its tab is gone while it is still in the ${parts.laneId} lane.`,
      '4. Done = it is in a lane with agent work: no, or its PR is merged. When a ticket becomes done, close its tab and say so.',
      `   Close only ticket and handoff tabs, never your own: no ${ORCHESTRATOR_TAB_TITLE_PREFIX} tab is yours to close.`,
      `   Close this lane's tab only after the ticket query shows the ticket has left the ${parts.laneId} lane, never on a done message alone:`,
      '   re-run the ticket query first. Close handoff tabs only once the ticket is done: they are the next lane\'s running agents.',
      '   A merged ticket still in this lane keeps its tab: report it instead. Never close when more than one open tab matches the title.',
      `5. When no ticket is left in the ${parts.laneId} lane and every followed ticket is done, print a final summary (each ticket: final lane, PR url and state) once.`,
      '   Then stay on watch: keep running the ticket query on the same schedule, printing nothing until a ticket enters this lane again, then carry on from step 2.',
      '   You are this lane\'s only orchestrator: while your tab is open the app hands later tickets to you instead of opening another.',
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
    terminal: tabSection(context, lane.id),
    laneName: lane.name,
    laneId: lane.id,
    pollStep: orchestratorPollStep(lane),
    databasePath: orchestratorIsRemote(context.placement)
      ? `<ticket DB ${reachableFromOrchestrator(context.placement)}>`
      : quotedTrackerDatabasePath(context.databasePath),
    machine: placementFacts(context.placement, context.terminalLabel),
    ...nextLaneTokenValues(lane.nextLaneId, context.lanes)
  }
}

export const orchestratorPromptTemplate = (lane: SwimLane, context: OrchestratorPromptContext): string =>
  renderOrchestratorPrompt(lane, ORCHESTRATOR_PROMPT_TOKENS, context)

const LEGACY_QUOTED_DATABASE_PATH = quotedTrackerDatabasePath()

const withDatabasePathToken = (savedPrompt: string): string =>
  savedPrompt.split(LEGACY_QUOTED_DATABASE_PATH).join(ORCHESTRATOR_PROMPT_TOKENS.databasePath)

const nonBlankPrompt = (prompt: string | undefined): string => (prompt?.trim() ? prompt : '')

export const defaultOrchestratorPrompt = (lane: SwimLane, context: OrchestratorPromptContext): string =>
  nonBlankPrompt(lane.defaultAgentOrchestratorPrompt) || orchestratorPromptTemplate(lane, context)

export const APP_ORCHESTRATOR_PROMPT_PATCH = {
  defaultAgentOrchestratorPrompt: '',
  currentAgentOrchestratorPrompt: ''
} as const satisfies Partial<SwimLane>

export const orchestratorPromptMissingTokens = (text: string): string[] =>
  REQUIRED_ORCHESTRATOR_TOKENS.filter((token) => !text.toLowerCase().includes(token))

const filledSavedPrompt = (
  savedPrompt: string,
  parts: OrchestratorPromptParts,
  context: OrchestratorPromptContext
): string => {
  const tokenizedPrompt = withDatabasePathToken(savedPrompt)
  const filledPrompt = fillTokens(tokenizedPrompt, ORCHESTRATOR_PROMPT_TOKENS, parts)
  const placesItsOwnFacts = savedPrompt.toLowerCase().includes(ORCHESTRATOR_PROMPT_TOKENS.machine)
  if (placesItsOwnFacts || isLocalPlacement(context.placement)) return filledPrompt
  return [filledPrompt, parts.machine].join('\n\n')
}

export const orchestratorPrompt = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  context: OrchestratorPromptContext
): string => {
  const parts = orchestratorPromptParts(lane, entries, context)
  const currentPrompt = nonBlankPrompt(lane.currentAgentOrchestratorPrompt)
  const savedDefaultPrompt = nonBlankPrompt(lane.defaultAgentOrchestratorPrompt)
  const savedPrompt = currentPrompt || savedDefaultPrompt
  const prompt = savedPrompt
    ? filledSavedPrompt(savedPrompt, parts, context)
    : renderOrchestratorPrompt(lane, parts, context)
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
  const title = orchestratorTabTitle(lane, context.projectPath)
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
