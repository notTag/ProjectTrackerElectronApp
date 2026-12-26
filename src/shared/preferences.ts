import type { BoardAutoRunDefaults, HeadlessOrchestratorRun } from './autoRun.js'
import type { Project999State } from './projects.js'

// What a ticket card can show on the board. Ids are persisted, so renaming one
// silently drops that field from every saved preference — add, never rename.
export const TICKET_CARD_FIELDS = [
  { id: 'number', label: 'Ticket number' },
  { id: 'description', label: 'Description' },
  { id: 'assignee', label: 'Assignee' },
  { id: 'labels', label: 'Labels' },
  { id: 'checklist', label: 'Action Item progress' },
  { id: 'branch', label: 'Branch' },
  { id: 'worktree', label: 'Worktree' },
  { id: 'pullRequest', label: 'GitHub PR' },
  { id: 'version', label: 'Semantic version' },
  { id: 'laneTime', label: 'Time in lane' }
] as const

export type TicketCardField = (typeof TICKET_CARD_FIELDS)[number]['id']

export const BOARD_FILTER_CONTROLS = [
  { id: 'query', label: 'Ticket filter box' },
  { id: 'lanes', label: 'Swim lane filter' },
  { id: 'mine', label: 'Assigned to me' },
  { id: 'noStatus', label: 'No status toggle' },
  { id: 'githubIssues', label: 'GitHub Issues toggle' }
] as const

export type BoardFilterControl = (typeof BOARD_FILTER_CONTROLS)[number]['id']

// Display-only: hiding a field here never changes what the agent prompt sends.
export const TICKET_MODAL_FIELDS = [
  { id: 'status', label: 'Status', section: 'details' },
  { id: 'assignee', label: 'Assignee', section: 'details' },
  { id: 'description', label: 'Description', section: 'details' },
  { id: 'labels', label: 'Labels', section: 'details' },
  { id: 'version', label: 'Version', section: 'details' },
  { id: 'branch', label: 'Branch', section: 'git' },
  { id: 'worktree', label: 'Worktree', section: 'git' },
  { id: 'pullRequest', label: 'Merge Request', section: 'git' },
  { id: 'externalLinks', label: 'External Links', section: 'links' },
  { id: 'images', label: 'Attachments', section: 'links' },
  { id: 'checklist', label: 'Action Item List', section: 'checklist' },
  { id: 'agent', label: 'Agent', section: 'agent' },
  { id: 'model', label: 'Model', section: 'agent' },
  { id: 'fullAuto', label: 'Full auto', section: 'header' },
  { id: 'machine', label: 'Machine', section: 'agent' },
  { id: 'nextLane', label: 'Next Lane', section: 'agent' },
  { id: 'lastAgentRun', label: 'Last agent run', section: 'agent' },
  { id: 'laneTimes', label: 'Time in lanes', section: 'time' }
] as const

export type TicketModalField = (typeof TICKET_MODAL_FIELDS)[number]['id']

export type TicketModalSection = Exclude<(typeof TICKET_MODAL_FIELDS)[number]['section'], 'header'>

// Display-only, like TICKET_MODAL_FIELDS: a hidden lane setting keeps its value
// and the agent still gets it. The lane name always shows.
export const LANE_MODAL_FIELDS = [
  { id: 'agentPrompt', label: 'Agent prompt', section: 'agent' },
  { id: 'agentFile', label: 'Agent markdown file', section: 'agent' },
  { id: 'output', label: 'Output', section: 'agent' },
  { id: 'orchestratorPrompt', label: 'Orchestrator prompt', section: 'orchestrator' },
  { id: 'orchestratorFile', label: 'Agent Orchestrator markdown file', section: 'orchestrator' },
  { id: 'orchestratorPoll', label: 'Orchestrator poll', section: 'orchestrator' },
  { id: 'orchestratorAgent', label: 'Orchestrator agent', section: 'orchestrator' },
  { id: 'orchestratorModel', label: 'Orchestrator model', section: 'orchestrator' },
  { id: 'autoRunAgent', label: 'Agent', section: 'autoRun' },
  { id: 'autoRunShell', label: 'Shell', section: 'autoRun' },
  { id: 'autoRunModel', label: 'Model', section: 'autoRun' },
  { id: 'autoRunMachine', label: 'Machine', section: 'autoRun' },
  { id: 'worktrees', label: 'Worktree and branch per ticket', section: 'autoRun' },
  { id: 'fullAuto', label: 'Full auto', section: 'header' },
  { id: 'nextLane', label: 'Next Lane', section: 'autoRun' },
  { id: 'agentSetsVersion', label: 'Agent sets semantic version', section: 'autoRun' },
  { id: 'closesTicket', label: 'Counts as closed', section: 'autoRun' }
] as const

