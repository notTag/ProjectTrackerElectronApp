import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import {
  createSeedState,
  changedFields,
  createUnassignedLane,
  DEFAULT_USER_ID,
  DEFAULT_USER_NAME,
  DEFAULT_WORKFLOW_ID,
  DEFAULT_WORKFLOW_NAME,
  orchestratorPollActive,
  orchestratorPollMinutes,
  orderedIds,
  sameRow,
  SEEDED_CLOSING_LANE_IDS,
  UNASSIGNED_LANE_ID,
  laneFolderName,
  CURRENT_ORCHESTRATOR_DEFAULT_PROMPT,
  upgradedOrchestratorDefaultPrompt,
  type BoardPreferences,
  type MetricWindowCounts,
  type MetricWindows,
  type ProjectBoard,
  type ProjectRecord,
  type Project999State,
  type ScanFailure,
  type SwimLane,
  type LaneVisit,
  type Ticket,
  type TicketWritePatch,
  type LaneStoreEntry,
  type LaneStoreLink,
  type LaneStoreVersion,
  type LaneWritePatch,
  type LaneMarkdownKind,
  type LeadOrchestratorSettings,
  type ProjectWritePatch,
  type User,
  type PublishMode,
  type WorkflowLane,
  type WorkflowStoreEntry,
  type WorkflowStoreVersion,
  type WorkflowSummary,
  withoutLaneVisits
} from '../../src/shared/projectTypes.js'
import type { CompletedItem } from '../../src/shared/metricsReport.js'
import { RELEASED_LANE_ID, RELEASE_LANE_ID } from '../../src/shared/release.js'
import {
  asBool,
  asText,
  decodeBlobs,
  jsonOrNull,
  laneFromRow,
  leadOrchestratorSettingsFromRow,
  nextLaneRulesFromJson,
  nextLaneRulesJson,
  parseJson,
  projectFromRow,
  ticketFromRow,
  ticketValues,
  withLegacyOrchestratorDefaultFolded,
  withOrchestratorOverridesCopied,
  LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN,
  type Row
} from './rowMappers.js'
import {
  ADDED_COLUMNS,
  APP_DEFAULT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION,
  AUTO_SAVED_WORKFLOWS_SCHEMA_VERSION,
  CLOSED_AT_TRIGGERS_SQL,
  CLOSING_LANES_SCHEMA_VERSION,
  CURRENT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION,
  LANE_VISITS_SCHEMA_VERSION,
  PATH_KIND_HIDDEN,
  PATH_KIND_SCAN,
  PATH_KIND_THIRD_PARTY,
  SCHEMA_SQL,
  SCHEMA_VERSION,
  TICKET_NEXT_LANE_RULES_SCHEMA_VERSION,
  SETTING_BOARD_PREFERENCES,
  SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT,
  USER_RENAMABLE_DEFAULT_WORKFLOW_SCHEMA_VERSION,
  SETTING_SCAN_FAILURES,
  SETTING_SCANNED_AT,
  SETTING_THEME,
  SETTING_UPDATED_AT,
  SETTING_VERSION
} from './schema.js'
import {
  backUpLegacyDatabase,
  backUpNow,
  LEGACY_BACKUP_FILE_NAME,
  snapshotIfStale,
  SNAPSHOTS_DIRECTORY_NAME
} from './snapshots.js'
import { legacyUserDataPathBeside } from '../legacyNames.js'
import { attachmentsRootOf } from '../ticketImages.js'

export const DATABASE_FILE_NAME = 'project999.sqlite'

const LEAD_ORCHESTRATOR_COLUMNS: Record<keyof LeadOrchestratorSettings, string> = {
  orchestratorFilePath: 'lead_orchestrator_file_path',
  orchestratorPollMinutes: 'lead_orchestrator_poll_minutes',
  orchestratorPollActive: 'lead_orchestrator_poll_active',
  orchestratorAgentId: 'lead_orchestrator_agent_id',
  orchestratorModel: 'lead_orchestrator_model'
}

type PositionedLane = { lane: SwimLane; position: number }

export interface LanePrompts {
  agent: string
  orchestrator: string
}

export type PromptsByLaneId = Record<string, LanePrompts>

export interface WorkflowPromptFiles {
  read: (lanes: SwimLane[]) => PromptsByLaneId
  write: (lanes: SwimLane[], prompts: PromptsByLaneId, replacedLanes: SwimLane[]) => void
}

export interface CopiedPromptPaths {
  agentFilePath: string
  orchestratorFilePath: string
}

export type CopyLanePrompts = (lanes: SwimLane[], workflowName: string) => Record<string, CopiedPromptPaths>

const noPromptCopies: CopyLanePrompts = () => ({})

const withCopiedPromptPaths = (row: Row, copied: CopiedPromptPaths | undefined): Row =>
  copied ? { ...row, agent_file_path: copied.agentFilePath, orchestrator_file_path: copied.orchestratorFilePath } : row

export interface CompletedWork {
  name: string
  githubUrl?: string
  items: CompletedItem[]
}

export interface ClosedTicketMetrics {
  projectPath: string
  name: string
  githubUrl?: string
  hasClosingLanes: boolean
  closed: MetricWindowCounts
}

const keyBy = <T>(items: T[], keyOf: (item: T) => string) => new Map(items.map((item) => [keyOf(item), item]))

const positionedLanes = (board: ProjectBoard): PositionedLane[] => {
  const normalizeLane = (lane: SwimLane): SwimLane => ({
    ...lane,
    outputTarget: lane.outputTarget ?? '',
    orchestratorPrompt: lane.orchestratorPrompt ?? '',
    orchestratorFilePath: lane.orchestratorFilePath ?? '',
    currentAgentOrchestratorPrompt: lane.currentAgentOrchestratorPrompt ?? ''
  })
  // Position -1 keeps the unassigned column ahead of the ordered lanes.
  const unassigned = board.unassignedLane
    ? [{ lane: normalizeLane({ ...board.unassignedLane, id: UNASSIGNED_LANE_ID }), position: -1 }]
    : []
  const ordered = board.lanes.map((lane, position) => ({ lane: normalizeLane(lane), position }))
  return [...unassigned, ...ordered]
}

const settingsOf = (state: Project999State): Record<string, string | undefined> => ({
  [SETTING_VERSION]: String(state.version),
  [SETTING_UPDATED_AT]: state.updatedAt,
  [SETTING_SCAN_FAILURES]: JSON.stringify(state.snapshot.failures ?? []),
  [SETTING_BOARD_PREFERENCES]: JSON.stringify(state.boardPreferences ?? {}),
  [SETTING_SCANNED_AT]: state.snapshot.scannedAt,
  [SETTING_THEME]: state.themeId,
  [SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT]: state.defaultAgentOrchestratorPrompt
})


const requiredWorkflowName = (name: string): string => {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('A workflow needs a name.')
  return trimmedName
}

const parseLaneRows = (lanesJson: string): Row[] => {
  const rows = parseJson<unknown>(lanesJson, [])
  return Array.isArray(rows) ? (rows as Row[]).map(withLegacyOrchestratorDefaultFolded) : []
}

const parsedLaneRow = (laneJson: string): Row => withLegacyOrchestratorDefaultFolded(JSON.parse(laneJson) as Row)

const byPositionThenId = (first: Row, second: Row) =>
  Number(first.position) - Number(second.position) || String(first.id).localeCompare(String(second.id))

const workflowLanesOf = (laneRows: Row[]): WorkflowLane[] =>
  laneRows
    .filter((row) => !asBool(row.is_unassigned))
    .sort(byPositionThenId)
    .map((row) => ({ id: String(row.id), name: String(row.name) }))

const HELD_LANE_TEXT_COLUMNS = new Map<string, string>([
  ['agentPrompt', 'agent_prompt'],
  ['currentAgentOrchestratorPrompt', 'current_agent_orchestrator_prompt'],
  ['orchestratorPrompt', 'orchestrator_prompt'],
  ['agentFilePath', 'agent_file_path'],
  ['orchestratorFilePath', 'orchestrator_file_path']
])

const heldLaneTextRow = (patch: LaneWritePatch): Row => {
  const columnEntries = Object.entries(patch).map(([field, text]) => {
    const column = HELD_LANE_TEXT_COLUMNS.get(field)
    if (!column) throw new Error(`Lane field "${field}" can't be changed in a workflow that isn't active.`)
    return [column, text ?? '']
  })
  return Object.fromEntries(columnEntries) as Row
}

const LANE_STORE_LINK_COLUMNS = ['store_entry_id', 'synced_at', 'synced_fingerprint']
const MACHINE_LANE_COLUMNS = ['auto_run_host', 'auto_run_remote_paths_json', 'orchestrator_host']
const BOARD_LANE_COLUMNS = [...MACHINE_LANE_COLUMNS, 'agent_file_path', 'orchestrator_file_path', ...LANE_STORE_LINK_COLUMNS]
const COLUMNS_OUTSIDE_WORKFLOW_EDITS = new Set(['project_path', ...BOARD_LANE_COLUMNS])

const sameLaneRows = (liveRows: Row[], storedRows: Row[]): boolean => {
  if (liveRows.length !== storedRows.length) return false
  const live = [...liveRows].sort(byPositionThenId)
  const stored = [...storedRows].sort(byPositionThenId)
  return stored.every((storedRow, index) => {
    const storedColumns = Object.keys(storedRow).filter((column) => !COLUMNS_OUTSIDE_WORKFLOW_EDITS.has(column))
    return storedColumns.every((column) => storedRow[column] === live[index][column])
  })
}

const BOARD_LAYOUT_COLUMNS = ['project_path', 'position', 'graph_position_json', 'stacks_below_previous', 'is_unassigned']

const withoutColumns = (row: Row, columns: string[]): Row =>
  Object.fromEntries(Object.entries(row).filter(([column]) => !columns.includes(column)))

const onlyColumns = (row: Row | undefined, columns: string[]): Row =>
  Object.fromEntries(Object.entries(row ?? {}).filter(([column]) => columns.includes(column)))

const withBlankPromptPaths = (row: Row): Row => ({ ...row, agent_file_path: '', orchestrator_file_path: '' })

const machinesByLaneId = (laneRows: Row[]): Map<string, Row> =>
  new Map(laneRows.map((row) => [String(row.id), onlyColumns(row, MACHINE_LANE_COLUMNS)]))

const sharedWorkflowLanes = (laneRows: Row[]): Row[] =>
  laneRows
    .filter((row) => !asBool(row.is_unassigned))
    .sort(byPositionThenId)
    .map((row) => {
      const portableRow = withoutColumns(row, ['project_path', ...MACHINE_LANE_COLUMNS, ...LANE_STORE_LINK_COLUMNS])
      return withBlankPromptPaths(portableRow)
    })

const sharedLaneRow = (laneRow: Row): Row => {
  const portableRow = withoutColumns(laneRow, [...BOARD_LAYOUT_COLUMNS, ...MACHINE_LANE_COLUMNS, ...LANE_STORE_LINK_COLUMNS])
  return withBlankPromptPaths(portableRow)
}


const withPreV9FingerprintShape = (row: Row): Row => ({ [LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN]: '', ...row })

const withSortedKeys = (row: Row): Row =>
  Object.fromEntries(Object.entries(row).sort(([first], [second]) => first.localeCompare(second)))

const sharedLanesFingerprint = (sharedLanes: Row[], prompts: PromptsByLaneId): string => {
  const canonicalLanes = sharedLanes.map(withPreV9FingerprintShape).map(withSortedKeys)
  const laneIds = Object.keys(prompts).sort()
  const canonicalPrompts = laneIds.map((laneId) => [laneId, prompts[laneId].agent, prompts[laneId].orchestrator])
  const canonicalJson = JSON.stringify([canonicalLanes, canonicalPrompts])
  return createHash('sha256').update(canonicalJson).digest('hex')
}

const laneFingerprint = (laneRow: Row, prompts: LanePrompts): string =>
  sharedLanesFingerprint([sharedLaneRow(laneRow)], { [String(laneRow.id)]: prompts })

const isNewerThanSync = (entryUpdatedAt: unknown, syncedAt: unknown): boolean =>
  asText(syncedAt) === undefined || String(entryUpdatedAt) > String(syncedAt)

const listChanges = (next: string[], previous: string[]) => ({
  added: next.filter((entry) => !previous.includes(entry)),
  removed: previous.filter((entry) => !next.includes(entry))
})

const attachmentPathJsonPrefix = (userDataPath: string) => {
  const quotedRoot = JSON.stringify(`${attachmentsRootOf(userDataPath)}/`)
  return quotedRoot.slice(0, -1)
}

export class StateRepository {
  private readonly db: DatabaseSync
  private readonly userId: string
  private readonly snapshotsPath: string
  // The state this instance last handed out. saveState writes only the rows
  // that differ from it, so rows another process changed in the meantime — a
  // second app window, the sqlite3 CLI — are left alone instead of clobbered.
  private baseline: Project999State | undefined
  // PRAGMA data_version as of the last read. It only moves when another
  // connection commits, so a mismatch means someone else wrote to the file.
  private dataVersionAtLastRead: number | undefined

