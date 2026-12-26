import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CURRENT_ORCHESTRATOR_DEFAULT_PROMPT,
  createSeedState,
  legacyLaneTemplate,
  UNASSIGNED_LANE_ID,
  updateLaneInBoard,
  type Project999State
} from '../../src/shared/projectTypes.js'
import { SCHEMA_SQL } from './schema.js'
import {
  isSnapshotFileName,
  LEGACY_BACKUP_FILE_NAME,
  SNAPSHOT_RETENTION_COUNT,
  SNAPSHOTS_DIRECTORY_NAME
} from './snapshots.js'
import { DATABASE_FILE_NAME, StateRepository, type LanePrompts, type WorkflowPromptFiles } from './stateRepository.js'

const createdUserDataPaths: string[] = []

const workflowIdNamed = (state: Project999State, projectPath: string, name: string) =>
  state.boards?.[projectPath]?.workflows?.find((workflow) => workflow.name === name)?.id ?? ''

const switchToNamed = (repository: StateRepository, projectPath: string, name: string, state: Project999State) =>
  repository.activateWorkflow(projectPath, workflowIdNamed(state, projectPath, name))

const cloneAndSwitch = (repository: StateRepository, projectPath: string, name: string) =>
  switchToNamed(repository, projectPath, name, repository.cloneWorkflow(projectPath, name))

const createAndSwitch = (repository: StateRepository, projectPath: string, name: string) =>
  switchToNamed(repository, projectPath, name, repository.createEmptyWorkflow(projectPath, name))

const freshUserDataPath = () => {
  const userDataPath = mkdtempSync(path.join(tmpdir(), 'project999-test-'))
  createdUserDataPaths.push(userDataPath)
  return userDataPath
}

afterEach(() => {
  for (const userDataPath of createdUserDataPaths.splice(0)) {
    rmSync(userDataPath, { recursive: true, force: true })
  }
})

const stateWithBoard = (): Project999State => {
  const seed = createSeedState()
  const projectPath = seed.snapshot.projects[0].path
  return {
    ...seed,
    scanDirectories: ['/Users/example/Projects'],
    hiddenPaths: ['/Users/example/Projects/secret'],
    thirdPartyPaths: [],
    boards: {
      [projectPath]: {
        lanes: [
          { id: 'idea', name: 'Idea', agentPrompt: 'Sketch it.', agentFilePath: '' },
          { id: 'prd', name: 'PRD', agentPrompt: '', agentFilePath: '/tmp/prd.md', outputTarget: 'docs/prd/', orchestratorPrompt: 'Poll every 2 minutes.', orchestratorFilePath: 'docs/orch.md', currentAgentOrchestratorPrompt: 'Watch {{tickets}}', autoRunAgentId: 'codex', autoRunTerminalId: 'iterm2', autoRunWorktrees: false, fullAuto: true, agentSetsVersion: true, autoRunModel: 'opus', orchestratorAgentId: 'codex', orchestratorModel: 'gpt-5-mini', orchestratorPollMinutes: 5, orchestratorPollActive: false }
        ],
        unassignedLane: {
          id: UNASSIGNED_LANE_ID,
          name: 'No status',
          agentPrompt: 'Triage this.',
          agentFilePath: ''
        },
        tickets: [
          {
            id: 'ticket-a',
            number: 1,
            laneId: 'idea',
            title: 'A',
            description: 'body',
            createdAt: '2026-01-01T00:00:00.000Z',
            labels: ['bug'],
            checklist: [{ text: 'step', done: true }],
            externalId: 'github:7',
            externalUrl: 'https://github.com/o/r/issues/7',
            branchName: 'feat/a',
            worktreePath: '/code/app-a',
            pullRequestUrl: 'https://github.com/o/r/pull/8',
            pullRequestState: 'merged',
            pullRequestMergedAt: '2026-01-04T00:00:00Z',
            fullAuto: true,
            externalLinks: ['https://figma.com/f', 'https://slack.com/t'],
            images: ['/data/attachments/t/a.png'],
            moveToLaneId: 'prd',
            version: '1.4.0-rc.1',
            agentId: 'codex',
            model: 'gpt-5'
          },
          {
            id: 'ticket-b',
            number: 2,
            laneId: UNASSIGNED_LANE_ID,
            title: 'B',
            description: '',
            createdAt: '2026-01-02T00:00:00.000Z',
            assigneeId: 'local',
            agentRun: { at: '2026-01-03T00:00:00.000Z', laneId: 'idea', output: 'done', succeeded: true }
          }
        ]
      }
    }
  }
}

const seededRepository = (userDataPath: string) => {
  const repository = new StateRepository(userDataPath)
  const saved = repository.saveState(stateWithBoard())
  return { repository, projectPath: saved.snapshot.projects[0].path }
}

const LEGACY_DEFAULT_COLUMN = 'default_agent_orchestrator_prompt'

type LegacySavedDefault = { laneId: string; currentPrompt: string; savedDefault: string }

const asSchemaVersion8 = (userDataPath: string, savedDefaults: LegacySavedDefault[]) => {
  const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
  database.exec(`ALTER TABLE swim_lanes ADD COLUMN ${LEGACY_DEFAULT_COLUMN} TEXT NOT NULL DEFAULT ''`)
  const setLanePrompts = database.prepare(
    `UPDATE swim_lanes SET current_agent_orchestrator_prompt = ?, ${LEGACY_DEFAULT_COLUMN} = ? WHERE id = ?`
  )
  for (const { laneId, currentPrompt, savedDefault } of savedDefaults) setLanePrompts.run(currentPrompt, savedDefault, laneId)
  database.exec(`UPDATE schema_meta SET version = 8; DELETE FROM user_settings WHERE key = '${LEGACY_DEFAULT_COLUMN}'`)
  database.close()
}

const reopenedBoard = (userDataPath: string, projectPath: string) =>
  new StateRepository(userDataPath).getState().boards![projectPath]

describe('StateRepository', () => {
  let userDataPath: string

  beforeEach(() => {
    userDataPath = freshUserDataPath()
  })

  it('keeps a write from another window when this window saves its stale state', () => {
    const { repository: windowA, projectPath } = seededRepository(userDataPath)
    const windowB = new StateRepository(userDataPath)
    const stateA = windowA.getState()
    const stateB = windowB.getState()

    const ticketsOf = (state: Project999State) => state.boards![projectPath].tickets
    const movedTicket = (state: Project999State) => ticketsOf(state).map((ticket) => (ticket.id === 'ticket-a' ? { ...ticket, laneId: 'prd' } : ticket))
    const retitledTicket = (state: Project999State) => ticketsOf(state).map((ticket) => (ticket.id === 'ticket-b' ? { ...ticket, title: 'B renamed' } : ticket))
    const withTickets = (state: Project999State, tickets: ReturnType<typeof ticketsOf>) => ({
      ...state,
      boards: { ...state.boards, [projectPath]: { ...state.boards![projectPath], tickets } }
    })

    windowA.saveState(withTickets(stateA, movedTicket(stateA)))
    expect(windowB.hasExternalChanges()).toBe(true)
    windowB.saveState(withTickets(stateB, retitledTicket(stateB)))

    const reloadedTickets = ticketsOf(new StateRepository(userDataPath).getState())
    expect(reloadedTickets.find((ticket) => ticket.id === 'ticket-a')?.laneId).toBe('prd')
    expect(reloadedTickets.find((ticket) => ticket.id === 'ticket-b')?.title).toBe('B renamed')
    windowA.close()
    windowB.close()
  })

  describe('ticket Full auto', () => {
    const newTicket = (id: string, laneId: string, fullAuto?: boolean) => ({
      id,
      laneId,
      title: id,
      description: '',
      createdAt: '2026-01-05T00:00:00.000Z',
      ...(fullAuto === undefined ? {} : { fullAuto })
    })
    const LANE_ON = 'prd'
    const LANE_OFF = 'idea'

    it.each([
      [LANE_ON, true],
      [LANE_OFF, false],
      [UNASSIGNED_LANE_ID, false],
      ['lane-without-a-row', false]
    ])('starts a ticket created in %s with Full auto %s', (laneId, expectedFullAuto) => {
      const { repository, projectPath } = seededRepository(userDataPath)
      expect(repository.createTicket(projectPath, newTicket('new', laneId)).fullAuto).toBe(expectedFullAuto)
    })

    it('copies the lane value on a whole-state save too', () => {
      const { repository, projectPath } = seededRepository(userDataPath)
      const state = repository.getState()
      state.boards![projectPath].tickets.push({ ...newTicket('saved', LANE_ON), number: 3 })
      const savedTickets = repository.saveState(state).boards![projectPath].tickets
      expect(savedTickets.find((ticket) => ticket.id === 'saved')?.fullAuto).toBe(true)
    })

    it('keeps an explicit value that differs from the lane through a move, a lane toggle and a reopen', () => {
      const { repository, projectPath } = seededRepository(userDataPath)
      repository.createTicket(projectPath, newTicket('off-in-on', LANE_ON, false))
      repository.createTicket(projectPath, newTicket('on-in-off', LANE_OFF, true))
      const reopenedFullAuto = (ticketId: string) =>
        reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === ticketId)?.fullAuto
      const expectBothOverridesKept = () => {
        expect(reopenedFullAuto('off-in-on')).toBe(false)
        expect(reopenedFullAuto('on-in-off')).toBe(true)
      }
      expectBothOverridesKept()

      repository.updateSwimLane(projectPath, LANE_ON, { fullAuto: false })
      repository.updateSwimLane(projectPath, LANE_ON, { fullAuto: true })
      expectBothOverridesKept()

      repository.updateTicket('off-in-on', { laneId: LANE_OFF })
      repository.updateTicket('on-in-off', { laneId: LANE_ON })
      expectBothOverridesKept()
    })

    it('gives new tickets the latest lane value and leaves earlier ones alone', () => {
      const { repository, projectPath } = seededRepository(userDataPath)
      const beforeToggle = repository.createTicket(projectPath, newTicket('before', LANE_OFF))
      repository.updateSwimLane(projectPath, LANE_OFF, { fullAuto: true })
      const afterToggle = repository.createTicket(projectPath, newTicket('after', LANE_OFF))
      expect([beforeToggle.fullAuto, afterToggle.fullAuto]).toEqual([false, true])
      const storedBefore = reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === 'before')
      expect(storedBefore?.fullAuto).toBe(false)
    })

    it('changes only the toggled ticket', () => {
      const { repository, projectPath } = seededRepository(userDataPath)
      repository.createTicket(projectPath, newTicket('toggled', LANE_ON))
      repository.createTicket(projectPath, newTicket('neighbour', LANE_ON))
      repository.updateTicket('toggled', { fullAuto: false })
      const board = reopenedBoard(userDataPath, projectPath)
      const fullAutoOf = (ticketId: string) => board.tickets.find((ticket) => ticket.id === ticketId)?.fullAuto
      expect([fullAutoOf('toggled'), fullAutoOf('neighbour')]).toEqual([false, true])
      expect(board.lanes.find((lane) => lane.id === LANE_ON)?.fullAuto).toBe(true)
    })
  })

  it('round-trips a board through the normalized tables', () => {
    const repository = new StateRepository(userDataPath)
    const saved = repository.saveState(stateWithBoard())
    const loaded = new StateRepository(userDataPath).getState()

    const projectPath = saved.snapshot.projects[0].path
    const board = loaded.boards?.[projectPath]
    expect(board?.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
    expect(board?.lanes[1].agentFilePath).toBe('/tmp/prd.md')
    expect(board?.lanes[1].outputTarget).toBe('docs/prd/')
    expect(board?.lanes[1].orchestratorPrompt).toBe('Poll every 2 minutes.')
    expect(board?.lanes[0].orchestratorPrompt).toBe('')
    expect(board?.lanes[1].orchestratorFilePath).toBe('docs/orch.md')
    expect(board?.lanes[0].orchestratorFilePath).toBe('')
    expect(board?.lanes[1].currentAgentOrchestratorPrompt).toBe('Watch {{tickets}}')
    expect(board?.lanes[0].currentAgentOrchestratorPrompt).toBe('')
    expect(board?.lanes[1].autoRunAgentId).toBe('codex')
    expect(board?.lanes[1].autoRunTerminalId).toBe('iterm2')
    expect(board?.lanes[0].autoRunAgentId).toBeUndefined()
    expect(board?.lanes[1].autoRunWorktrees).toBe(false)
    expect(board?.lanes[0].autoRunWorktrees).toBe(true)
    expect(board?.lanes[1].fullAuto).toBe(true)
    expect(board?.lanes[0].fullAuto).toBe(false)
    expect(board?.lanes[1].agentSetsVersion).toBe(true)
    expect(board?.lanes[0].agentSetsVersion).toBe(false)
    expect(board?.lanes[1]).toMatchObject({ orchestratorPollMinutes: 5, orchestratorPollActive: false })
    expect(board?.lanes[0]).toMatchObject({ orchestratorPollMinutes: 2, orchestratorPollActive: true })
    expect(board?.tickets[0].version).toBe('1.4.0-rc.1')
    expect(board?.tickets[1].version).toBeUndefined()
    expect(board?.tickets[0].fullAuto).toBe(true)
    expect(board?.tickets[1].fullAuto).toBe(false)
    expect(board?.unassignedLane?.agentPrompt).toBe('Triage this.')
    expect(board?.tickets.map((ticket) => ticket.number)).toEqual([1, 2])
    expect(board?.tickets[0].labels).toEqual(['bug'])
    expect(board?.tickets[0].checklist).toEqual([{ text: 'step', done: true }])
    expect(board?.tickets[0].externalId).toBe('github:7')
    expect(board?.tickets[0].branchName).toBe('feat/a')
    expect(board?.tickets[0].worktreePath).toBe('/code/app-a')
    expect(board?.tickets[0].pullRequestUrl).toBe('https://github.com/o/r/pull/8')
    expect(board?.tickets[0].pullRequestState).toBe('merged')
    expect(board?.tickets[0].pullRequestMergedAt).toBe('2026-01-04T00:00:00Z')
    expect(board?.tickets[1].pullRequestState).toBeUndefined()
    expect(board?.tickets[1].worktreePath).toBeUndefined()
    expect(board?.tickets[0].externalLinks).toEqual(['https://figma.com/f', 'https://slack.com/t'])
    expect(board?.tickets[1].externalLinks).toBeUndefined()
    expect(board?.tickets[0].images).toEqual(['/data/attachments/t/a.png'])
    expect(board?.tickets[1].images).toBeUndefined()
    expect(board?.tickets[1].laneId).toBe(UNASSIGNED_LANE_ID)
    expect(loaded.scanDirectories).toEqual(['/Users/example/Projects'])
    expect(loaded.userId).toBe('local')
    expect(loaded.users).toEqual([{ id: 'local', name: 'Local' }])
    expect(board?.tickets[1].assigneeId).toBe('local')
    expect(board?.tickets[0].assigneeId).toBeUndefined()
    expect(board?.tickets[1].agentRun?.succeeded).toBe(true)
    expect(board?.tickets[0].moveToLaneId).toBe('prd')
    expect(board?.tickets[1].moveToLaneId).toBeUndefined()
  })

  it('adds ticket columns missing from a database created before they existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN worktree_path')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN pull_request_url')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN pull_request_state')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN pull_request_merged_at')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN move_to_lane_id')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN move_on_complete')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const migratedTicket = state.boards![projectPath].tickets[0]
    migratedTicket.worktreePath = '/code/app-a'
    migratedTicket.pullRequestUrl = 'https://github.com/o/r/pull/8'
    migratedTicket.pullRequestState = 'open'
    migratedTicket.pullRequestMergedAt = undefined
    migratedTicket.moveToLaneId = 'prd'
    repository.saveState(state)

    const reopenedTicket = reopenedBoard(userDataPath, projectPath).tickets[0]
    expect(reopenedTicket.worktreePath).toBe('/code/app-a')
    expect(reopenedTicket.pullRequestUrl).toBe('https://github.com/o/r/pull/8')
    expect(reopenedTicket).toMatchObject({ moveToLaneId: 'prd' })
    expect(reopenedTicket.pullRequestState).toBe('open')
    expect(reopenedTicket.pullRequestMergedAt).toBeUndefined()
  })

  it('adds the move rules columns to a database created before they existed, and round-trips them', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN move_rules')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN move_rules_passed_lane_id')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN ready_lane_id')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const migratedTicket = state.boards![projectPath].tickets[0]
    expect(migratedTicket).toMatchObject({ moveRules: undefined, moveRulesPassedLaneId: undefined, readyLaneId: undefined })
    const moveFields = { moveRules: '- PR merged', moveRulesPassedLaneId: 'prd', readyLaneId: 'prd' }
    Object.assign(migratedTicket, moveFields)
    repository.saveState(state)

    expect(reopenedBoard(userDataPath, projectPath).tickets[0]).toMatchObject(moveFields)
  })

  it('adds the lane position columns to an older database, keeping the board in number order', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('DROP TRIGGER tickets_lane_position_on_move')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN lane_position')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN lane_position_lane_id')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const tickets = state.boards![projectPath].tickets
    expect(tickets.map((ticket) => ticket.number)).toEqual([1, 2])
    expect(tickets[0]).toMatchObject({ lanePosition: undefined, lanePositionLaneId: undefined })
    Object.assign(tickets[0], { lanePosition: 1, lanePositionLaneId: 'idea' })
    repository.saveState(state)

    expect(reopenedBoard(userDataPath, projectPath).tickets[0]).toMatchObject({ lanePosition: 1, lanePositionLaneId: 'idea' })
  })

  it('clears a lane position when anything but a drag moves the ticket', () => {
    const { repository, projectPath } = seededRepository(userDataPath)
    const state = repository.getState()
    Object.assign(state.boards![projectPath].tickets[0], { lanePosition: 2, lanePositionLaneId: 'idea' })
    repository.saveState(state)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const positionOf = () =>
      database.prepare("SELECT lane_position, lane_position_lane_id FROM tickets WHERE id = 'ticket-a'").get()

    database.exec("UPDATE tickets SET lane_id = 'prd', lane_position = 1, lane_position_lane_id = 'prd' WHERE id = 'ticket-a'")
    expect(positionOf()).toEqual({ lane_position: 1, lane_position_lane_id: 'prd' })

    database.exec("UPDATE tickets SET lane_id = 'idea' WHERE id = 'ticket-a'")
    expect(positionOf()).toEqual({ lane_position: null, lane_position_lane_id: null })
    database.close()
  })

  it('adds the version columns to a database created before they existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN version')
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN agent_sets_version')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const board = state.boards![projectPath]
    expect(board.tickets[0].version).toBeUndefined()
    expect(board.lanes[1].agentSetsVersion).toBe(false)
    board.tickets[0].version = '2.0.0'
    board.lanes[1].agentSetsVersion = true
    repository.saveState(state)

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.tickets[0].version).toBe('2.0.0')
    expect(reopened.lanes[1].agentSetsVersion).toBe(true)
  })

  it('gives lanes the default orchestrator poll in a database created before it existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN orchestrator_poll_minutes')
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN orchestrator_poll_active')
    olderDatabase.close()

    const lanes = new StateRepository(userDataPath).getState().boards![projectPath].lanes
    for (const lane of lanes) {
      expect(lane).toMatchObject({ orchestratorPollMinutes: 2, orchestratorPollActive: true })
    }
  })

  it('adds the next lane column to a database created before it existed, then round-trips it', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN next_lane_id')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const board = state.boards![projectPath]
    expect(board.lanes.map((lane) => lane.nextLaneId)).toEqual(board.lanes.map(() => undefined))
    board.lanes[0].nextLaneId = board.lanes[1].id
    repository.saveState(state)

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.lanes[0].nextLaneId).toBe(board.lanes[1].id)
    expect(reopened.lanes[1].nextLaneId).toBeUndefined()
  })

  it('adds the graph position column to a database created before it existed, then round-trips it', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN graph_position_json')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const board = repository.getState().boards![projectPath]
    expect(board.lanes.map((lane) => lane.graphPosition)).toEqual(board.lanes.map(() => undefined))
    const movedLaneId = board.lanes[0].id
    repository.updateSwimLane(projectPath, movedLaneId, { graphPosition: { x: 310, y: 140 } })

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.lanes[0].graphPosition).toEqual({ x: 310, y: 140 })
    expect(reopened.lanes[1].graphPosition).toBeUndefined()

    new StateRepository(userDataPath).updateSwimLane(projectPath, movedLaneId, { graphPosition: null })
    expect(reopenedBoard(userDataPath, projectPath).lanes[0].graphPosition).toBeUndefined()
  })

  it('adds the Auto Run machine columns to an older database, defaulting to Local, then round-trips them', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN auto_run_host')
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN auto_run_remote_paths_json')
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN orchestrator_host')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const board = repository.getState().boards![projectPath]
    expect(board.lanes.map((lane) => lane.autoRunHost)).toEqual(board.lanes.map(() => undefined))
    expect(board.lanes.map((lane) => lane.orchestratorHost)).toEqual(board.lanes.map(() => undefined))
    const laneId = board.lanes[0].id
    const machines = { autoRunHost: 'box', orchestratorHost: 'vps', autoRunRemotePaths: { box: '~/code/app', vps: '/srv/app' } }
    repository.updateSwimLane(projectPath, laneId, machines)

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.lanes[0]).toMatchObject(machines)
    expect(reopened.lanes[1].autoRunRemotePaths).toBeUndefined()

    new StateRepository(userDataPath).updateSwimLane(projectPath, laneId, { autoRunHost: '', orchestratorHost: '' })
    expect(reopenedBoard(userDataPath, projectPath).lanes[0]).toMatchObject({ autoRunHost: undefined, orchestratorHost: undefined })
  })

  it("adds the ticket's machine column to an older database, defaulting to the lane's machine, then round-trips it", () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN machine')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const [ticket] = repository.getState().boards![projectPath].tickets
    expect(ticket.machine).toBeUndefined()
    repository.updateTicket(ticket.id, { machine: 'saved:m1' })
    expect(reopenedBoard(userDataPath, projectPath).tickets[0].machine).toBe('saved:m1')

    new StateRepository(userDataPath).updateTicket(ticket.id, { machine: 'local' })
    expect(reopenedBoard(userDataPath, projectPath).tickets[0].machine).toBe('local')
  })

  it('keeps machine settings across a reopen and a full state save', () => {
    seededRepository(userDataPath)
    const repository = new StateRepository(userDataPath)
    repository.setSetting('machines', '[{"id":"m1","name":"Box","host":"b"}]')
    repository.saveState(repository.getState())
    expect(new StateRepository(userDataPath).readSetting('machines')).toBe('[{"id":"m1","name":"Box","host":"b"}]')
  })

  it('adds the stacking column to a database created before it existed, defaulting every lane to its own column', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN stacks_below_previous')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const board = repository.getState().boards![projectPath]
    expect(board.lanes.every((lane) => lane.stacksBelowPrevious === false)).toBe(true)
    const stackedLaneId = board.lanes[1].id
    repository.updateSwimLane(projectPath, stackedLaneId, { stacksBelowPrevious: true })

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.lanes[1].stacksBelowPrevious).toBe(true)
    expect(reopened.lanes[0].stacksBelowPrevious).toBe(false)
  })

  it('adds the agent model columns to a database created before they existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    for (const column of ['auto_run_model', 'orchestrator_agent_id', 'orchestrator_model']) {
      olderDatabase.exec(`ALTER TABLE swim_lanes DROP COLUMN ${column}`)
    }
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN agent_id')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN model')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const board = state.boards![projectPath]
    expect(board.lanes[1]).toMatchObject({ autoRunModel: undefined, orchestratorAgentId: undefined, orchestratorModel: undefined })
    expect(board.tickets[0]).toMatchObject({ agentId: undefined, model: undefined })
    board.lanes[1].orchestratorAgentId = 'opencode'
    board.tickets[0].agentId = 'codex'
    board.tickets[0].model = 'gpt-5'
    repository.saveState(state)

    const reopened = reopenedBoard(userDataPath, projectPath)
    expect(reopened.lanes[1].orchestratorAgentId).toBe('opencode')
    expect(reopened.tickets[0]).toMatchObject({ agentId: 'codex', model: 'gpt-5' })
  })

  it('loads tickets with no images from a database created before images existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN images_json')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const migratedTicket = state.boards![projectPath].tickets[0]
    expect(migratedTicket.images).toBeUndefined()
    migratedTicket.images = ['/data/attachments/t/a.png']
    repository.saveState(state)

    expect(reopenedBoard(userDataPath, projectPath).tickets[0].images).toEqual(['/data/attachments/t/a.png'])
  })

  it('loads tickets with no links from a database created before external links existed', () => {
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN external_links_json')
    olderDatabase.close()

    const repository = new StateRepository(userDataPath)
    const state = repository.getState()
    const migratedTicket = state.boards![projectPath].tickets[0]
    expect(migratedTicket.externalLinks).toBeUndefined()
    migratedTicket.externalLinks = ['https://a.dev']
    repository.saveState(state)

    expect(reopenedBoard(userDataPath, projectPath).tickets[0].externalLinks).toEqual(['https://a.dev'])
  })

  it('removes lanes, tickets and paths the saved state no longer has', () => {
    const { repository, projectPath } = seededRepository(userDataPath)
    const state = repository.getState()
    const board = state.boards![projectPath]
    board.lanes = board.lanes.filter((lane) => lane.id !== 'prd')
    board.tickets = board.tickets.filter((ticket) => ticket.id !== 'ticket-b')
    repository.saveState({ ...state, hiddenPaths: [] })

    const reopened = new StateRepository(userDataPath).getState()
    expect(reopened.boards![projectPath].lanes.map((lane) => lane.id)).toEqual(['idea'])
    expect(reopened.boards![projectPath].tickets.map((ticket) => ticket.id)).toEqual(['ticket-a'])
    expect(reopened.hiddenPaths).toEqual([])
  })
})

