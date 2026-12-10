import type { SwimLane, Ticket } from './tickets.js'
import { type ProjectBoard, insertForPlacement, nextTicketNumber, UNASSIGNED_LANE_ID } from './board.js'
import { ipcErrorMessage } from './ipcError.js'

export interface GithubIssue {
  number: number
  title: string
  body: string
  htmlUrl: string
}

// GitHub's state_reason: 'completed', 'not_planned', 'duplicate', or null.
export interface GithubClosedIssue extends GithubIssue {
  stateReason: string | null
}

export interface GithubIssueLists {
  open: GithubIssue[]
  closed: GithubClosedIssue[]
}

export const githubIssueExternalId = (issue: GithubIssue) => `github:${issue.number}`

export const GITHUB_IMPORT_LANE_ID = 'github-issues'

export const GITHUB_IMPORT_LANE_NAME = 'GitHub Issues'

// Where tickets closed as completed on GitHub go: the rightmost lane that closes tickets.
export const productionLane = (board: ProjectBoard): SwimLane | undefined =>
  [...board.lanes].reverse().find((lane) => lane.closesTicket)

const hasLocalWork = (ticket: Ticket) => Boolean(ticket.worktreePath || ticket.pullRequestUrl)

export interface GithubSyncResult {
  board: ProjectBoard
  added: number
  moved: number
  removed: number
  keptWithWork: number
}

// Kept-with-work tickets don't count: nothing on the board changed for them.
export const githubSyncChangeCount = (result: GithubSyncResult) => result.added + result.moved + result.removed

// A GitHub issue carries no swim-lane status, so imports land in a dedicated
// lane at the far left instead of guessing. Already-imported tickets keep every
// local edit; only GitHub's closed state reaches them: completed → production
// lane, closed for any other reason → removed unless the ticket has local work.
// Open or unlisted issues leave their ticket untouched.
export const syncGithubIssuesToBoard = (board: ProjectBoard, issues: GithubIssueLists): GithubSyncResult => {
  const closedById = new Map(issues.closed.map((issue) => [githubIssueExternalId(issue), issue]))
  const targetLane = productionLane(board)
  const movedAt = new Date().toISOString()
  let moved = 0
  let removed = 0
  let keptWithWork = 0

  const syncedTickets: Ticket[] = []
  for (const ticket of board.tickets) {
    const closedIssue = ticket.externalId ? closedById.get(ticket.externalId) : undefined
    if (!closedIssue) {
      syncedTickets.push(ticket)
      continue
    }
    const isCompleted = closedIssue.stateReason === 'completed'
    if (isCompleted) {
      const shouldMove = targetLane !== undefined && ticket.laneId !== targetLane.id
      if (shouldMove) moved += 1
      syncedTickets.push(shouldMove ? { ...ticket, laneId: targetLane.id, updatedAt: movedAt } : ticket)
      continue
    }
    if (hasLocalWork(ticket)) {
      keptWithWork += 1
      syncedTickets.push(ticket)
      continue
    }
    removed += 1
  }

  const importedIds = new Set(board.tickets.map((ticket) => ticket.externalId).filter(Boolean))
  const newIssues = issues.open.filter((issue) => !importedIds.has(githubIssueExternalId(issue)))
  // ponytail: no new issues → no import lane, so a sync-only pull doesn't add an empty lane.
  const importLaneExists = board.lanes.some((lane) => lane.id === GITHUB_IMPORT_LANE_ID)
  const needsImportLane = newIssues.length > 0 && !importLaneExists
  const importLane: SwimLane = { id: GITHUB_IMPORT_LANE_ID, name: GITHUB_IMPORT_LANE_NAME, agentPrompt: '', agentFilePath: '' }
  const lanes = needsImportLane ? insertForPlacement(board.lanes, importLane, { kind: 'column', beforeLaneId: UNASSIGNED_LANE_ID }) ?? board.lanes : board.lanes

  const createdAt = new Date().toISOString()
  const firstNumber = nextTicketNumber(board)
  const newTickets: Ticket[] = newIssues.map((issue, index) => ({
    id: crypto.randomUUID(),
    number: firstNumber + index,
    laneId: GITHUB_IMPORT_LANE_ID,
    title: issue.title,
    description: issue.body,
    createdAt,
    externalId: githubIssueExternalId(issue),
    externalUrl: issue.htmlUrl
  }))

  return {
    board: { ...board, lanes, tickets: [...syncedTickets, ...newTickets] },
    added: newTickets.length,
    moved,
    removed,
    keptWithWork
  }
}

