import { projectTrackerApi } from '@/services/projectTrackerApi'
import type { ProjectsStore } from '@/stores/projects'
import {
  getBoard,
  githubErrorMessage,
  githubSyncChangeCount,
  githubSyncNotice,
  isGithubOutageError,
  isGithubUnreachableError,
  isPullRequestSettled,
  oldestImportedCreatedAt,
  productionLane,
  syncGithubIssuesToBoard,
  ticketBranchName,
  type Ticket
} from '@/shared/projectTypes'

// Outside Pinia state so it is never persisted: a fresh app launch pulls again.
const autoPulledProjects = new Set<string>()

const isGithubTransientError = (error: unknown) => isGithubUnreachableError(error) || isGithubOutageError(error)

// Imports open GitHub issues into the board's dedicated import lane and
// syncs already-imported tickets with GitHub's closed state (see
// syncGithubIssuesToBoard). Safe to re-run.
// Quiet is the automatic pull on board open: no banner for a project without
// a repo, and no notice when nothing changed. Errors still show.
export async function pullGithubIssues(
  store: ProjectsStore,
  projectPath: string,
  { quiet = false } = {}
): Promise<'offline' | undefined> {
  const project = store.projects.find((entry) => entry.path === projectPath)
  if (!project?.githubUrl) {
    if (!quiet) {
      store.error = project
        ? `${project.name} has no linked GitHub repository.`
        : 'This project has no linked GitHub repository.'
    }
    return
  }
  store.githubLoading[projectPath] = true
  if (!quiet) {
    store.error = null
    store.notice = null
  }
  try {
    const boardBeforeSync = getBoard(store.state, projectPath)
    const since = oldestImportedCreatedAt(boardBeforeSync)
    const issues = await projectTrackerApi.fetchProjectGithubIssues(project.githubUrl, since)
    // Nothing changed → no write: saving would clear whatever banner is showing.
    let result = syncGithubIssuesToBoard(boardBeforeSync, issues)
    if (githubSyncChangeCount(result) > 0) {
      const saved = await store.updateBoard(projectPath, (board) => {
        result = syncGithubIssuesToBoard(board, issues)
        return result.board
      })
      if (!saved) {
        // The save set store.error; name the project so it reads right on any board.
        // A later write may have cleared it during the await, so never print "null".
        if (store.error) store.error = `${project.name}: ${store.error}`
        return
      }
    }
    if (quiet && githubSyncChangeCount(result) === 0) return
    store.notice = githubSyncNotice(result, {
      openCount: issues.open.length,
      productionLaneName: productionLane(result.board)?.name ?? 'production',
      projectName: project.name
    })
  } catch (error) {
    // A background pull while offline or during a GitHub outage is not worth a banner; the caller retries later.
    const isQuietTransientFailure = quiet && isGithubTransientError(error)
    if (isQuietTransientFailure) return 'offline'
    store.error = `${project.name}: ${githubErrorMessage(error)}`
  } finally {
    store.githubLoading[projectPath] = false
  }
}

// Errors propagate so the ticket modal can show them; a project with no
// linked repo has nothing to ask GitHub, so that is a quiet no-op.
export async function refreshPullRequest(store: ProjectsStore, projectPath: string, ticket: Ticket): Promise<void> {
  const githubUrl = store.projects.find((entry) => entry.path === projectPath)?.githubUrl
  if (!githubUrl) return
  const status = await projectTrackerApi.fetchTicketPullRequest(
    githubUrl,
    ticketBranchName(ticket),
    ticket.pullRequestUrl
  )
  if (!status) return
  // The user may have pasted a different URL (or deleted the ticket) while
  // the request was in flight; GitHub's answer is about the old URL then.
  const askedAbout = (savedTicket: Ticket | undefined) => savedTicket?.pullRequestUrl === ticket.pullRequestUrl
  const currentTicket = store.board(projectPath).tickets.find((entry) => entry.id === ticket.id)
  if (!currentTicket || !askedAbout(currentTicket)) return
  const unchanged =
    status.url === currentTicket.pullRequestUrl &&
    status.state === currentTicket.pullRequestState &&
    status.mergedAt === currentTicket.pullRequestMergedAt
  // Skipped so a refresh that learns nothing does not trigger a no-op save.
  if (unchanged) return
  const pullRequestPatch = {
    pullRequestUrl: status.url,
    pullRequestState: status.state,
    pullRequestMergedAt: status.mergedAt
  }
  // Skips the updatedAt stamp, because a background PR sync is not a user edit.
  // Re-checked against the ticket saved at write time: a queued save ahead of
  // this one may have changed the URL, and other fields edited meanwhile are kept.
  const applyPullRequest = (savedTicket: Ticket): Ticket =>
    savedTicket.id === ticket.id && askedAbout(savedTicket) ? { ...savedTicket, ...pullRequestPatch } : savedTicket
  await store.updateBoard(projectPath, (board) => ({ ...board, tickets: board.tickets.map(applyPullRequest) }))
}

// ponytail: sequential, one request per ticket. Fine for a board's worth of
// in-flight tickets against the 5000/h authed limit; batch via GraphQL if
// boards grow into the hundreds.
export async function refreshBoardPullRequests(store: ProjectsStore, projectPath: string): Promise<void> {
  const ticketsToCheck = store.board(projectPath).tickets.filter(
    (ticket) => (ticket.branchName || ticket.pullRequestUrl) && !isPullRequestSettled(ticket.pullRequestState)
  )
  for (const ticket of ticketsToCheck) {
    try {
      await store.refreshPullRequest(projectPath, ticket)
    } catch (error) {
      // A board load never surfaces GitHub errors; the modal does, on open.
      // One bad ticket skips only itself; a rate limit would fail every one after it.
      // Being offline or a GitHub outage fails every one after it too.
      const isRateLimited = error instanceof Error && error.message.includes('rate limit')
      if (isRateLimited || isGithubTransientError(error)) return
    }
  }
}

// At most once per project per app launch. Marked before the await so two
// overlapping calls can't both fetch, and a failure isn't retried: the
// manual button is the retry. Being offline or a GitHub outage is the
// exception: it's unmarked so the next board open pulls again. A project without a repo
// isn't marked, so it still pulls if its data was just not loaded yet.
export async function autoPullGithubIssues(store: ProjectsStore, projectPath: string): Promise<void> {
  if (autoPulledProjects.has(projectPath)) return
  const project = store.projects.find((entry) => entry.path === projectPath)
  if (!project?.githubUrl) return
  autoPulledProjects.add(projectPath)
  const outcome = await store.pullGithubIssues(projectPath, { quiet: true })
  if (outcome === 'offline') autoPulledProjects.delete(projectPath)
}

export async function fetchGithub(store: ProjectsStore, path: string): Promise<void> {
  const project = store.projects.find((entry) => entry.path === path)
  if (!project?.githubUrl) {
    store.error = 'This project has no linked GitHub repository.'
    return
  }
  store.githubLoading[path] = true
  store.error = null
  store.notice = null
  try {
    const github = await projectTrackerApi.fetchProjectGithub(project.githubUrl)
    await store.save((currentState) => ({
      ...currentState,
      snapshot: {
        ...currentState.snapshot,
        projects: currentState.snapshot.projects.map((entry) =>
          entry.path === path ? { ...entry, github } : entry
        )
      }
    }))
    store.notice = `Updated GitHub data for ${project.name}.`
  } catch (error) {
    store.error = githubErrorMessage(error)
  } finally {
    store.githubLoading[path] = false
  }
}