  constructor(userDataPath: string, userId: string = DEFAULT_USER_ID) {
    mkdirSync(userDataPath, { recursive: true })
    const databasePath = path.join(userDataPath, DATABASE_FILE_NAME)
    const databaseExisted = existsSync(databasePath)
    this.db = new DatabaseSync(databasePath)
    this.userId = userId

    // busy_timeout first: switching to WAL needs a lock another process may hold.
    this.db.exec('PRAGMA busy_timeout = 5000')
    this.snapshotsPath = path.join(userDataPath, SNAPSHOTS_DIRECTORY_NAME)
    // Before migrations, so a migration bug can always be rolled back by hand.
    if (databaseExisted) {
      snapshotIfStale(this.db, this.snapshotsPath)
      backUpLegacyDatabase(this.db, databasePath, path.join(userDataPath, LEGACY_BACKUP_FILE_NAME))
    }
    // WAL lets readers and one writer work at once across processes; WAL mode
    // is stored in the file, foreign_keys is per connection.
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA foreign_keys = ON')

    this.transaction(() => {
      this.db.exec(SCHEMA_SQL)
      this.addMissingColumns()
      this.backfillWorkflowVersions()
      this.db.exec(CLOSED_AT_TRIGGERS_SQL)
      this.seedClosingLanesOnce()
      this.copyOrchestratorOverridesOnce()
      this.backfillLaneVisitsOnce()
      this.foldLaneOrchestratorDefaultsOnce()
      this.renameLegacyDefaultWorkflowOnce()
      this.moveTicketNextLaneIntoRulesOnce()
      this.autoSaveActiveWorkflowsOnce()
      this.removeRowsOfDeletedProjects()
      this.backfillLaneStoreVersions()
      this.removeLaneVisitsOfDeletedTickets()
      this.moveLegacyAttachmentPaths(userDataPath)
      this.recordSchemaVersion()
      this.ensureUser()
      this.seedAppDefaultOrchestratorPrompt()
      this.upgradeUntouchedAppDefaultOrchestratorPrompt()
    })
  }

  close() {
    this.db.close()
  }

  get snapshotsDirectory() {
    return this.snapshotsPath
  }

  backUpNow(): string {
    return backUpNow(this.db, this.snapshotsPath)
  }

  // sql.js ran with foreign keys off, so deleting a project never cascaded and
  // left its members, lanes and tickets behind. Remove what the cascade would
  // have. Unknown assignees are a different violation, handled by ensureAssignee.
  private removeRowsOfDeletedProjects() {
    const violations = this.select('PRAGMA foreign_key_check')
    const orphanedByProjectDelete = violations.filter((violation) => violation.parent === 'projects')
    for (const orphan of orphanedByProjectDelete) {
      this.run(`DELETE FROM ${String(orphan.table)} WHERE rowid = ?`, [Number(orphan.rowid)])
    }
  }

  // IMMEDIATE takes the write lock up front, so a competing writer waits out
  // busy_timeout. A deferred transaction would fail outright with SQLITE_BUSY
  // when its read lock tried to upgrade while another process was writing.
  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private select(sql: string, params: SQLInputValue[] = []): Row[] {
    const rows = this.db.prepare(sql).all(...params)
    return rows.map(decodeBlobs)
  }

  private run(sql: string, params: SQLInputValue[] = []) {
    this.db.prepare(sql).run(...params)
  }

