import {
  isNextLaneRule,
  type AutoRunTicketLaunch,
  type LaneWritePatch,
  type LeadOrchestratorSettings,
  type NewProjectRequest,
  type ProjectPriority,
  type ProjectStatus,
  type Project999State,
  type ProjectWritePatch,
  type SwimLane,
  type Ticket,
  type TicketWorktreeRequest,
  type TicketWritePatch
} from '../src/shared/projectTypes.js'

export const isAutoRunTicketLaunch = (value: unknown): value is AutoRunTicketLaunch => {
  const candidate = value as Partial<AutoRunTicketLaunch> | null
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    Number.isInteger(candidate.number) &&
    typeof candidate.branchName === 'string' &&
    typeof candidate.command === 'string' &&
    (candidate.title === undefined || typeof candidate.title === 'string') &&
    (candidate.machine === undefined || typeof candidate.machine === 'string')
  )
}

export const isTicketWorktreeRequest = (value: unknown): value is TicketWorktreeRequest => {
  const candidate = value as Partial<TicketWorktreeRequest> | null
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    Number.isInteger(candidate.number) &&
    typeof candidate.branchName === 'string'
  )
}

export const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string')

export const isNewProjectRequest = (value: unknown): value is NewProjectRequest => {
  const candidate = value as Partial<NewProjectRequest> | null
  return typeof candidate?.name === 'string' && typeof candidate.parentDirectory === 'string'
}

export const isProject999State = (value: unknown): value is Project999State => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Project999State
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.updatedAt === 'string' &&
    isStringArray(candidate.scanDirectories) &&
    isStringArray(candidate.hiddenPaths) &&
    isStringArray(candidate.thirdPartyPaths) &&
    !!candidate.snapshot &&
    Array.isArray(candidate.snapshot.projects)
  )
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Every ticket field a write may set. id, number and createdAt are the repo's.
// Typed as a full Record so a field added to Ticket / SwimLane but not listed
// here fails typecheck instead of rejecting every write at runtime.
const TICKET_PATCH_FIELDS: Record<keyof TicketWritePatch, true> = {
  laneId: true, title: true, description: true, updatedAt: true, labels: true, branchName: true,
  worktreePath: true, pullRequestUrl: true, pullRequestState: true, pullRequestMergedAt: true,
  assigneeId: true, checklist: true, agentId: true, model: true, agentRun: true, externalId: true,
  externalUrl: true, fullAuto: true, externalLinks: true, moveToLaneId: true, version: true,
  images: true, moveRules: true, moveRulesPassedLaneId: true, readyLaneId: true,
  lanePosition: true, lanePositionLaneId: true, machine: true, nextLaneRules: true
}
const LANE_PATCH_FIELDS: Record<keyof LaneWritePatch, true> = {
  name: true, agentPrompt: true, agentFilePath: true, outputTarget: true, orchestratorPrompt: true,
  currentAgentOrchestratorPrompt: true,
  autoRunAgentId: true, autoRunTerminalId: true, autoRunModel: true, orchestratorAgentId: true,
  orchestratorModel: true, autoRunWorktrees: true, fullAuto: true, closesTicket: true, agentSetsVersion: true,
  nextLaneId: true, orchestratorPollMinutes: true, orchestratorPollActive: true, orchestratorFilePath: true,
  graphPosition: true, stacksBelowPrevious: true, autoRunHost: true, autoRunRemotePaths: true, orchestratorHost: true,
  nextLaneRules: true
}
export const TICKET_PATCH_KEYS = new Set(Object.keys(TICKET_PATCH_FIELDS))
export const LANE_PATCH_KEYS = new Set(Object.keys(LANE_PATCH_FIELDS))
// NOT NULL text columns: a patch may change them but never clear them.
const REQUIRED_TEXT_KEYS = new Set(['laneId', 'title', 'description', 'name', 'agentPrompt', 'agentFilePath'])
// NOT NULL text columns whose SwimLane field is optional: the repository stores
// absent or null as '', but any other non-string is rejected.
const OPTIONAL_TEXT_KEYS = new Set([
  'outputTarget',
  'orchestratorPrompt',
  'currentAgentOrchestratorPrompt',
  'orchestratorFilePath',
  'autoRunHost',
  'machine',
  'orchestratorHost'
])
const PROJECT_STATUSES: ProjectStatus[] = ['active', 'ongoing', 'paused', 'completed', 'archived', 'hidden', 'unknown']
const PROJECT_PRIORITIES: ProjectPriority[] = ['high', 'medium', 'low', 'none']

