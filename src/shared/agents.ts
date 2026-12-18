import type { ProjectTrackerState } from './projects.js'
import { type AgentRunStatus, type SwimLane, type Ticket, type TicketAgentRun, formatLabels } from './tickets.js'
import { boardLaneById, effectiveNextLaneId, routedNextLaneRules, UNASSIGNED_LANE_ID } from './board.js'
import { isFullAuto, withGlobalRules } from './moveRules.js'
import { TERMINAL_TARGETS } from './openInTargets.js'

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
  ticketPromptArgs?: string[]
  autoApprovePromptArgs?: string[]
  headlessPromptArgs?: string[]
  modelArgs?: string[]
  providerArgs?: string[]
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
  backgroundArgs?: string[]
  backgroundStopArgs?: string[]
  backgroundListArgs?: string[]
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
  resumeArgs: ['--resume', SESSION_ID_TOKEN],
  backgroundArgs: ['--bg', '--permission-mode', 'auto'],
  backgroundStopArgs: ['stop'],
  backgroundListArgs: ['agents', '--json']
}

export const canRunInBackground = (agent: Agent): boolean =>
  Boolean(agent.sessionNameArgs?.length && agent.backgroundArgs?.length && agent.backgroundStopArgs?.length && agent.backgroundListArgs?.length)

// Codex's workspace-write sandbox is the closest match to acceptEdits: files in
// the project can change, nothing outside it can.
const CODEX_AGENT: Agent = {
  id: 'codex',
  name: 'Codex',
  command: 'codex',
  headlessArgs: ['exec', '--sandbox', 'workspace-write'],
  modelArgs: ['-m'],
  models: [
    'gpt-6.3-astra',
    'gpt-6.2-sol',
    'gpt-6.2-astra',
    'gpt-6.1-sol',
    'gpt-6.1-terra',
    'gpt-6-astra',
    'gpt-6-sol',
    'gpt-6-luna',
    'gpt-5.6-sol',
    'gpt-5.6-terra',
    'gpt-5.6-luna'
  ]
}

// Hermes reads its first positional as a subcommand, so a bare prompt would be
// rejected as an unknown command — the prompt has to ride on a flag.
const HERMES_AGENT: Agent = {
  id: 'hermes',
  name: 'Hermes',
  command: 'hermes',
  headlessArgs: [],
  headlessPromptArgs: ['-z'],
  promptArgs: ['chat', '-q'],
  ticketPromptArgs: ['chat', '--oneshot', '-q'],
  autoApprovePromptArgs: ['chat', '--yolo', '--oneshot', '-q'],
  modelArgs: ['-m'],
  providerArgs: ['--provider'],
  models: ['anthropic/claude-opus-5-5', 'anthropic/claude-sonnet-5-5', 'openai-codex/gpt-6.3-astra', 'gemini/gemini-4-neon']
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
    'openai/gpt-6.3-astra',
    'openai/gpt-6.2-sol',
    'openai/gpt-6.2-astra',
    'openai/gpt-6.1-sol',
    'openai/gpt-6.1-terra',
    'openai/gpt-5.6-sol',
    'google/gemini-4-neon',
    'opencode/big-pickle'
  ]
}

const OPTIONAL_BUILT_IN_AGENTS = [CODEX_AGENT, HERMES_AGENT, OPENCODE_AGENT]

// Agents saved in state are offered alongside the built-ins, so adding another
// CLI is one entry, not a code change. A saved agent with a built-in's id wins
// over it — someone who configured their own codex keeps their binary and args —
// except the default, which stays fixed as the fallback every ticket runs with.
export type DetectedModels = Record<string, string[]>

export interface ModelDetection {
  models: DetectedModels
  fetchedAt: string
}

const withDetectedModels = (agent: Agent, detectedModels: DetectedModels): Agent => {
  const detected = detectedModels[agent.id] ?? []
  if (detected.length === 0) return agent
  const merged = new Set([...(agent.models ?? []), ...detected])
  return { ...agent, models: [...merged] }
}