export type LaneModalField = (typeof LANE_MODAL_FIELDS)[number]['id']

export type LaneModalSection = Exclude<(typeof LANE_MODAL_FIELDS)[number]['section'], 'header'>

export const DEFAULT_LANE_WIDTH = 260

export const MIN_LANE_WIDTH = 200

export const MAX_LANE_WIDTH = 900

// How one person looks at a shared board: column widths, which columns are
// collapsed away, what a card shows. Kept out of ProjectBoard because none of it
// is the work itself — two people can view the same board differently.
export interface BoardPreferences {
  laneWidths: Record<string, number>
  hiddenLaneIds: string[]
  cardFields: TicketCardField[]
  // Every card field that existed when these preferences were saved. A field
  // missing from it shipped later, so it starts shown rather than looking
  // switched off.
  knownCardFields?: TicketCardField[]
  // The hidden list, not the shown one, so modal fields added later show by default.
  hiddenModalFields: TicketModalField[]
  knownModalFields?: TicketModalField[]
  // Lane settings modal fields hidden in every lane (Display modal). Hidden list
  // for the same reason as hiddenModalFields.
  hiddenLaneModalFields: LaneModalField[]
  // laneId → lane settings fields hidden in that lane only, on top of
  // hiddenLaneModalFields (the eye button in that lane's settings).
  hiddenLaneModalFieldsByLane: Record<string, LaneModalField[]>
  hiddenFilterControls: BoardFilterControl[]
  knownFilterControls?: BoardFilterControl[]
  laneFilterChipIds: string[]
  autoRunDefaults?: BoardAutoRunDefaults
  headlessOrchestrators?: Record<string, HeadlessOrchestratorRun>
}

const ALL_CARD_FIELDS = TICKET_CARD_FIELDS.map((field) => field.id)

const ALL_MODAL_FIELDS = TICKET_MODAL_FIELDS.map((field) => field.id)

const MODAL_FIELDS_HIDDEN_BY_DEFAULT: TicketModalField[] = ['laneTimes']

const ALL_FILTER_CONTROLS = BOARD_FILTER_CONTROLS.map((control) => control.id)

const FILTER_CONTROLS_HIDDEN_BY_DEFAULT: BoardFilterControl[] = ['mine']

// ponytail: the card fields that shipped before knownCardFields was recorded.
const CARD_FIELDS_BEFORE_TRACKING: TicketCardField[] = [
  'number',
  'description',
  'assignee',
  'labels',
  'checklist',
  'branch'
]

export const createDefaultBoardPreferences = (): BoardPreferences => ({
  laneWidths: {},
  hiddenLaneIds: [],
  cardFields: [...ALL_CARD_FIELDS],
  knownCardFields: [...ALL_CARD_FIELDS],
  hiddenModalFields: [...MODAL_FIELDS_HIDDEN_BY_DEFAULT],
  knownModalFields: [...ALL_MODAL_FIELDS],
  hiddenLaneModalFields: [],
  hiddenLaneModalFieldsByLane: {},
  hiddenFilterControls: [...FILTER_CONTROLS_HIDDEN_BY_DEFAULT],
  knownFilterControls: [...ALL_FILTER_CONTROLS],
  laneFilterChipIds: []
})

const hideNewDefaultHidden = <Id>(
  savedHidden: Id[] | undefined,
  knownWhenSaved: Id[] | undefined,
  hiddenByDefault: Id[],
  allIds: Id[]
) => {
  if (!savedHidden) return {}
  const known = knownWhenSaved ?? []
  const newlyHidden = hiddenByDefault.filter((id) => !known.includes(id) && !savedHidden.includes(id))
  return { hidden: [...savedHidden, ...newlyHidden], known: [...allIds] }
}

