import type { SwimLane } from './tickets.js'
import { type LeadOrchestratorSettings, type ProjectBoard, getUnassignedLane } from './board.js'
import { laneHasAgentWork, promptRules, rulesToPrompt, withGlobalRules } from './moveRules.js'
import { type Agent, type LaneMarkdownContext, agentShellCommand, filledMarkdownContext, fillTokens, findAgent, isUuid, NEXT_LANE_TOKENS, nextLaneTokenValues, shellQuote, sqlStringLiteral, quotedTrackerDatabasePath, withAdditionalContext } from './agents.js'
import { plural } from './github.js'
import { ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS } from './orchestratorDefaultPrompts.js'
import { type AutoRunLaunchEntry, type HeadlessOrchestratorLaunch, type TerminalTab, HEADLESS_AUTO_RUN_ID, tabSessionSuffix, ticketTabTitle } from './autoRun.js'

export const DEFAULT_ORCHESTRATOR_POLL_MINUTES = 2

export type OrchestratorPollSettings = Pick<SwimLane, 'orchestratorPollMinutes' | 'orchestratorPollActive'>

// Agents write the DB with sqlite3, so a stored 0, fraction or text must not
// reach the prompt as `sleep 0` / `sleep NaN`.
export const orchestratorPollMinutes = (lane: OrchestratorPollSettings): number => {
  const storedMinutes = lane.orchestratorPollMinutes ?? 0
  const isWholeMinutes = Number.isInteger(storedMinutes) && storedMinutes >= 1
  return isWholeMinutes ? storedMinutes : DEFAULT_ORCHESTRATOR_POLL_MINUTES
}

export const orchestratorPollActive = (lane: OrchestratorPollSettings): boolean => lane.orchestratorPollActive !== false

// Never polls (shown as ∞) sits below 1: stepping down from 1 stops polling
// and leaves the stored minutes alone; stepping up from off lands on 1.
export const steppedOrchestratorPoll = (lane: OrchestratorPollSettings, step: -1 | 1): OrchestratorPollSettings | undefined => {
  if (!orchestratorPollActive(lane)) {
    return step === 1 ? { orchestratorPollActive: true, orchestratorPollMinutes: 1 } : undefined
  }
  const steppedMinutes = orchestratorPollMinutes(lane) + step
  if (steppedMinutes < 1) return { orchestratorPollActive: false }
  return { orchestratorPollMinutes: steppedMinutes }
}

const ORCHESTRATOR_TAB_TITLE_PREFIX = 'AUTORUN-ORCHESTRATOR-'

const LEAD_ORCHESTRATOR_TAB_TITLE_PREFIX = 'AUTORUN-LEAD-ORCHESTRATOR'

const ORCHESTRATOR_TITLE_PREFIXES = [ORCHESTRATOR_TAB_TITLE_PREFIX, LEAD_ORCHESTRATOR_TAB_TITLE_PREFIX]

export const isOrchestratorTabTitle = (title: string | undefined): boolean =>
  ORCHESTRATOR_TITLE_PREFIXES.some((prefix) => title?.startsWith(prefix))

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

export const leadOrchestratorTabTitle = (projectPath: string): string =>
  `${LEAD_ORCHESTRATOR_TAB_TITLE_PREFIX}${projectTitleSuffix(projectPath)}`