export const availableAgents = (state: Pick<ProjectTrackerState, 'agents'>, detectedModels: DetectedModels = {}): Agent[] => {
  const savedAgents = (state.agents ?? []).filter((agent) => agent.id !== DEFAULT_AGENT.id)
  const savedAgentIds = new Set(savedAgents.map((agent) => agent.id))
  const unshadowedBuiltIns = OPTIONAL_BUILT_IN_AGENTS.filter((agent) => !savedAgentIds.has(agent.id))
  const builtIns = [DEFAULT_AGENT, ...unshadowedBuiltIns].map((agent) => withDetectedModels(agent, detectedModels))
  return [...builtIns, ...savedAgents]
}

export const findAgent = (agents: Agent[], agentId?: string): Agent =>
  agents.find((agent) => agent.id === agentId) ?? DEFAULT_AGENT

// A ticket that never picked an agent still runs — with the default — so the
// hand-off works before anyone touches the picker.
export const agentForTicket = (ticket: Ticket, agents: Agent[]): Agent => findAgent(agents, ticket.agentId)

export interface TicketPromptContext {
  assigneeName?: string
  projectPath?: string
  projectName?: string
  // The DB the version instruction points at. Evals swap in a throwaway one.
  databasePath?: string
  // This launch's session and tab, so the agent can name itself to the orchestrator (#124).
  sessionId?: string
  tabTitle?: string
  lanes?: SwimLane[]
  globalAgentRules?: string[]
  agentFileContext?: LaneMarkdownContext
  remoteHost?: string
  orchestratorHost?: string
  orchestratorName?: string
  headlessSessionName?: string
  orchestratorFailedToStart?: boolean
}

const NO_ORCHESTRATOR_INSTRUCTION = 'No orchestrator is watching this ticket: send no messages to other sessions.'

export const ORCHESTRATOR_FAILED_INSTRUCTION = 'Non-Blocking: No orchestrator is watching because one failed to start'

const orchestratorAddressInstruction = (orchestratorName: string): string =>
  `Your orchestrator is "${orchestratorName}": send orchestrator messages only to it, and never message, resume or wake any other session.`

const HEADLESS_WAIT_INSTRUCTION =
  'You run headless: your process ends when your turn ends, and after that no message can reach you. Whenever you wait for the orchestrator, keep your turn going with tool calls (sleep 60, then check again, in a loop) until its message arrives. Never end your turn to wait.'

const ticketReference = (ticket: Ticket, projectName: string | undefined): string => {
  const projectPart = projectName ? `, project ${projectName}` : ''
  return `ticket #${ticket.number} (ticket id ${ticket.id}${projectPart})`
}

const headlessIdentityInstruction = (ticket: Ticket, context: TicketPromptContext, sessionName: string, orchestratorName: string): string =>
  [
    `Your session name is "${sessionName}".`,
    orchestratorAddressInstruction(orchestratorName),
    `Include your session name, and "${ticketReference(ticket, context.projectName)}", in every message to the orchestrator.`,
    HEADLESS_WAIT_INSTRUCTION
  ].join(' ')

const sessionIdentityInstruction = (ticket: Ticket, context: TicketPromptContext): string => {
  if (context.orchestratorFailedToStart) return ORCHESTRATOR_FAILED_INSTRUCTION
  if (!context.orchestratorName) return NO_ORCHESTRATOR_INSTRUCTION
  if (context.headlessSessionName) return headlessIdentityInstruction(ticket, context, context.headlessSessionName, context.orchestratorName)
  const orchestratorAddress = orchestratorAddressInstruction(context.orchestratorName)
  if (!context.sessionId || !context.tabTitle) return orchestratorAddress
  const ownIdentity = `Your session id is ${context.sessionId}; your tab is "${context.tabTitle}".`
  return `${ownIdentity} ${orchestratorAddress} Include both, and "${ticketReference(ticket, context.projectName)}", in every message to the orchestrator.`
}