const withNewDefaultHidden = (preferences: BoardPreferences, saved: Partial<BoardPreferences>): BoardPreferences => {
  const modalFields = hideNewDefaultHidden(
    saved.hiddenModalFields,
    saved.knownModalFields,
    MODAL_FIELDS_HIDDEN_BY_DEFAULT,
    ALL_MODAL_FIELDS
  )
  const filterControls = hideNewDefaultHidden(
    saved.hiddenFilterControls,
    saved.knownFilterControls,
    FILTER_CONTROLS_HIDDEN_BY_DEFAULT,
    ALL_FILTER_CONTROLS
  )
  return {
    ...preferences,
    ...(modalFields.hidden && { hiddenModalFields: modalFields.hidden, knownModalFields: modalFields.known }),
    ...(filterControls.hidden && {
      hiddenFilterControls: filterControls.hidden,
      knownFilterControls: filterControls.known
    })
  }
}

export const getBoardPreferences = (state: Project999State, projectPath: string): BoardPreferences => {
  const saved = state.boardPreferences?.[projectPath]
  const defaultsFilled = { ...createDefaultBoardPreferences(), ...saved }
  const preferences = saved ? withNewDefaultHidden(defaultsFilled, saved) : defaultsFilled
  if (!saved?.cardFields) return preferences

  const knownWhenSaved = saved.knownCardFields ?? CARD_FIELDS_BEFORE_TRACKING
  const fieldsAddedSinceSave = ALL_CARD_FIELDS.filter((field) => !knownWhenSaved.includes(field))
  return {
    ...preferences,
    cardFields: [...saved.cardFields, ...fieldsAddedSinceSave],
    knownCardFields: [...ALL_CARD_FIELDS]
  }
}

export const clampLaneWidth = (width: number) =>
  Math.min(MAX_LANE_WIDTH, Math.max(MIN_LANE_WIDTH, Math.round(width)))

const toggleInList = <T>(values: T[], value: T): T[] =>
  values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]

export const toggleHiddenLane = (preferences: BoardPreferences, laneId: string): BoardPreferences => ({
  ...preferences,
  hiddenLaneIds: toggleInList(preferences.hiddenLaneIds, laneId)
})

export const toggleCardField = (preferences: BoardPreferences, field: TicketCardField): BoardPreferences => ({
  ...preferences,
  cardFields: toggleInList(preferences.cardFields, field)
})

export const toggleModalField = (preferences: BoardPreferences, field: TicketModalField): BoardPreferences => ({
  ...preferences,
  hiddenModalFields: toggleInList(preferences.hiddenModalFields, field)
})

export const toggleFilterControl = (
  preferences: BoardPreferences,
  control: BoardFilterControl
): BoardPreferences => ({
  ...preferences,
  hiddenFilterControls: toggleInList(preferences.hiddenFilterControls, control)
})

export const toggleLaneFilterChip = (preferences: BoardPreferences, laneId: string): BoardPreferences => ({
  ...preferences,
  laneFilterChipIds: toggleInList(preferences.laneFilterChipIds, laneId)
})

export const toggleLaneModalField = (preferences: BoardPreferences, field: LaneModalField): BoardPreferences => ({
  ...preferences,
  hiddenLaneModalFields: toggleInList(preferences.hiddenLaneModalFields, field)
})

export const toggleLaneModalFieldInLane = (
  preferences: BoardPreferences,
  laneId: string,
  field: LaneModalField
): BoardPreferences => {
  const hiddenInLane = preferences.hiddenLaneModalFieldsByLane[laneId] ?? []
  const nextHiddenInLane = toggleInList(hiddenInLane, field)
  const hiddenLaneModalFieldsByLane = { ...preferences.hiddenLaneModalFieldsByLane, [laneId]: nextHiddenInLane }
  return { ...preferences, hiddenLaneModalFieldsByLane }
}

export const setLaneWidth = (
  preferences: BoardPreferences,
  laneId: string,
  width: number
): BoardPreferences => ({
  ...preferences,
  laneWidths: { ...preferences.laneWidths, [laneId]: clampLaneWidth(width) }
})