const isGraphPosition = (value: unknown): boolean =>
  isPlainObject(value) && Number.isFinite(value.x) && Number.isFinite(value.y)

const isTextRecord = (value: unknown): boolean =>
  isPlainObject(value) && Object.values(value).every((entry) => typeof entry === 'string')

const isNextLaneRuleList = (value: unknown): boolean => Array.isArray(value) && value.every(isNextLaneRule)

const isPatchFieldValid = (allowedKeys: Set<string>, key: string, fieldValue: unknown): boolean => {
  if (!allowedKeys.has(key)) return false
  const isString = typeof fieldValue === 'string'
  if (REQUIRED_TEXT_KEYS.has(key)) return isString
  if (OPTIONAL_TEXT_KEYS.has(key)) return isString || fieldValue == null
  if (key === 'graphPosition') return fieldValue == null || isGraphPosition(fieldValue)
  if (key === 'autoRunRemotePaths') return fieldValue == null || isTextRecord(fieldValue)
  if (key === 'nextLaneRules') return fieldValue == null || isNextLaneRuleList(fieldValue)
  return true
}

const MAX_QUOTED_KEY_LENGTH = 64

export const patchRejection = (allowedKeys: Set<string>, value: unknown): string | undefined => {
  if (!isPlainObject(value)) return 'patch must be an object'
  const patchEntries = Object.entries(value)
  const rejectedEntry = patchEntries.find(([key, fieldValue]) => !isPatchFieldValid(allowedKeys, key, fieldValue))
  if (!rejectedEntry) return undefined
  const shortKey = rejectedEntry[0].slice(0, MAX_QUOTED_KEY_LENGTH)
  return `rejected key ${JSON.stringify(shortKey)}`
}

const isPatchOf = (allowedKeys: Set<string>, value: unknown): boolean =>
  patchRejection(allowedKeys, value) === undefined

const isTicketPatch = (value: unknown): value is TicketWritePatch => isPatchOf(TICKET_PATCH_KEYS, value)
const isLanePatch = (value: unknown): value is LaneWritePatch => isPatchOf(LANE_PATCH_KEYS, value)

export const invalidPatchError = (payloadName: string, rejection: string): Error =>
  new Error(`Invalid ${payloadName} update payload: ${rejection}.`)

export const isTicket = (value: unknown): value is Omit<Ticket, 'number'> => {
  if (!isPlainObject(value)) return false
  const { id, number: _number, createdAt, ...fields } = value
  return typeof id === 'string' && typeof createdAt === 'string' && isTicketPatch(fields) &&
    typeof fields.laneId === 'string' && typeof fields.title === 'string' && typeof fields.description === 'string'
}

export const isSwimLane = (value: unknown): value is SwimLane => {
  if (!isPlainObject(value)) return false
  const { id, ...fields } = value
  return typeof id === 'string' && isLanePatch(fields) &&
    typeof fields.name === 'string' && typeof fields.agentPrompt === 'string' && typeof fields.agentFilePath === 'string'
}

const isText = (value: unknown): boolean => typeof value === 'string'
const LEAD_SETTING_VALIDATORS: Record<keyof LeadOrchestratorSettings, (value: unknown) => boolean> = {
  orchestratorFilePath: isText,
  orchestratorPollMinutes: (value) => Number.isInteger(value) && Number(value) >= 1,
  orchestratorPollActive: (value) => typeof value === 'boolean',
  orchestratorAgentId: isText,
  orchestratorModel: isText
}
const leadSettingValidators = new Map(Object.entries(LEAD_SETTING_VALIDATORS))

export const isLeadOrchestratorSettingsPatch = (value: unknown): value is LeadOrchestratorSettings =>
  isPlainObject(value) &&
  Object.entries(value).every(([key, fieldValue]) => leadSettingValidators.get(key)?.(fieldValue) ?? false)

export const isProjectPatch = (value: unknown): value is ProjectWritePatch => {
  if (!isPlainObject(value)) return false
  const { notes, priority, status, ...rest } = value
  return Object.keys(rest).length === 0 &&
    (notes === undefined || typeof notes === 'string') &&
    (priority === undefined || PROJECT_PRIORITIES.includes(priority as ProjectPriority)) &&
    (status === undefined || PROJECT_STATUSES.includes(status as ProjectStatus))
}
