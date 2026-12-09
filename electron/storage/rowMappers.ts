import type { SQLInputValue } from 'node:sqlite'

import { isNextLaneRule, legacySavedDefaultIsTemplate, withLaneInstructionsFolded, type NextLaneRule, type ProjectRecord, type SwimLane, type Ticket } from '../../src/shared/projectTypes.js'

export type Row = Record<string, unknown>

// SQLite stores whatever type it is given, so an outside writer can leave a
// BLOB in a TEXT column (sqlite3's readfile() does). node:sqlite returns it as
// a Uint8Array, and String() on that gives "35,35,32,…" instead of the text.
// The schema has no real BLOB columns, so every one is decoded on the way out.
// ponytail: bytes that aren't valid UTF-8 decode to U+FFFD, and the next edit to
// that row saves the lossy text. Use a fatal decoder if non-UTF-8 writers appear.
const utf8Decoder = new TextDecoder()
export const decodeBlobs = (row: Row): Row => {
  const entries = Object.entries(row).map(([column, value]) => [
    column,
    value instanceof Uint8Array ? utf8Decoder.decode(value) : value
  ])
  return Object.fromEntries(entries)
}

export const asText = (value: unknown) => (value === null || value === undefined ? undefined : String(value))
// For NOT NULL DEFAULT '' columns, where '' means the field was never set.
const asNonEmptyText = (value: unknown) => asText(value) || undefined
export const asBool = (value: unknown) => Number(value) === 1
export const parseJson = <T>(value: unknown, fallback: T): T => {
  const text = asText(value)
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}
export const jsonOrNull = (value: unknown) => (value ? JSON.stringify(value) : null)

export const nextLaneRulesFromJson = (value: unknown): NextLaneRule[] | undefined => {
  const parsed = parseJson<unknown>(value, undefined)
  if (!Array.isArray(parsed)) return undefined
  return parsed.filter(isNextLaneRule).map(({ rule, laneId }) => ({ rule, laneId }))
}
export const nextLaneRulesJson = (rules: NextLaneRule[] | undefined) => {
  if (!rules?.length) return null
  const storedRows = rules.map(({ rule, laneId }) => ({ rule, laneId }))
  return JSON.stringify(storedRows)
}

export const LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN = 'default_agent_orchestrator_prompt'

const savedDefaultStillRuns = (laneRow: Row, savedDefault: string): boolean => {
  const currentPrompt = asText(laneRow.current_agent_orchestrator_prompt) ?? ''
  if (currentPrompt.trim() || !savedDefault.trim()) return false
  const laneId = String(laneRow.id)
  const projectPath = asText(laneRow.project_path) ?? ''
  const laneInstructions = asText(laneRow.orchestrator_prompt) ?? ''
  return !legacySavedDefaultIsTemplate(savedDefault, laneId, projectPath, laneInstructions)
}

export const withLegacyOrchestratorDefaultFolded = (laneRow: Row): Row => {
  if (!(LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN in laneRow)) return laneRow
  const { [LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN]: storedDefault, ...rowWithoutDefault } = laneRow
  const savedDefault = asText(storedDefault) ?? ''
  if (!savedDefaultStillRuns(laneRow, savedDefault)) return rowWithoutDefault
  return { ...rowWithoutDefault, current_agent_orchestrator_prompt: savedDefault }
}

const needsOrchestratorOverrideCopy = (laneRow: Row): boolean => {
  const override = asText(laneRow.orchestrator_prompt_override) ?? ''
  const current = asText(laneRow.current_agent_orchestrator_prompt) ?? ''
  return override.trim() !== '' && current === ''
}

export const withOrchestratorOverridesCopied = (lanesJson: string): string => {
  let laneRows: unknown
  try {
    laneRows = JSON.parse(lanesJson)
  } catch {
    return lanesJson
  }
  if (!Array.isArray(laneRows)) return lanesJson
  const rows = laneRows as Row[]
  if (!rows.some(needsOrchestratorOverrideCopy)) return lanesJson
  const copiedRows = rows.map((laneRow) =>
    needsOrchestratorOverrideCopy(laneRow)
      ? { ...laneRow, current_agent_orchestrator_prompt: laneRow.orchestrator_prompt_override }
      : laneRow
  )
  return JSON.stringify(copiedRows)
}

export const laneRowWithInstructionsFolded = (laneRow: Row): Row | undefined => {
  const laneInstructions = asText(laneRow.orchestrator_prompt) ?? ''
  const currentPrompt = asText(laneRow.current_agent_orchestrator_prompt) ?? ''
  if (!laneInstructions.trim() || !currentPrompt.trim()) return undefined
  const foldedPrompt = withLaneInstructionsFolded(currentPrompt, laneInstructions)
  return { ...laneRow, current_agent_orchestrator_prompt: foldedPrompt, orchestrator_prompt: '' }
}

export const withLaneInstructionsFoldedInSnapshot = (lanesJson: string, storeLinkedLaneIds: Set<string>): string => {
  const laneRows = parseJson<unknown>(lanesJson, undefined)
  if (!Array.isArray(laneRows)) return lanesJson
  const rows = laneRows as Row[]
  const foldedRow = (laneRow: Row) => (storeLinkedLaneIds.has(String(laneRow.id)) ? undefined : laneRowWithInstructionsFolded(laneRow))
  const foldedRows = rows.map((laneRow) => foldedRow(laneRow) ?? laneRow)
  const nothingFolded = foldedRows.every((laneRow, index) => laneRow === rows[index])
  return nothingFolded ? lanesJson : JSON.stringify(foldedRows)
}