describe('row-level writes', () => {
  it('creates, updates, moves and deletes a single ticket', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)

    const created = repository.createTicket(projectPath, {
      id: 'ticket-c',
      laneId: 'idea',
      title: 'C',
      description: '',
      createdAt: '2026-01-03T00:00:00.000Z'
    })
    expect(created.number).toBe(3)

    repository.updateTicket('ticket-c', { title: 'C, retitled', labels: ['ui'] })
    repository.updateTicket('ticket-c', { laneId: 'prd' })
    const afterEdit = reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === 'ticket-c')
    expect(afterEdit).toMatchObject({ number: 3, title: 'C, retitled', labels: ['ui'], laneId: 'prd' })

    repository.deleteTicket('ticket-c')
    const remainingIds = reopenedBoard(userDataPath, projectPath).tickets.map((ticket) => ticket.id)
    expect(remainingIds).toEqual(['ticket-a', 'ticket-b'])
  })

  it('creates, updates, reorders and deletes a swim lane', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)

    const created = repository.createSwimLane(projectPath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.updateSwimLane(projectPath, 'idea', { name: 'Ideas', autoRunModel: null })
    repository.reorderSwimLanes(projectPath, ['qa', 'idea', 'prd'])
    repository.deleteSwimLane(projectPath, 'prd')

    expect(created).toMatchObject({ id: 'qa', name: 'QA' })
    const lanes = reopenedBoard(userDataPath, projectPath).lanes
    expect(lanes.map((lane) => [lane.id, lane.name])).toEqual([['qa', 'QA'], ['idea', 'Ideas']])
  })

  describe('lane text saved per workflow (#308)', () => {
    const laneText = (label: string) => ({
      agentPrompt: `${label} agent`,
      currentAgentOrchestratorPrompt: `${label} orchestrator`,
      agentFilePath: `/${label}/agent.md`,
      orchestratorFilePath: `/${label}/orchestrator.md`
    })
    const setUpCopy = () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath } = seededRepository(userDataPath)
      const copyId = workflowIdNamed(repository.cloneWorkflow(projectPath, 'Copy'), projectPath, 'Copy')
      const ideaLane = () => reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')
      return { userDataPath, repository, projectPath, copyId, ideaLane }
    }

    it("keeps each workflow's saved text across A → B → A → B", () => {
      const { repository, projectPath, copyId, ideaLane } = setUpCopy()
      repository.updateSwimLane(projectPath, 'idea', laneText('A'))
      repository.activateWorkflow(projectPath, copyId)
      repository.updateSwimLane(projectPath, 'idea', laneText('B'))
      repository.activateWorkflow(projectPath, 'default')
      expect(ideaLane()).toMatchObject(laneText('A'))
      repository.activateWorkflow(projectPath, copyId)
      expect(ideaLane()).toMatchObject(laneText('B'))
    })

    it("saves to an inactive workflow without touching the board's lanes", () => {
      const { repository, projectPath, copyId, ideaLane } = setUpCopy()
      repository.activateWorkflow(projectPath, copyId)
      const copyLaneBefore = ideaLane()
      const written = repository.updateWorkflowLane(projectPath, 'default', 'idea', laneText('A'))
      expect(written).toBeNull()
      expect(ideaLane()).toEqual(copyLaneBefore)
      repository.activateWorkflow(projectPath, 'default')
      expect(ideaLane()).toMatchObject(laneText('A'))
      repository.activateWorkflow(projectPath, copyId)
      expect(ideaLane()).toEqual(copyLaneBefore)
    })

    it('saves to the board when the named workflow is the active one', () => {
      const { repository, projectPath, ideaLane } = setUpCopy()
      repository.updateWorkflowLane(projectPath, 'default', 'idea', { ...laneText('A'), fullAuto: true })
      expect(ideaLane()).toMatchObject({ ...laneText('A'), fullAuto: true })
    })

    it('saves No status text to an inactive workflow that never configured it', () => {
      const { userDataPath, repository, projectPath, copyId } = setUpCopy()
      repository.activateWorkflow(projectPath, copyId)
      const freshNoStatusLane = repository.updateSwimLane(projectPath, UNASSIGNED_LANE_ID, { agentPrompt: '' })
      repository.updateWorkflowLane(projectPath, 'default', UNASSIGNED_LANE_ID, { agentPrompt: 'Triage.' })
      repository.activateWorkflow(projectPath, 'default')
      const board = reopenedBoard(userDataPath, projectPath)
      expect(board.unassignedLane).toEqual({ ...freshNoStatusLane, agentPrompt: 'Triage.' })
      expect(board.lanes.map((lane) => lane.id)).not.toContain(UNASSIGNED_LANE_ID)
    })

    it('refuses a missing workflow, a missing lane and any other field, changing nothing', () => {
      const { userDataPath, repository, projectPath, copyId } = setUpCopy()
      const boardBefore = reopenedBoard(userDataPath, projectPath)
      const save = (workflowId: string, laneId: string, patch: object) => () =>
        repository.updateWorkflowLane(projectPath, workflowId, laneId, patch)
      expect(save('gone', 'idea', laneText('A'))).toThrow('Workflow gone does not exist.')
      expect(save(copyId, 'gone', laneText('A'))).toThrow('Lane gone does not exist.')
      expect(save('default', 'gone', laneText('A'))).toThrow('Lane gone does not exist.')
      expect(save(copyId, 'idea', { name: 'Ideas' })).toThrow('Lane field "name" can\'t be changed')
      expect(reopenedBoard(userDataPath, projectPath)).toEqual(boardBefore)
    })
  })

  it("keeps a lane's machines across workflow swaps", () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const hotfixId = cloneAndSwitch(repository, projectPath, 'Hotfix').boards?.[projectPath].activeWorkflowId ?? ''
    repository.activateWorkflow(projectPath, 'default')
    const machines = { autoRunHost: 'pc', orchestratorHost: 'vps', autoRunRemotePaths: { pc: '~/code/app' } }
    repository.updateSwimLane(projectPath, 'idea', machines)

    repository.activateWorkflow(projectPath, hotfixId)
    repository.activateWorkflow(projectPath, 'default')

    const ideaLane = reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')
    expect(ideaLane).toMatchObject(machines)
  })

  it("keeps the machines of a lane the other workflow doesn't have across a swap", () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const hotfixId = cloneAndSwitch(repository, projectPath, 'Hotfix').boards?.[projectPath].activeWorkflowId ?? ''
    repository.deleteSwimLane(projectPath, 'idea')
    repository.activateWorkflow(projectPath, 'default')
    repository.updateSwimLane(projectPath, 'idea', { autoRunHost: 'pc' })

    repository.activateWorkflow(projectPath, hotfixId)
    repository.activateWorkflow(projectPath, 'default')

    const ideaLane = reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')
    expect(ideaLane?.autoRunHost).toBe('pc')
  })

  it('swaps workflows A → B → A without changing lanes or any ticket lane', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    // Flagged, with a ticket in it, so the insert trigger runs on every swap.
    repository.updateSwimLane(projectPath, 'idea', { closesTicket: true })
    repository.updateSwimLane(projectPath, 'prd', { stacksBelowPrevious: true })
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const laneRows = () => database.prepare('SELECT * FROM swim_lanes WHERE project_path = ? ORDER BY id').all(projectPath)
    const ticketLanes = () =>
      database.prepare('SELECT id, lane_id, closed_at FROM tickets WHERE project_path = ? ORDER BY id').all(projectPath)
    const defaultLanes = laneRows()
    const ticketsBefore = ticketLanes()
    expect(defaultLanes).toContainEqual(expect.objectContaining({ id: 'prd', stacks_below_previous: 1 }))

    const created = cloneAndSwitch(repository, projectPath, 'Hotfix')
    const createdBoard = created.boards?.[projectPath]
    const hotfixId = createdBoard?.activeWorkflowId ?? ''
    expect(createdBoard?.workflows?.map((workflow) => workflow.name)).toEqual(['Development Workflow', 'Hotfix'])
    expect(() => repository.cloneWorkflow(projectPath, ' hotfix ')).toThrow('already exists')
    repository.updateSwimLane(projectPath, 'prd', { name: 'Spec', agentPrompt: 'Write the spec.' })
    repository.deleteSwimLane(projectPath, 'idea')
    repository.createSwimLane(projectPath, { id: 'triage', name: 'Triage', agentPrompt: '', agentFilePath: '' })
    const hotfixLanes = laneRows()

    const backToDefault = repository.activateWorkflow(projectPath, 'default')
    expect(laneRows()).toEqual(defaultLanes)
    expect(backToDefault.boards?.[projectPath].activeWorkflowId).toBe('default')
    repository.activateWorkflow(projectPath, hotfixId)
    expect(laneRows()).toEqual(hotfixLanes)
    repository.activateWorkflow(projectPath, 'default')
    expect(laneRows()).toEqual(defaultLanes)
    expect(ticketLanes()).toEqual(ticketsBefore)
    database.close()

    expect(reopenedBoard(userDataPath, projectPath).activeWorkflowId).toBe('default')
  })

  it('clones lanes pointing at the copied prompt files, leaving the source rows as they were', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const sourceLanes = repository.getState().boards?.[projectPath].lanes ?? []
    const copiedIdeaPaths = { agentFilePath: '/copy/Agent.md', orchestratorFilePath: '/copy/Orchestrator.md' }
    const copyPrompts = vi.fn(() => ({ idea: copiedIdeaPaths }))

    const cloned = repository.cloneWorkflow(projectPath, 'Copy', copyPrompts)

    expect(copyPrompts).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'idea' })]), 'Copy')
    expect(cloned.boards?.[projectPath].lanes).toEqual(sourceLanes)
    const cloneLanes = switchToNamed(repository, projectPath, 'Copy', cloned).boards?.[projectPath].lanes ?? []
    expect(cloneLanes.find((lane) => lane.id === 'idea')).toMatchObject(copiedIdeaPaths)
    const otherCloneLanes = cloneLanes.filter((lane) => lane.id !== 'idea')
    expect(otherCloneLanes).toEqual(sourceLanes.filter((lane) => lane.id !== 'idea'))
    expect(repository.activateWorkflow(projectPath, 'default').boards?.[projectPath].lanes).toEqual(sourceLanes)
  })

  it('adds no workflow when copying the prompts fails', () => {
    const { repository, projectPath } = seededRepository(freshUserDataPath())
    const failingCopy = () => {
      throw new Error('disk full')
    }

    expect(() => repository.cloneWorkflow(projectPath, 'Copy', failingCopy)).toThrow('disk full')
    const workflowNames = repository.getState().boards?.[projectPath].workflows?.map((workflow) => workflow.name)
    expect(workflowNames ?? []).not.toContain('Copy')
  })

  it.each([
    ['creates an empty', (repository: StateRepository, projectPath: string) => repository.createEmptyWorkflow(projectPath, 'Blank')],
    ['clones a', (repository: StateRepository, projectPath: string) => repository.cloneWorkflow(projectPath, 'Blank')]
  ])('%s workflow without switching the board, its lanes or any ticket', (_action, addWorkflow) => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const laneRows = () => database.prepare('SELECT * FROM swim_lanes WHERE project_path = ? ORDER BY id').all(projectPath)
    const ticketLanes = () => database.prepare('SELECT id, lane_id FROM tickets WHERE project_path = ? ORDER BY id').all(projectPath)
    repository.updateSwimLane(projectPath, 'idea', { name: 'Ideas' })
    const lanesBefore = laneRows()
    const ticketsBefore = ticketLanes()

    const addedBoard = addWorkflow(repository, projectPath).boards?.[projectPath]

    expect(addedBoard?.activeWorkflowId).toBe('default')
    expect(addedBoard?.workflows?.find((workflow) => workflow.name === 'Blank')).toBeDefined()
    expect(laneRows()).toEqual(lanesBefore)
    expect(ticketLanes()).toEqual(ticketsBefore)
    database.close()
    expect(reopenedBoard(userDataPath, projectPath).activeWorkflowId).toBe('default')
  })

  it('creates an empty workflow with only the No status lane, and refuses a taken name', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    repository.updateSwimLane(projectPath, 'unassigned', { agentPrompt: 'Triage it.' })

    const blankBoard = createAndSwitch(repository, projectPath, 'Blank').boards?.[projectPath]

    expect(blankBoard?.lanes).toEqual([])
    expect(blankBoard?.unassignedLane?.agentPrompt).toBe('Triage it.')
    expect(blankBoard?.workflows?.find((workflow) => workflow.name === 'Blank')).toMatchObject({ lanes: [] })
    expect(() => repository.createEmptyWorkflow(projectPath, ' blank ')).toThrow('already exists')
  })

  it('saves every lane create, update, reorder and delete into the active workflow, so a swap away and back keeps it', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const blankId = createAndSwitch(repository, projectPath, 'Blank').boards?.[projectPath]?.activeWorkflowId ?? ''
    repository.activateWorkflow(projectPath, 'default')
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const storedLanes = () => {
      const workflow = database.prepare("SELECT lanes_json FROM workflows WHERE id = 'default'").get()
      const laneRows = JSON.parse(String(workflow?.lanes_json)) as { id: string; name: string; position: number; is_unassigned: number }[]
      return laneRows
        .filter((row) => !row.is_unassigned)
        .sort((first, second) => first.position - second.position)
        .map((row) => [row.id, row.name])
    }

    repository.createSwimLane(projectPath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.updateSwimLane(projectPath, 'idea', { name: 'Ideas' })
    repository.reorderSwimLanes(projectPath, ['qa', 'idea', 'prd'])
    repository.deleteSwimLane(projectPath, 'prd')
    expect(storedLanes()).toEqual([['qa', 'QA'], ['idea', 'Ideas']])
    database.close()

    repository.activateWorkflow(projectPath, blankId)
    repository.activateWorkflow(projectPath, 'default')
    const lanes = reopenedBoard(userDataPath, projectPath).lanes
    expect(lanes.map((lane) => [lane.id, lane.name])).toEqual([['qa', 'QA'], ['idea', 'Ideas']])
    expect(repository.workflowSummaries(projectPath)[0]).not.toHaveProperty('unsaved')
  })

  it('saves lanes changed through a whole-state save into the active workflow', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const blankId = createAndSwitch(repository, projectPath, 'Blank').boards?.[projectPath]?.activeWorkflowId ?? ''
    const state = repository.activateWorkflow(projectPath, 'default')
    const board = state.boards![projectPath]
    const renamedLanes = board.lanes.map((lane) => (lane.id === 'idea' ? { ...lane, name: 'Ideas' } : lane))

    repository.saveState({ ...state, boards: { ...state.boards, [projectPath]: { ...board, lanes: renamedLanes } } })
    repository.activateWorkflow(projectPath, blankId)
    repository.activateWorkflow(projectPath, 'default')

    expect(reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.name).toBe('Ideas')
  })

  it('saves lanes an outside writer changed when the board swaps away', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const blankId = createAndSwitch(repository, projectPath, 'Blank').boards?.[projectPath]?.activeWorkflowId ?? ''
    repository.activateWorkflow(projectPath, 'default')
    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    cli.exec("UPDATE swim_lanes SET name = 'Ideas' WHERE id = 'idea'")
    cli.close()

    repository.activateWorkflow(projectPath, blankId)
    repository.activateWorkflow(projectPath, 'default')

    expect(reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.name).toBe('Ideas')
  })

  it('saves lane edits left unsaved before auto-save into the active workflow once, on upgrade', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const blankId = createAndSwitch(repository, projectPath, 'Blank').boards?.[projectPath]?.activeWorkflowId ?? ''
    repository.activateWorkflow(projectPath, 'default')
    const olderApp = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderApp.exec("UPDATE swim_lanes SET name = 'Ideas' WHERE id = 'idea'")
    olderApp.exec('UPDATE schema_meta SET version = 11')
    olderApp.close()

    const upgraded = new StateRepository(userDataPath)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const storedJson = database.prepare("SELECT lanes_json FROM workflows WHERE id = 'default'").get()?.lanes_json
    database.close()
    expect(String(storedJson)).toContain('"Ideas"')
    upgraded.activateWorkflow(projectPath, blankId)
    upgraded.activateWorkflow(projectPath, 'default')
    expect(reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.name).toBe('Ideas')
  })

  it('clones the live lanes into a new workflow, and the source keeps them too', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    repository.updateSwimLane(projectPath, 'idea', { name: 'Ideas', nextLaneId: 'prd' })

    const cloneId = cloneAndSwitch(repository, projectPath, 'Copy').boards?.[projectPath]?.activeWorkflowId ?? ''
    const cloneIdea = reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')
    expect(cloneIdea).toMatchObject({ name: 'Ideas', nextLaneId: 'prd' })

    repository.updateSwimLane(projectPath, 'idea', { name: 'Clone ideas' })
    repository.activateWorkflow(projectPath, 'default')
    expect(reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.name).toBe('Ideas')
    repository.activateWorkflow(projectPath, cloneId)
    expect(reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.name).toBe('Clone ideas')
  })

  it('moves a ticket into another workflow’s lane by changing only its lane id', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    cloneAndSwitch(repository, projectPath, 'Ops')
    repository.createSwimLane(projectPath, { id: 'ops-queue', name: 'Ops queue', agentPrompt: '', agentFilePath: '' })
    repository.activateWorkflow(projectPath, 'default')
    const before = reopenedBoard(userDataPath, projectPath).tickets[0]

    repository.updateTicket(before.id, { laneId: 'ops-queue' })
    const after = reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === before.id)
    const { laneId: _laneBefore, updatedAt: _updatedBefore, laneVisits: _visitsBefore, ...restBefore } = before
    const { laneId, updatedAt: _updatedAfter, laneVisits: _visitsAfter, ...restAfter } = after!
    expect(laneId).toBe('ops-queue')
    expect(restAfter).toEqual(restBefore)
    expect(reopenedBoard(userDataPath, projectPath).workflows?.find((workflow) => workflow.name === 'Ops')?.lanes).toContainEqual({
      id: 'ops-queue',
      name: 'Ops queue'
    })
  })

  describe('deleteWorkflow', () => {
    const opsBoard = (userDataPath: string) => {
      const { repository, projectPath } = seededRepository(userDataPath)
      const clonedState = cloneAndSwitch(repository, projectPath, 'Ops')
      const opsId = clonedState.boards?.[projectPath]?.activeWorkflowId ?? ''
      repository.createSwimLane(projectPath, { id: 'ops-queue', name: 'Ops queue', agentPrompt: '', agentFilePath: '' })
      repository.createTicket(projectPath, { id: 'ops-ticket', laneId: 'ops-queue', title: 'Ops', description: '', createdAt: '2026-01-03T00:00:00.000Z' })
      repository.createTicket(projectPath, { id: 'idea-ticket', laneId: 'idea', title: 'Idea', description: '', createdAt: '2026-01-03T00:00:00.000Z' })
      return { repository, projectPath, opsId }
    }

    const ticketLaneOf = (userDataPath: string, projectPath: string, ticketId: string) =>
      reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === ticketId)?.laneId

    it('refuses the default workflow and an unknown id', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath } = opsBoard(userDataPath)

      expect(() => repository.deleteWorkflow(projectPath, 'default')).toThrow("Development Workflow can't be deleted.")
      expect(() => repository.deleteWorkflow(projectPath, 'ghost')).toThrow('Workflow ghost does not exist.')
      const workflowIds = reopenedBoard(userDataPath, projectPath).workflows?.map((workflow) => workflow.id)
      expect(workflowIds).toContain('default')
    })

    it('sets and clears the default workflow, refusing an unknown id', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)

      expect(repository.setDefaultWorkflow(projectPath, opsId).boards?.[projectPath].defaultWorkflowId).toBe(opsId)
      expect(reopenedBoard(userDataPath, projectPath).defaultWorkflowId).toBe(opsId)
      expect(() => repository.setDefaultWorkflow(projectPath, 'ghost')).toThrow('Workflow ghost does not exist.')
      expect(reopenedBoard(userDataPath, projectPath).defaultWorkflowId).toBe(opsId)

      repository.setDefaultWorkflow(projectPath, null)
      expect(reopenedBoard(userDataPath, projectPath).defaultWorkflowId).toBeUndefined()
    })

    it('stores global rules per kind on the project and reads them back after reopening', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath } = opsBoard(userDataPath)

      repository.setGlobalRules(projectPath, 'agent', ['Log DB queries.'])
      const board = repository.setGlobalRules(projectPath, 'orchestrator', ['Close finished tabs.']).boards?.[projectPath]

      expect(board?.globalAgentRules).toEqual(['Log DB queries.'])
      expect(board?.globalOrchestratorRules).toEqual(['Close finished tabs.'])
      const reopened = reopenedBoard(userDataPath, projectPath)
      expect(reopened.globalAgentRules).toEqual(['Log DB queries.'])
      expect(reopened.globalOrchestratorRules).toEqual(['Close finished tabs.'])
    })

    it('stores the Lead orchestrator prompt on the project and reads it back after reopening (#254)', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath } = opsBoard(userDataPath)

      const board = repository.setLeadOrchestratorPrompt(projectPath, '- Watch every lane.').boards?.[projectPath]

      expect(board?.leadOrchestratorPrompt).toBe('- Watch every lane.')
      expect(reopenedBoard(userDataPath, projectPath).leadOrchestratorPrompt).toBe('- Watch every lane.')
    })

    it('adds the Lead orchestrator settings to an older database with lane defaults, then saves them per board', () => {
      const userDataPath = freshUserDataPath()
      const { projectPath } = opsBoard(userDataPath)
      const leadColumns = ['file_path', 'poll_minutes', 'poll_active', 'agent_id', 'model']
      const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      for (const column of leadColumns) olderDatabase.exec(`ALTER TABLE projects DROP COLUMN lead_orchestrator_${column}`)
      olderDatabase.close()

      const migrated = reopenedBoard(userDataPath, projectPath)
      expect(migrated.leadOrchestratorPrompt).toBeUndefined()
      expect(migrated.leadOrchestratorSettings).toEqual({
        orchestratorFilePath: '',
        orchestratorPollMinutes: 2,
        orchestratorPollActive: true,
        orchestratorAgentId: undefined,
        orchestratorModel: undefined
      })

      const saved = {
        orchestratorFilePath: 'docs/lead.md',
        orchestratorPollMinutes: 15,
        orchestratorPollActive: false,
        orchestratorAgentId: 'codex',
        orchestratorModel: 'gpt-5'
      }
      const repository = new StateRepository(userDataPath)
      const boardsBefore = repository.getState().boards!
      repository.updateLeadOrchestratorSettings(projectPath, saved)
      expect(reopenedBoard(userDataPath, projectPath).leadOrchestratorSettings).toEqual(saved)
      for (const otherPath of Object.keys(boardsBefore).filter((boardPath) => boardPath !== projectPath)) {
        expect(reopenedBoard(userDataPath, otherPath)).toEqual(boardsBefore[otherPath])
      }

      repository.updateLeadOrchestratorSettings(projectPath, { orchestratorAgentId: '', orchestratorModel: '' })
      expect(reopenedBoard(userDataPath, projectPath).leadOrchestratorSettings).toEqual({
        ...saved,
        orchestratorAgentId: undefined,
        orchestratorModel: undefined
      })
    })

    it('keeps the default across workflow switches', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      repository.setDefaultWorkflow(projectPath, 'default')

      const switched = repository.activateWorkflow(projectPath, opsId).boards?.[projectPath]

      expect(switched?.activeWorkflowId).toBe(opsId)
      expect(switched?.defaultWorkflowId).toBe('default')
    })

    it('clears the default when its workflow is deleted', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      repository.setDefaultWorkflow(projectPath, opsId)

      repository.deleteWorkflow(projectPath, opsId)

      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      const [project] = database.prepare('SELECT default_workflow_id FROM projects WHERE path = ?').all(projectPath)
      database.close()
      expect(project.default_workflow_id).toBeNull()
    })

    it('reads a default pointing at a missing workflow as none', () => {
      const userDataPath = freshUserDataPath()
      const { projectPath } = opsBoard(userDataPath)
      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      database.prepare("UPDATE projects SET default_workflow_id = 'ghost' WHERE path = ?").run(projectPath)
      database.close()

      expect(reopenedBoard(userDataPath, projectPath).defaultWorkflowId).toBeUndefined()
    })

    it('deletes an inactive workflow without touching the live lanes', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      repository.activateWorkflow(projectPath, 'default')
      const lanesBefore = reopenedBoard(userDataPath, projectPath).lanes

      const deleted = repository.deleteWorkflow(projectPath, opsId)

      const board = deleted.boards?.[projectPath]
      expect(board?.workflows?.map((workflow) => workflow.id)).toEqual(['default'])
      expect(board?.activeWorkflowId).toBe('default')
      expect(reopenedBoard(userDataPath, projectPath).lanes).toEqual(lanesBefore)
      expect(ticketLaneOf(userDataPath, projectPath, 'ops-ticket')).toBe('unassigned')
    })

    it('falls back to the default workflow when the active one is deleted, moving only orphaned tickets', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      database.prepare("UPDATE tickets SET closed_at = '2026-01-04T00:00:00.000Z' WHERE id = 'ops-ticket'").run()
      const [defaultRow] = database.prepare("SELECT lanes_json FROM workflows WHERE id = 'default'").all()
      const defaultLanes: { id: string }[] = JSON.parse(String(defaultRow.lanes_json))
      const defaultLaneIds = defaultLanes.map((lane) => lane.id)

      const deleted = repository.deleteWorkflow(projectPath, opsId)

      expect(deleted.boards?.[projectPath]?.activeWorkflowId).toBe('default')
      const liveLaneRows = database.prepare('SELECT id FROM swim_lanes WHERE project_path = ?').all(projectPath)
      expect(liveLaneRows.map((row) => row.id).sort()).toEqual([...defaultLaneIds].sort())
      const [opsTicket] = database.prepare("SELECT lane_id, closed_at FROM tickets WHERE id = 'ops-ticket'").all()
      expect(opsTicket).toEqual({ lane_id: 'unassigned', closed_at: null })
      expect(ticketLaneOf(userDataPath, projectPath, 'idea-ticket')).toBe('idea')
      database.close()
    })

    it('keeps tickets whose lane another workflow still has', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      cloneAndSwitch(repository, projectPath, 'Ops copy')

      repository.deleteWorkflow(projectPath, opsId)

      expect(ticketLaneOf(userDataPath, projectPath, 'ops-ticket')).toBe('ops-queue')
    })
  })

  it('renames a legacy built-in "Default" workflow once on upgrade unless the new name is taken', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const created = cloneAndSwitch(repository, projectPath, 'Hotfix')
    const hotfixId = created.boards?.[projectPath]?.activeWorkflowId ?? ''
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const renameWorkflow = (workflowId: string, name: string) =>
      database.prepare('UPDATE workflows SET name = ? WHERE project_path = ? AND id = ?').run(name, projectPath, workflowId)
    const downgradeToLegacySchema = () => database.prepare('UPDATE schema_meta SET version = 9').run()
    const workflowNames = () => reopenedBoard(userDataPath, projectPath).workflows?.map((workflow) => workflow.name)

    renameWorkflow('default', 'Default')
    downgradeToLegacySchema()
    expect(workflowNames()).toEqual(['Development Workflow', 'Hotfix'])

    renameWorkflow('default', 'Default')
    expect(workflowNames()).toEqual(['Default', 'Hotfix'])

    renameWorkflow(hotfixId, 'Development Workflow')
    downgradeToLegacySchema()
    expect(workflowNames()).toEqual(['Default', 'Development Workflow'])
    database.close()
  })

  it('turns a ticket Next Lane into a single unconditional rule once on upgrade, leaving existing rules alone', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const existingRules = [{ rule: 'it is a bug', laneId: 'idea' }]
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    database.prepare('UPDATE tickets SET next_lane_rules_json = ? WHERE id = ?').run(JSON.stringify(existingRules), 'ticket-a')
    database.prepare("UPDATE tickets SET move_to_lane_id = 'prd' WHERE id = 'ticket-b'").run()
    database.prepare('UPDATE schema_meta SET version = 10').run()
    database.close()

    const ticketsById = new Map(reopenedBoard(userDataPath, projectPath).tickets.map((ticket) => [ticket.id, ticket]))

    expect(ticketsById.get('ticket-b')).toMatchObject({ moveToLaneId: undefined, nextLaneRules: [{ rule: '', laneId: 'prd' }] })
    expect(ticketsById.get('ticket-a')).toMatchObject({ moveToLaneId: 'prd', nextLaneRules: existingRules })
  })

  describe('renameWorkflow', () => {
    const opsBoard = (userDataPath: string) => {
      const { repository, projectPath } = seededRepository(userDataPath)
      const clonedState = cloneAndSwitch(repository, projectPath, 'ops flow')
      const opsId = clonedState.boards?.[projectPath]?.activeWorkflowId ?? ''
      return { repository, projectPath, opsId }
    }

    const workflowNamed = (state: Project999State, projectPath: string, workflowId: string) =>
      state.boards?.[projectPath]?.workflows?.find((workflow) => workflow.id === workflowId)

    it('renames in place, trimmed, and survives a reopen', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)

      const renamed = repository.renameWorkflow(projectPath, opsId, '  Release Flow  ')

      expect(workflowNamed(renamed, projectPath, opsId)?.name).toBe('Release Flow')
      expect(renamed.boards?.[projectPath]?.activeWorkflowId).toBe(opsId)
      const reopenedNames = reopenedBoard(userDataPath, projectPath).workflows?.map((workflow) => workflow.name)
      expect(reopenedNames).toEqual(['Development Workflow', 'Release Flow'])
    })

    it('allows the same name and a case-only change', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)

      repository.renameWorkflow(projectPath, opsId, 'ops flow')
      const renamed = repository.renameWorkflow(projectPath, opsId, 'Ops Flow')

      expect(workflowNamed(renamed, projectPath, opsId)?.name).toBe('Ops Flow')
    })

    it('rejects a blank name, a name another workflow has, and an unknown id', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)

      expect(() => repository.renameWorkflow(projectPath, opsId, '   ')).toThrow('A workflow needs a name.')
      expect(() => repository.renameWorkflow(projectPath, opsId, 'development workflow')).toThrow(
        'A workflow named "development workflow" already exists on this board.'
      )
      expect(() => repository.renameWorkflow(projectPath, 'ghost', 'Ghost')).toThrow('Workflow ghost does not exist.')
      const reopenedNames = reopenedBoard(userDataPath, projectPath).workflows?.map((workflow) => workflow.name)
      expect(reopenedNames).toEqual(['Development Workflow', 'ops flow'])
    })

    it('leaves lanes and lane edits untouched', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      repository.createSwimLane(projectPath, { id: 'ops-queue', name: 'Ops queue', agentPrompt: '', agentFilePath: '' })
      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      const lanesJsonOf = () => database.prepare('SELECT lanes_json FROM workflows WHERE id = ?').get(opsId)?.lanes_json
      const liveLaneIds = () => database.prepare('SELECT id FROM swim_lanes WHERE project_path = ? ORDER BY id').all(projectPath)
      const lanesJsonBefore = lanesJsonOf()
      const liveLaneIdsBefore = liveLaneIds()

      const renamed = repository.renameWorkflow(projectPath, opsId, 'Ops')

      expect(workflowNamed(renamed, projectPath, opsId)?.name).toBe('Ops')
      expect(lanesJsonOf()).toBe(lanesJsonBefore)
      expect(liveLaneIds()).toEqual(liveLaneIdsBefore)
      database.close()
    })

    it('stores the virtual Default under its new name', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath } = seededRepository(userDataPath)

      const renamed = repository.renameWorkflow(projectPath, 'default', 'Default')

      expect(workflowNamed(renamed, projectPath, 'default')?.name).toBe('Default')
      const reopenedNames = reopenedBoard(userDataPath, projectPath).workflows?.map((workflow) => workflow.name)
      expect(reopenedNames).toEqual(['Default'])
    })

    it('keeps the store link of a published workflow', () => {
      const userDataPath = freshUserDataPath()
      const { repository, projectPath, opsId } = opsBoard(userDataPath)
      const published = repository.publishWorkflow(projectPath, opsId, memoryPromptFiles(new Map()))
      const storeEntryId = workflowNamed(published, projectPath, opsId)?.storeEntryId

      const renamed = repository.renameWorkflow(projectPath, opsId, 'Ops renamed')

      expect(storeEntryId).toBeTruthy()
      expect(workflowNamed(renamed, projectPath, opsId)?.storeEntryId).toBe(storeEntryId)
    })
  })

  it('un-closes tickets when a swap lands them in a lane that no longer closes', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const closedCount = () =>
      database.prepare('SELECT COUNT(*) AS n FROM tickets WHERE project_path = ? AND closed_at IS NOT NULL').get(projectPath)?.n
    const created = cloneAndSwitch(repository, projectPath, 'Closing')
    const closingId = created.boards?.[projectPath]?.activeWorkflowId ?? ''
    repository.updateSwimLane(projectPath, 'idea', { closesTicket: true })
    const closedInClosing = closedCount()
    expect(closedInClosing).toBeGreaterThan(0)

    repository.activateWorkflow(projectPath, 'default')
    expect(closedCount()).toBe(0)
    repository.activateWorkflow(projectPath, closingId)
    expect(closedCount()).toBe(closedInClosing)
    database.close()
  })

  it('refuses to create a lane whose id is already stored, keeping its config', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    repository.updateSwimLane(projectPath, 'idea', { agentPrompt: 'keep me' })

    const staleCopy = { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }
    expect(() => repository.createSwimLane(projectPath, staleCopy)).toThrow('already exists')

    const idea = reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')
    expect(idea?.agentPrompt).toBe('keep me')
  })

  it('configures the unassigned column even before it has a row', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const projectPath = repository.getState().snapshot.projects[0].path

    repository.updateSwimLane(projectPath, UNASSIGNED_LANE_ID, { agentPrompt: 'Sort it.' })

    expect(reopenedBoard(userDataPath, projectPath).unassignedLane?.agentPrompt).toBe('Sort it.')
  })

  it('persists the orchestrator markdown file on the unassigned column', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const projectPath = repository.getState().snapshot.projects[0].path

    repository.updateSwimLane(projectPath, UNASSIGNED_LANE_ID, { orchestratorFilePath: 'docs/triage.md' })

    expect(reopenedBoard(userDataPath, projectPath).unassignedLane?.orchestratorFilePath).toBe('docs/triage.md')
  })

  it('stamps updatedAt only when the patch does not carry it', () => {
    const userDataPath = freshUserDataPath()
    const { repository } = seededRepository(userDataPath)

    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00.000Z'), toFake: ['Date'] })
    let stamped
    try {
      stamped = repository.updateTicket('ticket-a', { title: 'A2' })
    } finally {
      vi.useRealTimers()
    }
    expect(stamped.updatedAt).toBe('2030-01-01T00:00:00.000Z')
    const kept = repository.updateTicket('ticket-a', { title: 'A3', updatedAt: '2026-02-02T00:00:00.000Z' })
    expect(kept.updatedAt).toBe('2026-02-02T00:00:00.000Z')
    const cleared = repository.updateTicket('ticket-b', { assigneeId: null, updatedAt: null })
    expect(cleared.updatedAt).toBeUndefined()
    expect(cleared.assigneeId).toBeUndefined()
  })

  it('keeps a lane missing from a reorder on the board, after the listed ones', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    new StateRepository(userDataPath).createSwimLane(projectPath, { id: 'late', name: 'Late', agentPrompt: '', agentFilePath: '' })

    repository.reorderSwimLanes(projectPath, ['prd', 'idea'])

    expect(reopenedBoard(userDataPath, projectPath).lanes.map((lane) => lane.id)).toEqual(['prd', 'idea', 'late'])
  })

  it('updates only the hand-edited fields of a project', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)

    const updated = repository.updateProject(projectPath, { notes: 'ship it', priority: 'high' })

    const reloaded = new StateRepository(userDataPath).getState().snapshot.projects[0]
    expect(reloaded).toEqual(updated)
    expect(reloaded).toMatchObject({ notes: 'ship it', priority: 'high' })
  })
})