// Closed issues older than every imported ticket can't match one, so the closed
// fetch starts there. Undefined means nothing is imported and the fetch is skipped.
export const oldestImportedCreatedAt = (board: ProjectBoard): string | undefined => {
  const importedCreatedAts = board.tickets
    .filter((ticket) => ticket.externalId?.startsWith('github:'))
    .map((ticket) => ticket.createdAt)
  // ISO-8601 UTC strings sort chronologically.
  return importedCreatedAts.sort()[0]
}

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

interface GithubSyncNoticeContext {
  openCount: number
  productionLaneName: string
  projectName: string
}

// Names the project, since the banner can show while another board is open.
export const githubSyncNotice = (result: GithubSyncResult, context: GithubSyncNoticeContext): string => {
  const skipped = context.openCount - result.added
  const skippedNote = skipped > 0 ? ` (${skipped} already on the board)` : ''
  const nothingChanged = githubSyncChangeCount(result) === 0
  const showsImport = result.added > 0 || nothingChanged
  const parts = [
    showsImport ? `Imported ${plural(result.added, 'issue')} into ${context.projectName}${skippedNote}` : '',
    result.moved > 0 ? `moved ${result.moved} to ${context.productionLaneName}` : '',
    result.removed > 0 ? `removed ${result.removed} closed` : '',
    result.keptWithWork > 0 ? `kept ${result.keptWithWork} closed with local work` : ''
  ].filter(Boolean)
  const sentence = parts.join(', ')
  const capitalized = `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
  return showsImport ? capitalized : `${context.projectName}: ${capitalized}`
}

// A card is too narrow for a full path; the last segment is what tells
// sibling worktrees apart.
export const worktreeFolderName = (worktreePath: string) => {
  const segments = worktreePath.split('/').filter(Boolean)
  return segments.at(-1) ?? worktreePath
}

// GitHub PR URLs end in /pull/<number>; anything else still gets a link, just
// without the number.
export const pullRequestNumber = (pullRequestUrl: string): number | undefined => {
  const pullNumber = pullRequestUrl.match(/\/pull\/(\d+)/)?.[1]
  return pullNumber ? Number(pullNumber) : undefined
}

export const pullRequestLabel = (pullRequestUrl: string) => {
  const pullNumber = pullRequestNumber(pullRequestUrl)
  return pullNumber ? `PR #${pullNumber}` : 'PR'
}

export type PullRequestState = 'open' | 'draft' | 'merged' | 'closed'

export interface PullRequestStatus {
  url: string
  number: number
  state: PullRequestState
  mergedAt?: string
}

// The slice of GitHub's pull request payload the status is read from.
export interface GithubPullRequest {
  html_url: string
  number: number
  state: 'open' | 'closed'
  draft?: boolean
  merged_at?: string | null
  head?: { ref: string }
}

// GitHub reports a merged PR as state "closed"; merged_at is what tells the two
// apart. Draft only means something while the PR is still open.
const pullRequestStateOf = (pullRequest: GithubPullRequest): PullRequestState => {
  if (pullRequest.merged_at) return 'merged'
  if (pullRequest.state === 'closed') return 'closed'
  return pullRequest.draft ? 'draft' : 'open'
}

export const toPullRequestStatus = (pullRequest: GithubPullRequest): PullRequestStatus => ({
  url: pullRequest.html_url,
  number: pullRequest.number,
  state: pullRequestStateOf(pullRequest),
  mergedAt: pullRequest.merged_at ?? undefined
})

const PULL_REQUEST_STATE_LABELS: Record<PullRequestState, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed'
}

export const pullRequestStatusLabel = (state: PullRequestState | undefined) =>
  state ? PULL_REQUEST_STATE_LABELS[state] : 'No merge request'

// Only a merge is final: a closed PR can be reopened, or replaced by a new PR
// from the same branch.
export const isPullRequestSettled = (state: PullRequestState | undefined) => state === 'merged'

export const GITHUB_UNREACHABLE_MESSAGE = 'Offline Mode'

// Matched by substring because IPC rewraps main-process errors as
// "Error invoking remote method '…': Error: <message>".
export const isGithubUnreachableError = (error: unknown) =>
  error instanceof Error && error.message.includes(GITHUB_UNREACHABLE_MESSAGE)

export const GITHUB_OUTAGE_MESSAGE = 'GitHub is having trouble right now'

export const isGithubOutageError = (error: unknown) =>
  error instanceof Error && error.message.includes(GITHUB_OUTAGE_MESSAGE)

// What a GitHub failure shows the user: never the IPC wrapper text, and
// offline collapses to the bare label.
export const githubErrorMessage = (error: unknown) =>
  isGithubUnreachableError(error) ? GITHUB_UNREACHABLE_MESSAGE : ipcErrorMessage(error)