export const ticketFromRow = (row: Row): Ticket => ({
  id: String(row.id),
  number: Number(row.number),
  laneId: String(row.lane_id),
  title: String(row.title),
  description: String(row.description),
  createdAt: String(row.created_at),
  updatedAt: asText(row.updated_at),
  branchName: asText(row.branch_name),
  worktreePath: asText(row.worktree_path),
  pullRequestUrl: asText(row.pull_request_url),
  pullRequestState: asText(row.pull_request_state) as Ticket['pullRequestState'],
  pullRequestMergedAt: asText(row.pull_request_merged_at),
  assigneeId: asText(row.assignee_id),
  labels: parseJson<string[] | undefined>(row.labels_json, undefined),
  checklist: parseJson<Ticket['checklist']>(row.checklist_json, undefined),
  agentRun: parseJson<Ticket['agentRun']>(row.agent_run_json, undefined),
  externalId: asText(row.external_id),
  externalUrl: asText(row.external_url),
  fullAuto: asBool(row.full_auto),
  externalLinks: parseJson<Ticket['externalLinks']>(row.external_links_json, undefined),
  moveToLaneId: asText(row.move_to_lane_id),
  moveOnComplete: asBool(row.move_on_complete),
  version: asText(row.version),
  agentId: asText(row.agent_id),
  model: asNonEmptyText(row.model),
  images: parseJson<Ticket['images']>(row.images_json, undefined),
  moveRules: asText(row.move_rules),
  moveRulesPassedLaneId: asText(row.move_rules_passed_lane_id),
  readyLaneId: asText(row.ready_lane_id),
  lanePosition: row.lane_position == null ? undefined : Number(row.lane_position),
  lanePositionLaneId: asText(row.lane_position_lane_id),
  machine: asNonEmptyText(row.machine),
  nextLaneRules: nextLaneRulesFromJson(row.next_lane_rules_json)
})

export const laneFromRow = (row: Row): SwimLane => ({
  id: String(row.id),
  name: String(row.name),
  agentPrompt: String(row.agent_prompt),
  agentFilePath: String(row.agent_file_path),
  outputTarget: String(row.output_target),
  orchestratorPrompt: String(row.orchestrator_prompt),
  orchestratorFilePath: String(row.orchestrator_file_path ?? ''),
  currentAgentOrchestratorPrompt: String(row.current_agent_orchestrator_prompt ?? ''),
  autoRunAgentId: asText(row.auto_run_agent_id),
  autoRunTerminalId: asText(row.auto_run_terminal_id),
  autoRunWorktrees: asBool(row.auto_run_worktrees),
  fullAuto: asBool(row.full_auto),
  agentSetsVersion: asBool(row.agent_sets_version),
  closesTicket: asBool(row.closes_ticket),
  autoRunModel: asNonEmptyText(row.auto_run_model),
  orchestratorAgentId: asText(row.orchestrator_agent_id),
  orchestratorModel: asNonEmptyText(row.orchestrator_model),
  nextLaneId: asText(row.next_lane_id),
  graphPosition: parseJson<SwimLane['graphPosition']>(row.graph_position_json, undefined),
  orchestratorPollMinutes: Number(row.orchestrator_poll_minutes),
  orchestratorPollActive: asBool(row.orchestrator_poll_active),
  stacksBelowPrevious: asBool(row.stacks_below_previous),
  autoRunHost: asNonEmptyText(row.auto_run_host),
  autoRunRemotePaths: parseJson<SwimLane['autoRunRemotePaths']>(row.auto_run_remote_paths_json, undefined),
  orchestratorHost: asNonEmptyText(row.orchestrator_host),
  nextLaneRules: nextLaneRulesFromJson(row.next_lane_rules_json)
})

export const projectFromRow = (row: Row): ProjectRecord => ({
  path: String(row.path),
  name: String(row.name),
  status: String(row.status) as ProjectRecord['status'],
  priority: String(row.priority) as ProjectRecord['priority'],
  notes: String(row.notes),
  source: String(row.source) as ProjectRecord['source'],
  packageManager: asText(row.package_manager),
  githubUrl: asText(row.github_url),
  github: parseJson<ProjectRecord['github']>(row.github_json, undefined),
  hasGit: asBool(row.has_git),
  hasPackageJson: asBool(row.has_package_json),
  hasReadme: asBool(row.has_readme),
  lastModifiedAt: asText(row.last_modified_at),
  lastScannedAt: String(row.last_scanned_at),
  archived: asBool(row.archived)
})

// Column order shared by the ticket INSERT and UPDATE statements in stateRepository.ts.
export const ticketValues = (projectPath: string, ticket: Ticket): SQLInputValue[] => [
  projectPath,
  ticket.laneId,
  ticket.assigneeId ?? null,
  ticket.number,
  ticket.title,
  ticket.description,
  ticket.createdAt,
  ticket.updatedAt ?? null,
  ticket.branchName ?? null,
  jsonOrNull(ticket.labels),
  jsonOrNull(ticket.checklist),
  jsonOrNull(ticket.agentRun),
  ticket.externalId ?? null,
  ticket.externalUrl ?? null,
  ticket.worktreePath ?? null,
  ticket.pullRequestUrl ?? null,
  ticket.pullRequestState ?? null,
  ticket.pullRequestMergedAt ?? null,
  ticket.fullAuto ? 1 : 0,
  jsonOrNull(ticket.externalLinks),
  ticket.moveToLaneId ?? null,
  ticket.moveOnComplete ? 1 : 0,
  ticket.version ?? null,
  ticket.agentId ?? null,
  ticket.model ?? '',
  jsonOrNull(ticket.images),
  ticket.moveRules ?? null,
  ticket.moveRulesPassedLaneId ?? null,
  ticket.readyLaneId ?? null,
  ticket.lanePosition ?? null,
  ticket.lanePositionLaneId ?? null,
  ticket.machine ?? '',
  nextLaneRulesJson(ticket.nextLaneRules)
]