const OTHER_PROJECT_PATH = '/Users/example/Projects/other'

// Two projects with boards, so a write to one can be checked against the other.
const twoProjectRepository = (userDataPath: string) => {
  const repository = new StateRepository(userDataPath)
  const base = stateWithBoard()
  const otherProject = { ...base.snapshot.projects[0], path: OTHER_PROJECT_PATH, name: 'other' }
  const otherBoard = {
    lanes: [
      { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' },
      { id: 'prd', name: 'PRD', agentPrompt: '', agentFilePath: '' }
    ],
    tickets: [{ id: 'ticket-x', number: 1, laneId: 'idea', title: 'X', description: '', createdAt: '2026-01-01T00:00:00.000Z' }]
  }
  const projectPath = base.snapshot.projects[0].path
  repository.saveState({
    ...base,
    snapshot: { ...base.snapshot, projects: [...base.snapshot.projects, otherProject] },
    boards: { ...base.boards, [OTHER_PROJECT_PATH]: otherBoard }
  })
  return { repository, projectPath }
}

type DumpedRows = Record<string, unknown>[]
const dumpRows = (userDataPath: string) => {
  const db = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
  const rows = {
    tickets: db.prepare('SELECT * FROM tickets ORDER BY id').all() as DumpedRows,
    lanes: db.prepare('SELECT * FROM swim_lanes ORDER BY project_path, id').all() as DumpedRows,
    projects: db.prepare('SELECT * FROM projects ORDER BY path').all() as DumpedRows
  }
  db.close()
  return rows
}
const ticketRowsExcept = (rows: DumpedRows, ticketId: string) => rows.filter((row) => row.id !== ticketId)
const laneRowsOf = (rows: DumpedRows, projectPath: string) => rows.filter((row) => row.project_path === projectPath)
const laneRowsExcept = (rows: DumpedRows, projectPath: string, laneId: string) =>
  rows.filter((row) => !(row.project_path === projectPath && row.id === laneId))

const blankPrompts: LanePrompts = { agent: '', orchestrator: '' }

const memoryPromptFiles = (promptsByLaneName: Map<string, LanePrompts>): WorkflowPromptFiles => ({
  read: (lanes) => {
    const promptsByLaneId = lanes.map((lane) => [lane.id, promptsByLaneName.get(lane.name) ?? blankPrompts])
    return Object.fromEntries(promptsByLaneId)
  },
  write: (lanes, prompts) => {
    for (const lane of lanes) promptsByLaneName.set(lane.name, prompts[lane.id] ?? blankPrompts)
  }
})

const pullLaneUpdates = (repository: StateRepository, projectPath: string, promptFiles: WorkflowPromptFiles) => {
  for (const laneId of repository.outdatedLinkedLaneIds(projectPath)) repository.pullLaneUpdate(projectPath, laneId, promptFiles)
}

describe('swimlane store (#146, #206)', () => {
  const twoBoardRepository = (userDataPath: string) => {
    const state = stateWithBoard()
    const sourceProject = state.snapshot.projects[0]
    const otherProject = { ...sourceProject, path: `${sourceProject.path}-other`, name: 'Other' }
    const otherBoard = { lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }], tickets: [] }
    new StateRepository(userDataPath).saveState({
      ...state,
      snapshot: { ...state.snapshot, projects: [sourceProject, otherProject] },
      boards: { ...state.boards, [otherProject.path]: otherBoard }
    })
    return { repository: new StateRepository(userDataPath), sourcePath: sourceProject.path, otherPath: otherProject.path }
  }
  const markdown = { agent: '# Agent', orchestrator: '# Orchestrator' }

  it('creates the lane_store table on an existing database', () => {
    const userDataPath = freshUserDataPath()
    const legacy = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    legacy.exec(SCHEMA_SQL.replace(/CREATE TABLE IF NOT EXISTS lane_store \([^;]*\);/, ''))
    expect(legacy.prepare("SELECT name FROM sqlite_master WHERE name = 'lane_store'").all()).toEqual([])
    legacy.close()

    expect(new StateRepository(userDataPath).listLaneStore()).toEqual([])
  })

  it('adds origin_project_path to a lane_store table created before it existed', () => {
    const userDataPath = freshUserDataPath()
    const legacy = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    legacy.exec(
      `CREATE TABLE lane_store (id TEXT PRIMARY KEY, lane_id TEXT NOT NULL, name TEXT NOT NULL, lane_json TEXT NOT NULL,
       agent_markdown TEXT NOT NULL DEFAULT '', orchestrator_markdown TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT)`
    )
    legacy.exec(`INSERT INTO lane_store (id, lane_id, name, lane_json, created_at) VALUES ('old', 'prd', 'PRD', '{}', '2026-11-01T00:00:00.000Z')`)
    legacy.close()

    expect(new StateRepository(userDataPath).listLaneStore()).toEqual([
      expect.objectContaining({ id: 'old', originProjectPath: '', updatedAt: '2026-11-01T00:00:00.000Z' })
    ])
  })

  const publishedBoards = (userDataPath: string) => {
    const boards = twoBoardRepository(userDataPath)
    const sourcePrompts = new Map<string, LanePrompts>([['PRD', markdown]])
    const otherPrompts = new Map<string, LanePrompts>()
    return {
      ...boards,
      sourcePrompts,
      otherPrompts,
      sourceFiles: memoryPromptFiles(sourcePrompts),
      otherFiles: memoryPromptFiles(otherPrompts)
    }
  }
  const storedEntryRow = (userDataPath: string, entryId: string) => {
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const stored = database.prepare('SELECT * FROM lane_store WHERE id = ?').get(entryId)!
    database.close()
    return stored
  }
  const onlyEntry = (repository: StateRepository) => {
    const entries = repository.listLaneStore()
    expect(entries).toHaveLength(1)
    return entries[0]
  }
  const advanceClock = () => vi.advanceTimersByTime(1000)

  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T00:00:00.000Z') }))
  afterEach(() => vi.useRealTimers())

  it('publishes a lane without board-only columns, links it, and records version one', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = publishedBoards(userDataPath)
    repository.updateSwimLane(sourcePath, 'prd', { stacksBelowPrevious: true, autoRunHost: 'mini' })

    const state = repository.publishLane(sourcePath, 'prd', sourceFiles)

    const entry = onlyEntry(repository)
    expect(entry).toMatchObject({ laneId: 'prd', originProjectPath: sourcePath, linkedBoardCount: 1 })
    expect(state.boards?.[sourcePath]?.laneStoreLinks?.prd).toEqual({
      storeEntryId: entry.id,
      publishedAt: entry.updatedAt,
      updatePending: false
    })
    const stored = storedEntryRow(userDataPath, entry.id)
    const laneJson = JSON.parse(String(stored.lane_json))
    expect(laneJson).toMatchObject({ id: 'prd', output_target: 'docs/prd/', agent_file_path: '', orchestrator_file_path: '' })
    for (const column of ['project_path', 'position', 'graph_position_json', 'stacks_below_previous', 'auto_run_host', 'store_entry_id']) {
      expect(laneJson).not.toHaveProperty(column)
    }
    expect(stored.agent_markdown).toBe('# Agent')
    expect(repository.laneStoreHistory(entry.id)).toEqual([
      expect.objectContaining({ publishedByProjectPath: sourcePath, publishedAt: entry.updatedAt, isCurrent: true })
    ])
  })

  it('refuses the No status lane and missing lanes', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = publishedBoards(userDataPath)
    expect(() => repository.publishLane(sourcePath, UNASSIGNED_LANE_ID, sourceFiles)).toThrow('No status')
    expect(() => repository.publishLane(sourcePath, 'ghost', sourceFiles)).toThrow('does not exist')
  })

  it('republishes from a second linked board into the same entry and adds a version', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles, otherPrompts } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const entry = onlyEntry(repository)
    repository.addLaneFromStore(otherPath, entry.id, otherFiles)
    expect(otherPrompts.get('PRD')).toEqual(markdown)
    expect(onlyEntry(repository).linkedBoardCount).toBe(2)

    advanceClock()
    repository.updateSwimLane(otherPath, 'prd', { outputTarget: 'docs/other/' })
    repository.publishLane(otherPath, 'prd', otherFiles)

    const republished = onlyEntry(repository)
    expect(republished.id).toBe(entry.id)
    expect(republished.originProjectPath).toBe(sourcePath)
    expect(JSON.parse(String(storedEntryRow(userDataPath, entry.id).lane_json)).output_target).toBe('docs/other/')
    const history = repository.laneStoreHistory(entry.id)
    expect(history.map((version) => [version.publishedByProjectPath, version.isCurrent])).toEqual([
      [otherPath, true],
      [sourcePath, false]
    ])
    expect(history[0].publishedByName).toBe('Other')
  })

  it('refuses a second linked add to the same board', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    expect(() => repository.addLaneFromStore(sourcePath, onlyEntry(repository).id, sourceFiles)).toThrow(
      'already on this board as "PRD"'
    )
  })

  it('adds a stored lane last, with its settings, cleared file paths and next lane', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.updateSwimLane(sourcePath, 'prd', { nextLaneId: 'idea', graphPosition: { x: 4, y: 5 } })
    repository.createSwimLane(sourcePath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '', nextLaneId: 'prd' })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.publishLane(sourcePath, 'qa', sourceFiles)
    const entryIdOf = (laneId: string) => repository.listLaneStore().find((entry) => entry.laneId === laneId)!.id

    repository.addLaneFromStore(otherPath, entryIdOf('prd'), otherFiles)
    repository.addLaneFromStore(otherPath, entryIdOf('qa'), otherFiles)

    const lanes = reopenedBoard(userDataPath, otherPath).lanes
    expect(lanes.map((lane) => lane.id)).toEqual(['idea', 'prd', 'qa'])
    const prd = lanes.find((lane) => lane.id === 'prd')
    expect(prd).toMatchObject({ name: 'PRD', outputTarget: 'docs/prd/', autoRunAgentId: 'codex', agentFilePath: '', nextLaneId: 'idea' })
    expect(prd?.graphPosition).toBeUndefined()
    expect(lanes.find((lane) => lane.id === 'qa')?.nextLaneId).toBe('prd')
  })

  it('clears a next lane the board lacks, keeps No status, and refuses a lane id already there', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.updateSwimLane(sourcePath, 'prd', { nextLaneId: 'ghost' })
    repository.updateSwimLane(sourcePath, 'idea', { nextLaneId: UNASSIGNED_LANE_ID })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.publishLane(sourcePath, 'idea', sourceFiles)
    const entryIdOf = (laneId: string) => repository.listLaneStore().find((entry) => entry.laneId === laneId)!.id

    repository.addLaneFromStore(otherPath, entryIdOf('prd'), otherFiles)
    expect(() => repository.addLaneFromStore(otherPath, entryIdOf('idea'), otherFiles)).toThrow('already in this workflow')
    expect(reopenedBoard(userDataPath, otherPath).lanes.find((lane) => lane.id === 'prd')?.nextLaneId).toBeUndefined()
  })

  it('rolls the lane back when writing its prompts fails', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const failingFiles: WorkflowPromptFiles = {
      read: sourceFiles.read,
      write: () => {
        throw new Error('disk full')
      }
    }

    expect(() => repository.addLaneFromStore(otherPath, onlyEntry(repository).id, failingFiles)).toThrow('disk full')
    expect(reopenedBoard(userDataPath, otherPath).lanes.map((lane) => lane.id)).toEqual(['idea'])
  })

  it('pulls a republish onto a linked board with no local edits, keeping its layout and machine settings', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles, sourcePrompts, otherPrompts } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.addLaneFromStore(otherPath, onlyEntry(repository).id, otherFiles)
    repository.updateSwimLane(otherPath, 'prd', { autoRunHost: 'mini' })

    advanceClock()
    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/v2/' })
    sourcePrompts.set('PRD', { agent: '# Agent v2', orchestrator: '' })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    expect(repository.boardsWithLaneUpdates()).toEqual([otherPath])

    pullLaneUpdates(repository, otherPath, otherFiles)

    expect(repository.boardsWithLaneUpdates()).toEqual([])
    expect(repository.lane(otherPath, 'prd')).toMatchObject({ outputTarget: 'docs/v2/', autoRunHost: 'mini' })
    expect(otherPrompts.get('PRD')).toEqual({ agent: '# Agent v2', orchestrator: '' })
    expect(repository.getState().boards?.[otherPath]?.laneStoreLinks?.prd?.updatePending).toBe(false)
  })

  it('leaves a lane with unpublished edits alone, marks it pending and refuses its republish until Get update', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles, otherPrompts } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.addLaneFromStore(otherPath, onlyEntry(repository).id, otherFiles)
    otherPrompts.set('PRD', { agent: '# Local edit', orchestrator: '' })

    advanceClock()
    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/v2/' })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    pullLaneUpdates(repository, otherPath, otherFiles)

    expect(repository.lane(otherPath, 'prd')?.outputTarget).toBe('docs/prd/')
    expect(otherPrompts.get('PRD')?.agent).toBe('# Local edit')
    expect(repository.getState().boards?.[otherPath]?.laneStoreLinks?.prd?.updatePending).toBe(true)
    expect(() => repository.publishLane(otherPath, 'prd', otherFiles)).toThrow('Get the update first')

    repository.forceLaneUpdate(otherPath, 'prd', otherFiles)

    expect(repository.lane(otherPath, 'prd')?.outputTarget).toBe('docs/v2/')
    expect(otherPrompts.get('PRD')).toEqual(markdown)
    expect(repository.getState().boards?.[otherPath]?.laneStoreLinks?.prd?.updatePending).toBe(false)
  })

  it('keeps a store-linked lane synced across the v9 migration that drops the saved default column', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.addLaneFromStore(otherPath, onlyEntry(repository).id, otherFiles)
    repository.close()
    asSchemaVersion8(userDataPath, [])

    const migrated = new StateRepository(userDataPath)
    advanceClock()
    migrated.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/v2/' })
    migrated.publishLane(sourcePath, 'prd', sourceFiles)
    pullLaneUpdates(migrated, otherPath, otherFiles)

    expect(migrated.lane(otherPath, 'prd')?.outputTarget).toBe('docs/v2/')
    expect(migrated.getState().boards?.[otherPath]?.laneStoreLinks?.prd?.updatePending).toBe(false)
  })

  it('restores an old version as a new current version that linked boards pull', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const entry = onlyEntry(repository)
    repository.addLaneFromStore(otherPath, entry.id, otherFiles)
    advanceClock()
    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/v2/' })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    pullLaneUpdates(repository, otherPath, otherFiles)
    const firstVersion = repository.laneStoreHistory(entry.id)[1]

    advanceClock()
    repository.restoreLaneStoreVersion(otherPath, entry.id, firstVersion.id)

    const history = repository.laneStoreHistory(entry.id)
    expect(history).toHaveLength(3)
    expect(history[0]).toMatchObject({ publishedByProjectPath: otherPath, isCurrent: true })
    expect(onlyEntry(repository).updatedAt).toBe(history[0].publishedAt)
    pullLaneUpdates(repository, otherPath, otherFiles)
    pullLaneUpdates(repository, sourcePath, sourceFiles)
    expect(repository.lane(otherPath, 'prd')?.outputTarget).toBe('docs/prd/')
    expect(repository.lane(sourcePath, 'prd')?.outputTarget).toBe('docs/prd/')
  })

  it('adds an old version as an unlinked copy', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const entry = onlyEntry(repository)
    const [version] = repository.laneStoreHistory(entry.id)

    const state = repository.addLaneFromStore(otherPath, entry.id, otherFiles, version.id)

    expect(state.boards?.[otherPath]?.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
    expect(state.boards?.[otherPath]?.laneStoreLinks).toBeUndefined()
    expect(onlyEntry(repository).linkedBoardCount).toBe(1)
  })

  it('deletes an entry with its history and unlinks live and stored workflow lanes', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles, otherPrompts } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const entry = onlyEntry(repository)
    repository.addLaneFromStore(otherPath, entry.id, otherFiles)
    cloneAndSwitch(repository, otherPath, 'Second')

    const state = repository.deleteLaneStoreEntry(entry.id)

    expect(repository.listLaneStore()).toEqual([])
    expect(repository.laneStoreHistory(entry.id)).toEqual([])
    expect(state.boards?.[sourcePath]?.laneStoreLinks).toBeUndefined()
    expect(state.boards?.[otherPath]?.laneStoreLinks).toBeUndefined()
    expect(repository.lane(otherPath, 'prd')?.outputTarget).toBe('docs/prd/')
    expect(otherPrompts.get('PRD')).toEqual(markdown)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const workflowLanes = database.prepare('SELECT lanes_json FROM workflows').all()
    database.close()
    for (const workflow of workflowLanes) expect(String(workflow.lanes_json)).not.toContain(entry.id)
    expect(() => repository.addLaneFromStore(sourcePath, entry.id, sourceFiles)).toThrow('no longer exists')
  })

  it('keeps the link across a workflow switch', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)

    const otherState = createAndSwitch(repository, sourcePath, 'Empty')
    expect(otherState.boards?.[sourcePath]?.laneStoreLinks).toBeUndefined()
    const backState = repository.activateWorkflow(sourcePath, 'default')
    expect(backState.boards?.[sourcePath]?.laneStoreLinks?.prd?.storeEntryId).toBe(onlyEntry(repository).id)
  })

  it('saves a pulled lane into the active workflow, so a switch away and back keeps it', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.addLaneFromStore(otherPath, onlyEntry(repository).id, otherFiles)

    advanceClock()
    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/v2/' })
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    pullLaneUpdates(repository, otherPath, otherFiles)
    createAndSwitch(repository, otherPath, 'Empty')
    const backState = repository.activateWorkflow(otherPath, 'default')

    expect(repository.lane(otherPath, 'prd')?.outputTarget).toBe('docs/v2/')
    expect(backState.boards?.[otherPath]?.laneStoreLinks?.prd?.updatePending).toBe(false)
  })

  it('refuses a store lane whose prompt folder another lane here already uses', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    repository.createSwimLane(otherPath, { id: 'local-prd', name: 'PRD', agentPrompt: '', agentFilePath: '' })

    expect(() => repository.addLaneFromStore(otherPath, onlyEntry(repository).id, otherFiles)).toThrow('prompt folder')
  })

  it('republishes a lane saved before linking into its existing entry', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = publishedBoards(userDataPath)
    repository.publishLane(sourcePath, 'prd', sourceFiles)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    database.exec('UPDATE swim_lanes SET store_entry_id = NULL, synced_at = NULL, synced_fingerprint = NULL')
    database.close()

    advanceClock()
    repository.publishLane(sourcePath, 'prd', sourceFiles)

    expect(repository.laneStoreHistory(onlyEntry(repository).id)).toHaveLength(2)
  })

  it('backfills one version per pre-history entry, once', () => {
    const userDataPath = freshUserDataPath()
    const legacy = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    legacy.exec(
      `CREATE TABLE lane_store (id TEXT PRIMARY KEY, lane_id TEXT NOT NULL, origin_project_path TEXT NOT NULL, name TEXT NOT NULL,
       lane_json TEXT NOT NULL, agent_markdown TEXT NOT NULL DEFAULT '', orchestrator_markdown TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
    )
    legacy.exec(
      `INSERT INTO lane_store VALUES ('old', 'prd', '/boards/a', 'PRD', '{}', '# Agent', '', '2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z')`
    )
    legacy.close()

    new StateRepository(userDataPath).close()
    const reopened = new StateRepository(userDataPath)

    expect(reopened.laneStoreHistory('old')).toEqual([
      expect.objectContaining({ publishedByProjectPath: '/boards/a', publishedAt: '2026-11-02T00:00:00.000Z', isCurrent: true })
    ])
    expect(reopened.listLaneStore()).toEqual([expect.objectContaining({ id: 'old', linkedBoardCount: 0 })])
  })
})

describe('per-entity writes leave unrelated rows alone', () => {
  it('ticket create, update, move and delete touch only that ticket', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    const before = dumpRows(userDataPath)

    repository.createTicket(projectPath, { id: 'ticket-c', laneId: 'idea', title: 'C', description: '', createdAt: '2026-01-05T00:00:00.000Z' })
    repository.updateTicket('ticket-c', { title: 'C2' })
    repository.updateTicket('ticket-c', { laneId: 'prd' })
    const afterEdits = dumpRows(userDataPath)
    repository.deleteTicket('ticket-c')
    const afterDelete = dumpRows(userDataPath)

    expect(ticketRowsExcept(afterEdits.tickets, 'ticket-c')).toEqual(before.tickets)
    expect(afterDelete.tickets).toEqual(before.tickets)
    expect(afterDelete.lanes).toEqual(before.lanes)
    expect(afterDelete.projects).toEqual(before.projects)
  })

  it('lane create, update and delete touch only that lane', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    const before = dumpRows(userDataPath)

    repository.createSwimLane(projectPath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.updateSwimLane(projectPath, 'qa', { name: 'In QA' })
    const afterEdits = dumpRows(userDataPath)
    repository.deleteSwimLane(projectPath, 'qa')
    const afterDelete = dumpRows(userDataPath)

    expect(laneRowsExcept(afterEdits.lanes, projectPath, 'qa')).toEqual(before.lanes)
    expect(afterDelete).toEqual(before)
  })

  it('a lane reorder touches only that board', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    const before = dumpRows(userDataPath)

    repository.reorderSwimLanes(projectPath, ['prd', 'idea'])
    const after = dumpRows(userDataPath)

    expect(laneRowsOf(after.lanes, OTHER_PROJECT_PATH)).toEqual(laneRowsOf(before.lanes, OTHER_PROJECT_PATH))
    expect(after.tickets).toEqual(before.tickets)
    expect(after.projects).toEqual(before.projects)
  })

  it('a project update touches only that project row', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    const before = dumpRows(userDataPath)

    repository.updateProject(projectPath, { notes: 'n' })
    const after = dumpRows(userDataPath)

    expect(after.projects.filter((row) => row.path !== projectPath)).toEqual(
      before.projects.filter((row) => row.path !== projectPath)
    )
    expect(after.tickets).toEqual(before.tickets)
    expect(after.lanes).toEqual(before.lanes)
  })

  it('keeps what a second connection changed between the read and the write', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    repository.getState()
    const otherWriter = new StateRepository(userDataPath)
    otherWriter.updateTicket('ticket-x', { title: 'X by agent' })
    otherWriter.updateSwimLane(OTHER_PROJECT_PATH, 'prd', { name: 'PRD by agent' })
    otherWriter.updateProject(OTHER_PROJECT_PATH, { notes: 'agent notes' })
    const afterOtherWriter = dumpRows(userDataPath)

    repository.updateTicket('ticket-a', { title: 'A edited' })
    repository.createSwimLane(projectPath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.reorderSwimLanes(projectPath, ['qa', 'prd', 'idea'])
    repository.updateProject(projectPath, { notes: 'mine' })
    const after = dumpRows(userDataPath)

    expect(ticketRowsExcept(after.tickets, 'ticket-a')).toEqual(ticketRowsExcept(afterOtherWriter.tickets, 'ticket-a'))
    expect(laneRowsOf(after.lanes, OTHER_PROJECT_PATH)).toEqual(laneRowsOf(afterOtherWriter.lanes, OTHER_PROJECT_PATH))
    expect(after.projects.find((row) => row.path === OTHER_PROJECT_PATH)?.notes).toBe('agent notes')
  })
})

describe('per-entity writes and the save baseline', () => {
  // The renderer splices each written entity into its state, so a later
  // whole-state save (a scan, board preferences) carries them unchanged. With
  // the baseline patched they diff as nothing, and an agent's later edit to the
  // same rows survives instead of being overwritten from the renderer's copy.
  it('a later whole-state save does not write them back over an outside edit', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = twoProjectRepository(userDataPath)
    repository.getState()

    repository.updateTicket('ticket-a', { title: 'A edited' })
    repository.createTicket(projectPath, { id: 'ticket-c', laneId: 'idea', title: 'C', description: '', createdAt: '2026-01-05T00:00:00.000Z' })
    repository.deleteTicket('ticket-b')
    repository.createSwimLane(projectPath, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.updateSwimLane(projectPath, 'idea', { name: 'Ideas' })
    repository.reorderSwimLanes(projectPath, ['qa', 'prd', 'idea'])
    repository.updateProject(projectPath, { notes: 'mine' })
    const rendererState = new StateRepository(userDataPath).getState()

    const agent = new StateRepository(userDataPath)
    agent.updateTicket('ticket-a', { title: 'A by agent' })
    agent.updateSwimLane(projectPath, 'idea', { name: 'Ideas by agent' })
    agent.updateProject(projectPath, { notes: 'agent notes' })
    repository.saveState({ ...rendererState, scanDirectories: [...rendererState.scanDirectories, '/Users/example/More'] })

    const reloaded = new StateRepository(userDataPath).getState()
    const board = reloaded.boards![projectPath]
    expect(board.tickets.map((ticket) => [ticket.id, ticket.title])).toEqual([
      ['ticket-a', 'A by agent'],
      ['ticket-c', 'C']
    ])
    expect(board.lanes.map((lane) => [lane.id, lane.name])).toEqual([
      ['qa', 'QA'],
      ['prd', 'PRD'],
      ['idea', 'Ideas by agent']
    ])
    expect(reloaded.snapshot.projects.find((project) => project.path === projectPath)?.notes).toBe('agent notes')
    expect(reloaded.scanDirectories).toContain('/Users/example/More')
  })
})

describe('concurrent writers', () => {
  it('keeps a sqlite3 CLI edit to another ticket through the next whole-state save', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const rendererState = repository.getState()

    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    cli.prepare("UPDATE tickets SET title = 'Edited in the CLI' WHERE id = 'ticket-b'").run()
    cli.prepare(
      `INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at)
       VALUES ('ticket-cli', ?, 'idea', 3, 'Inserted in the CLI', '', '2026-01-04T00:00:00.000Z')`
    ).run(projectPath)
    cli.close()

    const board = rendererState.boards![projectPath]
    board.tickets[0] = { ...board.tickets[0], title: 'Edited in the app' }
    const returned = repository.saveState(rendererState)

    const titles = reopenedBoard(userDataPath, projectPath).tickets.map((ticket) => ticket.title)
    expect(titles).toEqual(['Edited in the app', 'Edited in the CLI', 'Inserted in the CLI'])
    // The renderer adopts what saveState returns, so it sees the CLI edits too.
    expect(returned.boards![projectPath].tickets.map((ticket) => ticket.title)).toEqual(titles)
  })

  it('keeps a CLI lane move when the app edits a different field of the same ticket', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const rendererState = repository.getState()

    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    cli.prepare("UPDATE tickets SET lane_id = 'prd' WHERE id = 'ticket-a'").run()
    cli.close()

    // The renderer still holds ticket-a in 'idea' and edits only its title.
    const board = rendererState.boards![projectPath]
    board.tickets[0] = { ...board.tickets[0], title: 'Renamed in the app' }
    repository.saveState(rendererState)

    const ticket = reopenedBoard(userDataPath, projectPath).tickets.find((entry) => entry.id === 'ticket-a')!
    expect(ticket.laneId).toBe('prd')
    expect(ticket.title).toBe('Renamed in the app')
  })

  // sqlite3's readfile() returns a BLOB, which SQLite keeps as-is in a TEXT column.
  it('reads BLOB-stored text and JSON columns as text, and keeps them intact through a save', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)

    const asBlob = (text: string) => new TextEncoder().encode(text)
    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    cli
      .prepare("UPDATE tickets SET description = ?, checklist_json = ?, labels_json = ? WHERE id = 'ticket-b'")
      .run(asBlob('## Context\nÜnïcode'), asBlob('[{"text":"read it","done":false}]'), asBlob('["agent"]'))
    cli.close()

    const expected = {
      description: '## Context\nÜnïcode',
      checklist: [{ text: 'read it', done: false }],
      labels: ['agent']
    }
    const state = repository.getState()
    const tickets = state.boards![projectPath].tickets
    const ticketIndex = tickets.findIndex((ticket) => ticket.id === 'ticket-b')
    expect(tickets[ticketIndex]).toMatchObject(expected)

    tickets[ticketIndex] = { ...tickets[ticketIndex], title: 'Edited in the app' }
    repository.saveState(state)

    const reopened = reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === 'ticket-b')
    expect(reopened).toMatchObject({ ...expected, title: 'Edited in the app' })

    // Editing the ticket rewrites its row, so the BLOBs are stored as TEXT from then on.
    const inspector = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const storedTypes = inspector
      .prepare("SELECT typeof(description) AS description, typeof(checklist_json) AS checklist FROM tickets WHERE id = 'ticket-b'")
      .get()
    inspector.close()
    expect(storedTypes).toEqual({ description: 'text', checklist: 'text' })
  })

  it('writes a field the app cleared', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const rendererState = repository.getState()

    const board = rendererState.boards![projectPath]
    board.tickets[0] = { ...board.tickets[0], labels: undefined }
    repository.saveState(rendererState)

    const ticket = reopenedBoard(userDataPath, projectPath).tickets.find((entry) => entry.id === 'ticket-a')!
    expect(ticket.labels).toBeUndefined()
  })

  it('reports changes committed by another connection, not its own writes', () => {
    const userDataPath = freshUserDataPath()
    const { repository } = seededRepository(userDataPath)
    const rendererState = repository.getState()
    expect(repository.hasExternalChanges()).toBe(false)

    repository.saveState({ ...rendererState, scanDirectories: ['/Users/example/Other'] })
    expect(repository.hasExternalChanges()).toBe(false)

    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    cli.prepare("UPDATE tickets SET title = 'From outside' WHERE id = 'ticket-b'").run()
    cli.close()
    expect(repository.hasExternalChanges()).toBe(true)

    repository.getState()
    expect(repository.hasExternalChanges()).toBe(false)
  })

  it('lets two repositories on one file write different rows without losing either', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const first = new StateRepository(userDataPath)
    const second = new StateRepository(userDataPath)
    const firstState = first.getState()
    const secondState = second.getState()

    firstState.boards![projectPath].tickets[0].title = 'First instance'
    secondState.boards![projectPath].tickets[1].title = 'Second instance'
    first.saveState(firstState)
    second.saveState(secondState)

    const titles = reopenedBoard(userDataPath, projectPath).tickets.map((ticket) => ticket.title)
    expect(titles).toEqual(['First instance', 'Second instance'])
  })

  it('gives tickets created at once by two instances distinct numbers', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const first = new StateRepository(userDataPath)
    const second = new StateRepository(userDataPath)

    // Both renderers number their new ticket 3 from their own copy of the board.
    const newTicket = (id: string) => ({ id, number: 3, laneId: 'idea', title: id, description: '', createdAt: '' })
    const firstState = first.getState()
    const secondState = second.getState()
    firstState.boards![projectPath].tickets.push(newTicket('from-first'))
    secondState.boards![projectPath].tickets.push(newTicket('from-second'))
    first.saveState(firstState)
    second.saveState(secondState)
    const rowLevel = first.createTicket(projectPath, { id: 'row-level', laneId: 'idea', title: '', description: '', createdAt: '' })

    const numbers = reopenedBoard(userDataPath, projectPath).tickets.map((ticket) => [ticket.id, ticket.number])
    expect(numbers).toEqual([
      ['ticket-a', 1],
      ['ticket-b', 2],
      ['from-first', 3],
      ['from-second', 4],
      ['row-level', 5]
    ])
    expect(rowLevel.number).toBe(5)
  })
})

describe('legacy databases', () => {
  // sql.js wrote plain rollback-journal SQLite files, which is what a fresh
  // DatabaseSync produces before anything switches it to WAL.
  it('opens a sql.js-era file in place with its data intact, adds new columns and backs it up', () => {
    const userDataPath = freshUserDataPath()
    // sql.js ran with foreign keys off; node:sqlite turns them on by default.
    const legacy = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME), {
      enableForeignKeyConstraints: false
    })
    legacy.exec(`CREATE TABLE swim_lanes (
      id TEXT NOT NULL, project_path TEXT NOT NULL, name TEXT NOT NULL, agent_prompt TEXT NOT NULL,
      agent_file_path TEXT NOT NULL, position INTEGER NOT NULL, is_unassigned INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (project_path, id))`)
    legacy.exec(SCHEMA_SQL)
    legacy.exec(`
      INSERT INTO users VALUES ('local', 'Local', '2026-01-01T00:00:00.000Z');
      INSERT INTO projects (path, name, status, priority, notes, source, has_git, has_package_json, has_readme, last_scanned_at)
        VALUES ('/legacy', 'Legacy', 'active', 'medium', '', 'scan', 1, 0, 0, '2026-01-01T00:00:00.000Z');
      INSERT INTO project_members VALUES ('/legacy', 'local', '2026-01-01T00:00:00.000Z');
      INSERT INTO swim_lanes VALUES ('idea', '/legacy', 'Idea', '', '', 0, 0);
      INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at)
        VALUES ('old-ticket', '/legacy', 'idea', 1, 'From sql.js', '', '2026-01-01T00:00:00.000Z');
      INSERT INTO tickets (id, project_path, lane_id, assignee_id, number, title, description, created_at)
        VALUES ('ghost-assignee', '/legacy', 'idea', 'gone-user', 2, 'Kept', '', '2026-01-01T00:00:00.000Z');
      INSERT INTO project_members VALUES ('/deleted', 'local', '2026-01-01T00:00:00.000Z');
      INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at)
        VALUES ('orphan-ticket', '/deleted', 'idea', 1, 'Orphan', '', '2026-01-01T00:00:00.000Z');
      INSERT INTO user_settings VALUES ('local', 'version', '1');`)
    expect(legacy.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('delete')
    legacy.close()

    const state = new StateRepository(userDataPath).getState()
    expect(state.snapshot.projects.map((project) => project.name)).toEqual(['Legacy'])
    expect(state.boards!['/legacy'].tickets.map((ticket) => ticket.title)).toEqual(['From sql.js', 'Kept'])
    expect(state.boards!['/legacy'].lanes[0].outputTarget).toBe('')
    expect(state.boards!['/legacy'].lanes[0].orchestratorPrompt).toBe('')
    expect(state.boards!['/legacy'].lanes[0].orchestratorFilePath).toBe('')
    expect(state.boards!['/legacy'].lanes[0].currentAgentOrchestratorPrompt).toBe('')
    expect(state.boards!['/legacy'].lanes[0].fullAuto).toBe(false)
    expect(existsSync(path.join(userDataPath, LEGACY_BACKUP_FILE_NAME))).toBe(true)

    const reopened = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    expect(reopened.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal')
    const remainingViolations = reopened.prepare('PRAGMA foreign_key_check').all()
    expect(remainingViolations.map((violation) => violation.parent)).toEqual(['users'])
    reopened.close()
  })

  it('does not back up a database that is already in WAL mode', () => {
    const userDataPath = freshUserDataPath()
    new StateRepository(userDataPath)
    new StateRepository(userDataPath)
    expect(existsSync(path.join(userDataPath, LEGACY_BACKUP_FILE_NAME))).toBe(false)
  })
})

describe('shared projects', () => {
  it('shows one user the edits another made to the same ticket', () => {
    const userDataPath = freshUserDataPath()
    const asAlice = new StateRepository(userDataPath, 'alice')
    const seeded = asAlice.saveState({ ...stateWithBoard(), userId: 'alice' })
    const projectPath = seeded.snapshot.projects[0].path

    // Bob joins the same project, then re-titles a ticket Alice created.
    const asBob = new StateRepository(userDataPath, 'bob')
    const bobState = asBob.getState()
    expect(bobState.snapshot.projects).toHaveLength(0)

    asBob.addProjectMember(projectPath, 'bob')
    const joined = asBob.getState()
    expect(joined.snapshot.projects).toHaveLength(1)

    const board = joined.boards![projectPath]
    board.tickets[0] = { ...board.tickets[0], title: 'Edited by Bob', assigneeId: 'bob' }
    asBob.saveState(joined)

    const aliceSees = new StateRepository(userDataPath, 'alice').getState()
    expect(aliceSees.boards![projectPath].tickets[0].title).toBe('Edited by Bob')
    expect(aliceSees.boards![projectPath].tickets[0].assigneeId).toBe('bob')
  })

  it('leaves projects a user cannot see untouched when they save', () => {
    const userDataPath = freshUserDataPath()
    const asAlice = new StateRepository(userDataPath, 'alice')
    const seeded = asAlice.saveState({ ...stateWithBoard(), userId: 'alice' })
    const projectPath = seeded.snapshot.projects[0].path

    const asBob = new StateRepository(userDataPath, 'bob')
    asBob.saveState(asBob.getState())

    const aliceSees = new StateRepository(userDataPath, 'alice').getState()
    expect(aliceSees.snapshot.projects).toHaveLength(1)
    expect(aliceSees.boards![projectPath].tickets).toHaveLength(2)
  })
})

describe('board preferences', () => {
  it('survives a reopen and stays private to the user who set it', () => {
    const userDataPath = freshUserDataPath()
    const asAlice = new StateRepository(userDataPath, 'alice')
    const seeded = asAlice.saveState({ ...stateWithBoard(), userId: 'alice' })
    const projectPath = seeded.snapshot.projects[0].path

    asAlice.saveState({
      ...asAlice.getState(),
      boardPreferences: {
        [projectPath]: {
          laneWidths: { idea: 420 },
          hiddenLaneIds: ['github-issues'],
          cardFields: ['number']
        }
      }
    })

    const aliceReopened = new StateRepository(userDataPath, 'alice').getState()
    expect(aliceReopened.boardPreferences?.[projectPath]).toEqual({
      laneWidths: { idea: 420 },
      hiddenLaneIds: ['github-issues'],
      cardFields: ['number']
    })

    const asBob = new StateRepository(userDataPath, 'bob')
    asBob.addProjectMember(projectPath, 'bob')
    expect(asBob.getState().boardPreferences).toEqual({})
  })
})

describe('theme', () => {
  it('survives a reopen and stays private to the user who set it', () => {
    const userDataPath = freshUserDataPath()
    const asAlice = new StateRepository(userDataPath, 'alice')
    const seeded = asAlice.saveState({ ...stateWithBoard(), userId: 'alice' })
    const projectPath = seeded.snapshot.projects[0].path
    expect(asAlice.getState().themeId).toBeUndefined()

    asAlice.saveState({ ...asAlice.getState(), themeId: 'dracula' })

    expect(new StateRepository(userDataPath, 'alice').getState().themeId).toBe('dracula')
    const asBob = new StateRepository(userDataPath, 'bob')
    asBob.addProjectMember(projectPath, 'bob')
    expect(asBob.getState().themeId).toBeUndefined()
  })
})

describe('StateRepository archived projects', () => {
  it('keeps an archived project and its board through a save and reopen', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const loaded = repository.getState()
    const archivedProjects = loaded.snapshot.projects.map((project) => ({ ...project, archived: true }))
    repository.saveState({ ...loaded, snapshot: { ...loaded.snapshot, projects: archivedProjects } })

    const reopened = new StateRepository(userDataPath).getState()
    expect(reopened.snapshot.projects.map((project) => [project.path, project.archived])).toEqual([[projectPath, true]])
    expect(reopened.boards?.[projectPath].tickets.map((ticket) => ticket.id)).toEqual(['ticket-a', 'ticket-b'])
  })

  it('adds the archived column to a database created before it existed', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE projects DROP COLUMN archived')
    olderDatabase.close()

    const reopened = new StateRepository(userDataPath).getState()
    expect(reopened.snapshot.projects.map((project) => [project.path, project.archived])).toEqual([[projectPath, false]])
  })

  it('creates the unassigned lane row the first time it is configured', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const initial = stateWithBoard()
    const projectPath = initial.snapshot.projects[0].path
    const { unassignedLane: _dropped, ...boardWithoutUnassigned } = initial.boards![projectPath]
    const saved = repository.saveState({ ...initial, boards: { [projectPath]: boardWithoutUnassigned } })

    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const countUnassignedRows = () =>
      database.prepare('SELECT COUNT(*) AS count FROM swim_lanes WHERE is_unassigned = 1').get() as { count: number }
    expect(countUnassignedRows().count).toBe(0)

    const agentFilePath = `${projectPath}/agent-context/app-No-status-AgentContext.md`
    const patch = { agentPrompt: 'Triage this.', agentFilePath }
    const updatedBoard = updateLaneInBoard(saved.boards![projectPath], UNASSIGNED_LANE_ID, patch)
    repository.saveState({ ...saved, boards: { [projectPath]: updatedBoard } })

    const row = database
      .prepare('SELECT id, agent_file_path FROM swim_lanes WHERE is_unassigned = 1')
      .get() as { id: string; agent_file_path: string }
    database.close()
    expect(row).toEqual({ id: UNASSIGNED_LANE_ID, agent_file_path: agentFilePath })
    expect(reopenedBoard(userDataPath, projectPath).unassignedLane?.agentFilePath).toBe(agentFilePath)
  })
})

describe('closed_at triggers (#27)', () => {
  const ISO_TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
  const setUp = () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const state = stateWithBoard()
    const projectPath = state.snapshot.projects[0].path
    state.boards[projectPath].lanes.push(
      { id: 'in-dev', name: 'In Dev', agentPrompt: '', agentFilePath: '', closesTicket: true },
      { id: 'in-production', name: 'In Production', agentPrompt: '', agentFilePath: '', closesTicket: true }
    )
    repository.saveState(state)
    // A second connection stands in for an agent running the sqlite3 CLI.
    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const closedAt = (ticketId: string) =>
      cli.prepare('SELECT closed_at FROM tickets WHERE id = ?').get(ticketId)?.closed_at as string | null
    const moveWithCli = (ticketId: string, laneId: string) =>
      cli.prepare('UPDATE tickets SET lane_id = ? WHERE id = ?').run(laneId, ticketId)
    return { userDataPath, repository, projectPath, cli, closedAt, moveWithCli }
  }

  it('stamps on a move into a closing lane, keeps it closing to closing, clears it on the way out', () => {
    const { cli, closedAt, moveWithCli } = setUp()
    expect(closedAt('ticket-a')).toBeNull()

    moveWithCli('ticket-a', 'in-dev')
    const stamped = closedAt('ticket-a')
    expect(stamped).toMatch(ISO_TIMESTAMP)

    cli.prepare("UPDATE tickets SET closed_at = '2026-01-05T00:00:00.000Z' WHERE id = 'ticket-a'").run()
    moveWithCli('ticket-a', 'in-production')
    expect(closedAt('ticket-a')).toBe('2026-01-05T00:00:00.000Z')

    moveWithCli('ticket-a', 'idea')
    expect(closedAt('ticket-a')).toBeNull()
    cli.close()
  })

  it('stamps a ticket created straight into a closing lane, and an app-side move', () => {
    const { repository, projectPath, cli, closedAt } = setUp()
    const created = repository.createTicket(projectPath, {
      id: 'ticket-c',
      laneId: 'in-dev',
      title: 'C',
      description: '',
      createdAt: '2026-01-01T00:00:00.000Z'
    })
    expect(closedAt(created.id)).toMatch(ISO_TIMESTAMP)

    repository.updateTicket('ticket-b', { laneId: 'in-production' })
    expect(closedAt('ticket-b')).toMatch(ISO_TIMESTAMP)
    cli.close()
  })

  it('an app save that rewrites the row, lane_id included, leaves closed_at alone', () => {
    const { repository, projectPath, cli, closedAt, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'in-dev')
    cli.prepare("UPDATE tickets SET closed_at = '2026-01-05T00:00:00.000Z' WHERE id = 'ticket-a'").run()

    const state = repository.getState()
    const ticket = state.boards[projectPath].tickets.find((entry) => entry.id === 'ticket-a')!
    ticket.title = 'Renamed'
    repository.saveState(state)

    expect(closedAt('ticket-a')).toBe('2026-01-05T00:00:00.000Z')
    cli.close()
  })

  it('flagging a lane later closes what sits in it; unflagging reopens them', () => {
    const { repository, projectPath, cli, closedAt } = setUp()
    const state = repository.getState()
    state.boards[projectPath] = updateLaneInBoard(state.boards[projectPath], 'idea', { closesTicket: true })
    repository.saveState(state)
    expect(closedAt('ticket-a')).toBe('2026-01-01T00:00:00.000Z')

    const next = repository.getState()
    next.boards[projectPath] = updateLaneInBoard(next.boards[projectPath], 'idea', { closesTicket: false })
    repository.saveState(next)
    expect(closedAt('ticket-a')).toBeNull()
    cli.close()
  })

  it('a lane row first inserted already flagged closes what sits in it', () => {
    const { projectPath, cli, closedAt, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'later-lane')
    cli
      .prepare(
        `INSERT INTO swim_lanes (id, project_path, name, agent_prompt, agent_file_path, position, closes_ticket) VALUES ('later-lane', ?, 'Later', '', '', 99, 1)`
      )
      .run(projectPath)
    expect(closedAt('ticket-a')).toMatch(ISO_TIMESTAMP)
    cli.close()
  })

  it('a closing → closing move stamps a ticket that never got a closed_at', () => {
    const { cli, closedAt, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'in-dev')
    cli.exec("UPDATE tickets SET closed_at = NULL WHERE id = 'ticket-a'")
    moveWithCli('ticket-a', 'in-production')
    expect(closedAt('ticket-a')).toMatch(ISO_TIMESTAMP)
    cli.close()
  })

  it('upgrading an older file seeds the closing lanes once and backfills their tickets', () => {
    const { userDataPath, cli, closedAt, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'in-dev')
    cli.exec(`
      UPDATE swim_lanes SET closes_ticket = 0;
      UPDATE tickets SET closed_at = NULL, updated_at = '2026-02-02T00:00:00.000Z' WHERE id = 'ticket-a';
      UPDATE schema_meta SET version = 4;
    `)

    new StateRepository(userDataPath)
    const seeded = cli.prepare("SELECT id FROM swim_lanes WHERE closes_ticket = 1 ORDER BY id").all().map((row) => row.id)
    expect(seeded).toEqual(['in-dev', 'in-production'])
    expect(closedAt('ticket-a')).toBe('2026-02-02T00:00:00.000Z')

    // Already at the current version: a lane the user unflagged stays unflagged.
    cli.exec("UPDATE swim_lanes SET closes_ticket = 0 WHERE id = 'in-dev'")
    new StateRepository(userDataPath)
    const flag = cli.prepare("SELECT closes_ticket FROM swim_lanes WHERE id = 'in-dev'").get()?.closes_ticket
    expect(flag).toBe(0)
    cli.close()
  })

  it('leaves the retired waits_for_pull_request_merge column dormant', () => {
    const { userDataPath, projectPath, cli } = setUp()
    cli
      .prepare(
        `INSERT INTO swim_lanes (id, project_path, name, agent_prompt, agent_file_path, position, waits_for_pull_request_merge) VALUES ('in-pr', ?, 'In PR', '', '', 98, 0), ('legacy', ?, 'Legacy', '', '', 99, 1)`
      )
      .run(projectPath, projectPath)
    cli.exec('UPDATE schema_meta SET version = 5')

    const repository = new StateRepository(userDataPath)
    const inPr = repository.getState().boards![projectPath].lanes.find((entry) => entry.id === 'in-pr')
    expect(inPr).toBeDefined()
    expect(inPr).not.toHaveProperty('waitsForPullRequestMerge')
    repository.updateSwimLane(projectPath, 'legacy', { name: 'Old Merge Request' })

    // in-pr staying 0 proves the old seed is gone; legacy staying 1 proves updates leave the column alone.
    const flags = cli.prepare('SELECT id, waits_for_pull_request_merge AS flag FROM swim_lanes WHERE waits_for_pull_request_merge = 1').all()
    expect(flags).toEqual([{ id: 'legacy', flag: 1 }])
    cli.close()
  })

  it('upgrading an older file copies each orchestrator prompt override into the current prompt once', () => {
    const { userDataPath, projectPath, cli } = setUp()
    const snapshotRows = [
      { id: 'planned', name: 'Planned', orchestrator_prompt_override: 'Snapshot {{tickets}}' },
      { id: 'blank', name: 'Blank', orchestrator_prompt_override: '   ' }
    ]
    cli
      .prepare(`INSERT INTO workflows (id, project_path, name, position, lanes_json) VALUES ('other', ?, 'Other', 1, ?)`)
      .run(projectPath, JSON.stringify(snapshotRows))
    cli.exec(`
      UPDATE swim_lanes SET orchestrator_prompt_override = 'Watch {{tickets}}' WHERE id = 'in-dev';
      UPDATE swim_lanes SET orchestrator_prompt_override = '  ' WHERE id = 'idea';
      UPDATE schema_meta SET version = 6;
    `)
    const currentPrompt = (laneId: string) =>
      cli.prepare('SELECT current_agent_orchestrator_prompt AS prompt FROM swim_lanes WHERE id = ?').get(laneId)?.prompt

    const repository = new StateRepository(userDataPath)
    expect(currentPrompt('in-dev')).toBe('Watch {{tickets}}')
    expect(currentPrompt('idea')).toBe('')
    const inDev = repository.getState().boards![projectPath].lanes.find((entry) => entry.id === 'in-dev')
    expect(inDev?.currentAgentOrchestratorPrompt).toBe('Watch {{tickets}}')
    const snapshotJson = cli.prepare("SELECT lanes_json FROM workflows WHERE id = 'other'").get()?.lanes_json
    const copiedSnapshot = JSON.parse(String(snapshotJson)) as Record<string, unknown>[]
    expect(copiedSnapshot.map((row) => row.current_agent_orchestrator_prompt)).toEqual(['Snapshot {{tickets}}', undefined])

    repository.updateSwimLane(projectPath, 'in-dev', { currentAgentOrchestratorPrompt: '' })
    new StateRepository(userDataPath)
    expect(currentPrompt('in-dev')).toBe('')
    cli.close()
  })

  it('counts closed tickets per window, only for visible, non-archived projects', () => {
    const { repository, projectPath, cli } = setUp()
    cli.exec(`
      UPDATE tickets SET lane_id = 'in-dev' WHERE id IN ('ticket-a', 'ticket-b');
      UPDATE tickets SET closed_at = '2026-11-09T10:00:00.000Z' WHERE id = 'ticket-a';
      UPDATE tickets SET closed_at = '2026-03-01T10:00:00.000Z' WHERE id = 'ticket-b';
    `)
    const windows = {
      today: '2026-11-09T05:00:00.000Z',
      week: '2026-11-02T10:00:00.000Z',
      month: '2026-11-01T04:00:00.000Z',
      year: '2026-01-01T05:00:00.000Z'
    }
    const [metrics] = repository.closedTicketMetrics([projectPath, '/not/a/project'], windows)
    expect(metrics).toMatchObject({
      projectPath,
      hasClosingLanes: true,
      closed: { today: 1, week: 1, month: 1, year: 2 }
    })
    expect(repository.closedTicketMetrics(['/not/a/project'], windows)).toEqual([])

    cli.exec(`UPDATE projects SET archived = 1`)
    expect(repository.closedTicketMetrics([projectPath], windows)).toEqual([])
    cli.close()
  })

  it('lists completed work only from closing lanes, only for visible, non-archived projects', () => {
    const { repository, projectPath, cli } = setUp()
    cli.exec(`
      UPDATE tickets SET lane_id = 'in-dev', pull_request_url = 'https://github.com/o/r/pull/9',
        pull_request_merged_at = '2026-11-08T10:00:00.000Z' WHERE id = 'ticket-a';
      UPDATE tickets SET closed_at = '2026-11-09T10:00:00.000Z' WHERE id = 'ticket-a';
    `)
    const completedWork = repository.completedWorkOf(projectPath)
    expect(completedWork?.items).toEqual([
      expect.objectContaining({
        closedAt: '2026-11-09T10:00:00.000Z',
        pullRequestUrl: 'https://github.com/o/r/pull/9',
        pullRequestMergedAt: '2026-11-08T10:00:00.000Z'
      })
    ])
    expect(repository.completedWorkOf('/not/a/project')).toBeUndefined()

    cli.exec(`UPDATE projects SET archived = 1`)
    expect(repository.completedWorkOf(projectPath)).toBeUndefined()
    cli.close()
  })
})

describe('snapshots', () => {
  const snapshotsIn = (userDataPath: string) => path.join(userDataPath, SNAPSHOTS_DIRECTORY_NAME)
  const snapshotNames = (userDataPath: string) => {
    const fileNames = readdirSync(snapshotsIn(userDataPath))
    return fileNames.filter(isSnapshotFileName).sort()
  }
  const integrityOf = (snapshotPath: string) => {
    const snapshot = new DatabaseSync(snapshotPath)
    const result = snapshot.prepare('PRAGMA integrity_check').get()?.integrity_check
    snapshot.close()
    return result
  }
  const backdate = (filePath: string, hours: number) => {
    const past = new Date(Date.now() - hours * 60 * 60 * 1000)
    utimesSync(filePath, past, past)
  }

  it('skips a brand-new database and snapshots an existing one on launch', () => {
    const userDataPath = freshUserDataPath()
    new StateRepository(userDataPath)
    expect(existsSync(snapshotsIn(userDataPath))).toBe(false)

    new StateRepository(userDataPath)
    const names = snapshotNames(userDataPath)
    expect(names).toHaveLength(1)
    expect(integrityOf(path.join(snapshotsIn(userDataPath), names[0]))).toBe('ok')
  })

  it('takes at most one launch snapshot per 24 hours', () => {
    const userDataPath = freshUserDataPath()
    new StateRepository(userDataPath)
    new StateRepository(userDataPath)
    new StateRepository(userDataPath)
    const [firstName] = snapshotNames(userDataPath)
    expect(snapshotNames(userDataPath)).toHaveLength(1)

    backdate(path.join(snapshotsIn(userDataPath), firstName), 25)
    new StateRepository(userDataPath)
    expect(snapshotNames(userDataPath)).toHaveLength(2)
  })

  it(`keeps only the newest ${SNAPSHOT_RETENTION_COUNT} snapshots and leaves other files alone`, () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    mkdirSync(snapshotsIn(userDataPath), { recursive: true })
    const oldNames = [1, 2, 3, 4, 5, 6, 7, 8].map((day) => `project999-2000-01-0${day}T00-00-00-000Z.sqlite`)
    for (const name of oldNames) writeFileSync(path.join(snapshotsIn(userDataPath), name), '')
    writeFileSync(path.join(snapshotsIn(userDataPath), 'keep-me.sqlite'), '')

    const newPath = repository.backUpNow()

    const remaining = snapshotNames(userDataPath)
    expect(remaining).toHaveLength(SNAPSHOT_RETENTION_COUNT)
    expect(remaining).toContain(path.basename(newPath))
    expect(remaining).not.toContain(oldNames[0])
    expect(remaining).not.toContain(oldNames[1])
    expect(existsSync(path.join(snapshotsIn(userDataPath), 'keep-me.sqlite'))).toBe(true)
  })

  it('includes WAL-only commits and excludes other connections uncommitted rows', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const otherWriter = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    otherWriter.exec('PRAGMA wal_autocheckpoint = 0')
    otherWriter.exec("CREATE TABLE probe (value TEXT); INSERT INTO probe VALUES ('committed')")
    otherWriter.exec("BEGIN IMMEDIATE; INSERT INTO probe VALUES ('uncommitted')")

    try {
      const snapshotPath = repository.backUpNow()
      const snapshot = new DatabaseSync(snapshotPath)
      const values = snapshot.prepare('SELECT value FROM probe').all().map((row) => row.value)
      snapshot.close()
      expect(values).toEqual(['committed'])
      expect(integrityOf(snapshotPath)).toBe('ok')
    } finally {
      otherWriter.exec('ROLLBACK')
      otherWriter.close()
    }
  })

  it('never blocks startup when the snapshot fails', () => {
    const userDataPath = freshUserDataPath()
    seededRepository(userDataPath)
    // A file where the directory should be fails for root too, unlike chmod.
    writeFileSync(snapshotsIn(userDataPath), '')

    const repository = new StateRepository(userDataPath)
    const loadedState = repository.getState()
    const projectPath = loadedState.snapshot.projects[0].path
    const loadedBoard = loadedState.boards?.[projectPath]
    const ticketIds = loadedBoard?.tickets.map((ticket) => ticket.id)
    expect(ticketIds).toEqual(['ticket-a', 'ticket-b'])
    expect(statSync(snapshotsIn(userDataPath)).isFile()).toBe(true)
  })

  it('does not delete an existing snapshot when the new one collides with its name', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)

    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00.000Z'), toFake: ['Date'] })
    try {
      const existingPath = repository.backUpNow()
      expect(() => repository.backUpNow()).toThrow(/already exists/)
      expect(integrityOf(existingPath)).toBe('ok')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('StateRepository on a bad database file', () => {
  it('a corrupt file throws on open and is left byte-identical', () => {
    const userDataPath = freshUserDataPath()
    const databasePath = path.join(userDataPath, DATABASE_FILE_NAME)
    const garbage = Buffer.from('this is not a sqlite database, just some bytes '.repeat(200))
    writeFileSync(databasePath, garbage)

    expect(() => new StateRepository(userDataPath)).toThrow(/not a database/)
    expect(readFileSync(databasePath).equals(garbage)).toBe(true)
    expect(existsSync(path.join(userDataPath, LEGACY_BACKUP_FILE_NAME))).toBe(false)
  })

  // root opens files whatever their mode, so the open would succeed.
  it.skipIf(process.getuid?.() === 0)('an unreadable file throws on open instead of being replaced', () => {
    const userDataPath = freshUserDataPath()
    const seeded = new StateRepository(userDataPath)
    seeded.saveState(stateWithBoard())
    const databasePath = path.join(userDataPath, DATABASE_FILE_NAME)
    chmodSync(databasePath, 0o000)
    try {
      expect(() => new StateRepository(userDataPath)).toThrow(/unable to open/)
    } finally {
      chmodSync(databasePath, 0o644)
    }
    expect(new StateRepository(userDataPath).getState().scanDirectories).toEqual(['/Users/example/Projects'])
  })
})

describe('workflow store (#204)', () => {
  const sharedBoards = (userDataPath: string) => {
    const state = stateWithBoard()
    const sourceProject = state.snapshot.projects[0]
    const otherProject = { ...sourceProject, path: `${sourceProject.path}-other`, name: 'Other' }
    const otherBoard = { lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }], tickets: [] }
    new StateRepository(userDataPath).saveState({
      ...state,
      snapshot: { ...state.snapshot, projects: [sourceProject, otherProject] },
      boards: { ...state.boards, [otherProject.path]: otherBoard }
    })
    const repository = new StateRepository(userDataPath)
    const sourcePath = sourceProject.path
    const otherPath = otherProject.path
    const sourcePrompts = new Map<string, LanePrompts>([['PRD', { agent: '# PRD agent', orchestrator: '# PRD orchestrator' }]])
    const otherPrompts = new Map<string, LanePrompts>()
    const releaseState = cloneAndSwitch(repository, sourcePath, 'Release Flow')
    const releaseId = releaseState.boards?.[sourcePath].activeWorkflowId ?? ''
    return {
      repository,
      sourcePath,
      otherPath,
      releaseId,
      sourcePrompts,
      otherPrompts,
      sourceFiles: memoryPromptFiles(sourcePrompts),
      otherFiles: memoryPromptFiles(otherPrompts)
    }
  }

  const storeRows = (userDataPath: string) => {
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const rows = database.prepare('SELECT * FROM workflow_store').all()
    database.close()
    return rows
  }

  const summaryOf = (state: Project999State, projectPath: string, name: string) =>
    state.boards?.[projectPath].workflows?.find((workflow) => workflow.name === name)

  afterEach(() => {
    vi.useRealTimers()
  })

  it('publishes stored lanes and prompts, then republishes into the same entry', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, releaseId, sourcePrompts, sourceFiles } = sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))

    const published = repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    sourcePrompts.set('PRD', { agent: '# PRD agent v2', orchestrator: '' })
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    const republished = repository.publishWorkflow(sourcePath, releaseId, sourceFiles)

    const rows = storeRows(userDataPath)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      workflow_id: releaseId,
      origin_project_path: sourcePath,
      name: 'Release Flow',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-02T00:00:00.000Z'
    })
    const lanes = JSON.parse(String(rows[0].lanes_json))
    expect(lanes.map((lane: { id: string }) => lane.id)).toEqual(['idea', 'prd'])
    expect(lanes[1]).toMatchObject({ output_target: 'docs/prd/', agent_file_path: '', orchestrator_file_path: '' })
    expect(lanes[1]).not.toHaveProperty('project_path')
    expect(lanes[1]).not.toHaveProperty('auto_run_host')
    expect(JSON.parse(String(rows[0].prompts_json)).prd).toEqual({ agent: '# PRD agent v2', orchestrator: '' })
    expect(summaryOf(published, sourcePath, 'Release Flow')?.storeEntryId).toBe(rows[0].id)
    expect(summaryOf(republished, sourcePath, 'Release Flow')).toMatchObject({
      storeEntryId: rows[0].id,
      publishedAt: '2026-12-02T00:00:00.000Z',
      updatePending: false
    })
    expect(repository.listWorkflowStore()).toEqual([
      expect.objectContaining({ id: rows[0].id, name: 'Release Flow', laneCount: 2, originProjectPath: sourcePath })
    ])
  })

  const linkedFromOtherBoard = (userDataPath: string) => {
    const boards = sharedBoards(userDataPath)
    const { repository, sourcePath, otherPath, releaseId, sourceFiles, otherFiles } = boards
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [originalEntry] = storeRows(userDataPath)
    const added = repository.addWorkflowFromStore(otherPath, String(originalEntry.id), otherFiles)
    const otherReleaseId = summaryOf(added, otherPath, 'Release Flow')?.id ?? ''
    return { ...boards, originalEntry, otherReleaseId }
  }

  it('Republish → Overwrite from another board updates the shared entry in place', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, otherReleaseId, otherFiles, originalEntry } = linkedFromOtherBoard(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-05T00:00:00.000Z'))
    repository.renameWorkflow(otherPath, otherReleaseId, 'Release Flow v2')

    const overwritten = repository.publishWorkflow(otherPath, otherReleaseId, otherFiles, 'overwrite')

    const rows = storeRows(userDataPath)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: originalEntry.id,
      origin_project_path: sourcePath,
      name: 'Release Flow v2',
      updated_at: '2026-12-05T00:00:00.000Z'
    })
    expect(repository.listWorkflowStoreHistory(String(originalEntry.id))).toHaveLength(2)
    expect(summaryOf(overwritten, otherPath, 'Release Flow v2')?.storeEntryId).toBe(originalEntry.id)
  })

  it('Republish → Publish as new adds a separate entry from this board and relinks only it', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, otherReleaseId, otherFiles, originalEntry } = linkedFromOtherBoard(userDataPath)

    const publishedAsNew = repository.publishWorkflow(otherPath, otherReleaseId, otherFiles, 'new')

    const rows = storeRows(userDataPath)
    expect(rows).toHaveLength(2)
    expect(rows.find((row) => row.id === originalEntry.id)).toEqual(originalEntry)
    const newEntry = rows.find((row) => row.id !== originalEntry.id)!
    expect(newEntry).toMatchObject({ workflow_id: otherReleaseId, origin_project_path: otherPath, name: 'Release Flow' })
    expect(repository.listWorkflowStoreHistory(String(newEntry.id))).toHaveLength(1)
    expect(repository.listWorkflowStoreHistory(String(originalEntry.id))).toHaveLength(1)
    expect(summaryOf(publishedAsNew, otherPath, 'Release Flow')?.storeEntryId).toBe(newEntry.id)
    expect(summaryOf(publishedAsNew, sourcePath, 'Release Flow')?.storeEntryId).toBe(originalEntry.id)
  })

  it('keeps the store entry when its board workflow is deleted, so it can be added again', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, releaseId, sourceFiles } = sharedBoards(userDataPath)
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()

    repository.deleteWorkflow(sourcePath, releaseId)

    expect(repository.listWorkflowStore()).toEqual([entry])
    const readded = repository.addWorkflowFromStore(sourcePath, entry.id, sourceFiles)
    expect(summaryOf(readded, sourcePath, 'Release Flow')?.storeEntryId).toBe(entry.id)
  })

  it('publishes lane edits straight away, with no Save step', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, releaseId, sourceFiles } = sharedBoards(userDataPath)

    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/spec/' })
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)

    const [entry] = storeRows(userDataPath)
    expect(String(entry.lanes_json)).toContain('docs/spec/')
  })

  it('refuses an empty or unknown workflow', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, sourceFiles } = sharedBoards(userDataPath)

    const blankId = workflowIdNamed(createAndSwitch(repository, sourcePath, 'Blank'), sourcePath, 'Blank')
    expect(() => repository.publishWorkflow(sourcePath, blankId, sourceFiles)).toThrow('Add lanes')
    expect(() => repository.publishWorkflow(sourcePath, 'ghost', sourceFiles)).toThrow('does not exist')
    expect(storeRows(userDataPath)).toEqual([])
  })

  it('adds a published workflow to another board with its lanes and prompts, keeping the active workflow', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourceFiles, otherPrompts, otherFiles } = sharedBoards(userDataPath)
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()

    const added = repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)

    const otherBoard = added.boards?.[otherPath]
    expect(otherBoard?.activeWorkflowId).toBe('default')
    expect(otherBoard?.lanes.map((lane) => lane.id)).toEqual(['idea'])
    expect(summaryOf(added, otherPath, 'Release Flow')).toMatchObject({
      lanes: [
        { id: 'idea', name: 'Idea' },
        { id: 'prd', name: 'PRD' }
      ],
      storeEntryId: entry.id,
      updatePending: false
    })
    expect(otherPrompts.get('PRD')).toEqual({ agent: '# PRD agent', orchestrator: '# PRD orchestrator' })
    expect(() => repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)).toThrow('already on this board')
  })

  it('refuses a name already on the board, and rolls back when prompts fail to write', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourceFiles } = sharedBoards(userDataPath)
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    const failingFiles: WorkflowPromptFiles = {
      read: sourceFiles.read,
      write: () => {
        throw new Error('disk full')
      }
    }

    expect(() => repository.addWorkflowFromStore(otherPath, entry.id, failingFiles)).toThrow('disk full')
    expect(repository.workflowSummaries(otherPath).map((workflow) => workflow.name)).toEqual([])
    cloneAndSwitch(repository, otherPath, 'release flow')
    expect(() => repository.addWorkflowFromStore(otherPath, entry.id, sourceFiles)).toThrow('already exists')
  })

  it('deletes an entry and unlinks every board, keeping their lanes', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourceFiles, otherFiles } = sharedBoards(userDataPath)
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)

    const afterDelete = repository.deleteWorkflowStoreEntry(entry.id)

    expect(repository.listWorkflowStore()).toEqual([])
    for (const projectPath of [sourcePath, otherPath]) {
      const release = summaryOf(afterDelete, projectPath, 'Release Flow')
      expect(release?.storeEntryId).toBeUndefined()
      expect(release?.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
    }
  })

  it('pulls a republish into a linked board, and only after a republish', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourcePrompts, sourceFiles, otherPrompts, otherFiles } =
      sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)

    sourcePrompts.set('PRD', { agent: '# PRD agent v2', orchestrator: '# PRD orchestrator' })
    repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/spec/' })
    expect(repository.boardsWithWorkflowUpdates()).toEqual([])
    repository.pullWorkflowUpdates(otherPath, otherFiles)
    expect(otherPrompts.get('PRD')?.agent).toBe('# PRD agent')

    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    expect(repository.boardsWithWorkflowUpdates()).toEqual([otherPath])
    repository.pullWorkflowUpdates(otherPath, otherFiles)

    expect(otherPrompts.get('PRD')?.agent).toBe('# PRD agent v2')
    expect(repository.boardsWithWorkflowUpdates()).toEqual([])
    const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''
    const switched = repository.activateWorkflow(otherPath, otherReleaseId)
    expect(switched.boards?.[otherPath].lanes.find((lane) => lane.id === 'prd')?.outputTarget).toBe('docs/spec/')
  })

  it('never overwrites unpublished local edits on pull, and Get update replaces them', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourcePrompts, sourceFiles, otherPrompts, otherFiles } =
      sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)
    const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''

    otherPrompts.set('PRD', { agent: '# Local edit', orchestrator: '' })
    sourcePrompts.set('PRD', { agent: '# PRD agent v2', orchestrator: '' })
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    repository.pullWorkflowUpdates(otherPath, otherFiles)

    expect(otherPrompts.get('PRD')?.agent).toBe('# Local edit')
    expect(summaryOf(repository.getState(), otherPath, 'Release Flow')?.updatePending).toBe(true)
    expect(() => repository.publishWorkflow(otherPath, otherReleaseId, otherFiles)).toThrow('Get the update first')

    const updated = repository.forceWorkflowUpdate(otherPath, otherReleaseId, otherFiles)
    expect(otherPrompts.get('PRD')?.agent).toBe('# PRD agent v2')
    expect(summaryOf(updated, otherPath, 'Release Flow')?.updatePending).toBe(false)
  })

  it('lets any linked board republish the same entry, and the publisher pulls it into its active workflow', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourcePrompts, sourceFiles, otherPrompts, otherFiles } =
      sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)
    const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''

    otherPrompts.set('Idea', { agent: '# Idea from other', orchestrator: '' })
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    repository.publishWorkflow(otherPath, otherReleaseId, otherFiles)
    repository.pullWorkflowUpdates(sourcePath, sourceFiles)

    expect(storeRows(userDataPath)).toHaveLength(1)
    expect(sourcePrompts.get('Idea')?.agent).toBe('# Idea from other')
    const sourceState = repository.getState()
    expect(sourceState.boards?.[sourcePath].activeWorkflowId).toBe(releaseId)
    expect(summaryOf(sourceState, sourcePath, 'Release Flow')).toMatchObject({ updatePending: false })
  })

  it('lists a workflow published from any board for every board, and a linked republish updates that one entry', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, sourceFiles, otherFiles } = sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    const otherFlowId = workflowIdNamed(repository.cloneWorkflow(otherPath, 'Other Flow'), otherPath, 'Other Flow')
    repository.publishWorkflow(otherPath, otherFlowId, otherFiles)

    const [published] = new StateRepository(userDataPath).listWorkflowStore()
    expect(published).toMatchObject({ name: 'Other Flow', originProjectPath: otherPath })
    repository.addWorkflowFromStore(sourcePath, published.id, sourceFiles)
    const sourceCopyId = summaryOf(repository.getState(), sourcePath, 'Other Flow')?.id ?? ''
    repository.renameWorkflow(sourcePath, sourceCopyId, 'Shared Flow')
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, sourceCopyId, sourceFiles)

    expect(new StateRepository(userDataPath).listWorkflowStore()).toEqual([
      expect.objectContaining({
        id: published.id,
        name: 'Shared Flow',
        originProjectPath: otherPath,
        updatedAt: '2026-12-02T00:00:00.000Z'
      })
    ])
  })

  it('leaves a pull pending while the active workflow has unpublished lane edits', () => {
    const userDataPath = freshUserDataPath()
    const { repository, sourcePath, otherPath, releaseId, sourceFiles, otherFiles } = sharedBoards(userDataPath)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
    const [entry] = repository.listWorkflowStore()
    repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)
    const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
    repository.publishWorkflow(otherPath, otherReleaseId, otherFiles)

    repository.updateSwimLane(sourcePath, 'idea', { outputTarget: 'notes/' })
    repository.pullWorkflowUpdates(sourcePath, sourceFiles)

    expect(summaryOf(repository.getState(), sourcePath, 'Release Flow')).toMatchObject({ updatePending: true })
  })

  describe('publish history (#205)', () => {
    const versionRows = (userDataPath: string) => {
      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      const rows = database.prepare('SELECT * FROM workflow_store_versions ORDER BY published_at, rowid').all()
      database.close()
      return rows
    }

    const publishTwice = (userDataPath: string) => {
      const boards = sharedBoards(userDataPath)
      const { repository, sourcePath, releaseId, sourcePrompts, sourceFiles } = boards
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
      repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
      sourcePrompts.set('PRD', { agent: '# PRD agent v2', orchestrator: '' })
      vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'))
      repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
      const [entry] = repository.listWorkflowStore()
      const [second, first] = repository.listWorkflowStoreHistory(entry.id)
      return { ...boards, entry, first, second }
    }

    it('keeps every publish as a version, newest first, marking the current one', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePath, entry } = publishTwice(userDataPath)

      expect(repository.listWorkflowStoreHistory(entry.id)).toEqual([
        expect.objectContaining({
          versionNumber: 2,
          publishedAt: '2026-12-02T00:00:00.000Z',
          publishedByProjectPath: sourcePath,
          isCurrent: true
        }),
        expect.objectContaining({ versionNumber: 1, publishedAt: '2026-12-01T00:00:00.000Z', isCurrent: false })
      ])
      const prompts = versionRows(userDataPath).map((row) => JSON.parse(String(row.prompts_json)).prd.agent)
      expect(prompts).toEqual(['# PRD agent', '# PRD agent v2'])
    })

    it('restores an old version from another linked board as a new current version', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePath, otherPath, sourcePrompts, sourceFiles, otherPrompts, otherFiles, entry, first } =
        publishTwice(userDataPath)
      repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)
      const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''
      vi.setSystemTime(new Date('2026-12-03T00:00:00.000Z'))

      const restored = repository.restoreWorkflowStoreVersion(otherPath, otherReleaseId, first.id, otherFiles)

      const history = repository.listWorkflowStoreHistory(entry.id)
      expect(history.map((version) => version.versionNumber)).toEqual([3, 2, 1])
      expect(history[0]).toMatchObject({ publishedByProjectPath: otherPath, publishedAt: '2026-12-03T00:00:00.000Z' })
      expect(storeRows(userDataPath)[0]).toMatchObject({ updated_at: '2026-12-03T00:00:00.000Z' })
      expect(otherPrompts.get('PRD')?.agent).toBe('# PRD agent')
      expect(summaryOf(restored, otherPath, 'Release Flow')).toMatchObject({ updatePending: false })
      expect(repository.boardsWithWorkflowUpdates()).toEqual([sourcePath])
      repository.pullWorkflowUpdates(sourcePath, sourceFiles)
      expect(sourcePrompts.get('PRD')?.agent).toBe('# PRD agent')
    })

    it('refuses to restore the current version, a foreign version, or over unpublished edits', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePath, releaseId, sourcePrompts, sourceFiles, first, second } = publishTwice(userDataPath)
      const restore = (versionId: string) =>
        repository.restoreWorkflowStoreVersion(sourcePath, releaseId, versionId, sourceFiles)

      expect(() => restore(second.id)).toThrow('already current')
      expect(() => restore('ghost')).toThrow("not in this workflow's history")

      sourcePrompts.set('PRD', { agent: '# unpublished', orchestrator: '' })
      expect(() => restore(first.id)).toThrow('Publish this workflow')
      sourcePrompts.set('PRD', { agent: '# PRD agent v2', orchestrator: '' })

      repository.updateSwimLane(sourcePath, 'prd', { outputTarget: 'docs/spec/' })
      expect(() => restore(first.id)).toThrow('Publish this workflow')
      expect(versionRows(userDataPath)).toHaveLength(2)
    })

    it('refuses to restore while the board is behind the store', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePath, otherPath, releaseId, sourceFiles, otherPrompts, otherFiles, entry, first } =
        publishTwice(userDataPath)
      repository.addWorkflowFromStore(otherPath, entry.id, otherFiles)
      const otherReleaseId = summaryOf(repository.getState(), otherPath, 'Release Flow')?.id ?? ''
      otherPrompts.set('PRD', { agent: '# local', orchestrator: '' })
      vi.setSystemTime(new Date('2026-12-03T00:00:00.000Z'))
      repository.restoreWorkflowStoreVersion(sourcePath, releaseId, first.id, sourceFiles)
      repository.pullWorkflowUpdates(otherPath, otherFiles)

      expect(() => repository.restoreWorkflowStoreVersion(otherPath, otherReleaseId, first.id, otherFiles)).toThrow(
        'Get the update first'
      )
    })

    it('copies a version onto a board as a new unlinked workflow', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePrompts, otherPath, otherPrompts, otherFiles, entry, first } = publishTwice(userDataPath)

      const copied = repository.addWorkflowFromStore(otherPath, entry.id, otherFiles, first.id)

      const copy = summaryOf(copied, otherPath, 'Release Flow (v1)')
      expect(copy?.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
      expect(copy?.storeEntryId).toBeUndefined()
      expect(otherPrompts.get('PRD')?.agent).toBe('# PRD agent')
      expect(sourcePrompts.get('PRD')?.agent).toBe('# PRD agent v2')
      expect(() => repository.addWorkflowFromStore(otherPath, entry.id, otherFiles, first.id)).toThrow('already exists')
      expect(() => repository.addWorkflowFromStore(otherPath, entry.id, otherFiles, 'ghost')).toThrow(
        "not in this workflow's history"
      )
    })

    it('deletes the history with the store entry', () => {
      const userDataPath = freshUserDataPath()
      const { repository, entry } = publishTwice(userDataPath)

      repository.deleteWorkflowStoreEntry(entry.id)

      expect(versionRows(userDataPath)).toEqual([])
    })

    it('backfills one version for a store entry published before history existed, once', () => {
      const userDataPath = freshUserDataPath()
      const { repository, sourcePath, releaseId, sourceFiles } = sharedBoards(userDataPath)
      repository.publishWorkflow(sourcePath, releaseId, sourceFiles)
      repository.close()
      const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
      database.exec('DELETE FROM workflow_store_versions')
      database.close()

      new StateRepository(userDataPath).close()
      const reopened = new StateRepository(userDataPath)

      const [entry] = reopened.listWorkflowStore()
      expect(reopened.listWorkflowStoreHistory(entry.id)).toEqual([
        expect.objectContaining({ versionNumber: 1, publishedAt: entry.updatedAt, publishedByProjectPath: sourcePath })
      ])
    })
  })
})

describe('Next Lane rules (#218)', () => {
  const rows = [
    { rule: 'needs design', laneId: 'prd' },
    { rule: 'half typed', laneId: '' }
  ]

  it('round-trips ticket and lane rule rows', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const ticketId = reopenedBoard(userDataPath, projectPath).tickets[0].id
    repository.updateSwimLane(projectPath, 'idea', { nextLaneRules: rows })
    repository.updateTicket(ticketId, { nextLaneRules: rows })

    const board = reopenedBoard(userDataPath, projectPath)
    expect(board.lanes.find((lane) => lane.id === 'idea')?.nextLaneRules).toEqual(rows)
    expect(board.tickets.find((ticket) => ticket.id === ticketId)?.nextLaneRules).toEqual(rows)

    repository.updateTicket(ticketId, { nextLaneRules: null })
    const cleared = reopenedBoard(userDataPath, projectPath).tickets.find((ticket) => ticket.id === ticketId)
    expect(cleared?.nextLaneRules).toBeUndefined()
  })

  it('adds the columns to a database created before them, loading no rules', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const olderDatabase = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    olderDatabase.exec('ALTER TABLE swim_lanes DROP COLUMN next_lane_rules_json')
    olderDatabase.exec('ALTER TABLE tickets DROP COLUMN next_lane_rules_json')
    olderDatabase.close()

    const board = reopenedBoard(userDataPath, projectPath)
    expect(board.lanes.every((lane) => lane.nextLaneRules === undefined)).toBe(true)
    expect(board.tickets.every((ticket) => ticket.nextLaneRules === undefined)).toBe(true)
  })

  it('loads no rules from invalid JSON and drops malformed rows', () => {
    const userDataPath = freshUserDataPath()
    const { projectPath } = seededRepository(userDataPath)
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    database.prepare("UPDATE swim_lanes SET next_lane_rules_json = 'not json' WHERE project_path = ? AND id = 'idea'").run(projectPath)
    database
      .prepare(`UPDATE swim_lanes SET next_lane_rules_json = ? WHERE project_path = ? AND id = 'prd'`)
      .run(JSON.stringify([{ rule: 'ok', laneId: 'idea' }, { rule: 3 }]), projectPath)
    database.close()

    const lanes = reopenedBoard(userDataPath, projectPath).lanes
    expect(lanes.find((lane) => lane.id === 'idea')?.nextLaneRules).toBeUndefined()
    expect(lanes.find((lane) => lane.id === 'prd')?.nextLaneRules).toEqual([{ rule: 'ok', laneId: 'idea' }])
  })

  it('keeps each workflow its own lane rules through a clone and switch', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const ideaRules = () => reopenedBoard(userDataPath, projectPath).lanes.find((lane) => lane.id === 'idea')?.nextLaneRules
    repository.updateSwimLane(projectPath, 'idea', { nextLaneRules: rows })
    const cloneId = cloneAndSwitch(repository, projectPath, 'Copy').boards?.[projectPath]?.activeWorkflowId ?? ''
    repository.updateSwimLane(projectPath, 'idea', { nextLaneRules: null })

    repository.activateWorkflow(projectPath, 'default')
    expect(ideaRules()).toEqual(rows)
    repository.activateWorkflow(projectPath, cloneId)
    expect(ideaRules()).toBeUndefined()
  })

  it('keeps only on-board rule rows when a stored lane is added to another board', () => {
    const userDataPath = freshUserDataPath()
    const state = stateWithBoard()
    const sourceProject = state.snapshot.projects[0]
    const otherProject = { ...sourceProject, path: `${sourceProject.path}-other`, name: 'Other' }
    const otherBoard = { lanes: [{ id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' }], tickets: [] }
    new StateRepository(userDataPath).saveState({
      ...state,
      snapshot: { ...state.snapshot, projects: [sourceProject, otherProject] },
      boards: { ...state.boards, [otherProject.path]: otherBoard }
    })
    const repository = new StateRepository(userDataPath)
    repository.createSwimLane(sourceProject.path, { id: 'qa', name: 'QA', agentPrompt: '', agentFilePath: '' })
    repository.updateSwimLane(sourceProject.path, 'prd', {
      nextLaneRules: [
        { rule: 'back to ideas', laneId: 'idea' },
        { rule: 'triage', laneId: UNASSIGNED_LANE_ID },
        { rule: 'needs qa', laneId: 'qa' }
      ]
    })
    const promptFiles = memoryPromptFiles(new Map())
    repository.publishLane(sourceProject.path, 'prd', promptFiles)
    const [entry] = repository.listLaneStore()

    repository.addLaneFromStore(otherProject.path, entry.id, promptFiles)

    const added = reopenedBoard(userDataPath, otherProject.path).lanes.find((lane) => lane.id === 'prd')
    expect(added?.nextLaneRules).toEqual([
      { rule: 'back to ideas', laneId: 'idea' },
      { rule: 'triage', laneId: UNASSIGNED_LANE_ID }
    ])
  })
})

describe('lane visit triggers (#214)', () => {
  interface VisitRow {
    lane_id: string
    entered_at: string
    left_at: string | null
    backfilled: number
  }

  const setUp = () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const state = stateWithBoard()
    const projectPath = state.snapshot.projects[0].path
    repository.saveState(state)
    const cli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const visitsOf = (ticketId: string) =>
      cli
        .prepare('SELECT lane_id, entered_at, left_at, backfilled FROM ticket_lane_visits WHERE ticket_id = ? ORDER BY id')
        .all(ticketId) as unknown as VisitRow[]
    const moveWithCli = (ticketId: string, laneId: string) =>
      cli.prepare('UPDATE tickets SET lane_id = ? WHERE id = ?').run(laneId, ticketId)
    return { userDataPath, repository, projectPath, cli, visitsOf, moveWithCli }
  }

  it('opens one visit when a ticket is created', () => {
    const { repository, projectPath, cli, visitsOf } = setUp()
    repository.createTicket(projectPath, {
      id: 'ticket-c',
      laneId: 'prd',
      title: 'C',
      description: '',
      createdAt: '2026-01-01T00:00:00.000Z'
    })
    expect(visitsOf('ticket-c')).toEqual([expect.objectContaining({ lane_id: 'prd', left_at: null, backfilled: 0 })])
    cli.close()
  })

  it('closes the open visit and opens the next at the same instant on a move', () => {
    const { cli, visitsOf, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'prd')
    const [left, entered] = visitsOf('ticket-a')
    expect(left).toMatchObject({ lane_id: 'idea' })
    expect(left.left_at).toBe(entered.entered_at)
    expect(entered).toMatchObject({ lane_id: 'prd', left_at: null })
    cli.close()
  })

  it('records a move back as a new visit to the earlier lane', () => {
    const { cli, visitsOf, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'prd')
    moveWithCli('ticket-a', 'idea')
    expect(visitsOf('ticket-a').map((visit) => visit.lane_id)).toEqual(['idea', 'prd', 'idea'])
    cli.close()
  })

  it('writes no visit on an update that keeps the lane, from the app or the CLI', () => {
    const { repository, projectPath, cli, visitsOf } = setUp()
    repository.updateTicket('ticket-a', { title: 'Renamed' })
    const state = repository.getState()
    state.boards[projectPath].tickets[0].description = 'edited'
    repository.saveState(state)
    cli.prepare("UPDATE tickets SET lane_id = lane_id, title = 'Again' WHERE id = 'ticket-a'").run()
    expect(visitsOf('ticket-a')).toHaveLength(1)
    cli.close()
  })

  it('loads visits with the board and with the ticket an update returns', () => {
    const { repository, projectPath, cli, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'prd')
    const loaded = repository.getState().boards[projectPath].tickets.find((ticket) => ticket.id === 'ticket-a')!
    expect(loaded.laneVisits?.map((visit) => visit.laneId)).toEqual(['idea', 'prd'])
    expect(loaded.laneVisits?.[1].leftAt).toBeUndefined()

    const updated = repository.updateTicket('ticket-a', { laneId: 'idea' })
    expect(updated.laneVisits?.map((visit) => visit.laneId)).toEqual(['idea', 'prd', 'idea'])
    cli.close()
  })

  it('a whole-state save with edited visits writes nothing for them', () => {
    const { repository, projectPath, cli, visitsOf, moveWithCli } = setUp()
    moveWithCli('ticket-a', 'prd')
    const state = repository.getState()
    const updatedAtBefore = cli.prepare("SELECT updated_at FROM tickets WHERE id = 'ticket-a'").get()?.updated_at
    state.boards[projectPath].tickets[0].laneVisits = []
    repository.saveState(state)
    expect(visitsOf('ticket-a')).toHaveLength(2)
    expect(cli.prepare("SELECT updated_at FROM tickets WHERE id = 'ticket-a'").get()?.updated_at).toBe(updatedAtBefore)
    cli.close()
  })

  it('backfills one open visit per ticket when opening a schema 7 database, once', () => {
    const { userDataPath, cli, visitsOf } = setUp()
    cli.exec('DELETE FROM ticket_lane_visits')
    cli.exec('UPDATE schema_meta SET version = 7')

    new StateRepository(userDataPath)
    const backfilled = visitsOf('ticket-a')
    expect(backfilled).toEqual([expect.objectContaining({ lane_id: 'idea', left_at: null, backfilled: 1 })])
    expect(visitsOf('ticket-b')).toHaveLength(1)

    new StateRepository(userDataPath)
    expect(visitsOf('ticket-a')).toEqual(backfilled)
    cli.close()
  })

  it('removes a ticket’s visits when the app deletes it, and orphans from CLI deletes on open', () => {
    const { userDataPath, repository, cli, visitsOf } = setUp()
    repository.deleteTicket('ticket-a')
    expect(visitsOf('ticket-a')).toEqual([])

    const sqliteCli = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME), { enableForeignKeyConstraints: false })
    sqliteCli.exec("DELETE FROM tickets WHERE id = 'ticket-b'")
    sqliteCli.close()
    expect(visitsOf('ticket-b')).toHaveLength(1)
    new StateRepository(userDataPath)
    expect(visitsOf('ticket-b')).toEqual([])
    cli.close()
  })
})

describe('app default orchestrator prompt (#225)', () => {
  const storedSetting = (userDataPath: string) => {
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const row = database.prepare(`SELECT value FROM user_settings WHERE key = '${LEGACY_DEFAULT_COLUMN}'`).get()
    database.close()
    return row?.value
  }
  const laneColumns = (userDataPath: string) => {
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    const columns = database.prepare('PRAGMA table_info(swim_lanes)').all().map((column) => column.name)
    database.close()
    return columns
  }

  it('seeds one app-wide row with the current template on a new database', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    expect(repository.getState().defaultAgentOrchestratorPrompt).toBe(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)
    expect(storedSetting(userDataPath)).toBe(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)
    expect(laneColumns(userDataPath)).not.toContain(LEGACY_DEFAULT_COLUMN)
  })

  it('saves the app default, never overwrites it on reopen, and falls back to the template when blank', () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    repository.saveState({ ...repository.getState(), defaultAgentOrchestratorPrompt: 'Mine {{tickets}} {{ticket_numbers}}' })
    expect(new StateRepository(userDataPath).getState().defaultAgentOrchestratorPrompt).toBe('Mine {{tickets}} {{ticket_numbers}}')

    const reopened = new StateRepository(userDataPath)
    reopened.setSetting(LEGACY_DEFAULT_COLUMN, '  ')
    expect(reopened.getState().defaultAgentOrchestratorPrompt).toBe(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)
  })

  it('folds saved lane defaults into lane prompts and drops the column', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    repository.close()
    const untouchedTemplate = legacyLaneTemplate(UNASSIGNED_LANE_ID, projectPath, '')
    asSchemaVersion8(userDataPath, [
      { laneId: 'idea', currentPrompt: '', savedDefault: 'Custom {{tickets}} {{ticket_numbers}}' },
      { laneId: 'prd', currentPrompt: 'Watch {{tickets}}', savedDefault: 'Never ran {{tickets}}' },
      { laneId: UNASSIGNED_LANE_ID, currentPrompt: '', savedDefault: `${untouchedTemplate}\n` }
    ])

    const board = reopenedBoard(userDataPath, projectPath)

    const laneById = (laneId: string) => [...board.lanes, board.unassignedLane].find((lane) => lane?.id === laneId)
    expect(laneById('idea')?.currentAgentOrchestratorPrompt).toBe('Custom {{tickets}} {{ticket_numbers}}')
    expect(laneById('prd')?.currentAgentOrchestratorPrompt).toBe('Watch {{tickets}}')
    expect(laneById(UNASSIGNED_LANE_ID)?.currentAgentOrchestratorPrompt).toBe('')
    expect(laneColumns(userDataPath)).not.toContain(LEGACY_DEFAULT_COLUMN)
    expect(storedSetting(userDataPath)).toBe(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)
  })

  it('folds the old key out of stored workflow lanes on a swap', () => {
    const userDataPath = freshUserDataPath()
    const { repository, projectPath } = seededRepository(userDataPath)
    const legacyLanes = [
      { id: 'idea', name: 'Idea', agent_prompt: '', agent_file_path: '', position: 0, is_unassigned: 0, current_agent_orchestrator_prompt: '', [LEGACY_DEFAULT_COLUMN]: 'Custom {{tickets}} {{ticket_numbers}}' }
    ]
    const database = new DatabaseSync(path.join(userDataPath, DATABASE_FILE_NAME))
    database
      .prepare(`INSERT INTO workflows (id, project_path, name, position, lanes_json) VALUES ('legacy', ?, 'Legacy', 9, ?)`)
      .run(projectPath, JSON.stringify(legacyLanes))
    database.close()

    const swapped = repository.activateWorkflow(projectPath, 'legacy')

    const idea = swapped.boards![projectPath].lanes.find((lane) => lane.id === 'idea')
    expect(idea?.currentAgentOrchestratorPrompt).toBe('Custom {{tickets}} {{ticket_numbers}}')
  })
})

describe('switching workflows while agents run (#293)', () => {
  it('keeps agent writes to a ticket on the workflow the board is not showing', () => {
    const userDataPath = freshUserDataPath()
    const state = stateWithBoard()
    const projectPath = state.snapshot.projects[0].path
    new StateRepository(userDataPath).saveState(state)
    const repository = new StateRepository(userDataPath)
    const runningRun = { at: '2026-12-01T00:00:00.000Z', laneId: 'idea', output: '', status: 'running' as const }
    repository.updateTicket('ticket-a', { agentRun: runningRun })

    const onHotfix = createAndSwitch(repository, projectPath, 'Hotfix')
    expect(onHotfix.boards?.[projectPath].lanes.map((lane) => lane.id)).toEqual([])
    const finishedRun = { ...runningRun, output: 'done', status: 'succeeded' as const, succeeded: true }
    repository.updateTicket('ticket-a', {
      laneId: 'prd',
      agentRun: finishedRun,
      pullRequestUrl: 'https://github.com/o/r/pull/9',
      pullRequestState: 'open'
    })

    const backOnDefault = repository.activateWorkflow(projectPath, 'default')

    const board = backOnDefault.boards?.[projectPath]
    expect(board?.lanes.map((lane) => lane.id)).toEqual(['idea', 'prd'])
    expect(board?.tickets.find((ticket) => ticket.id === 'ticket-a')).toMatchObject({
      laneId: 'prd',
      agentRun: finishedRun,
      pullRequestUrl: 'https://github.com/o/r/pull/9',
      pullRequestState: 'open'
    })
  })
})

describe('moveReleasedTickets', () => {
  const openReleaseBoard = () => {
    const userDataPath = freshUserDataPath()
    const repository = new StateRepository(userDataPath)
    const state = stateWithBoard()
    const [projectPath] = Object.keys(state.boards ?? {})
    const lanes = ['in-dev', 'in-production'].map((id) => ({ id, name: id, agentPrompt: '', agentFilePath: '' }))
    const ticket = (id: string, number: number, laneId: string) =>
      ({ id, number, laneId, title: id, description: '', createdAt: '2026-01-01T00:00:00.000Z' })
    const tickets = [ticket('a', 1, 'in-dev'), ticket('b', 2, 'in-dev'), ticket('c', 3, 'in-production')]
    repository.saveState({ ...state, boards: { [projectPath]: { lanes, tickets } } })
    const placesOf = (reader: StateRepository) =>
      Object.fromEntries((reader.getState().boards?.[projectPath].tickets ?? []).map(({ id, laneId, version }) => [id, [laneId, version]]))
    return { userDataPath, repository, projectPath, placesOf }
  }

  it('stamps and moves only the batch, and other connections see it', () => {
    const { userDataPath, repository, projectPath, placesOf } = openReleaseBoard()
    const windowRepository = new StateRepository(userDataPath)
    windowRepository.getState()
    repository.moveReleasedTickets(projectPath, ['a'], '1.1.0')
    expect(windowRepository.hasExternalChanges()).toBe(true)
    expect(placesOf(windowRepository)).toEqual({
      a: ['in-production', '1.1.0'],
      b: ['in-dev', undefined],
      c: ['in-production', undefined]
    })
  })

  it('rolls the whole batch back when a ticket left the lane or belongs to another project', () => {
    const { repository, projectPath, placesOf } = openReleaseBoard()
    const before = placesOf(repository)
    expect(() => repository.moveReleasedTickets(projectPath, ['a', 'c'], '1.1.0')).toThrow('1 of 2 tickets left the lane')
    expect(() => repository.moveReleasedTickets('/elsewhere', ['a'], '1.1.0')).toThrow('None were moved')
    expect(placesOf(repository)).toEqual(before)
  })
})