export const orchestratorSessionName = (
  orchestratorAgent: Agent,
  lane: Pick<SwimLane, 'name'>,
  projectPath: string
): string | undefined => {
  if (!orchestratorAgent.sessionNameArgs?.length) return undefined
  return orchestratorTabTitle(lane, projectPath)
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
  projectName?: string
  // Every lane a ticket can reach, the unassigned one included.
  lanes: SwimLane[]
  terminalId: string
  terminalLabel: string
  additionalContext?: LaneMarkdownContext
  lanesWithAgentFileText?: string[]
  databasePath?: string
  placement?: MachinePlacement
  appDefaultPrompt: string
  globalRules?: string[]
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
  appDefaultPrompt: string,
  databasePath?: string
): OrchestratorPromptContext => ({
  projectPath,
  lanes: boardLanesWithUnassigned(board),
  terminalId: terminal.id,
  terminalLabel: terminal.label,
  databasePath,
  appDefaultPrompt,
  globalRules: board.globalOrchestratorRules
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
    "SELECT number, id, json_extract(agent_run_json, '$.laneId'), json_extract(agent_run_json, '$.sessionId') FROM tickets",
    watchedTicketsWhere(context.projectPath, laneId)
  ].join(' ')
  const handoffQuery = `sqlite3 -readonly ${quotedTrackerDatabasePath(context.databasePath)} ${shellQuote(handoffSql)}`
  return [
    'Warp tabs are found by their agent\'s session id, not by tab title. Each ticket tab closes itself when its agent exits.',
    'This lane\'s session id is the "session <uuid>" on the ticket\'s line above. A handoff tab\'s session id (number, ticket id, lane id, session id; use it only when that lane id is not this lane). Each new handoff overwrites the last one\'s, so note every handoff session id the first time you see it:',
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

const headlessSection = (context: OrchestratorPromptContext, laneId: string): string => {
  const runStatusSql = [
    "SELECT number, id, lane_id, json_extract(agent_run_json, '$.laneId'), json_extract(agent_run_json, '$.status') FROM tickets",
    watchedTicketsWhere(context.projectPath, laneId)
  ].join(' ')
  const runStatusQuery = `sqlite3 -readonly ${quotedTrackerDatabasePath(context.databasePath)} ${shellQuote(runStatusSql)}`
  return [
    'Headless run: there are no tabs. Each ticket agent runs in the background under the session name listed above, and SendMessage reaches it only while it runs.',
    "A ticket's agent is running while its run's lane id is this lane and its status is running (number, ticket id, lane id, run lane id, run status):",
    runStatusQuery,
    'Wherever these instructions mention tabs: never close one, there are none.',
    '"Its tab is gone while it is still in this lane" means its run status is not running while it is still in this lane.',
    'Ignore any rule to keep your own tab open or never exit: you run in the background and stay reachable after your turn ends.',
    'Once no ticket is left in this lane and every followed ticket is done, print the final summary and end your turn.'
  ].join('\n')
}

const tabSection = (context: OrchestratorPromptContext, laneId: string): string => {
  if (context.terminalId === HEADLESS_AUTO_RUN_ID) return headlessSection(context, laneId)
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
    'Close this lane\'s tab once the ticket has left this lane, and its handoff tabs only once the ticket is done; skip any title more than one open tab matches (replace <TAB> with its tab title escaped in this order: \\ as \\\\, then " as \\", then \' as \'\\\'\', so a "b" \\c becomes a \\"b\\" \\\\c; rerun until it is gone):',
    recipes.closeTab
  ].join('\n')
}

// User text may tune the Loop (which tabs to close) but the
// report-only rule guards a DB shared with the app, and closing a tab
// before its ticket leaves the lane strands a running run (#106), so both win.
const LANE_INSTRUCTIONS_PRECEDENCE =
  'These override the Loop above (e.g. which tabs to close), but never the report-only rule or the rule to close a tab only after its ticket has left this lane.'

const sectionWithHeading = (heading: string, orchestratorPrompt: string | undefined): string => {
  const laneInstructions = orchestratorPrompt?.trim() ?? ''
  if (!laneInstructions) return ''
  return [heading, laneInstructions].join('\n')
}

export const laneInstructionsSection = (orchestratorPrompt: string | undefined): string =>
  sectionWithHeading(`- Lane instructions:\n  ${LANE_INSTRUCTIONS_PRECEDENCE}`, orchestratorPrompt)

const legacyLaneInstructionsSection = (orchestratorPrompt: string | undefined): string =>
  sectionWithHeading(`Lane instructions\n${LANE_INSTRUCTIONS_PRECEDENCE}`, orchestratorPrompt)

export const ORCHESTRATOR_PROMPT_TOKENS = {
  tickets: '{{tickets}}',
  ticketNumbers: '{{ticket_numbers}}',
  ticketIds: '{{ticket_ids}}',
  lanes: '{{lanes}}',
  terminal: '{{terminal}}',
  laneName: '{{lane_name}}',
  laneId: '{{lane_id}}',
  orchestratorName: '{{orchestrator_name}}',
  pollStep: '{{poll_step}}',
  databasePath: '{{database_path}}',
  machine: '{{machine}}',
  projectPath: '{{project_path}}',
  projectName: '{{project_name}}',
  ticketState: '{{ticket_state}}',
  laneInstructions: '{{lane_instructions}}',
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
  tickets: 'one line per launched ticket: number, title, ticket id, tab, branch, handoff tabs',
  ticketNumbers: 'comma-separated ticket numbers, e.g. for SQL IN (…)',
  ticketIds: 'comma-separated quoted ticket ids, e.g. for SQL IN (…); unique across projects, unlike numbers',
  lanes: 'board lanes: id — name — agent work yes/no',
  terminal: "the lane's Auto Run terminal tab section (list/close recipes)",
  laneName: "this lane's name",
  laneId: "this lane's id",
  orchestratorName: "this lane and board's orchestrator session name, e.g. for a ListAgents duplicate check",
  pollStep: "Loop step 1, from the lane's Orchestrator poll setting",
  databasePath: 'the shell-quoted path of the database the app opened',
  machine: 'where the orchestrator and ticket agents run, and what each can reach (facts only)',
  projectPath: "the board's project path, also its project id",
  projectName: "the board's project name",
  ticketState: 'the Ticket state section: the read-only ticket query, or where the ticket DB is reachable from',
  laneInstructions: "the lane's older Lane instructions section, empty when it has none",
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

export const ticketStateSection = (
  laneId: string,
  projectPath: string,
  quotedDatabasePath: string,
  placement?: MachinePlacement
): string => {
  if (orchestratorIsRemote(placement)) return `Ticket state: ${reachableFromOrchestrator(placement)}`
  const ticketSql = [
    "SELECT number, id, title, lane_id, branch_name, pull_request_url, json_extract(agent_run_json, '$.tabTitle') AS tab_title, description FROM tickets",
    watchedTicketsWhere(projectPath, laneId)
  ].join(' ')
  const ticketQuery = `sqlite3 -readonly ${quotedDatabasePath} ${shellQuote(ticketSql)}`
  return ['Ticket state (read-only):', ticketQuery].join('\n')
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
  const runPlaceWord = context.terminalId === HEADLESS_AUTO_RUN_ID ? 'session' : 'tab'
  const ticketLines = entries.map(({ ticket, launch, sessionId }) => {
    const tabTitle = launch.title ?? `#${launch.number}`
    const line = `- #${launch.number} ${ticket.title} — id ${ticket.id}${sessionPartFor(sessionId)} — ${runPlaceWord} "${tabTitle}" — branch ${launch.branchName}`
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
  const ticketIds = entries.map(({ ticket }) => sqlStringLiteral(ticket.id)).join(', ')
  const databasePath = orchestratorIsRemote(context.placement)
    ? `<ticket DB ${reachableFromOrchestrator(context.placement)}>`
    : quotedTrackerDatabasePath(context.databasePath)
  return {
    tickets: ticketLines.join('\n'),
    ticketNumbers,
    ticketIds,
    lanes: laneLines.join('\n'),
    terminal: tabSection(context, lane.id),
    laneName: lane.name,
    laneId: lane.id,
    orchestratorName: orchestratorTabTitle(lane, context.projectPath),
    pollStep: orchestratorPollStep(lane),
    databasePath,
    machine: placementFacts(context.placement, context.terminalLabel),
    projectPath: context.projectPath,
    projectName: context.projectName || context.projectPath,
    ticketState: ticketStateSection(lane.id, context.projectPath, databasePath, context.placement),
    laneInstructions: laneInstructionsSection(lane.orchestratorPrompt),
    ...nextLaneTokenValues(lane.nextLaneId, context.lanes)
  }
}

const replacedToken = (text: string, token: string, value: string): string => text.split(token).join(value)

const LEGACY_QUOTED_DATABASE_PATH = '"$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite"'

const withDatabasePathToken = (savedPrompt: string): string =>
  [quotedTrackerDatabasePath(), LEGACY_QUOTED_DATABASE_PATH].reduce(
    (prompt, quotedPath) => replacedToken(prompt, quotedPath, ORCHESTRATOR_PROMPT_TOKENS.databasePath),
    savedPrompt
  )

const nonBlankPrompt = (prompt: string | undefined): string => (prompt?.trim() ? prompt : '')

export const laneUsesAppDefaultPrompt = (lane: SwimLane): boolean => !nonBlankPrompt(lane.currentAgentOrchestratorPrompt)

export const withLaneInstructionsInlined = (prompt: string, lane: SwimLane): string =>
  fillTokens(
    prompt,
    { laneInstructions: ORCHESTRATOR_PROMPT_TOKENS.laneInstructions },
    { laneInstructions: laneInstructionsSection(lane.orchestratorPrompt) }
  )

export const withLaneInstructionsFolded = (prompt: string, lane: SwimLane): string => {
  const section = laneInstructionsSection(lane.orchestratorPrompt)
  if (!section) return prompt
  const inlinedPrompt = withLaneInstructionsInlined(prompt, lane)
  if (inlinedPrompt !== prompt) return inlinedPrompt
  return [prompt.trimEnd(), section].join('\n\n')
}

export const laneOrchestratorPrompt = (lane: SwimLane, appDefaultPrompt: string): string => {
  const savedPrompt = nonBlankPrompt(lane.currentAgentOrchestratorPrompt) || appDefaultPrompt
  return withLaneInstructionsFolded(savedPrompt, lane)
}

const matchesAppDefault = (text: string, appDefaultPrompt: string): boolean => {
  const trimmedText = text.trim()
  const appDefaultAsRules = rulesToPrompt(promptRules(appDefaultPrompt))
  return trimmedText === appDefaultPrompt.trim() || trimmedText === appDefaultAsRules.trim()
}

export const orchestratorPromptPatch = (
  text: string,
  appDefaultPrompt: string
): Pick<SwimLane, 'currentAgentOrchestratorPrompt' | 'orchestratorPrompt'> => {
  const followsAppDefault = !text.trim() || matchesAppDefault(text, appDefaultPrompt)
  return { currentAgentOrchestratorPrompt: followsAppDefault ? '' : text, orchestratorPrompt: '' }
}

export const legacyLaneTemplate = (laneId: string, projectPath: string, laneInstructions: string): string => {
  const firstTemplate = ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS[0]
  const localTicketState = ticketStateSection(laneId, projectPath, ORCHESTRATOR_PROMPT_TOKENS.databasePath)
  const withProjectPath = replacedToken(firstTemplate, ORCHESTRATOR_PROMPT_TOKENS.projectPath, projectPath)
  const withTicketState = replacedToken(withProjectPath, ORCHESTRATOR_PROMPT_TOKENS.ticketState, localTicketState)
  const withLaneInstructions = replacedToken(withTicketState, ORCHESTRATOR_PROMPT_TOKENS.laneInstructions, legacyLaneInstructionsSection(laneInstructions))
  return withLaneInstructions.trim()
}

export const legacySavedDefaultIsTemplate = (savedDefault: string, laneId: string, projectPath: string, laneInstructions: string): boolean =>
  withDatabasePathToken(savedDefault).trim() === legacyLaneTemplate(laneId, projectPath, laneInstructions)

export const orchestratorPromptMissingTokens = (text: string): string[] =>
  REQUIRED_ORCHESTRATOR_TOKENS.filter((token) => !text.toLowerCase().includes(token))

const withoutEmptyTokenGaps = (prompt: string): string => prompt.replace(/\n{3,}/g, '\n\n').trimEnd()

const filledSavedPrompt = (
  savedPrompt: string,
  parts: OrchestratorPromptParts,
  context: OrchestratorPromptContext
): string => {
  const tokenizedPrompt = withDatabasePathToken(savedPrompt)
  const filledPrompt = withoutEmptyTokenGaps(fillTokens(tokenizedPrompt, ORCHESTRATOR_PROMPT_TOKENS, parts))
  const placesItsOwnFacts = savedPrompt.toLowerCase().includes(ORCHESTRATOR_PROMPT_TOKENS.machine)
  if (placesItsOwnFacts || isLocalPlacement(context.placement)) return filledPrompt
  return [filledPrompt, parts.machine].join('\n\n')
}

const projectIdentityLines = (parts: OrchestratorPromptParts): string =>
  [`Project: ${parts.projectName}`, `Project id: ${parts.projectPath}`].join('\n')

export const orchestratorPrompt = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  context: OrchestratorPromptContext
): string => {
  const parts = orchestratorPromptParts(lane, entries, context)
  const savedPrompt = withGlobalRules(context.globalRules, laneOrchestratorPrompt(lane, context.appDefaultPrompt))
  const filledPrompt = filledSavedPrompt(savedPrompt, parts, context)
  const prompt = [projectIdentityLines(parts), filledPrompt].join('\n\n')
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

export const buildHeadlessOrchestratorLaunch = (
  lane: SwimLane,
  entries: AutoRunLaunchEntry[],
  choice: AgentChoice,
  context: OrchestratorPromptContext,
  machine: string
): HeadlessOrchestratorLaunch => ({
  agentId: choice.agent.id,
  model: choice.model,
  prompt: orchestratorPrompt(lane, entries, context),
  sessionName: orchestratorTabTitle(lane, context.projectPath),
  machine
})

export interface AgentChoice {
  agent: Agent
  model?: string
}

export const LEAD_ORCHESTRATOR_RUN_KEY = '#lead-orchestrator'

export const DEFAULT_LEAD_ORCHESTRATOR_PROMPT = [
  '- You are the Lead orchestrator: you watch every lane orchestrator on this board and keep the board moving as a whole.',
  '- At each check, read the board state and check which lane orchestrators are running (ListAgents).',
  "- When a ticket sits in an agent lane with no running agent, or a handoff stalls for more than 15 minutes, message that lane's orchestrator and ask why.",
  '- Talk to lane orchestrators, never to ticket agents directly.',
  '- Keep a short board summary up to date for the user: tickets per lane, blocked tickets, open questions.'
].join('\n')

export const leadOrchestratorSavedPrompt = (board: Pick<ProjectBoard, 'leadOrchestratorPrompt'>): string =>
  nonBlankPrompt(board.leadOrchestratorPrompt) || DEFAULT_LEAD_ORCHESTRATOR_PROMPT

const LEAD_SAFETY_RULES = [
  'Rules from the app (these override the prompt above):',
  '- Never exit, and never close your own tab or session.',
  '- Never close any tab: the user may be typing in it. Ask its lane orchestrator instead.',
  '- Message only the sessions named in this context.',
  '- The ticket DB is read-only for you: never write it. Ask a lane orchestrator to act.'
].join('\n')

const HEADLESS_LEAD_NOTE =
  'Headless run: there are no tabs. You run in the background and stay reachable after your turn ends; ignore any rule to keep your own tab open.'

const leadTabListing = (context: OrchestratorPromptContext): string => {
  if (context.terminalId === HEADLESS_AUTO_RUN_ID) return HEADLESS_LEAD_NOTE
  const recipes = TERMINAL_TAB_RECIPES[context.terminalId]
  if (!recipes || orchestratorIsRemote(context.placement)) return `Tabs in ${context.terminalLabel} can't be listed from here.`
  return [`Open tab titles in ${context.terminalLabel}:`, recipes.listTabs].join('\n')
}

const leadLaneLine = (lane: SwimLane, context: OrchestratorPromptContext, agentFileLaneIds: Set<string>): string => {
  const hasAgentWork = laneHasAgentWork(lane, agentFileLaneIds.has(lane.id))
  const orchestratorPart = hasAgentWork ? ` — "${orchestratorTabTitle(lane, context.projectPath)}"` : ' — no agent work'
  return `- ${lane.id} — ${lane.name}${orchestratorPart}`
}

const leadBoardContext = (context: OrchestratorPromptContext): string => {
  const agentFileLaneIds = new Set(context.lanesWithAgentFileText ?? [])
  const laneLines = context.lanes.map((lane) => leadLaneLine(lane, context, agentFileLaneIds))
  return [
    'Board context (from the app):',
    `Your tab: "${leadOrchestratorTabTitle(context.projectPath)}"`,
    'Lanes (id — name — lane orchestrator tab title, also its session name when its agent takes one). A lane orchestrator is reachable only while ListAgents shows it running; one ListAgents does not show has no session to message:',
    ...laneLines,
    '',
    leadTicketStateSource(context),
    '',
    leadTabListing(context)
  ].join('\n')
}

const leadTicketStateSource = (context: OrchestratorPromptContext): string => {
  if (orchestratorIsRemote(context.placement)) {
    return "Ticket state: the ticket DB lives on the user's Mac, not on this machine. Ask the lane orchestrators for their tickets' state."
  }
  const boardSql = `SELECT number, id, title, lane_id, json_extract(agent_run_json, '$.status') FROM tickets WHERE project_path = ${sqlStringLiteral(context.projectPath)};`
  const boardQuery = `sqlite3 -readonly ${quotedTrackerDatabasePath(context.databasePath)} ${shellQuote(boardSql)}`
  return ['Ticket state (read-only; number, ticket id, title, lane id, run status):', boardQuery].join('\n')
}

const leadPollStep = (settings: OrchestratorPollSettings): string => {
  const heading = 'Polling (from the app; replaces any other polling interval in the prompt above):'
  if (!orchestratorPollActive(settings)) {
    return [
      heading,
      'On start, check the board once and ask each running lane orchestrator to message you when a ticket stalls, is blocked or is handed off.',
      'Then do not poll, sleep, loop or schedule wake-ups: end your turn and wait.',
      'Check again only when a message from a lane orchestrator or the user arrives.'
    ].join('\n')
  }
  const pollMinutes = orchestratorPollMinutes(settings)
  const pollInterval = plural(pollMinutes, 'minute')
  const pollSeconds = pollMinutes * 60
  return [heading, `On start, then every ${pollInterval} (sleep ${pollSeconds}), check the board.`].join('\n')
}

export const knownLeadOrchestratorSettings = (
  settings: LeadOrchestratorSettings | undefined,
  agents: Agent[]
): LeadOrchestratorSettings => {
  const agentId = settings?.orchestratorAgentId
  const agentIsMissing = Boolean(agentId) && !agents.some((agent) => agent.id === agentId)
  return agentIsMissing ? { ...settings, orchestratorAgentId: undefined, orchestratorModel: undefined } : { ...settings }
}

export type LeadOrchestratorBoard = Pick<ProjectBoard, 'leadOrchestratorPrompt' | 'leadOrchestratorSettings'>

export const leadOrchestratorPrompt = (context: OrchestratorPromptContext, board: LeadOrchestratorBoard): string => {
  const projectName = context.projectName || context.projectPath
  const identity = [`Project: ${projectName}`, `Project id: ${context.projectPath}`].join('\n')
  const savedPrompt = leadOrchestratorSavedPrompt(board).trim()
  const promptWithFile = withAdditionalContext([identity, savedPrompt].join('\n\n'), context.additionalContext)
  const savedPoll = board.leadOrchestratorSettings ?? {}
  const runsOnAnotherMachine = Boolean(context.placement?.orchestratorHost)
  const poll = runsOnAnotherMachine ? { ...savedPoll, orchestratorPollActive: true } : savedPoll
  const pollStep = leadPollStep(poll)
  return [promptWithFile, leadBoardContext(context), pollStep, LEAD_SAFETY_RULES].join('\n\n')
}

export const buildLeadOrchestratorLaunch = (
  choice: AgentChoice,
  context: OrchestratorPromptContext,
  board: LeadOrchestratorBoard
): TerminalTab => {
  const prompt = leadOrchestratorPrompt(context, board)
  const title = leadOrchestratorTabTitle(context.projectPath)
  return { command: agentShellCommand(choice.agent, prompt, { model: choice.model, sessionName: title }), title }
}

export const buildHeadlessLeadOrchestratorLaunch = (
  choice: AgentChoice,
  context: OrchestratorPromptContext,
  board: LeadOrchestratorBoard,
  machine: string
): HeadlessOrchestratorLaunch => ({
  agentId: choice.agent.id,
  model: choice.model,
  prompt: leadOrchestratorPrompt(context, board),
  sessionName: leadOrchestratorTabTitle(context.projectPath),
  machine
})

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
