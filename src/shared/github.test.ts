import { describe, expect, it, vi } from 'vitest'

import {
  createSeedState
} from './projects'
import {
  isWebUrl,
  type Ticket
} from './tickets'
import {
  getBoard,
  removeLaneFromBoard,
  UNASSIGNED_LANE_ID,
  type ProjectBoard
} from './board'
import {
  GITHUB_IMPORT_LANE_ID,
  GITHUB_OUTAGE_MESSAGE,
  GITHUB_UNREACHABLE_MESSAGE,
  githubErrorMessage,
  githubSyncNotice,
  isGithubOutageError,
  isGithubUnreachableError,
  isPullRequestSettled,
  oldestImportedCreatedAt,
  pullRequestLabel,
  pullRequestStatusLabel,
  syncGithubIssuesToBoard,
  toPullRequestStatus,
  worktreeFolderName,
  type GithubClosedIssue,
  type GithubIssue
} from './github'

const boardWithTickets = (): ProjectBoard => ({
  lanes: [
    { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' },
    { id: 'prd', name: 'PRD', agentPrompt: 'Write a PRD with goals and acceptance criteria.', agentFilePath: '' }
  ],
  tickets: [
    { id: 'a', number: 1, laneId: 'idea', title: 'A', description: '', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'b', number: 2, laneId: 'prd', title: 'B', description: '', createdAt: '2026-01-01T00:00:00.000Z' }
  ]
})

describe("syncGithubIssuesToBoard", () => {
  const issues: GithubIssue[] = [
    { number: 1, title: 'Fix login', body: 'Steps to reproduce', htmlUrl: 'https://github.com/o/r/issues/1' },
    { number: 2, title: 'Add export', body: '', htmlUrl: 'https://github.com/o/r/issues/2' }
  ]

  it('creates the import lane at the far left and files every issue in it', () => {
    const { board, added } = syncGithubIssuesToBoard(boardWithTickets(), { open: issues, closed: [] })
    expect(added).toBe(2)
    expect(board.lanes[0].id).toBe(GITHUB_IMPORT_LANE_ID)
    const imported = board.tickets.filter((ticket) => ticket.externalId)
    expect(imported.map((ticket) => ticket.title)).toEqual(['Fix login', 'Add export'])
    expect(imported.every((ticket) => ticket.laneId === GITHUB_IMPORT_LANE_ID)).toBe(true)
  })

  it('reuses the existing import lane on later pulls', () => {
    const first = syncGithubIssuesToBoard(boardWithTickets(), { open: issues, closed: [] })
    const second = syncGithubIssuesToBoard(first.board, { open: issues, closed: [] })
    expect(second.added).toBe(0)
    expect(second.board.lanes.filter((lane) => lane.id === GITHUB_IMPORT_LANE_ID)).toHaveLength(1)
    expect(second.board.tickets).toHaveLength(first.board.tickets.length)
  })
})

describe('syncing imported tickets with closed GitHub issues', () => {
  const lanes = [
    { id: 'github-issues', name: 'GitHub Issues', agentPrompt: '', agentFilePath: '' },
    { id: 'in-dev', name: 'In Dev', agentPrompt: '', agentFilePath: '', closesTicket: true },
    { id: 'in-production', name: 'In Prod Env', agentPrompt: '', agentFilePath: '', closesTicket: true }
  ]
  const importedTicket = (issueNumber: number, extra: Partial<Ticket> = {}): Ticket => ({
    id: `t${issueNumber}`,
    number: issueNumber,
    laneId: 'github-issues',
    title: `Issue ${issueNumber}`,
    description: '',
    createdAt: '2026-02-01T00:00:00.000Z',
    externalId: `github:${issueNumber}`,
    ...extra
  })
  const closed = (issueNumber: number, stateReason: string | null): GithubClosedIssue => ({
    number: issueNumber,
    title: 'From GitHub',
    body: '',
    htmlUrl: `https://github.com/o/r/issues/${issueNumber}`,
    stateReason
  })
  const boardOf = (...tickets: Ticket[]): ProjectBoard => ({ lanes, tickets })

  it('moves a completed issue to the rightmost closing lane', () => {
    const board = boardOf(importedTicket(1))
    const issues = { open: [], closed: [closed(1, 'completed')] }
    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00.000Z'), toFake: ['Date'] })
    let result
    try {
      result = syncGithubIssuesToBoard(board, issues)
    } finally {
      vi.useRealTimers()
    }
    expect(result.moved).toBe(1)
    expect(result.board.tickets[0].laneId).toBe('in-production')
    expect(result.board.tickets[0].updatedAt).toBe('2030-01-01T00:00:00.000Z')
  })

  it('removes tickets closed as not planned, duplicate, or with no reason', () => {
    const board = boardOf(importedTicket(1), importedTicket(2), importedTicket(3))
    const closedIssues = [closed(1, 'not_planned'), closed(2, 'duplicate'), closed(3, null)]
    const result = syncGithubIssuesToBoard(board, { open: [], closed: closedIssues })
    expect(result.removed).toBe(3)
    expect(result.board.tickets).toEqual([])
  })

  it('keeps a not-planned ticket that has local work and counts it', () => {
    const withWork = importedTicket(1, { worktreePath: '/wt/t1' })
    const withPullRequest = importedTicket(2, { pullRequestUrl: 'https://github.com/o/r/pull/9' })
    const closedIssues = [closed(1, 'not_planned'), closed(2, 'not_planned')]
    const result = syncGithubIssuesToBoard(boardOf(withWork, withPullRequest), { open: [], closed: closedIssues })
    expect(result.keptWithWork).toBe(2)
    expect(result.removed).toBe(0)
    expect(result.board.tickets).toHaveLength(2)
  })

  it('does not re-move a ticket already in production', () => {
    const ticket = importedTicket(1, { laneId: 'in-production' })
    const result = syncGithubIssuesToBoard(boardOf(ticket), { open: [], closed: [closed(1, 'completed')] })
    expect(result.moved).toBe(0)
    expect(result.board.tickets[0]).toBe(ticket)
  })

  it('leaves a completed ticket in place when no lane closes tickets', () => {
    const board: ProjectBoard = { lanes: [lanes[0]], tickets: [importedTicket(1)] }
    const result = syncGithubIssuesToBoard(board, { open: [], closed: [closed(1, 'completed')] })
    expect(result.moved).toBe(0)
    expect(result.board.tickets[0].laneId).toBe('github-issues')
  })

  it('never clobbers local edits to a still-open issue', () => {
    const edited = importedTicket(1, { title: 'Renamed locally', laneId: 'in-dev' })
    const openIssue = { number: 1, title: 'GitHub title', body: 'GitHub body', htmlUrl: 'https://github.com/o/r/issues/1' }
    const result = syncGithubIssuesToBoard(boardOf(edited), { open: [openIssue], closed: [] })
    expect(result.board.tickets).toEqual([edited])
    expect(result.added + result.moved + result.removed).toBe(0)
  })

  it('leaves a reopened issue in production untouched', () => {
    const shipped = importedTicket(1, { laneId: 'in-production' })
    const openIssue = { number: 1, title: 'Reopened', body: '', htmlUrl: 'https://github.com/o/r/issues/1' }
    const result = syncGithubIssuesToBoard(boardOf(shipped), { open: [openIssue], closed: [] })
    expect(result.board.tickets).toEqual([shipped])
  })

  it('starts the closed fetch at the oldest imported ticket, or skips it', () => {
    const older = importedTicket(1, { createdAt: '2026-01-05T00:00:00.000Z' })
    expect(oldestImportedCreatedAt(boardOf(importedTicket(2), older))).toBe('2026-01-05T00:00:00.000Z')
    expect(oldestImportedCreatedAt(boardWithTickets())).toBeUndefined()
  })

  it('reports every non-zero count in the notice', () => {
    const context = (openCount: number) => ({ openCount, productionLaneName: 'In Prod Env', projectName: 'app' })
    const result = { board: boardOf(), added: 2, moved: 1, removed: 1, keptWithWork: 1 }
    expect(githubSyncNotice(result, context(2))).toBe(
      'Imported 2 issues into app, moved 1 to In Prod Env, removed 1 closed, kept 1 closed with local work.'
    )
    const unchanged = { board: boardOf(), added: 0, moved: 0, removed: 0, keptWithWork: 0 }
    expect(githubSyncNotice(unchanged, context(3))).toBe('Imported 0 issues into app (3 already on the board).')
    const syncOnly = { board: boardOf(), added: 0, moved: 1, removed: 0, keptWithWork: 0 }
    expect(githubSyncNotice(syncOnly, context(0))).toBe('app: Moved 1 to In Prod Env.')
  })
})

const removeLaneByReference = (board: ProjectBoard, lane: { id: string }) => removeLaneFromBoard(board, lane.id)

describe('pulling issues onto a board with every lane deleted', () => {
  it('recreates the import lane and re-imports every issue', () => {
    const emptied = boardWithTickets().lanes.reduce(removeLaneByReference, boardWithTickets())
    expect(emptied.lanes).toEqual([])
    // Deleting every lane strands the tickets in the unassigned column; none are lost.
    expect(emptied.tickets.map((ticket) => ticket.laneId)).toEqual([UNASSIGNED_LANE_ID, UNASSIGNED_LANE_ID])

    const issues: GithubIssue[] = [
      { number: 7, title: 'Fix login', body: '', htmlUrl: 'https://github.com/o/r/issues/7' }
    ]
    const { board, added } = syncGithubIssuesToBoard(emptied, { open: issues, closed: [] })
    expect(added).toBe(1)
    expect(board.lanes.map((lane) => lane.id)).toEqual([GITHUB_IMPORT_LANE_ID])
    expect(board.tickets.at(-1)?.laneId).toBe(GITHUB_IMPORT_LANE_ID)
    expect(getBoard({ ...createSeedState(), boards: { '/p': board } }, '/p').tickets).toHaveLength(3)
  })
})

describe('ticket card labels', () => {
  it('shows the last folder of a worktree path', () => {
    expect(worktreeFolderName('/code/electron-app-ticket-fields')).toBe('electron-app-ticket-fields')
    expect(worktreeFolderName('/code/electron-app-ticket-fields/')).toBe('electron-app-ticket-fields')
  })

  it('names a GitHub PR by number, falling back to a bare label', () => {
    expect(pullRequestLabel('https://github.com/o/r/pull/35')).toBe('PR #35')
    expect(pullRequestLabel('https://github.com/o/r/pull/35/files')).toBe('PR #35')
    expect(pullRequestLabel('https://gitlab.com/o/r/-/merge_requests/9')).toBe('PR')
  })

  it('labels each merge request state, and a ticket with none', () => {
    expect(pullRequestStatusLabel('open')).toBe('Open')
    expect(pullRequestStatusLabel('draft')).toBe('Draft')
    expect(pullRequestStatusLabel('merged')).toBe('Merged')
    expect(pullRequestStatusLabel('closed')).toBe('Closed')
    expect(pullRequestStatusLabel(undefined)).toBe('No merge request')
  })

  it('reads a merge request state from the GitHub payload', () => {
    const githubPullRequest = { html_url: 'https://github.com/o/r/pull/5', number: 5 }
    const stateOf = (fields: { state: 'open' | 'closed'; draft?: boolean; merged_at?: string | null }) =>
      toPullRequestStatus({ ...githubPullRequest, ...fields }).state

    expect(stateOf({ state: 'open', draft: false, merged_at: null })).toBe('open')
    expect(stateOf({ state: 'open', draft: true, merged_at: null })).toBe('draft')
    expect(pullRequestStatusLabel(stateOf({ state: 'open', draft: true }))).toBe('Draft')
    expect(stateOf({ state: 'closed', draft: false, merged_at: null })).toBe('closed')
    // A merged PR that was a draft once is still just merged.
    expect(stateOf({ state: 'closed', draft: true, merged_at: '2026-01-04T00:00:00Z' })).toBe('merged')
    expect(
      toPullRequestStatus({ ...githubPullRequest, state: 'closed', merged_at: '2026-01-04T00:00:00Z' })
    ).toEqual({ url: 'https://github.com/o/r/pull/5', number: 5, state: 'merged', mergedAt: '2026-01-04T00:00:00Z' })
  })

  it('treats only a merged PR as settled, since a closed one can reopen', () => {
    expect(isPullRequestSettled('merged')).toBe(true)
    expect(isPullRequestSettled('closed')).toBe(false)
    expect(isPullRequestSettled('open')).toBe(false)
    expect(isPullRequestSettled(undefined)).toBe(false)
  })

  it('links only absolute http(s) URLs', () => {
    expect(isWebUrl('https://github.com/o/r/pull/35')).toBe(true)
    expect(isWebUrl('github.com/o/r/pull/35')).toBe(false)
    expect(isWebUrl('javascript:alert(1)')).toBe(false)
    expect(isWebUrl(undefined)).toBe(false)
  })
})

describe('isGithubUnreachableError', () => {
  it('matches the unreachable message after IPC wraps it', () => {
    const wrapped = new Error(`Error invoking remote method 'project:fetch-github': Error: ${GITHUB_UNREACHABLE_MESSAGE}`)
    expect(isGithubUnreachableError(wrapped)).toBe(true)
  })

  it('ignores other GitHub failures and non-errors', () => {
    expect(isGithubUnreachableError(new Error('GitHub rate limit reached. Try again in a while.'))).toBe(false)
    expect(isGithubUnreachableError(new Error('Repository not found on GitHub.'))).toBe(false)
    expect(isGithubUnreachableError(GITHUB_UNREACHABLE_MESSAGE)).toBe(false)
    expect(isGithubUnreachableError(undefined)).toBe(false)
  })
})

describe('githubErrorMessage', () => {
  it('shows only the offline label for a wrapped unreachable error', () => {
    const wrapped = new Error(
      `Error invoking remote method 'ticket:fetch-pull-request': Error: ${GITHUB_UNREACHABLE_MESSAGE}`
    )
    expect(githubErrorMessage(wrapped)).toBe('Offline Mode')
  })

  it('passes other errors through', () => {
    expect(githubErrorMessage(new Error('Repository not found on GitHub.'))).toBe('Repository not found on GitHub.')
    expect(githubErrorMessage('boom')).toBe('boom')
  })

  it('strips the IPC wrapper from every other GitHub error', () => {
    const wrapped = new Error(
      "Error invoking remote method 'project:fetch-github-issues': Error: Repository not found on GitHub."
    )
    expect(githubErrorMessage(wrapped)).toBe('Repository not found on GitHub.')
  })
})

describe('isGithubOutageError', () => {
  it('matches the outage message after IPC wraps it', () => {
    const wrapped = new Error(
      `Error invoking remote method 'project:fetch-github-issues': Error: ${GITHUB_OUTAGE_MESSAGE} (HTTP 503). Try again in a while.`
    )
    expect(isGithubOutageError(wrapped)).toBe(true)
  })

  it('ignores rate limits, not found and offline', () => {
    expect(isGithubOutageError(new Error('GitHub rate limit reached. Try again in a while.'))).toBe(false)
    expect(isGithubOutageError(new Error('Repository not found on GitHub.'))).toBe(false)
    expect(isGithubOutageError(new Error(GITHUB_UNREACHABLE_MESSAGE))).toBe(false)
  })
})