// Only fields that carry a value become lines, so a bare ticket stays a short
// prompt instead of a column of "none"s.
const ticketMetadataLines = (ticket: Ticket, lane: SwimLane, context: TicketPromptContext): string => {
  const checklistLines = (ticket.checklist ?? []).map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`)
  const linkLines = (ticket.externalLinks ?? []).map((link) => `- ${link}`)
  const imageLines = (ticket.images ?? []).map((imagePath) => `- ${imagePath}`)
  const lines = [
    `Ticket #${ticket.number}: ${ticket.title}`,
    context.projectName ? `Project: ${context.projectName}` : '',
    context.projectPath ? `Project id: ${context.projectPath}` : '',
    `Ticket id: ${ticket.id}`,
    `Status: ${lane.name}`,
    context.assigneeName ? `Assignee: ${context.assigneeName}` : '',
    ticket.labels?.length ? `Labels: ${formatLabels(ticket.labels)}` : '',
    ticket.branchName ? `Branch: ${ticket.branchName}` : '',
    ticket.worktreePath ? `Worktree: ${ticket.worktreePath}` : '',
    ticket.version ? `Version: ${ticket.version}` : '',
    ticket.pullRequestUrl ? `Pull request: ${ticket.pullRequestUrl}` : '',
    ticket.externalUrl ? `Source: ${ticket.externalUrl}` : '',
    linkLines.length ? ['Links:', ...linkLines].join('\n') : '',
    imageLines.length ? ['Attachments (open each path to view it):', ...imageLines].join('\n') : '',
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
export const guardAgainstOptionParsing = (prompt: string): string =>
  prompt.startsWith('-') ? `Instructions:\n${prompt}` : prompt

const FULL_AUTO_INSTRUCTION =
  "Full auto is on. Work without stopping to ask for confirmation. Leave the ticket in this lane while you work, even if other instructions say to move it when work starts: any move starts the next lane's agent. Move it once, when this lane's work is done, to the next lane as instructed above. Not stopping to ask does not mean dropping questions: anything only the user can answer goes in your open questions. Never exit, kill your own process or close your tab, even with zero open questions: only the orchestrator closes tabs. With open questions, stop with them as the last thing on screen. Finish in this order: move the ticket (when allowed), print your final footer, then message the orchestrator, if one is watching this lane, as your very last action. Nothing comes after that message."

const TAB_KEEPING_SENTENCE =
  'Never exit, kill your own process or close your tab, even with zero open questions: only the orchestrator closes tabs. '

const HEADLESS_FULL_AUTO_INSTRUCTION = FULL_AUTO_INSTRUCTION.replace(TAB_KEEPING_SENTENCE, '')

const REMOTE_FULL_AUTO_INSTRUCTION =
  'Work without stopping to ask for confirmation. Exit only when nothing waits on you; otherwise leave open questions as the last thing on screen.'

const remoteRunInstruction = (host: string) =>
  `Running on ${host}: the tracker database and the orchestrator are not reachable. Ignore any instruction to update or move the ticket yourself (report a Next Lane pick instead, if asked above) or to send messages. Commit and push your branch, then stop.`

const sameHostOrchestratorInstruction = (host: string) =>
  `Running on ${host}: the tracker database is not reachable. The orchestrator runs on this machine. Ignore any instruction to update or move the ticket yourself (report a Next Lane pick instead, if asked above). Commit and push your branch, then stop.`

const remoteOrchestratorInstruction = (orchestratorHost: string) =>
  `The orchestrator runs on ${orchestratorHost} and cannot get messages from this machine: send it none.`

const placementNotice = (remoteHost: string | undefined, orchestratorHost: string | undefined): string => {
  if (remoteHost === orchestratorHost) return remoteHost ? sameHostOrchestratorInstruction(remoteHost) : ''
  if (remoteHost) return remoteRunInstruction(remoteHost)
  return orchestratorHost ? remoteOrchestratorInstruction(orchestratorHost) : ''
}

const withoutLocalPaths = (ticket: Ticket): Ticket => ({ ...ticket, worktreePath: undefined, images: undefined })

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
export const quotedTrackerDatabasePath = (databasePath?: string): string =>
  databasePath ? shellQuote(databasePath) : `"${TRACKER_DATABASE_PATH}"`

const versionInstruction = (ticket: Ticket, context: TicketPromptContext): string => {
  const sentence =
    "Semantic version: you decide whether this ticket's work needs a version and what it is (MAJOR.MINOR.PATCH). Leave it unset if it doesn't apply yet."
  if (!context.projectPath) return sentence
  const quotedDatabasePath = quotedTrackerDatabasePath(context.databasePath)
  const updateSql =
    "UPDATE tickets SET version = '<X.Y.Z>', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') " +
    `WHERE id = ${sqlStringLiteral(ticket.id)};`
  const command = `sqlite3 ${quotedDatabasePath} ${shellQuote(updateSql)}`
  return [`${sentence} To set or change it:`, command].join('\n')
}

const nextLaneRulesInstruction = (
  ticket: Ticket,
  lane: SwimLane,
  context: TicketPromptContext,
  defaultNextLane: string
): string => {
  const promptBoard = { lanes: context.lanes ?? [], tickets: [] }
  const rules = routedNextLaneRules(ticket, lane, promptBoard)
  if (rules.length === 0) return ''
  const laneNameOf = (laneId: string) => boardLaneById(promptBoard, laneId)?.name ?? laneId
  const ruleLines = rules.map(
    ({ rule, laneId }, index) => `${index + 1}. If ${singleLineText(rule)} → move to ${laneNameOf(laneId)} (${laneId})`
  )
  const applyPickLines = context.remoteHost ? NEXT_LANE_REPORT_LINES : localNextLaneWriteLines(ticket, context)
  return [
    'Next Lane rules: pick where this ticket goes next. Check the rules in order; the first one that matches wins.',
    ...ruleLines,
    `If none match, leave the Next Lane as it is (${defaultNextLane}).`,
    ...applyPickLines
  ].join('\n')
}

const localNextLaneWriteLines = (ticket: Ticket, context: TicketPromptContext): string[] => {
  const quotedDatabasePath = quotedTrackerDatabasePath(context.databasePath)
  const promptLaneId = sqlStringLiteral(ticket.laneId)
  const routeSql =
    "UPDATE tickets SET move_to_lane_id = '<lane id>', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') " +
    `WHERE id = ${sqlStringLiteral(ticket.id)} AND lane_id = ${promptLaneId};`
  const routeCommand = `sqlite3 ${quotedDatabasePath} ${shellQuote(routeSql)}`
  return [
    "When one matches, set it before you move or complete the ticket, with that rule's lane id:",
    routeCommand,
    'If you move the ticket yourself, move it to that lane.'
  ]
}

const NEXT_LANE_REPORT_LINES = [
  "You can't update the tracker from this machine, so report your pick instead. Near the end of your reply, before any RUN STATUS line, print exactly one line:",
  'NEXT LANE: <lane id>',
  `using the matching rule's lane id, or "NEXT LANE: none" if no rule matches.`
]

export const NEXT_LANE_TOKENS = {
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

const RULE_LINE_START = /^\s*(?:(?:[-*]|\d+[.)])\s+)?$/

const ruleContinuationIndent = (textBeforeToken: string): string =>
  RULE_LINE_START.test(textBeforeToken) ? textBeforeToken.replace(/\S/g, ' ') : ''

const indentContinuationLines = (value: string, indent: string): string =>
  value
    .split('\n')
    .map((line, lineIndex) => (lineIndex === 0 || !line ? line : `${indent}${line}`))
    .join('\n')

export const fillTokens = <Key extends string>(
  template: string,
  tokens: Record<Key, string>,
  values: Record<Key, string>
): string => {
  const tokenKeys = Object.keys(tokens) as Key[]
  const tokenValuePairs = tokenKeys.map((key) => [tokens[key].toLowerCase(), values[key]])
  const valueByLowercaseToken: Record<string, string> = Object.fromEntries(tokenValuePairs)
  return template.replace(/\{\{\w+\}\}/g, (token, tokenOffset: number) => {
    const value = valueByLowercaseToken[token.toLowerCase()]
    if (value === undefined) return token
    const lineStart = template.lastIndexOf('\n', tokenOffset - 1) + 1
    const textBeforeToken = template.slice(lineStart, tokenOffset)
    return indentContinuationLines(value, ruleContinuationIndent(textBeforeToken))
  })
}

export const filledMarkdownContext = <Key extends string>(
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
  const promptWithGlobalRules = withGlobalRules(context.globalAgentRules, lane.agentPrompt)
  const lanePrompt = fillTokens(promptWithGlobalRules, NEXT_LANE_TOKENS, nextLaneValues)
  const agentFileContext = context.agentFileContext
  const isOldAgentCopy = agentFileContext !== undefined && isAppWrittenAgentCopy(agentFileContext.content, lane)
  const filledAgentFileContext = filledMarkdownContext(agentFileContext, NEXT_LANE_TOKENS, nextLaneValues)
  const laneFileContext = isOldAgentCopy ? '' : additionalContextBlock(filledAgentFileContext)
  const remoteHost = context.remoteHost
  const isLocal = !remoteHost
  const metadataTicket = isLocal ? ticket : withoutLocalPaths(ticket)
  const ticketMetadata = ticketMetadataLines(metadataTicket, lane, context)
  const ticketDescription = ticket.description.trim()
  const outputTarget = lane.outputTarget?.trim() ?? ''
  const output = outputTarget ? outputInstruction(outputTarget) : ''
  const versionSection = lane.agentSetsVersion && isLocal ? versionInstruction(ticket, context) : ''
  const localFullAutoInstruction = context.headlessSessionName ? HEADLESS_FULL_AUTO_INSTRUCTION : FULL_AUTO_INSTRUCTION
  const fullAutoInstruction = isLocal ? localFullAutoInstruction : REMOTE_FULL_AUTO_INSTRUCTION
  const fullAuto = isFullAuto(ticket, lane) ? fullAutoInstruction : ''
  const nextLaneRules = nextLaneRulesInstruction(ticket, lane, context, nextLaneValues.nextLane)
  const sharesOrchestratorMachine = remoteHost === context.orchestratorHost
  const sessionIdentity = sharesOrchestratorMachine ? sessionIdentityInstruction(ticket, context) : ''
  const remoteNotice = placementNotice(remoteHost, context.orchestratorHost)
  const sections = [
    lanePrompt,
    laneFileContext,
    ticketMetadata,
    sessionIdentity,
    ticketDescription,
    nextLaneRules,
    versionSection,
    fullAuto,
    remoteNotice,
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
  sessionId?: string,
  autoApprove?: boolean
): string => {
  const prompt = ticketAgentPrompt(ticket, lane, context)
  return agentShellCommand(agent, prompt, { model, sessionName: ticketSessionName(ticket, lane), sessionId, ticketRun: true, autoApprove })
}

// Control characters become spaces: a title fed through a terminal escape could
// otherwise end the sequence early (ESC, BEL) and inject its own.
export const singleLineText = (text: string): string => {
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
const LANE_SESSION_TOKEN_MAX_CODE_POINTS = 80

export const ticketSessionName = (ticket: Pick<Ticket, 'number'>, lane: Pick<SwimLane, 'id' | 'name'>): string => {
  const laneCodePoints = Array.from(laneTitleToken(lane))
  const laneToken = laneCodePoints.slice(0, LANE_SESSION_TOKEN_MAX_CODE_POINTS).join('')
  return `${ticket.number}-${laneToken}`
}

// A model starting with "-" would read as another flag, so it counts as empty.
// `quote` lets the terminal path shell-quote the model; argv needs no quoting.
const isUsableWord = (word: string) => word !== '' && !word.startsWith('-')

const splitProvider = (model: string) => {
  const separatorIndex = model.indexOf('/')
  return { provider: model.slice(0, separatorIndex), bareModel: model.slice(separatorIndex + 1) }
}

export const agentModelWords = (agent: Agent, model?: string, quote = (word: string) => word): string[] => {
  const trimmedModel = model?.trim() ?? ''
  if (!agent.modelArgs?.length || !isUsableWord(trimmedModel)) return []
  if (!agent.providerArgs?.length || !trimmedModel.includes('/')) return [...agent.modelArgs, quote(trimmedModel)]
  const { provider, bareModel } = splitProvider(trimmedModel)
  if (!isUsableWord(bareModel)) return []
  return [...agent.providerArgs, quote(provider), ...agent.modelArgs, quote(bareModel)]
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

export const agentSessionNameWords = (agent: Agent, sessionName?: string, quote = (word: string) => word): string[] => {
  const sessionNameArgs = agent.sessionNameArgs ?? []
  if (!sessionName || sessionNameArgs.length === 0) return []
  return [...sessionNameArgs, quote(sessionName)]
}

// Model, name and session go before promptArgs so a prompt flag is never split from its value.
interface AgentLaunchOptions {
  model?: string
  sessionName?: string
  sessionId?: string
  ticketRun?: boolean
  autoApprove?: boolean
}

export const canAutoApprove = (agent: Agent): boolean => Boolean(agent.autoApprovePromptArgs)

const launchPromptArgs = (agent: Agent, { ticketRun = false, autoApprove = false }: AgentLaunchOptions): string[] => {
  const autoApprovePromptArgs = autoApprove ? agent.autoApprovePromptArgs : undefined
  const ticketPromptArgs = ticketRun ? agent.ticketPromptArgs : undefined
  return autoApprovePromptArgs ?? ticketPromptArgs ?? agent.promptArgs ?? []
}

export const agentShellCommand = (
  agent: Agent,
  prompt: string,
  launchOptions: AgentLaunchOptions = {}
): string => {
  const { model, sessionName, sessionId } = launchOptions
  const modelWords = agentModelWords(agent, model, shellQuote)
  const nameWords = agentSessionNameWords(agent, sessionName, shellQuote)
  const sessionWords = agentSessionWords(agent, sessionId)
  const commandWords = [
    agent.command,
    ...modelWords,
    ...nameWords,
    ...sessionWords,
    ...launchPromptArgs(agent, launchOptions),
    shellQuote(guardAgainstOptionParsing(prompt))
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

export const canGoToAgentTab = (ticket: Ticket): boolean => {
  const run = ticket.agentRun
  if (!run || run.mode !== 'terminal' || run.host || !run.tabTitle) return false
  return TERMINAL_TARGETS.some((target) => target.id === run.terminalId)
}

export const isAppWrittenAgentCopy = (content: string, lane: Pick<SwimLane, 'agentPrompt'>): boolean => {
  const trimmedContent = content.trim()
  return trimmedContent !== '' && trimmedContent === lane.agentPrompt.trim()
}

export const isAppWrittenOrchestratorCopy = (content: string): boolean => content.includes('{{ticket_numbers}}')

// Fixed in dev and packaged builds alike: main sets the app name before
// Electron resolves userData.
export const TRACKER_DATABASE_PATH = '$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite'

export interface LaneMarkdownContext {
  filePath: string
  content: string
}

export const sqlStringLiteral = (value: string): string => `'${value.split("'").join("''")}'`

const additionalContextBlock = (additionalContext: LaneMarkdownContext | undefined): string => {
  const content = additionalContext?.content.trim()
  if (!additionalContext || !content) return ''
  const header = `Additional context (from ${additionalContext.filePath}):`
  return [header, content].join('\n')
}

export const withAdditionalContext = (prompt: string, additionalContext: LaneMarkdownContext | undefined): string => {
  const contextBlock = additionalContextBlock(additionalContext)
  return [prompt, contextBlock].filter(Boolean).join('\n\n')
}