  private addMissingColumns() {
    for (const { table, column, definition } of ADDED_COLUMNS) {
      const existingColumns = this.select(`PRAGMA table_info(${table})`)
      const columnExists = existingColumns.some((row) => row.name === column)
      if (!columnExists) this.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }

  private moveLegacyAttachmentPaths(userDataPath: string) {
    const legacyPrefix = attachmentPathJsonPrefix(legacyUserDataPathBeside(userDataPath))
    const currentPrefix = attachmentPathJsonPrefix(userDataPath)
    this.run('UPDATE tickets SET images_json = replace(images_json, ?, ?) WHERE instr(images_json, ?) > 0', [
      legacyPrefix,
      currentPrefix,
      legacyPrefix
    ])
  }

  // Runs before recordSchemaVersion bumps the stored version. Flagging a lane
  // fires swim_lanes_closed_at_on_flag, which backfills closed_at for the
  // tickets already in it — approximate, since updated_at moves on every edit.
  private seedClosingLanesOnce() {
    if (this.storedSchemaVersion() >= CLOSING_LANES_SCHEMA_VERSION) return
    const placeholders = SEEDED_CLOSING_LANE_IDS.map(() => '?').join(', ')
    this.run(`UPDATE swim_lanes SET closes_ticket = 1 WHERE id IN (${placeholders})`, SEEDED_CLOSING_LANE_IDS)
  }

  private storedSchemaVersion(): number {
    return Number(this.select('SELECT version FROM schema_meta')[0]?.version ?? 0)
  }

  private copyOrchestratorOverridesOnce() {
    if (this.storedSchemaVersion() >= CURRENT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION) return
    this.run(
      `UPDATE swim_lanes SET current_agent_orchestrator_prompt = orchestrator_prompt_override
       WHERE trim(orchestrator_prompt_override) <> '' AND current_agent_orchestrator_prompt = ''`
    )
    const workflows = this.select('SELECT project_path, id, lanes_json FROM workflows')
    for (const workflow of workflows) {
      const lanesJson = String(workflow.lanes_json)
      const copiedLanesJson = withOrchestratorOverridesCopied(lanesJson)
      if (copiedLanesJson === lanesJson) continue
      this.run('UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?', [
        copiedLanesJson,
        String(workflow.project_path),
        String(workflow.id)
      ])
    }
  }

  private backfillLaneVisitsOnce() {
    if (this.storedSchemaVersion() >= LANE_VISITS_SCHEMA_VERSION) return
    this.run(
      `INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at, backfilled)
       SELECT id, lane_id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 1 FROM tickets
       WHERE id NOT IN (SELECT ticket_id FROM ticket_lane_visits WHERE left_at IS NULL)`
    )
  }

  private foldLaneOrchestratorDefaultsOnce() {
    if (this.storedSchemaVersion() >= APP_DEFAULT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION) return
    const laneColumns = this.select('PRAGMA table_info(swim_lanes)')
    const hasLegacyDefaultColumn = laneColumns.some((column) => column.name === LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN)
    if (!hasLegacyDefaultColumn) return
    const lanesWithSavedDefault = this.select(
      `SELECT project_path, id, orchestrator_prompt, current_agent_orchestrator_prompt, default_agent_orchestrator_prompt
       FROM swim_lanes WHERE trim(default_agent_orchestrator_prompt) <> ''`
    )
    for (const laneRow of lanesWithSavedDefault) {
      const foldedRow = withLegacyOrchestratorDefaultFolded(laneRow)
      if (foldedRow.current_agent_orchestrator_prompt === laneRow.current_agent_orchestrator_prompt) continue
      this.run('UPDATE swim_lanes SET current_agent_orchestrator_prompt = ? WHERE project_path = ? AND id = ?', [
        String(foldedRow.current_agent_orchestrator_prompt),
        String(laneRow.project_path),
        String(laneRow.id)
      ])
    }
    this.run(`ALTER TABLE swim_lanes DROP COLUMN ${LEGACY_DEFAULT_ORCHESTRATOR_PROMPT_COLUMN}`)
  }

  private seedAppDefaultOrchestratorPrompt() {
    this.run('INSERT OR IGNORE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)', [
      this.userId,
      SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT,
      CURRENT_ORCHESTRATOR_DEFAULT_PROMPT
    ])
  }

  private upgradeUntouchedAppDefaultOrchestratorPrompt() {
    const storedDefault = this.readSetting(SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT) ?? ''
    const upgradedDefault = upgradedOrchestratorDefaultPrompt(storedDefault)
    if (upgradedDefault !== storedDefault) this.setSetting(SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT, upgradedDefault)
  }

  private appDefaultOrchestratorPrompt(): string {
    const storedDefault = this.readSetting(SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT) ?? ''
    return storedDefault.trim() ? storedDefault : CURRENT_ORCHESTRATOR_DEFAULT_PROMPT
  }

  private removeLaneVisitsOfDeletedTickets() {
    this.run('DELETE FROM ticket_lane_visits WHERE ticket_id NOT IN (SELECT id FROM tickets)')
  }

  private renameLegacyDefaultWorkflowOnce() {
    if (this.storedSchemaVersion() >= USER_RENAMABLE_DEFAULT_WORKFLOW_SCHEMA_VERSION) return
    this.run(
      `UPDATE workflows SET name = ?
       WHERE id = ? AND name = 'Default'
         AND NOT EXISTS (
           SELECT 1 FROM workflows other
           WHERE other.project_path = workflows.project_path AND lower(other.name) = lower(?)
         )`,
      [DEFAULT_WORKFLOW_NAME, DEFAULT_WORKFLOW_ID, DEFAULT_WORKFLOW_NAME]
    )
  }

  private moveTicketNextLaneIntoRulesOnce() {
    if (this.storedSchemaVersion() >= TICKET_NEXT_LANE_RULES_SCHEMA_VERSION) return
    this.run(
      `UPDATE tickets
       SET next_lane_rules_json = json_array(json_object('rule', '', 'laneId', move_to_lane_id)),
           move_to_lane_id = NULL
       WHERE coalesce(move_to_lane_id, '') <> ''
         AND coalesce(next_lane_rules_json, '[]') IN ('', '[]')`
    )
  }

  private autoSaveActiveWorkflowsOnce() {
    if (this.storedSchemaVersion() >= AUTO_SAVED_WORKFLOWS_SCHEMA_VERSION) return
    const projectRows = this.select('SELECT path FROM projects WHERE active_workflow_id IS NOT NULL')
    for (const project of projectRows) this.autoSaveActiveWorkflow(String(project.path))
  }

  private recordSchemaVersion() {
    this.run('DELETE FROM schema_meta')
    this.run('INSERT INTO schema_meta (version) VALUES (?)', [SCHEMA_VERSION])
  }

  private readUsers(): User[] {
    const rows = this.select('SELECT id, name FROM users ORDER BY name')
    return rows.map((row) => ({ id: String(row.id), name: String(row.name) }))
  }

  private ensureUser() {
    this.run('INSERT OR IGNORE INTO users (id, name, created_at) VALUES (?, ?, ?)', [
      this.userId,
      DEFAULT_USER_NAME,
      new Date().toISOString()
    ])
  }

  // Membership is what makes a shared project visible. Scanning grants it
  // implicitly; this is the explicit path for adding someone else.
  addProjectMember(projectPath: string, userId: string) {
    this.transaction(() => {
      this.run('INSERT OR IGNORE INTO users (id, name, created_at) VALUES (?, ?, ?)', [
        userId,
        userId,
        new Date().toISOString()
      ])
      this.run('INSERT OR IGNORE INTO project_members (project_path, user_id, joined_at) VALUES (?, ?, ?)', [
        projectPath,
        userId,
        new Date().toISOString()
      ])
    })
  }

  private dataVersion(): number {
    return Number(this.select('PRAGMA data_version')[0].data_version)
  }

  // False until the first getState: a saveState then has nothing to diff against.
  get hasBaseline(): boolean {
    return this.baseline !== undefined
  }

  // Cheap enough to poll: a header check, no table reads.
  hasExternalChanges(): boolean {
    return this.dataVersion() !== this.dataVersionAtLastRead
  }

  getState(): Project999State {
    // Taken before reading, so a commit landing mid-read shows up as a change
    // on the next check instead of being missed.
    this.dataVersionAtLastRead = this.dataVersion()
    const projects = this.readProjects()
    // Seed only into a genuinely empty database. Checking this user's projects
    // instead would re-seed for every new user and collide with shared rows.
    const databaseIsEmpty = this.select('SELECT 1 FROM projects LIMIT 1').length === 0
    if (projects.length === 0 && databaseIsEmpty && this.readSetting(SETTING_VERSION) === undefined) {
      return this.saveState({ ...createSeedState(), userId: this.userId })
    }

    const state: Project999State = {
      userId: this.userId,
      users: this.readUsers(),
      version: Number(this.readSetting(SETTING_VERSION) ?? 1),
      updatedAt: this.readSetting(SETTING_UPDATED_AT) ?? new Date().toISOString(),
      scanDirectories: this.readUserPaths(PATH_KIND_SCAN),
      hiddenPaths: this.readProjectPaths(PATH_KIND_HIDDEN),
      thirdPartyPaths: this.readProjectPaths(PATH_KIND_THIRD_PARTY),
      snapshot: {
        projects,
        scannedAt: this.readSetting(SETTING_SCANNED_AT),
        failures: parseJson<ScanFailure[]>(this.readSetting(SETTING_SCAN_FAILURES), [])
      },
      boards: this.readBoards(),
      boardPreferences: parseJson<Record<string, BoardPreferences>>(
        this.readSetting(SETTING_BOARD_PREFERENCES),
        {}
      ),
      themeId: this.readSetting(SETTING_THEME),
      defaultAgentOrchestratorPrompt: this.appDefaultOrchestratorPrompt()
    }
    // Cloned because callers may mutate what they get back before saving it.
    this.baseline = structuredClone(state)
    return state
  }

  // ponytail: whole state is only sent for the seed, scan merges
  // (mergeScannedProjects, GitHub data refresh), scan-directory / hidden /
  // third-party path edits (incl. setStatus) and board preferences. Ordinary
  // ticket / lane / project edits use the per-entity methods below. Each save is
  // diffed against the baseline and only changed rows are written. Returns a
  // fresh read, so the renderer also picks up rows other writers changed.
  saveState(state: Project999State): Project999State {
    const normalized = { ...state, userId: this.userId, updatedAt: new Date().toISOString() }
    this.transaction(() => this.writeChanges(normalized, this.baseline))
    return this.getState()
  }

  // Per-entity writes below commit one entity each and splice what they wrote
  // into the baseline, so a later saveState built from an older read sees no
  // difference for that entity and cannot revert it.

  createTicket(projectPath: string, ticket: Omit<Ticket, 'number'>): Ticket {
    // Numbered inside the write transaction, so two writers creating at once
    // get distinct numbers. UNIQUE (project_path, number) is the backstop.
    const created = this.transaction(() => {
      const numbered = { ...ticket, number: this.nextTicketNumber(projectPath) }
      this.insertTicketRow(projectPath, numbered)
      return this.readTicket(ticket.id)
    })
    this.spliceBaselineTicket(projectPath, created)
    return created
  }

  // Stamps updatedAt unless the patch carries it (even as null): the renderer
  // always sends its own value, so marking a run seen stays unstamped, while
  // agents and the CLI get a stamp for free. A null value clears the field.
  updateTicket(id: string, patch: TicketWritePatch): Ticket {
    const updated = this.transaction(() => {
      const { ticket: current, projectPath } = this.readTicketWithProject(id)
      const stamp = 'updatedAt' in patch ? {} : { updatedAt: new Date().toISOString() }
      const merged = { ...current, ...patch, ...stamp } as Ticket
      this.updateTicketRow(projectPath, merged)
      return { ticket: this.readTicket(id), projectPath }
    })
    this.spliceBaselineTicket(updated.projectPath, updated.ticket)
    return updated.ticket
  }

  moveReleasedTickets(projectPath: string, ticketIds: string[], version: string) {
    const releasedTickets = this.transaction(() => {
      const updatedAt = new Date().toISOString()
      const moveTicket = this.db.prepare(
        'UPDATE tickets SET version = ?, lane_id = ?, updated_at = ? WHERE id = ? AND project_path = ? AND lane_id = ?'
      )
      const unmovedIds = ticketIds.filter((id) => {
        const { changes } = moveTicket.run(version, RELEASED_LANE_ID, updatedAt, id, projectPath, RELEASE_LANE_ID)
        return Number(changes) !== 1
      })
      if (unmovedIds.length > 0) {
        throw new Error(`${unmovedIds.length} of ${ticketIds.length} tickets left the lane during the release. None were moved.`)
      }
      return ticketIds.map((id) => this.readTicket(id))
    })
    for (const ticket of releasedTickets) this.spliceBaselineTicket(projectPath, ticket)
  }

  deleteTicket(id: string) {
    const projectPath = this.transaction(() => {
      const [row] = this.select('SELECT project_path FROM tickets WHERE id = ?', [id])
      this.deleteTicketRow(id)
      return row ? String(row.project_path) : undefined
    })
    if (!projectPath) return
    this.patchBaselineBoard(projectPath, (board) => ({
      ...board,
      tickets: board.tickets.filter((ticket) => ticket.id !== id)
    }))
  }

  // Appended after every lane already on the board, whatever the caller's copy
  // says. An existing id throws rather than upserting, so a stale renderer copy
  // can't wipe another writer's lane config; the store's failure path re-reads.
  createSwimLane(projectPath: string, lane: SwimLane): SwimLane {
    const created = this.transaction(() => {
      const existing = this.select('SELECT 1 FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, lane.id])
      if (existing.length > 0) throw new Error(`Lane ${lane.id} already exists.`)
      const [row] = this.select(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM swim_lanes WHERE project_path = ? AND is_unassigned = 0',
        [projectPath]
      )
      this.upsertLaneRow(projectPath, lane, Number(row.next))
      this.autoSaveActiveWorkflow(projectPath)
      return this.readLane(projectPath, lane.id)
    })
    this.spliceBaselineLane(projectPath, created)
    return created
  }

  // The unassigned column has no row until it is first configured, so it
  // starts from the default instead of failing.
  updateSwimLane(projectPath: string, laneId: string, patch: LaneWritePatch): SwimLane {
    const updated = this.transaction(() => this.patchLiveLane(projectPath, laneId, patch))
    this.spliceBaselineLane(projectPath, updated)
    return updated
  }

  updateWorkflowLane(projectPath: string, workflowId: string, laneId: string, patch: LaneWritePatch): SwimLane | null {
    const liveLane = this.transaction(() => {
      const isLive = workflowId === this.activeWorkflowId(projectPath)
      if (isLive) return this.patchLiveLane(projectPath, laneId, patch)
      this.patchStoredLane(projectPath, workflowId, laneId, patch)
      return null
    })
    if (liveLane) this.spliceBaselineLane(projectPath, liveLane)
    return liveLane
  }

  private patchLiveLane(projectPath: string, laneId: string, patch: LaneWritePatch): SwimLane {
    const [row] = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
    if (!row && laneId !== UNASSIGNED_LANE_ID) throw new Error(`Lane ${laneId} does not exist.`)
    const current = row ? laneFromRow(row) : createUnassignedLane()
    const position = row ? Number(row.position) : -1
    const merged = { ...current, ...patch, id: laneId } as SwimLane
    this.upsertLaneRow(projectPath, merged, position)
    this.autoSaveActiveWorkflow(projectPath)
    return this.readLane(projectPath, laneId)
  }

  private patchStoredLane(projectPath: string, workflowId: string, laneId: string, patch: LaneWritePatch) {
    const workflow = this.workflowRow(projectPath, workflowId)
    const storedRows = JSON.parse(String(workflow.lanes_json)) as Row[]
    const storedRow = storedRows.find((row) => row.id === laneId)
    if (!storedRow && laneId !== UNASSIGNED_LANE_ID) throw new Error(`Lane ${laneId} does not exist.`)
    const currentRow = storedRow ?? this.newUnassignedLaneRow(projectPath)
    const patchedRow = { ...currentRow, ...heldLaneTextRow(patch) }
    const otherRows = storedRows.filter((row) => row !== storedRow)
    const lanesJson = JSON.stringify([...otherRows, patchedRow].sort(byPositionThenId))
    this.run('UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?', [lanesJson, projectPath, workflowId])
  }

  private newUnassignedLaneRow(projectPath: string): Row {
    const { id, name, agentPrompt, agentFilePath } = createUnassignedLane()
    return {
      id,
      project_path: projectPath,
      name,
      agent_prompt: agentPrompt,
      agent_file_path: agentFilePath,
      position: -1,
      is_unassigned: 1
    }
  }

  private activeWorkflowId(projectPath: string): string {
    const [project] = this.select('SELECT active_workflow_id FROM projects WHERE path = ?', [projectPath])
    return asText(project?.active_workflow_id) ?? DEFAULT_WORKFLOW_ID
  }

  // Lanes on the board but not listed (another writer added them) keep their
  // relative order after the listed ones, so nothing ever drops off the board.
  reorderSwimLanes(projectPath: string, laneIds: string[]) {
    this.transaction(() => {
      const storedRows = this.select(
        'SELECT id FROM swim_lanes WHERE project_path = ? AND is_unassigned = 0 ORDER BY position',
        [projectPath]
      )
      const storedIds = storedRows.map((row) => String(row.id))
      const order = orderedIds(storedIds, laneIds)
      order.forEach((laneId, position) => {
        this.run('UPDATE swim_lanes SET position = ? WHERE project_path = ? AND id = ?', [position, projectPath, laneId])
      })
      this.autoSaveActiveWorkflow(projectPath)
    })
    this.patchBaselineBoard(projectPath, (board) => {
      const laneById = keyBy(board.lanes, (lane) => lane.id)
      const order = orderedIds([...laneById.keys()], laneIds)
      return { ...board, lanes: order.map((laneId) => laneById.get(laneId)!) }
    })
  }

  deleteSwimLane(projectPath: string, laneId: string) {
    this.transaction(() => {
      this.deleteLaneRow(projectPath, laneId)
      this.autoSaveActiveWorkflow(projectPath)
    })
    this.patchBaselineBoard(projectPath, (board) => ({
      ...board,
      lanes: board.lanes.filter((lane) => lane.id !== laneId)
    }))
  }

  // The insert trigger only fills a NULL closed_at, so swaps never re-date one.
  activateWorkflow(projectPath: string, workflowId: string): Project999State {
    this.transaction(() => {
      const activeId = this.ensureActiveWorkflow(projectPath)
      if (workflowId === activeId) return
      const [target] = this.select('SELECT lanes_json FROM workflows WHERE project_path = ? AND id = ?', [
        projectPath,
        workflowId
      ])
      if (!target) throw new Error(`Workflow ${workflowId} does not exist.`)
      this.snapshotLanesInto(projectPath, activeId)
      this.replaceLiveLanes(projectPath, workflowId, String(target.lanes_json))
    })
    return this.getState()
  }

  createEmptyWorkflow(projectPath: string, name: string): Project999State {
    const trimmedName = requiredWorkflowName(name)
    this.transaction(() => {
      this.ensureActiveWorkflow(projectPath)
      this.assertWorkflowNameFree(projectPath, trimmedName)
      const noStatusOnlyJson = this.unassignedLaneRowJson(projectPath)
      this.insertWorkflowRow(projectPath, randomUUID(), trimmedName, noStatusOnlyJson)
    })
    return this.getState()
  }

  cloneWorkflow(projectPath: string, name: string, copyPrompts: CopyLanePrompts = noPromptCopies): Project999State {
    const trimmedName = requiredWorkflowName(name)
    this.transaction(() => {
      this.ensureActiveWorkflow(projectPath)
      this.assertWorkflowNameFree(projectPath, trimmedName)
      const laneRows = this.select('SELECT * FROM swim_lanes WHERE project_path = ? ORDER BY position, id', [projectPath])
      const copiedPaths = copyPrompts(laneRows.map(laneFromRow), trimmedName)
      const clonedRows = laneRows.map((row) => withCopiedPromptPaths(row, copiedPaths[String(row.id)]))
      this.insertWorkflowRow(projectPath, randomUUID(), trimmedName, JSON.stringify(clonedRows))
    })
    return this.getState()
  }

  setGlobalRules(projectPath: string, kind: LaneMarkdownKind, rules: string[]): Project999State {
    const column = kind === 'agent' ? 'global_agent_rules_json' : 'global_orchestrator_rules_json'
    this.run(`UPDATE projects SET ${column} = ? WHERE path = ?`, [JSON.stringify(rules), projectPath])
    return this.getState()
  }

  setLeadOrchestratorPrompt(projectPath: string, prompt: string): Project999State {
    this.run('UPDATE projects SET lead_orchestrator_prompt = ? WHERE path = ?', [prompt, projectPath])
    return this.getState()
  }

  updateLeadOrchestratorSettings(projectPath: string, patch: LeadOrchestratorSettings): Project999State {
    const settingKeys = Object.keys(LEAD_ORCHESTRATOR_COLUMNS) as (keyof LeadOrchestratorSettings)[]
    const patchedKeys = settingKeys.filter((key) => patch[key] !== undefined)
    if (patchedKeys.length === 0) return this.getState()
    const assignments = patchedKeys.map((key) => `${LEAD_ORCHESTRATOR_COLUMNS[key]} = ?`).join(', ')
    const values = patchedKeys.map((key) => {
      const value = patch[key]!
      return typeof value === 'boolean' ? Number(value) : value
    })
    this.run(`UPDATE projects SET ${assignments} WHERE path = ?`, [...values, projectPath])
    return this.getState()
  }

  setDefaultWorkflow(projectPath: string, workflowId: string | null): Project999State {
    this.transaction(() => {
      if (workflowId !== null) {
        this.ensureActiveWorkflow(projectPath)
        this.workflowRow(projectPath, workflowId)
      }
      this.run('UPDATE projects SET default_workflow_id = ? WHERE path = ?', [workflowId, projectPath])
    })
    return this.getState()
  }

  deleteWorkflow(projectPath: string, workflowId: string): Project999State {
    if (workflowId === DEFAULT_WORKFLOW_ID) throw new Error(`${DEFAULT_WORKFLOW_NAME} can't be deleted.`)
    this.transaction(() => {
      const activeId = this.ensureActiveWorkflow(projectPath)
      const doomedWorkflow = this.workflowRow(projectPath, workflowId)
      const isActive = workflowId === activeId
      const doomedLaneIds = [...this.storedLaneIds(doomedWorkflow), ...(isActive ? this.liveLaneIds(projectPath) : [])]
      if (isActive) this.fallBackToDefaultWorkflow(projectPath)
      this.run('DELETE FROM workflows WHERE project_path = ? AND id = ?', [projectPath, workflowId])
      this.run('UPDATE projects SET default_workflow_id = NULL WHERE path = ? AND default_workflow_id = ?', [
        projectPath,
        workflowId
      ])
      this.moveOrphanedTicketsToNoStatus(projectPath, doomedLaneIds)
    })
    return this.getState()
  }

  renameWorkflow(projectPath: string, workflowId: string, name: string): Project999State {
    const trimmedName = requiredWorkflowName(name)
    this.transaction(() => {
      this.ensureActiveWorkflow(projectPath)
      this.assertWorkflowNameFree(projectPath, trimmedName, workflowId)
      const { changes } = this.db
        .prepare('UPDATE workflows SET name = ? WHERE project_path = ? AND id = ?')
        .run(trimmedName, projectPath, workflowId)
      if (changes === 0) throw new Error(`Workflow ${workflowId} does not exist.`)
    })
    return this.getState()
  }

  private fallBackToDefaultWorkflow(projectPath: string) {
    const [defaultWorkflow] = this.select('SELECT lanes_json FROM workflows WHERE project_path = ? AND id = ?', [
      projectPath,
      DEFAULT_WORKFLOW_ID
    ])
    if (!defaultWorkflow) throw new Error(`${DEFAULT_WORKFLOW_NAME} is missing; it can't take over this board.`)
    this.replaceLiveLanes(projectPath, DEFAULT_WORKFLOW_ID, String(defaultWorkflow.lanes_json))
  }

  private moveOrphanedTicketsToNoStatus(projectPath: string, candidateLaneIds: string[]) {
    const remainingWorkflows = this.select('SELECT lanes_json FROM workflows WHERE project_path = ?', [projectPath])
    const remainingLaneIds = new Set([
      ...this.liveLaneIds(projectPath),
      ...remainingWorkflows.flatMap((workflow) => this.storedLaneIds(workflow)),
      UNASSIGNED_LANE_ID
    ])
    const orphanLaneIds = candidateLaneIds.filter((laneId) => !remainingLaneIds.has(laneId))
    if (orphanLaneIds.length === 0) return
    const placeholders = orphanLaneIds.map(() => '?').join(', ')
    this.run(
      `UPDATE tickets SET lane_id = ?, updated_at = ?
       WHERE project_path = ? AND lane_id IN (${placeholders})`,
      [UNASSIGNED_LANE_ID, new Date().toISOString(), projectPath, ...orphanLaneIds]
    )
  }

  private liveLaneIds(projectPath: string): string[] {
    const laneRows = this.select('SELECT id FROM swim_lanes WHERE project_path = ?', [projectPath])
    return laneRows.map((row) => String(row.id))
  }

  private storedLaneIds(workflowRow: Row): string[] {
    return parseLaneRows(String(workflowRow.lanes_json)).map((row) => String(row.id))
  }

  workflowSummaries(projectPath: string): WorkflowSummary[] {
    const workflowRows = this.select(
      `SELECT workflow.id, workflow.name, workflow.lanes_json, workflow.synced_at,
              entry.id AS entry_id, entry.updated_at AS entry_updated_at
       FROM workflows workflow LEFT JOIN workflow_store entry ON entry.id = workflow.store_entry_id
       WHERE workflow.project_path = ? ORDER BY workflow.position`,
      [projectPath]
    )
    if (workflowRows.length === 0) return []
    const [project] = this.select('SELECT active_workflow_id FROM projects WHERE path = ?', [projectPath])
    const activeId = asText(project?.active_workflow_id)
    const liveRows = this.select('SELECT * FROM swim_lanes WHERE project_path = ?', [projectPath])
    return workflowRows.map((row) => {
      const storedRows = parseLaneRows(String(row.lanes_json))
      const isActive = String(row.id) === activeId
      return {
        id: String(row.id),
        name: String(row.name),
        lanes: workflowLanesOf(isActive ? liveRows : storedRows),
        ...this.storeLinkOf(row)
      }
    })
  }

  inactiveWorkflowLanes(projectPath: string): { name: string; lanes: SwimLane[] }[] {
    const [project] = this.select('SELECT active_workflow_id FROM projects WHERE path = ?', [projectPath])
    const activeId = asText(project?.active_workflow_id)
    const workflowRows = this.select('SELECT id, name, lanes_json FROM workflows WHERE project_path = ?', [projectPath])
    return workflowRows
      .filter((row) => String(row.id) !== activeId)
      .map((row) => ({
        name: String(row.name),
        lanes: this.promptLanesOf(projectPath, parseLaneRows(String(row.lanes_json)))
      }))
  }

  private storeLinkOf(workflowRow: Row): Pick<WorkflowSummary, 'storeEntryId' | 'publishedAt' | 'updatePending'> {
    const storeEntryId = asText(workflowRow.entry_id)
    if (!storeEntryId) return {}
    const publishedAt = String(workflowRow.entry_updated_at)
    const updatePending = isNewerThanSync(publishedAt, workflowRow.synced_at)
    return { storeEntryId, publishedAt, updatePending }
  }

  private replaceLiveLanes(projectPath: string, workflowId: string, lanesJson: string) {
    const liveMachinesByLaneId = machinesByLaneId(this.liveLaneRows(projectPath))
    this.run('DELETE FROM swim_lanes WHERE project_path = ?', [projectPath])
    this.insertLaneRows(projectPath, lanesJson, liveMachinesByLaneId)
    // The insert trigger closes tickets in the target's closing lanes; this
    // is the unflag half, matching swim_lanes_closed_at_on_flag.
    this.run(
      `UPDATE tickets SET closed_at = NULL
       WHERE project_path = ? AND closed_at IS NOT NULL
         AND lane_id IN (SELECT id FROM swim_lanes WHERE project_path = ? AND closes_ticket = 0)`,
      [projectPath, projectPath]
    )
    this.run('UPDATE projects SET active_workflow_id = ? WHERE path = ?', [workflowId, projectPath])
  }

  private assertWorkflowNameFree(projectPath: string, name: string, exceptWorkflowId: string | null = null) {
    const nameTaken = this.select(
      'SELECT 1 FROM workflows WHERE project_path = ? AND lower(name) = lower(?) AND id IS NOT ?',
      [projectPath, name, exceptWorkflowId]
    )
    if (nameTaken.length > 0) throw new Error(`A workflow named "${name}" already exists on this board.`)
  }

  // Stores the virtual Default on first use, and recreates the active row if an
  // outside writer removed it, so a snapshot never has nowhere to go.
  private ensureActiveWorkflow(projectPath: string): string {
    const [project] = this.select('SELECT active_workflow_id FROM projects WHERE path = ?', [projectPath])
    if (!project) throw new Error(`Project ${projectPath} does not exist.`)
    const activeId = asText(project.active_workflow_id) ?? DEFAULT_WORKFLOW_ID
    const activeRow = this.select('SELECT 1 FROM workflows WHERE project_path = ? AND id = ?', [projectPath, activeId])
    if (activeRow.length === 0) {
      const isDefault = activeId === DEFAULT_WORKFLOW_ID
      const recoveredName = isDefault ? DEFAULT_WORKFLOW_NAME : `Recovered ${activeId.slice(0, 8)}`
      this.insertWorkflowRow(projectPath, activeId, recoveredName, this.laneRowsJson(projectPath))
    }
    this.run('UPDATE projects SET active_workflow_id = ? WHERE path = ?', [activeId, projectPath])
    return activeId
  }

  private insertWorkflowRow(projectPath: string, workflowId: string, name: string, lanesJson: string) {
    this.run(
      `INSERT INTO workflows (id, project_path, name, position, lanes_json)
       VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM workflows WHERE project_path = ?), ?)`,
      [workflowId, projectPath, name, projectPath, lanesJson]
    )
  }

  private laneRowsJson(projectPath: string): string {
    const rows = this.select('SELECT * FROM swim_lanes WHERE project_path = ? ORDER BY position, id', [projectPath])
    return JSON.stringify(rows)
  }

  private unassignedLaneRowJson(projectPath: string): string {
    const rows = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND is_unassigned = 1', [projectPath])
    return JSON.stringify(rows)
  }

  private liveLaneRows(projectPath: string): Row[] {
    return this.select('SELECT * FROM swim_lanes WHERE project_path = ?', [projectPath])
  }

  private autoSaveActiveWorkflow(projectPath: string) {
    const [activeWorkflow] = this.select(
      `SELECT workflow.id FROM workflows workflow
       JOIN projects project ON project.path = workflow.project_path AND project.active_workflow_id = workflow.id
       WHERE workflow.project_path = ?`,
      [projectPath]
    )
    if (activeWorkflow) this.snapshotLanesInto(projectPath, String(activeWorkflow.id))
  }

  private snapshotLanesInto(projectPath: string, workflowId: string): string {
    const lanesJson = this.laneRowsJson(projectPath)
    this.run('UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?', [lanesJson, projectPath, workflowId])
    return lanesJson
  }

  // Columns come from the snapshot's keys, so only real swim_lanes columns are
  // let into the SQL: lanes_json is plain text an outside writer could edit.
  private insertLaneRows(projectPath: string, lanesJson: string, keptColumnsByLaneId: Map<string, Row>) {
    // ponytail: JSON.parse throws on corrupt text, rolling the swap back instead of emptying the board.
    const rows = JSON.parse(lanesJson) as Row[]
    if (!Array.isArray(rows)) throw new Error('Workflow lanes are not a list.')
    for (const row of rows.map(withLegacyOrchestratorDefaultFolded)) {
      const keptColumns = keptColumnsByLaneId.get(String(row.id))
      this.insertLaneRow({ ...row, ...keptColumns, project_path: projectPath })
    }
  }

  private insertLaneRow(laneRow: Row) {
    const tableColumns = this.select('PRAGMA table_info(swim_lanes)').map((column) => String(column.name))
    const columns = tableColumns.filter((column) => column in laneRow)
    const placeholders = columns.map(() => '?').join(', ')
    const values = columns.map((column) => laneRow[column] as SQLInputValue)
    this.run(`INSERT INTO swim_lanes (${columns.join(', ')}) VALUES (${placeholders})`, values)
  }

  listLaneStore(): LaneStoreEntry[] {
    const rows = this.select(
      `SELECT id, lane_id, origin_project_path, name, created_at, COALESCE(updated_at, created_at) AS updated_at
       FROM lane_store ORDER BY lower(name), origin_project_path, id`
    )
    const linkedBoardCounts = this.linkedBoardCountsByEntry()
    return rows.map((row) => ({
      id: String(row.id),
      laneId: String(row.lane_id),
      originProjectPath: String(row.origin_project_path),
      name: String(row.name),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      linkedBoardCount: linkedBoardCounts.get(String(row.id))?.size ?? 0
    }))
  }

  private linkedBoardCountsByEntry(): Map<string, Set<string>> {
    const boardsByEntry = new Map<string, Set<string>>()
    const addLink = (entryId: unknown, projectPath: unknown) => {
      const linkedEntryId = asText(entryId)
      if (!linkedEntryId) return
      const boards = boardsByEntry.get(linkedEntryId) ?? new Set<string>()
      boardsByEntry.set(linkedEntryId, boards.add(String(projectPath)))
    }
    const liveLinks = this.select('SELECT project_path, store_entry_id FROM swim_lanes WHERE store_entry_id IS NOT NULL')
    for (const row of liveLinks) addLink(row.store_entry_id, row.project_path)
    const workflowRows = this.select(`SELECT project_path, lanes_json FROM workflows WHERE lanes_json LIKE '%store_entry_id%'`)
    for (const workflow of workflowRows) {
      for (const laneRow of parseLaneRows(String(workflow.lanes_json))) addLink(laneRow.store_entry_id, workflow.project_path)
    }
    return boardsByEntry
  }

  publishLane(projectPath: string, laneId: string, promptFiles: Pick<WorkflowPromptFiles, 'read'>): Project999State {
    if (laneId === UNASSIGNED_LANE_ID) throw new Error('The No status lane cannot be published.')
    this.transaction(() => {
      const laneRow = this.liveLaneRow(projectPath, laneId)
      if (this.laneStoreLinkOf(laneRow)?.updatePending) {
        throw new Error('The store has a newer version of this lane. Get the update first.')
      }
      const prompts = promptFiles.read([laneFromRow(laneRow)])[laneId]
      const publishedAt = new Date().toISOString()
      const entryId = this.upsertLaneStoreEntry(projectPath, laneRow, prompts, publishedAt)
      this.insertLaneStoreVersion(entryId, JSON.stringify(sharedLaneRow(laneRow)), prompts, projectPath, publishedAt)
      this.markLaneSynced(projectPath, laneId, { entryId, syncedAt: publishedAt, fingerprint: laneFingerprint(laneRow, prompts) })
    })
    return this.getState()
  }

  deleteLaneStoreEntry(entryId: string): Project999State {
    this.transaction(() => {
      this.run('DELETE FROM lane_store WHERE id = ?', [entryId])
      const linkedLanes = this.select('SELECT project_path, id FROM swim_lanes WHERE store_entry_id = ?', [entryId])
      for (const lane of linkedLanes) this.markLaneSynced(String(lane.project_path), String(lane.id), undefined)
      this.unlinkStoredWorkflowLanes(entryId)
    })
    return this.getState()
  }

  addLaneFromStore(
    projectPath: string,
    entryId: string,
    promptFiles: WorkflowPromptFiles,
    versionId?: string
  ): Project999State {
    this.transaction(() => {
      const entry = this.laneStoreEntryRow(entryId)
      const payload = versionId ? this.laneStoreVersionRow(entryId, versionId) : entry
      const addsLinkedLane = versionId === undefined
      if (addsLinkedLane) this.assertEntryNotOnBoard(projectPath, entryId)
      const laneId = String(entry.lane_id)
      const taken = this.select('SELECT 1 FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
      if (taken.length > 0) throw new Error('A lane with that id is already in this workflow.')
      const storedRow = parsedLaneRow(String(payload.lane_json))
      const laneName = String(storedRow.name ?? entry.name)
      this.assertPromptFolderFree(projectPath, laneName)
      const [positionRow] = this.select(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM swim_lanes WHERE project_path = ? AND is_unassigned = 0',
        [projectPath]
      )
      this.insertLaneRow({
        ...withoutColumns(storedRow, LANE_STORE_LINK_COLUMNS),
        id: laneId,
        name: laneName,
        project_path: projectPath,
        position: Number(positionRow.next),
        is_unassigned: 0,
        next_lane_id: this.nextLaneOnBoard(projectPath, storedRow.next_lane_id, null),
        next_lane_rules_json: this.nextLaneRulesOnBoard(projectPath, storedRow.next_lane_rules_json),
        agent_file_path: '',
        orchestrator_file_path: '',
        graph_position_json: null,
        stacks_below_previous: 0,
        auto_run_host: '',
        auto_run_remote_paths_json: null,
        orchestrator_host: ''
      })
      this.autoSaveActiveWorkflow(projectPath)
      const addedRow = this.liveLaneRow(projectPath, laneId)
      const fingerprint = this.writeStorePrompts(projectPath, addedRow, payload, [], promptFiles)
      if (addsLinkedLane) {
        this.markLaneSynced(projectPath, laneId, { entryId, syncedAt: String(entry.updated_at), fingerprint })
      }
    })
    return this.getState()
  }

  laneStoreHistory(entryId: string): LaneStoreVersion[] {
    const rows = this.select(
      `SELECT version.id, version.entry_id, version.published_at, version.published_by_project_path, project.name AS project_name
       FROM lane_store_versions version LEFT JOIN projects project ON project.path = version.published_by_project_path
       WHERE version.entry_id = ? ORDER BY version.published_at DESC, version.rowid DESC`,
      [entryId]
    )
    return rows.map((row, index) => {
      const publishedByProjectPath = String(row.published_by_project_path)
      return {
        id: String(row.id),
        entryId: String(row.entry_id),
        publishedAt: String(row.published_at),
        publishedByProjectPath,
        publishedByName: asText(row.project_name) ?? path.basename(publishedByProjectPath),
        isCurrent: index === 0
      }
    })
  }

  restoreLaneStoreVersion(projectPath: string, entryId: string, versionId: string) {
    this.transaction(() => {
      this.laneStoreEntryRow(entryId)
      const version = this.laneStoreVersionRow(entryId, versionId)
      const prompts = { agent: String(version.agent_markdown), orchestrator: String(version.orchestrator_markdown) }
      const laneJson = String(version.lane_json)
      const restoredAt = new Date().toISOString()
      this.insertLaneStoreVersion(entryId, laneJson, prompts, projectPath, restoredAt)
      this.writeLaneStorePayload(entryId, laneJson, prompts, restoredAt)
    })
  }

  boardsWithLaneUpdates(): string[] {
    const rows = this.select(
      `SELECT DISTINCT lane.project_path FROM swim_lanes lane
       JOIN lane_store entry ON entry.id = lane.store_entry_id
       WHERE lane.synced_at IS NULL OR entry.updated_at > lane.synced_at`
    )
    return rows.map((row) => String(row.project_path))
  }

  outdatedLinkedLaneIds(projectPath: string): string[] {
    const outdatedLanes = this.select(
      `SELECT lane.id FROM swim_lanes lane JOIN lane_store entry ON entry.id = lane.store_entry_id
       WHERE lane.project_path = ? AND (lane.synced_at IS NULL OR entry.updated_at > lane.synced_at)`,
      [projectPath]
    )
    return outdatedLanes.map((row) => String(row.id))
  }

  pullLaneUpdate(projectPath: string, laneId: string, promptFiles: WorkflowPromptFiles) {
    this.transaction(() => {
      const laneRow = this.liveLaneRow(projectPath, laneId)
      if (!this.laneStoreLinkOf(laneRow)?.updatePending) return
      if (this.hasUnpublishedLaneEdits(laneRow, promptFiles)) return
      this.applyLaneStoreEntry(projectPath, laneRow, promptFiles)
    })
  }

  forceLaneUpdate(projectPath: string, laneId: string, promptFiles: WorkflowPromptFiles): Project999State {
    this.transaction(() => {
      const laneRow = this.liveLaneRow(projectPath, laneId)
      if (!asText(laneRow.store_entry_id)) throw new Error('This lane is not published.')
      this.applyLaneStoreEntry(projectPath, laneRow, promptFiles)
    })
    return this.getState()
  }

  private liveLaneRow(projectPath: string, laneId: string): Row {
    const [laneRow] = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
    if (!laneRow) throw new Error(`Lane ${laneId} does not exist.`)
    return laneRow
  }

  private laneStoreEntryRow(entryId: string): Row {
    const [entry] = this.select('SELECT * FROM lane_store WHERE id = ?', [entryId])
    if (!entry) throw new Error('That store entry no longer exists.')
    return entry
  }

  private laneStoreVersionRow(entryId: string, versionId: string): Row {
    const [version] = this.select('SELECT * FROM lane_store_versions WHERE entry_id = ? AND id = ?', [entryId, versionId])
    if (!version) throw new Error('That version no longer exists.')
    return version
  }

  private assertEntryNotOnBoard(projectPath: string, entryId: string) {
    const [linked] = this.select('SELECT name FROM swim_lanes WHERE project_path = ? AND store_entry_id = ?', [
      projectPath,
      entryId
    ])
    if (linked) throw new Error(`This lane is already on this board as "${String(linked.name)}".`)
  }

  private assertPromptFolderFree(projectPath: string, laneName: string) {
    const promptFolder = laneFolderName(laneName)
    const boardLanes = this.select('SELECT name FROM swim_lanes WHERE project_path = ? AND is_unassigned = 0', [projectPath])
    const promptFolderTaken = boardLanes.some((row) => laneFolderName(String(row.name)) === promptFolder)
    if (promptFolderTaken) throw new Error(`Another lane on this board already uses the "${promptFolder}" prompt folder.`)
  }

  private isLaneOnBoard(projectPath: string, laneId: string | undefined): boolean {
    if (laneId === UNASSIGNED_LANE_ID) return true
    if (laneId === undefined) return false
    return this.select('SELECT 1 FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId]).length > 0
  }

  private nextLaneOnBoard(projectPath: string, storedNextLaneId: unknown, boardNextLaneId: unknown): unknown {
    const nextLaneId = asText(storedNextLaneId)
    return this.isLaneOnBoard(projectPath, nextLaneId) ? nextLaneId : boardNextLaneId
  }

  private nextLaneRulesOnBoard(projectPath: string, storedRulesJson: unknown): string | null {
    const storedRules = nextLaneRulesFromJson(storedRulesJson)
    const onBoardRules = storedRules?.filter((rule) => this.isLaneOnBoard(projectPath, rule.laneId))
    return nextLaneRulesJson(onBoardRules)
  }

  private laneStoreLinkOf(laneRow: Row): LaneStoreLink | undefined {
    const storeEntryId = asText(laneRow.store_entry_id)
    if (!storeEntryId) return undefined
    const [entry] = this.select('SELECT updated_at FROM lane_store WHERE id = ?', [storeEntryId])
    if (!entry) return undefined
    const publishedAt = String(entry.updated_at)
    return { storeEntryId, publishedAt, updatePending: isNewerThanSync(publishedAt, laneRow.synced_at) }
  }

  private laneStoreLinksOf(projectPath: string): Record<string, LaneStoreLink> {
    const linkedRows = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND store_entry_id IS NOT NULL', [
      projectPath
    ])
    const links: Record<string, LaneStoreLink> = {}
    for (const laneRow of linkedRows) {
      const link = this.laneStoreLinkOf(laneRow)
      if (link) links[String(laneRow.id)] = link
    }
    return links
  }

  private upsertLaneStoreEntry(projectPath: string, laneRow: Row, prompts: LanePrompts, publishedAt: string): string {
    const laneJson = JSON.stringify(sharedLaneRow(laneRow))
    const existingEntryId = this.publishTargetEntryId(projectPath, laneRow)
    if (existingEntryId) {
      this.writeLaneStorePayload(existingEntryId, laneJson, prompts, publishedAt)
      return existingEntryId
    }
    const entryId = randomUUID()
    this.run(
      `INSERT INTO lane_store (id, lane_id, origin_project_path, name, lane_json, agent_markdown, orchestrator_markdown, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [entryId, String(laneRow.id), projectPath, String(laneRow.name), laneJson, prompts.agent, prompts.orchestrator, publishedAt, publishedAt]
    )
    return entryId
  }

  private publishTargetEntryId(projectPath: string, laneRow: Row): string | undefined {
    const linkedEntryId = asText(laneRow.store_entry_id)
    const [linkedEntry] = this.select('SELECT id FROM lane_store WHERE id = ?', [linkedEntryId ?? null])
    if (linkedEntry) return String(linkedEntry.id)
    const [savedBeforeLinking] = this.select('SELECT id FROM lane_store WHERE origin_project_path = ? AND lane_id = ?', [
      projectPath,
      String(laneRow.id)
    ])
    return savedBeforeLinking ? String(savedBeforeLinking.id) : undefined
  }

  private writeLaneStorePayload(entryId: string, laneJson: string, prompts: LanePrompts, updatedAt: string) {
    const laneName = String(parseJson<Row>(laneJson, {}).name ?? '')
    this.run(
      `UPDATE lane_store SET name = COALESCE(NULLIF(?, ''), name), lane_json = ?, agent_markdown = ?, orchestrator_markdown = ?, updated_at = ?
       WHERE id = ?`,
      [laneName, laneJson, prompts.agent, prompts.orchestrator, updatedAt, entryId]
    )
  }

  private insertLaneStoreVersion(entryId: string, laneJson: string, prompts: LanePrompts, projectPath: string, publishedAt: string) {
    this.run(
      `INSERT INTO lane_store_versions (id, entry_id, lane_json, agent_markdown, orchestrator_markdown, published_by_project_path, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), entryId, laneJson, prompts.agent, prompts.orchestrator, projectPath, publishedAt]
    )
  }

  private markLaneSynced(
    projectPath: string,
    laneId: string,
    link: { entryId: string; syncedAt: string; fingerprint: string } | undefined
  ) {
    const linkColumns: Row = {
      store_entry_id: link?.entryId ?? null,
      synced_at: link?.syncedAt ?? null,
      synced_fingerprint: link?.fingerprint ?? null
    }
    this.run(
      'UPDATE swim_lanes SET store_entry_id = ?, synced_at = ?, synced_fingerprint = ? WHERE project_path = ? AND id = ?',
      [linkColumns.store_entry_id, linkColumns.synced_at, linkColumns.synced_fingerprint, projectPath, laneId] as SQLInputValue[]
    )
    this.autoSaveActiveWorkflow(projectPath)
  }

  private unlinkStoredWorkflowLanes(entryId: string) {
    const workflowRows = this.select(`SELECT project_path, id, lanes_json FROM workflows WHERE lanes_json LIKE ?`, [`%${entryId}%`])
    for (const workflow of workflowRows) {
      const storedRows = parseLaneRows(String(workflow.lanes_json))
      const unlinkedRows = storedRows.map((row) =>
        row.store_entry_id === entryId ? { ...row, store_entry_id: null, synced_at: null, synced_fingerprint: null } : row
      )
      this.run('UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?', [
        JSON.stringify(unlinkedRows),
        String(workflow.project_path),
        String(workflow.id)
      ])
    }
  }

  private hasUnpublishedLaneEdits(laneRow: Row, promptFiles: WorkflowPromptFiles): boolean {
    const prompts = promptFiles.read([laneFromRow(laneRow)])[String(laneRow.id)]
    return laneFingerprint(laneRow, prompts) !== asText(laneRow.synced_fingerprint)
  }

  private applyLaneStoreEntry(projectPath: string, laneRow: Row, promptFiles: WorkflowPromptFiles) {
    const laneId = String(laneRow.id)
    const entry = this.laneStoreEntryRow(String(laneRow.store_entry_id))
    const storedRow = parsedLaneRow(String(entry.lane_json))
    const boardOwnedColumns = onlyColumns(laneRow, [...BOARD_LAYOUT_COLUMNS, ...BOARD_LANE_COLUMNS])
    this.updateLaneRow(projectPath, laneId, {
      ...withoutColumns(storedRow, ['id']),
      ...boardOwnedColumns,
      next_lane_id: this.nextLaneOnBoard(projectPath, storedRow.next_lane_id, laneRow.next_lane_id),
      next_lane_rules_json: this.nextLaneRulesOnBoard(projectPath, storedRow.next_lane_rules_json)
    })
    const appliedRow = this.liveLaneRow(projectPath, laneId)
    const replacedLanes = [laneFromRow(laneRow)]
    const fingerprint = this.writeStorePrompts(projectPath, appliedRow, entry, replacedLanes, promptFiles)
    const link = { entryId: String(entry.id), syncedAt: String(entry.updated_at), fingerprint }
    this.markLaneSynced(projectPath, laneId, link)
  }

  private writeStorePrompts(
    projectPath: string,
    laneRow: Row,
    payload: Row,
    replacedLanes: SwimLane[],
    promptFiles: WorkflowPromptFiles
  ): string {
    const lane = laneFromRow({ ...laneRow, project_path: projectPath })
    const storedPrompts = { agent: String(payload.agent_markdown), orchestrator: String(payload.orchestrator_markdown) }
    promptFiles.write([lane], { [lane.id]: storedPrompts }, replacedLanes)
    const writtenPrompts = promptFiles.read([lane])[lane.id]
    return laneFingerprint(laneRow, writtenPrompts)
  }

  private updateLaneRow(projectPath: string, laneId: string, laneRow: Row) {
    const tableColumns = this.select('PRAGMA table_info(swim_lanes)').map((column) => String(column.name))
    const keyColumns = ['project_path', 'id']
    const columns = tableColumns.filter((column) => column in laneRow && !keyColumns.includes(column))
    const assignments = columns.map((column) => `${column} = ?`).join(', ')
    const values = columns.map((column) => laneRow[column] as SQLInputValue)
    this.run(`UPDATE swim_lanes SET ${assignments} WHERE project_path = ? AND id = ?`, [...values, projectPath, laneId])
  }

  listWorkflowStore(): WorkflowStoreEntry[] {
    const rows = this.select(
      `SELECT id, workflow_id, origin_project_path, name, lanes_json, created_at, updated_at
       FROM workflow_store ORDER BY lower(name), origin_project_path, id`
    )
    return rows.map((row) => ({
      id: String(row.id),
      workflowId: String(row.workflow_id),
      originProjectPath: String(row.origin_project_path),
      name: String(row.name),
      laneCount: parseLaneRows(String(row.lanes_json)).length,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }))
  }

  publishWorkflow(
    projectPath: string,
    workflowId: string,
    promptFiles: Pick<WorkflowPromptFiles, 'read'>,
    mode: PublishMode = 'overwrite'
  ): Project999State {
    this.transaction(() => {
      this.ensureActiveWorkflow(projectPath)
      this.autoSaveActiveWorkflow(projectPath)
      const workflow = this.workflowRow(projectPath, workflowId)
      const summary = this.workflowSummaries(projectPath).find((candidate) => candidate.id === workflowId)
      if (summary?.updatePending) throw new Error('The store has a newer version of this workflow. Get the update first.')
      const storedRows = parseLaneRows(String(workflow.lanes_json))
      const sharedLanes = sharedWorkflowLanes(storedRows)
      if (sharedLanes.length === 0) throw new Error('Add lanes to this workflow before publishing it.')
      const prompts = promptFiles.read(this.promptLanesOf(projectPath, storedRows))
      const publishedAt = new Date().toISOString()
      const entryId = this.upsertWorkflowStoreEntry(projectPath, workflow, sharedLanes, prompts, publishedAt, mode)
      this.recordWorkflowVersion(this.workflowStoreEntryRow(entryId), projectPath)
      this.markWorkflowSynced(projectPath, workflowId, entryId, publishedAt, sharedLanesFingerprint(sharedLanes, prompts))
    })
    return this.getState()
  }

  listWorkflowStoreHistory(entryId: string): WorkflowStoreVersion[] {
    const oldestFirst = this.select(
      `SELECT id, published_by_project_path, published_at FROM workflow_store_versions
       WHERE entry_id = ? ORDER BY rowid`,
      [entryId]
    )
    const newestIndex = oldestFirst.length - 1
    const versions = oldestFirst.map((row, index) => ({
      id: String(row.id),
      versionNumber: index + 1,
      publishedAt: String(row.published_at),
      publishedByProjectPath: String(row.published_by_project_path),
      isCurrent: index === newestIndex
    }))
    return versions.reverse()
  }

  restoreWorkflowStoreVersion(
    projectPath: string,
    workflowId: string,
    versionId: string,
    promptFiles: WorkflowPromptFiles
  ): Project999State {
    this.transaction(() => {
      const activeId = this.ensureActiveWorkflow(projectPath)
      this.autoSaveActiveWorkflow(projectPath)
      const workflow = this.workflowRow(projectPath, workflowId)
      const entryId = asText(workflow.store_entry_id)
      if (!entryId) throw new Error('This workflow is not published.')
      const version = this.historyVersion(entryId, versionId)
      if (version.isCurrent) throw new Error('This version is already current.')
      const summary = this.workflowSummaries(projectPath).find((candidate) => candidate.id === workflowId)
      if (summary?.updatePending) throw new Error('The store has a newer version of this workflow. Get the update first.')
      const isActive = workflowId === activeId
      if (this.hasUnpublishedEdits(projectPath, workflow, isActive, promptFiles)) {
        throw new Error("Publish this workflow's edits before restoring.")
      }
      const restored = this.workflowVersionPayload(versionId)
      const restoredAt = new Date().toISOString()
      this.run('UPDATE workflow_store SET lanes_json = ?, prompts_json = ?, updated_at = ? WHERE id = ?', [
        String(restored.lanes_json),
        String(restored.prompts_json),
        restoredAt,
        entryId
      ])
      this.recordWorkflowVersion(this.workflowStoreEntryRow(entryId), projectPath)
      this.applyWorkflowStoreEntry(projectPath, workflow, isActive, promptFiles)
    })
    return this.getState()
  }

  deleteWorkflowStoreEntry(entryId: string): Project999State {
    this.transaction(() => {
      this.run('DELETE FROM workflow_store WHERE id = ?', [entryId])
      this.run(
        'UPDATE workflows SET store_entry_id = NULL, synced_at = NULL, synced_fingerprint = NULL WHERE store_entry_id = ?',
        [entryId]
      )
    })
    return this.getState()
  }

  addWorkflowFromStore(
    projectPath: string,
    entryId: string,
    promptFiles: WorkflowPromptFiles,
    versionId?: string
  ): Project999State {
    this.transaction(() => {
      const entry = this.workflowStoreEntryRow(entryId)
      this.ensureActiveWorkflow(projectPath)
      const isVersionCopy = versionId !== undefined
      if (!isVersionCopy) this.assertWorkflowNotOnBoard(projectPath, entryId)
      const source = isVersionCopy ? this.versionCopySource(entry, versionId) : entry
      const name = requiredWorkflowName(String(source.name))
      this.assertWorkflowNameFree(projectPath, name)
      const workflowId = randomUUID()
      const noStatusRows = parseLaneRows(this.unassignedLaneRowJson(projectPath))
      const lanesJson = this.boardLanesJson(projectPath, source, noStatusRows)
      this.insertWorkflowRow(projectPath, workflowId, name, lanesJson)
      if (isVersionCopy) this.writePromptsFromEntry(projectPath, source, lanesJson, [], promptFiles)
      else this.syncPromptsFromEntry(projectPath, workflowId, entry, lanesJson, [], promptFiles)
    })
    return this.getState()
  }

  private assertWorkflowNotOnBoard(projectPath: string, entryId: string) {
    const [linked] = this.select('SELECT name FROM workflows WHERE project_path = ? AND store_entry_id = ?', [
      projectPath,
      entryId
    ])
    if (linked) throw new Error(`This workflow is already on this board as "${String(linked.name)}".`)
  }

  private versionCopySource(entry: Row, versionId: string): Row {
    const version = this.historyVersion(String(entry.id), versionId)
    const payload = this.workflowVersionPayload(versionId)
    return {
      ...entry,
      name: `${String(entry.name)} (v${version.versionNumber})`,
      lanes_json: payload.lanes_json,
      prompts_json: payload.prompts_json
    }
  }

  private historyVersion(entryId: string, versionId: string): WorkflowStoreVersion {
    const version = this.listWorkflowStoreHistory(entryId).find((candidate) => candidate.id === versionId)
    if (!version) throw new Error("That version is not in this workflow's history.")
    return version
  }

  private workflowVersionPayload(versionId: string): Row {
    const [payload] = this.select('SELECT lanes_json, prompts_json FROM workflow_store_versions WHERE id = ?', [versionId])
    return payload
  }

  private recordWorkflowVersion(entry: Row, publishedByProjectPath: string) {
    this.run(
      `INSERT INTO workflow_store_versions (id, entry_id, lanes_json, prompts_json, published_by_project_path, published_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        String(entry.id),
        String(entry.lanes_json),
        String(entry.prompts_json),
        publishedByProjectPath,
        String(entry.updated_at)
      ]
    )
  }

  private backfillWorkflowVersions() {
    const unversionedEntries = this.select(
      `SELECT * FROM workflow_store entry
       WHERE NOT EXISTS (SELECT 1 FROM workflow_store_versions version WHERE version.entry_id = entry.id)`
    )
    for (const entry of unversionedEntries) this.recordWorkflowVersion(entry, String(entry.origin_project_path))
  }

  boardsWithWorkflowUpdates(): string[] {
    const rows = this.select(
      `SELECT DISTINCT workflow.project_path FROM workflows workflow
       JOIN workflow_store entry ON entry.id = workflow.store_entry_id
       WHERE workflow.synced_at IS NULL OR entry.updated_at > workflow.synced_at`
    )
    return rows.map((row) => String(row.project_path))
  }

  pullWorkflowUpdates(projectPath: string, promptFiles: WorkflowPromptFiles) {
    this.transaction(() => {
      const activeId = this.ensureActiveWorkflow(projectPath)
      const linkedWorkflows = this.select(
        `SELECT workflow.* FROM workflows workflow JOIN workflow_store entry ON entry.id = workflow.store_entry_id
         WHERE workflow.project_path = ? AND (workflow.synced_at IS NULL OR entry.updated_at > workflow.synced_at)`,
        [projectPath]
      )
      for (const workflow of linkedWorkflows) {
        const isActive = String(workflow.id) === activeId
        if (this.hasUnpublishedEdits(projectPath, workflow, isActive, promptFiles)) continue
        this.applyWorkflowStoreEntry(projectPath, workflow, isActive, promptFiles)
      }
    })
  }

  forceWorkflowUpdate(projectPath: string, workflowId: string, promptFiles: WorkflowPromptFiles): Project999State {
    this.transaction(() => {
      const activeId = this.ensureActiveWorkflow(projectPath)
      const workflow = this.workflowRow(projectPath, workflowId)
      if (!asText(workflow.store_entry_id)) throw new Error('This workflow is not published.')
      this.applyWorkflowStoreEntry(projectPath, workflow, workflowId === activeId, promptFiles)
    })
    return this.getState()
  }

  private workflowRow(projectPath: string, workflowId: string): Row {
    const [workflow] = this.select('SELECT * FROM workflows WHERE project_path = ? AND id = ?', [projectPath, workflowId])
    if (!workflow) throw new Error(`Workflow ${workflowId} does not exist.`)
    return workflow
  }

  private workflowStoreEntryRow(entryId: string): Row {
    const [entry] = this.select('SELECT * FROM workflow_store WHERE id = ?', [entryId])
    if (!entry) throw new Error('That published workflow no longer exists.')
    return entry
  }

  private upsertWorkflowStoreEntry(
    projectPath: string,
    workflow: Row,
    sharedLanes: Row[],
    prompts: PromptsByLaneId,
    publishedAt: string,
    mode: PublishMode
  ): string {
    const lanesJson = JSON.stringify(sharedLanes)
    const promptsJson = JSON.stringify(prompts)
    const name = String(workflow.name)
    const linkedEntryId = asText(workflow.store_entry_id)
    const linkedEntryExists =
      linkedEntryId !== undefined && this.select('SELECT 1 FROM workflow_store WHERE id = ?', [linkedEntryId]).length > 0
    if (linkedEntryExists && mode === 'overwrite') {
      this.run('UPDATE workflow_store SET name = ?, lanes_json = ?, prompts_json = ?, updated_at = ? WHERE id = ?', [
        name,
        lanesJson,
        promptsJson,
        publishedAt,
        linkedEntryId
      ])
      return linkedEntryId
    }
    const entryId = randomUUID()
    this.run(
      `INSERT INTO workflow_store (id, workflow_id, origin_project_path, name, lanes_json, prompts_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [entryId, String(workflow.id), projectPath, name, lanesJson, promptsJson, publishedAt, publishedAt]
    )
    return entryId
  }

  private markWorkflowSynced(projectPath: string, workflowId: string, entryId: string, syncedAt: string, fingerprint: string) {
    this.run(
      'UPDATE workflows SET store_entry_id = ?, synced_at = ?, synced_fingerprint = ? WHERE project_path = ? AND id = ?',
      [entryId, syncedAt, fingerprint, projectPath, workflowId]
    )
  }

  private promptLanesOf(projectPath: string, laneRows: Row[]): SwimLane[] {
    return laneRows
      .filter((row) => !asBool(row.is_unassigned))
      .map((row) => laneFromRow({ ...row, project_path: projectPath }))
  }

  private hasUnpublishedEdits(projectPath: string, workflow: Row, isActive: boolean, promptFiles: WorkflowPromptFiles): boolean {
    const storedRows = parseLaneRows(String(workflow.lanes_json))
    if (isActive) {
      const liveRows = this.select('SELECT * FROM swim_lanes WHERE project_path = ?', [projectPath])
      if (!sameLaneRows(liveRows, storedRows)) return true
    }
    const prompts = promptFiles.read(this.promptLanesOf(projectPath, storedRows))
    const currentFingerprint = sharedLanesFingerprint(sharedWorkflowLanes(storedRows), prompts)
    return currentFingerprint !== asText(workflow.synced_fingerprint)
  }

  private applyWorkflowStoreEntry(projectPath: string, workflow: Row, isActive: boolean, promptFiles: WorkflowPromptFiles) {
    const workflowId = String(workflow.id)
    const entry = this.workflowStoreEntryRow(String(workflow.store_entry_id))
    const currentRows = parseLaneRows(String(workflow.lanes_json))
    const lanesJson = this.boardLanesJson(projectPath, entry, currentRows)
    this.run('UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?', [lanesJson, projectPath, workflowId])
    if (isActive) this.replaceLiveLanes(projectPath, workflowId, lanesJson)
    const replacedLanes = this.promptLanesOf(projectPath, currentRows)
    this.syncPromptsFromEntry(projectPath, workflowId, entry, lanesJson, replacedLanes, promptFiles)
  }

  private boardLanesJson(projectPath: string, entry: Row, currentRows: Row[]): string {
    const currentById = new Map(currentRows.map((row) => [String(row.id), row]))
    const sharedLanes = parseLaneRows(String(entry.lanes_json))
    const publishedPrompts = parseJson<PromptsByLaneId>(String(entry.prompts_json), {})
    const boardLanes = sharedLanes.map((row) => {
      const boardRow: Row = { ...row, ...onlyColumns(currentById.get(String(row.id)), BOARD_LANE_COLUMNS), project_path: projectPath }
      if (!asText(boardRow.store_entry_id)) return boardRow
      const lanePrompts = publishedPrompts[String(row.id)] ?? { agent: '', orchestrator: '' }
      return { ...boardRow, synced_fingerprint: laneFingerprint(boardRow, lanePrompts) }
    })
    const noStatusRows = currentRows.filter((row) => asBool(row.is_unassigned))
    return JSON.stringify([...noStatusRows, ...boardLanes])
  }

  private syncPromptsFromEntry(
    projectPath: string,
    workflowId: string,
    entry: Row,
    lanesJson: string,
    replacedLanes: SwimLane[],
    promptFiles: WorkflowPromptFiles
  ) {
    const fingerprint = this.writePromptsFromEntry(projectPath, entry, lanesJson, replacedLanes, promptFiles)
    this.markWorkflowSynced(projectPath, workflowId, String(entry.id), String(entry.updated_at), fingerprint)
  }

  private writePromptsFromEntry(
    projectPath: string,
    entry: Row,
    lanesJson: string,
    replacedLanes: SwimLane[],
    promptFiles: WorkflowPromptFiles
  ): string {
    const laneRows = parseLaneRows(lanesJson)
    const promptLanes = this.promptLanesOf(projectPath, laneRows)
    const publishedPrompts = parseJson<PromptsByLaneId>(String(entry.prompts_json), {})
    promptFiles.write(promptLanes, publishedPrompts, replacedLanes)
    const writtenPrompts = promptFiles.read(promptLanes)
    return sharedLanesFingerprint(sharedWorkflowLanes(laneRows), writtenPrompts)
  }

  lane(projectPath: string, laneId: string): SwimLane | undefined {
    const [row] = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
    return row ? laneFromRow(row) : undefined
  }

  // Only the hand-edited fields: everything else on the row belongs to the scanner.
  updateProject(projectPath: string, patch: ProjectWritePatch): ProjectRecord {
    const updated = this.transaction(() => {
      const current = this.readProject(projectPath)
      const editable = { notes: patch.notes, priority: patch.priority, status: patch.status }
      const definedEntries = Object.entries(editable).filter(([, value]) => value !== undefined)
      this.writeProjectRow({ ...current, ...Object.fromEntries(definedEntries) })
      return this.readProject(projectPath)
    })
    if (this.baseline) {
      const projects = this.baseline.snapshot.projects.map((project) =>
        project.path === projectPath ? structuredClone(updated) : project
      )
      this.baseline = { ...this.baseline, snapshot: { ...this.baseline.snapshot, projects } }
    }
    return updated
  }

  setSetting(key: string, value: string) {
    this.run(
      `INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
      [this.userId, key, value]
    )
  }

  // Only projects this user can see and hasn't archived come back, so the
  // renderer can't widen what is counted by naming other paths.
  closedTicketMetrics(projectPaths: string[], windows: MetricWindows): ClosedTicketMetrics[] {
    if (projectPaths.length === 0) return []
    const placeholders = projectPaths.map(() => '?').join(', ')
    const rows = this.select(
      `SELECT projects.path, projects.name, projects.github_url,
         EXISTS (SELECT 1 FROM swim_lanes
                 WHERE swim_lanes.project_path = projects.path AND swim_lanes.closes_ticket = 1) AS has_closing_lanes,
         COALESCE(SUM(CASE WHEN tickets.closed_at >= ? THEN 1 ELSE 0 END), 0) AS today,
         COALESCE(SUM(CASE WHEN tickets.closed_at >= ? THEN 1 ELSE 0 END), 0) AS week,
         COALESCE(SUM(CASE WHEN tickets.closed_at >= ? THEN 1 ELSE 0 END), 0) AS month,
         COALESCE(SUM(CASE WHEN tickets.closed_at >= ? THEN 1 ELSE 0 END), 0) AS year
       FROM projects
       JOIN project_members ON project_members.project_path = projects.path AND project_members.user_id = ?
       LEFT JOIN tickets ON tickets.project_path = projects.path AND tickets.closed_at IS NOT NULL
       WHERE projects.archived = 0 AND projects.path IN (${placeholders})
       GROUP BY projects.path
       ORDER BY projects.name`,
      [windows.today, windows.week, windows.month, windows.year, this.userId, ...projectPaths]
    )
    return rows.map((row) => ({
      projectPath: String(row.path),
      name: String(row.name),
      githubUrl: asText(row.github_url),
      hasClosingLanes: asBool(row.has_closing_lanes),
      closed: { today: Number(row.today), week: Number(row.week), month: Number(row.month), year: Number(row.year) }
    }))
  }

  completedWorkOf(projectPath: string): CompletedWork | undefined {
    const [project] = this.select(
      `SELECT projects.name, projects.github_url
       FROM projects
       JOIN project_members ON project_members.project_path = projects.path AND project_members.user_id = ?
       WHERE projects.archived = 0 AND projects.path = ?`,
      [this.userId, projectPath]
    )
    if (!project) return undefined
    const ticketRows = this.select(
      `SELECT number, title, closed_at, pull_request_url, pull_request_merged_at
       FROM tickets
       WHERE project_path = ? AND closed_at IS NOT NULL
       ORDER BY number`,
      [projectPath]
    )
    return {
      name: String(project.name),
      githubUrl: asText(project.github_url),
      items: ticketRows.map((row) => ({
        number: Number(row.number),
        title: String(row.title),
        closedAt: String(row.closed_at),
        pullRequestUrl: asText(row.pull_request_url),
        pullRequestMergedAt: asText(row.pull_request_merged_at)
      }))
    }
  }

  upsertProject(project: ProjectRecord) {
    this.transaction(() => this.writeProjectRow(project))
  }

  private backfillLaneStoreVersions() {
    this.run(
      `INSERT INTO lane_store_versions (id, entry_id, lane_json, agent_markdown, orchestrator_markdown, published_by_project_path, published_at)
       SELECT lower(hex(randomblob(16))), entry.id, entry.lane_json, entry.agent_markdown, entry.orchestrator_markdown,
              entry.origin_project_path, COALESCE(entry.updated_at, entry.created_at)
       FROM lane_store entry
       WHERE NOT EXISTS (SELECT 1 FROM lane_store_versions version WHERE version.entry_id = entry.id)`
    )
  }

  private upsertLaneRow(projectPath: string, lane: SwimLane, position: number) {
    this.run(
      `INSERT INTO swim_lanes (
         id, project_path, name, agent_prompt, agent_file_path, output_target, orchestrator_prompt,
         current_agent_orchestrator_prompt,
         auto_run_agent_id, auto_run_terminal_id, auto_run_worktrees, full_auto, agent_sets_version, closes_ticket, position, is_unassigned,
         auto_run_model, orchestrator_agent_id, orchestrator_model, next_lane_id,
         orchestrator_poll_minutes, orchestrator_poll_active, orchestrator_file_path, graph_position_json, stacks_below_previous,
         auto_run_host, auto_run_remote_paths_json, orchestrator_host, next_lane_rules_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_path, id) DO UPDATE SET
         name = excluded.name, agent_prompt = excluded.agent_prompt,
         agent_file_path = excluded.agent_file_path, output_target = excluded.output_target,
         orchestrator_prompt = excluded.orchestrator_prompt,
         current_agent_orchestrator_prompt = excluded.current_agent_orchestrator_prompt,
         auto_run_agent_id = excluded.auto_run_agent_id, auto_run_terminal_id = excluded.auto_run_terminal_id,
         auto_run_worktrees = excluded.auto_run_worktrees, full_auto = excluded.full_auto,
         agent_sets_version = excluded.agent_sets_version, closes_ticket = excluded.closes_ticket, position = excluded.position, is_unassigned = excluded.is_unassigned,
         auto_run_model = excluded.auto_run_model, orchestrator_agent_id = excluded.orchestrator_agent_id,
         orchestrator_model = excluded.orchestrator_model, next_lane_id = excluded.next_lane_id,
         orchestrator_poll_minutes = excluded.orchestrator_poll_minutes, orchestrator_poll_active = excluded.orchestrator_poll_active,
         orchestrator_file_path = excluded.orchestrator_file_path, graph_position_json = excluded.graph_position_json,
         stacks_below_previous = excluded.stacks_below_previous,
         auto_run_host = excluded.auto_run_host, auto_run_remote_paths_json = excluded.auto_run_remote_paths_json,
         orchestrator_host = excluded.orchestrator_host, next_lane_rules_json = excluded.next_lane_rules_json`,
      [
        lane.id,
        projectPath,
        lane.name,
        lane.agentPrompt,
        lane.agentFilePath,
        lane.outputTarget ?? '',
        lane.orchestratorPrompt ?? '',
        lane.currentAgentOrchestratorPrompt ?? '',
        lane.autoRunAgentId ?? null,
        lane.autoRunTerminalId ?? null,
        lane.autoRunWorktrees === false ? 0 : 1,
        lane.fullAuto ? 1 : 0,
        lane.agentSetsVersion ? 1 : 0,
        lane.closesTicket ? 1 : 0,
        position,
        lane.id === UNASSIGNED_LANE_ID ? 1 : 0,
        lane.autoRunModel ?? '',
        lane.orchestratorAgentId ?? null,
        lane.orchestratorModel ?? '',
        lane.nextLaneId ?? null,
        orchestratorPollMinutes(lane),
        orchestratorPollActive(lane) ? 1 : 0,
        lane.orchestratorFilePath ?? '',
        lane.graphPosition ? JSON.stringify(lane.graphPosition) : null,
        lane.stacksBelowPrevious ? 1 : 0,
        lane.autoRunHost ?? '',
        lane.autoRunRemotePaths ? JSON.stringify(lane.autoRunRemotePaths) : null,
        lane.orchestratorHost ?? '',
        nextLaneRulesJson(lane.nextLaneRules)
      ]
    )
  }

  private deleteLaneRow(projectPath: string, laneId: string) {
    this.run('DELETE FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
  }

  private deleteTicketRow(id: string) {
    this.run('DELETE FROM tickets WHERE id = ?', [id])
  }

  private readTicketWithProject(id: string): { ticket: Ticket; projectPath: string } {
    const [row] = this.select('SELECT * FROM tickets WHERE id = ?', [id])
    if (!row) throw new Error(`Ticket ${id} does not exist.`)
    const laneVisits = this.readLaneVisits('ticket_id = ?', [id]).get(id)
    return { ticket: { ...ticketFromRow(row), laneVisits }, projectPath: String(row.project_path) }
  }

  private readLaneVisits(ticketCondition: string, params: SQLInputValue[]): Map<string, LaneVisit[]> {
    const rows = this.select(
      `SELECT ticket_id, lane_id, entered_at, left_at, backfilled FROM ticket_lane_visits
       WHERE ${ticketCondition} ORDER BY entered_at, id`,
      params
    )
    const visitsByTicketId = new Map<string, LaneVisit[]>()
    for (const row of rows) {
      const ticketId = String(row.ticket_id)
      const visit: LaneVisit = {
        laneId: String(row.lane_id),
        enteredAt: String(row.entered_at),
        leftAt: asText(row.left_at),
        backfilled: asBool(row.backfilled) || undefined
      }
      const visits = visitsByTicketId.get(ticketId) ?? []
      visits.push(visit)
      visitsByTicketId.set(ticketId, visits)
    }
    return visitsByTicketId
  }

  private readTicket(id: string): Ticket {
    return this.readTicketWithProject(id).ticket
  }

  private readLane(projectPath: string, laneId: string): SwimLane {
    const [row] = this.select('SELECT * FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
    return laneFromRow(row)
  }

  private readProject(projectPath: string): ProjectRecord {
    const [row] = this.select('SELECT * FROM projects WHERE path = ?', [projectPath])
    if (!row) throw new Error(`Project ${projectPath} does not exist.`)
    return projectFromRow(row)
  }

  // No baseline yet means nothing has been handed out, so nothing can be reverted.
  private patchBaselineBoard(projectPath: string, patch: (board: ProjectBoard) => ProjectBoard) {
    if (!this.baseline) return
    const board = this.baseline.boards?.[projectPath] ?? { lanes: [], tickets: [] }
    const boards = { ...this.baseline.boards, [projectPath]: patch(board) }
    this.baseline = { ...this.baseline, boards }
  }

  private spliceBaselineTicket(projectPath: string, ticket: Ticket) {
    const stored = structuredClone(ticket)
    this.patchBaselineBoard(projectPath, (board) => {
      const exists = board.tickets.some((entry) => entry.id === ticket.id)
      const tickets = exists
        ? board.tickets.map((entry) => (entry.id === ticket.id ? stored : entry))
        : [...board.tickets, stored]
      return { ...board, tickets }
    })
  }

  private spliceBaselineLane(projectPath: string, lane: SwimLane) {
    const stored = structuredClone(lane)
    this.patchBaselineBoard(projectPath, (board) => {
      if (lane.id === UNASSIGNED_LANE_ID) return { ...board, unassignedLane: stored }
      const exists = board.lanes.some((entry) => entry.id === lane.id)
      const lanes = exists
        ? board.lanes.map((entry) => (entry.id === lane.id ? stored : entry))
        : [...board.lanes, stored]
      return { ...board, lanes }
    })
  }

  readSetting(key: string): string | undefined {
    const rows = this.select('SELECT value FROM user_settings WHERE user_id = ? AND key = ?', [this.userId, key])
    return asText(rows[0]?.value)
  }

  private readUserPaths(kind: string): string[] {
    const rows = this.select('SELECT path FROM user_paths WHERE user_id = ? AND kind = ? ORDER BY path', [
      this.userId,
      kind
    ])
    return rows.map((row) => String(row.path))
  }

  private readProjectPaths(kind: string): string[] {
    const rows = this.select('SELECT path FROM project_paths WHERE kind = ? ORDER BY path', [kind])
    return rows.map((row) => String(row.path))
  }

  private readProjects(): ProjectRecord[] {
    const rows = this.select(
      `SELECT projects.* FROM projects
       JOIN project_members ON project_members.project_path = projects.path
       WHERE project_members.user_id = ?
       ORDER BY projects.name`,
      [this.userId]
    )
    return rows.map(projectFromRow)
  }

  private readBoards(): Record<string, ProjectBoard> {
    const visibleProjects = `SELECT project_path FROM project_members WHERE user_id = ?`
    const laneRows = this.select(
      `SELECT * FROM swim_lanes WHERE project_path IN (${visibleProjects}) ORDER BY project_path, position`,
      [this.userId]
    )
    const ticketRows = this.select(
      `SELECT * FROM tickets WHERE project_path IN (${visibleProjects}) ORDER BY number`,
      [this.userId]
    )

    const boards: Record<string, ProjectBoard> = {}
    const boardFor = (projectPath: string): ProjectBoard =>
      (boards[projectPath] ??= { lanes: [], tickets: [] })

    for (const row of laneRows) {
      const board = boardFor(String(row.project_path))
      const lane = laneFromRow(row)
      if (asBool(row.is_unassigned)) board.unassignedLane = lane
      else board.lanes.push(lane)
    }

    const visitsByTicketId = this.readLaneVisits(
      `ticket_id IN (SELECT id FROM tickets WHERE project_path IN (${visibleProjects}))`,
      [this.userId]
    )
    for (const row of ticketRows) {
      const ticket = ticketFromRow(row)
      const laneVisits = visitsByTicketId.get(ticket.id)
      boardFor(String(row.project_path)).tickets.push({ ...ticket, laneVisits })
    }

    const projectsWithLaneLinks = this.select(
      `SELECT DISTINCT project_path FROM swim_lanes WHERE store_entry_id IS NOT NULL AND project_path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of projectsWithLaneLinks) {
      const projectPath = String(row.project_path)
      boardFor(projectPath).laneStoreLinks = this.laneStoreLinksOf(projectPath)
    }

    const projectsWithWorkflows = this.select(
      `SELECT DISTINCT project_path FROM workflows WHERE project_path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of projectsWithWorkflows) {
      const projectPath = String(row.project_path)
      boardFor(projectPath).workflows = this.workflowSummaries(projectPath)
    }
    const activeRows = this.select(
      `SELECT path, active_workflow_id FROM projects WHERE active_workflow_id IS NOT NULL AND path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of activeRows) boardFor(String(row.path)).activeWorkflowId = String(row.active_workflow_id)
    const defaultRows = this.select(
      `SELECT project.path, project.default_workflow_id FROM projects project
       JOIN workflows workflow ON workflow.project_path = project.path AND workflow.id = project.default_workflow_id
       WHERE project.path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of defaultRows) boardFor(String(row.path)).defaultWorkflowId = String(row.default_workflow_id)
    const globalRuleRows = this.select(
      `SELECT path, global_agent_rules_json, global_orchestrator_rules_json FROM projects
       WHERE (global_agent_rules_json IS NOT NULL OR global_orchestrator_rules_json IS NOT NULL) AND path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of globalRuleRows) {
      const board = boardFor(String(row.path))
      board.globalAgentRules = parseJson<string[]>(row.global_agent_rules_json, [])
      board.globalOrchestratorRules = parseJson<string[]>(row.global_orchestrator_rules_json, [])
    }
    const leadPromptRows = this.select(
      `SELECT path, lead_orchestrator_prompt FROM projects WHERE lead_orchestrator_prompt IS NOT NULL AND path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of leadPromptRows) boardFor(String(row.path)).leadOrchestratorPrompt = String(row.lead_orchestrator_prompt)
    const leadColumns = Object.values(LEAD_ORCHESTRATOR_COLUMNS).join(', ')
    const leadSettingsRows = this.select(
      `SELECT path, ${leadColumns} FROM projects WHERE path IN (${visibleProjects})`,
      [this.userId]
    )
    for (const row of leadSettingsRows) {
      const storedBoard = boards[String(row.path)]
      if (storedBoard) storedBoard.leadOrchestratorSettings = leadOrchestratorSettingsFromRow(row)
    }

    return boards
  }

  // Only projects this user is a member of are ever in the baseline, so another
  // member's projects can never be deleted or rewritten by this save.
  private writeChanges(state: Project999State, baseline: Project999State | undefined) {
    this.ensureUser()

    const baselineProjects = keyBy(baseline?.snapshot.projects ?? [], (project) => project.path)
    const keptProjectPaths = new Set(state.snapshot.projects.map((project) => project.path))
    for (const project of state.snapshot.projects) {
      if (!sameRow(project, baselineProjects.get(project.path))) this.writeProjectRow(project)

      // A board left out of the state is untouched, not cleared. Boards hang
      // off projects by foreign key, so boards of unknown projects are skipped.
      const board = state.boards?.[project.path]
      const baselineBoard = baseline?.boards?.[project.path] ?? { lanes: [], tickets: [] }
      if (board) this.writeBoardChanges(project.path, board, baselineBoard)
    }
    // A project this user could see but did not send back has been removed by them.
    for (const projectPath of baselineProjects.keys()) {
      if (!keptProjectPaths.has(projectPath)) this.run('DELETE FROM projects WHERE path = ?', [projectPath])
    }

    const scanDirectories = listChanges(state.scanDirectories, baseline?.scanDirectories ?? [])
    for (const entry of scanDirectories.added) {
      this.run('INSERT OR IGNORE INTO user_paths (user_id, kind, path) VALUES (?, ?, ?)', [
        this.userId,
        PATH_KIND_SCAN,
        entry
      ])
    }
    for (const entry of scanDirectories.removed) {
      this.run('DELETE FROM user_paths WHERE user_id = ? AND kind = ? AND path = ?', [
        this.userId,
        PATH_KIND_SCAN,
        entry
      ])
    }
    this.writeProjectPathChanges(PATH_KIND_HIDDEN, state.hiddenPaths, baseline?.hiddenPaths ?? [])
    this.writeProjectPathChanges(PATH_KIND_THIRD_PARTY, state.thirdPartyPaths, baseline?.thirdPartyPaths ?? [])

    const baselineSettings = baseline ? settingsOf(baseline) : {}
    for (const [key, value] of Object.entries(settingsOf(state))) {
      if (value !== undefined && value !== baselineSettings[key]) this.setSetting(key, value)
    }
  }

  private writeBoardChanges(projectPath: string, board: ProjectBoard, baselineBoard: ProjectBoard) {
    const lanes = positionedLanes(board)
    const baselineLanes = keyBy(positionedLanes(baselineBoard), (entry) => entry.lane.id)
    const keptLaneIds = new Set(lanes.map((entry) => entry.lane.id))
    const changedLanes = lanes.filter((entry) => !sameRow(entry, baselineLanes.get(entry.lane.id)))
    const removedLaneIds = [...baselineLanes.keys()].filter((laneId) => !keptLaneIds.has(laneId))
    for (const entry of changedLanes) this.upsertLaneRow(projectPath, entry.lane, entry.position)
    for (const laneId of removedLaneIds) this.deleteLaneRow(projectPath, laneId)
    const lanesChanged = changedLanes.length > 0 || removedLaneIds.length > 0
    if (lanesChanged) this.autoSaveActiveWorkflow(projectPath)

    const baselineTickets = keyBy(baselineBoard.tickets, (ticket) => ticket.id)
    const keptTicketIds = new Set(board.tickets.map((ticket) => ticket.id))
    for (const ticket of board.tickets) {
      const baselineTicket = baselineTickets.get(ticket.id)
      const savedTicket = withoutLaneVisits(ticket)
      const savedBaselineTicket = baselineTicket && withoutLaneVisits(baselineTicket)
      if (!sameRow(savedTicket, savedBaselineTicket)) this.writeTicketRow(projectPath, ticket, baselineTicket)
    }
    for (const ticketId of baselineTickets.keys()) {
      if (!keptTicketIds.has(ticketId)) this.deleteTicketRow(ticketId)
    }
  }

  // Field-level: only the fields this save changed relative to the baseline are
  // laid over the row as it stands now. Another writer's change to a different
  // field of the same ticket (a CLI lane move, say) survives the save.
  private writeTicketRow(projectPath: string, ticket: Ticket, baselineTicket: Ticket | undefined) {
    const [currentRow] = this.select('SELECT * FROM tickets WHERE id = ?', [ticket.id])
    if (currentRow) {
      const savedTicket = withoutLaneVisits(ticket)
      const savedBaselineTicket = baselineTicket && withoutLaneVisits(baselineTicket)
      const editedFields = savedBaselineTicket ? changedFields(savedTicket, savedBaselineTicket) : savedTicket
      const merged = { ...ticketFromRow(currentRow), ...editedFields }
      this.updateTicketRow(projectPath, merged)
      return
    }
    // The renderer numbers a new ticket from its own copy of the board, and
    // another writer may have used that number since. Take the next free one.
    const numberTaken =
      this.select('SELECT 1 FROM tickets WHERE project_path = ? AND number = ?', [projectPath, ticket.number])
        .length > 0
    const number = numberTaken ? this.nextTicketNumber(projectPath) : ticket.number
    this.insertTicketRow(projectPath, { ...ticket, number })
  }

  private nextTicketNumber(projectPath: string): number {
    const [row] = this.select('SELECT COALESCE(MAX(number), 0) + 1 AS next FROM tickets WHERE project_path = ?', [
      projectPath
    ])
    return Number(row.next)
  }

  // sql.js never actually enforced foreign keys, so existing boards can assign
  // tickets to users with no users row. Give them one rather than fail the write.
  private ensureAssignee(ticket: Ticket) {
    if (!ticket.assigneeId) return
    this.run('INSERT OR IGNORE INTO users (id, name, created_at) VALUES (?, ?, ?)', [
      ticket.assigneeId,
      ticket.assigneeId,
      new Date().toISOString()
    ])
  }

  private laneFullAuto(projectPath: string, laneId: string): boolean {
    const [lane] = this.select('SELECT full_auto FROM swim_lanes WHERE project_path = ? AND id = ?', [projectPath, laneId])
    return asBool(lane?.full_auto)
  }

  private insertTicketRow(projectPath: string, ticket: Ticket) {
    this.ensureAssignee(ticket)
    const fullAuto = ticket.fullAuto ?? this.laneFullAuto(projectPath, ticket.laneId)
    const ticketWithFullAuto = { ...ticket, fullAuto }
    this.run(
      `INSERT INTO tickets (
         project_path, lane_id, assignee_id, number, title, description, created_at, updated_at,
         branch_name, labels_json, checklist_json, agent_run_json, external_id, external_url,
         worktree_path, pull_request_url, pull_request_state, pull_request_merged_at, full_auto, external_links_json, move_to_lane_id, version,
         agent_id, model, images_json, move_rules, move_rules_passed_lane_id, ready_lane_id,
         lane_position, lane_position_lane_id, machine, next_lane_rules_json, id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...ticketValues(projectPath, ticketWithFullAuto), ticket.id]
    )
  }

  private updateTicketRow(projectPath: string, ticket: Ticket) {
    this.ensureAssignee(ticket)
    this.run(
      `UPDATE tickets SET
         project_path = ?, lane_id = ?, assignee_id = ?, number = ?, title = ?, description = ?,
         created_at = ?, updated_at = ?, branch_name = ?, labels_json = ?, checklist_json = ?,
         agent_run_json = ?, external_id = ?, external_url = ?, worktree_path = ?, pull_request_url = ?,
         pull_request_state = ?, pull_request_merged_at = ?, full_auto = ?, external_links_json = ?, move_to_lane_id = ?,
         version = ?, agent_id = ?, model = ?, images_json = ?, move_rules = ?,
         move_rules_passed_lane_id = ?, ready_lane_id = ?, lane_position = ?, lane_position_lane_id = ?, machine = ?,
         next_lane_rules_json = ?
       WHERE id = ?`,
      [...ticketValues(projectPath, ticket), ticket.id]
    )
  }

  // Upserted, never delete-then-insert: the row may already exist because
  // another member created it, and their membership must survive this write.
  private writeProjectRow(project: ProjectRecord) {
    this.run(
      `INSERT INTO projects (
         path, name, status, priority, notes, source, package_manager, github_url,
         github_json, has_git, has_package_json, has_readme, last_modified_at, last_scanned_at,
         archived
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET
         name = excluded.name, status = excluded.status, priority = excluded.priority,
         notes = excluded.notes, source = excluded.source,
         package_manager = excluded.package_manager, github_url = excluded.github_url,
         github_json = excluded.github_json, has_git = excluded.has_git,
         has_package_json = excluded.has_package_json, has_readme = excluded.has_readme,
         last_modified_at = excluded.last_modified_at, last_scanned_at = excluded.last_scanned_at,
         archived = excluded.archived`,
      [
        project.path,
        project.name,
        project.status,
        project.priority,
        project.notes,
        project.source,
        project.packageManager ?? null,
        project.githubUrl ?? null,
        jsonOrNull(project.github),
        project.hasGit ? 1 : 0,
        project.hasPackageJson ? 1 : 0,
        project.hasReadme ? 1 : 0,
        project.lastModifiedAt ?? null,
        project.lastScannedAt,
        project.archived ? 1 : 0
      ]
    )
    // Scanning a project is what grants the scanner access to it.
    this.run('INSERT OR IGNORE INTO project_members (project_path, user_id, joined_at) VALUES (?, ?, ?)', [
      project.path,
      this.userId,
      new Date().toISOString()
    ])
  }

  private writeProjectPathChanges(kind: string, next: string[], previous: string[]) {
    const { added, removed } = listChanges(next, previous)
    for (const entry of added) this.run('INSERT OR IGNORE INTO project_paths (kind, path) VALUES (?, ?)', [kind, entry])
    for (const entry of removed) this.run('DELETE FROM project_paths WHERE kind = ? AND path = ?', [kind, entry])
  }
}
