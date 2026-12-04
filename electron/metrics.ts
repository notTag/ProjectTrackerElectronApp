import { execFile } from 'node:child_process'

import { addDays, localDay, type PullRequestTimestamps } from '../src/shared/metricsReport.js'
import type { MetricWindows, ProjectPrMetrics } from '../src/shared/projectTypes.js'

// Local time on purpose: "today" and "this month" mean the user's calendar,
// not UTC's. The week is rolling, so it ignores the calendar.
export const metricWindows = (now: Date): MetricWindows => {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startOfYear = new Date(now.getFullYear(), 0, 1)
  return {
    today: startOfToday.toISOString(),
    week: sevenDaysAgo.toISOString(),
    month: startOfMonth.toISOString(),
    year: startOfYear.toISOString()
  }
}

const WINDOW_KEYS = ['today', 'week', 'month', 'year'] as const

// GitHub search takes an explicit offset; second precision is all it accepts.
const githubSearchDate = (isoTimestamp: string) => `${isoTimestamp.slice(0, 19)}+00:00`

type CountKey = 'open' | (typeof WINDOW_KEYS)[number]
type GraphqlCounts = Record<CountKey, { issueCount: number }>

interface GraphqlResponse {
  data?: GraphqlCounts
  errors?: { message: string }[]
}

const COUNT_KEYS: CountKey[] = ['open', ...WINDOW_KEYS]
const countFields = COUNT_KEYS.map((key) => `${key}: search(query: $${key}, type: ISSUE) { issueCount }`)
const countVariables = COUNT_KEYS.map((key) => `$${key}: String!`)
const PR_COUNTS_QUERY = `query(${countVariables.join(', ')}) { ${countFields.join(' ')} }`

// One GraphQL request per repo carries all five counts. REST search would be
// five calls each against its 30/min limit, which the dashboard passes at ~6 repos.
export const prCounts = async (
  owner: string,
  repo: string,
  windows: MetricWindows,
  requestGithub: <T>(apiPath: string, body?: unknown) => Promise<T>
): Promise<ProjectPrMetrics> => {
  const repoPrs = `repo:${owner}/${repo} is:pr`
  const mergedSince = (key: (typeof WINDOW_KEYS)[number]) =>
    `${repoPrs} is:merged merged:>=${githubSearchDate(windows[key])}`
  const variables = {
    open: `${repoPrs} is:open`,
    today: mergedSince('today'),
    week: mergedSince('week'),
    month: mergedSince('month'),
    year: mergedSince('year')
  }

  const response = await requestGithub<GraphqlResponse>('/graphql', { query: PR_COUNTS_QUERY, variables })
  const firstError = response.errors?.[0]
  if (firstError || !response.data) throw new Error(firstError?.message ?? 'GitHub returned no PR counts.')

  const counts = response.data
  return {
    open: counts.open.issueCount,
    merged: {
      today: counts.today.issueCount,
      week: counts.week.issueCount,
      month: counts.month.issueCount,
      year: counts.year.issueCount
    }
  }
}

type GithubRequest = <T>(apiPath: string, body?: unknown) => Promise<T>
type PullRequestDateField = 'created' | 'merged'

interface PullRequestSearchPage {
  issueCount: number
  pageInfo: { hasNextPage: boolean; endCursor: string | null }
  nodes: { createdAt?: string; mergedAt?: string | null }[]
}

interface PullRequestSearchResponse {
  data?: { search: PullRequestSearchPage }
  errors?: { message: string }[]
}

const GITHUB_SEARCH_RESULT_CAP = 1000
const PULL_REQUEST_DATES_QUERY = `query($search: String!, $cursor: String) {
  search(query: $search, type: ISSUE, first: 100, after: $cursor) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { createdAt mergedAt } }
  }
}`

export const monthSlices = (fromDay: string, toDay: string): [string, string][] => {
  const slices: [string, string][] = []
  for (let sliceStart = fromDay; sliceStart <= toDay; ) {
    const [year, month] = sliceStart.split('-').map(Number)
    const lastDayOfMonth = localDay(new Date(year, month, 0))
    const sliceEnd = lastDayOfMonth < toDay ? lastDayOfMonth : toDay
    slices.push([sliceStart, sliceEnd])
    sliceStart = addDays(sliceEnd, 1)
  }
  return slices
}

const narrowerSlices = (fromDay: string, toDay: string): [string, string][] => {
  const months = monthSlices(fromDay, toDay)
  if (months.length > 1) return months
  const days: [string, string][] = []
  for (let day = fromDay; day <= toDay; day = addDays(day, 1)) days.push([day, day])
  return days
}

const searchPullRequestDates = async (
  repoQuery: string,
  field: PullRequestDateField,
  fromDay: string,
  toDay: string,
  requestGithub: GithubRequest
): Promise<string[]> => {
  const search = `${repoQuery} ${field}:${fromDay}..${toDay}`
  const timestamps: string[] = []
  let cursor: string | null = null
  do {
    const response: PullRequestSearchResponse = await requestGithub('/graphql', {
      query: PULL_REQUEST_DATES_QUERY,
      variables: { search, cursor }
    })
    const firstError = response.errors?.[0]
    if (firstError || !response.data) throw new Error(firstError?.message ?? 'GitHub returned no pull requests.')
    const page = response.data.search
    const isOverSearchCap = page.issueCount > GITHUB_SEARCH_RESULT_CAP && fromDay < toDay
    if (isOverSearchCap) {
      const sliceTimestamps: string[] = []
      for (const [sliceFrom, sliceTo] of narrowerSlices(fromDay, toDay)) {
        const timestampsInSlice = await searchPullRequestDates(repoQuery, field, sliceFrom, sliceTo, requestGithub)
        sliceTimestamps.push(...timestampsInSlice)
      }
      return sliceTimestamps
    }
    const pageTimestamps = page.nodes.map((node) => (field === 'created' ? node.createdAt : node.mergedAt))
    timestamps.push(...pageTimestamps.filter((timestamp): timestamp is string => Boolean(timestamp)))
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
  } while (cursor)
  return timestamps
}

export const pullRequestTimestamps = async (
  owner: string,
  repo: string,
  fromDay: string,
  toDay: string,
  requestGithub: GithubRequest
): Promise<PullRequestTimestamps> => {
  const repoQuery = `repo:${owner}/${repo} is:pr`
  const utcSafeFrom = addDays(fromDay, -1)
  const utcSafeTo = addDays(toDay, 1)
  const [openedAt, mergedAt] = await Promise.all([
    searchPullRequestDates(repoQuery, 'created', utcSafeFrom, utcSafeTo, requestGithub),
    searchPullRequestDates(repoQuery, 'merged', utcSafeFrom, utcSafeTo, requestGithub)
  ])
  return { openedAt, mergedAt }
}

export const firstCommitDay = async (projectPath: string): Promise<string | undefined> => {
  try {
    const rootAuthorDates = await runForOutput('git', ['-C', projectPath, 'log', '--max-parents=0', '--format=%aI', 'HEAD'])
    const rootDays = rootAuthorDates.split('\n').filter(Boolean).map((authorDate) => localDay(new Date(authorDate)))
    return rootDays.sort()[0]
  } catch {
    return undefined
  }
}

// Built-in agent binaries (projectTypes.ts DEFAULT_AGENT and friends). Custom
// agents with other binaries aren't counted.
export const AGENT_PROCESS_NAMES = ['claude', 'codex', 'hermes']

// ponytail: mirrors ticketSessionName (src/shared/projectTypes.ts). The test
// builds its fixture from that function, so a rename fails the test instead of
// silently zeroing the count. Names read `<N>-<Lane>` (`104-Merge-Request`);
// the lane token is one dash-joined word. Any `--name` matches, not the first:
// the terminal wrapper prepends its own (`t104`).
const TICKET_SESSION_PATTERN = /--name (\d+)-\S/

// Only sessions the app launched for a ticket count. Orchestrators carry a
// different name; daemons (`codex app-server`), manual sessions, child agents
// and headless runs carry none. argv[0] stays `claude` for the native
// installer even though the kernel name is the version (`2.1.322`).
// The install directory is matched lazily and may hold spaces
// (`~/Library/Application Support/...`), so argv[0] can't be split on spaces.
const AGENT_COMMAND_LINE_PATTERN = new RegExp(
  `^\\s*(\\d+)\\s+(?:\\S.*?/)??(?:${AGENT_PROCESS_NAMES.join('|')})(?=\\s|$)(.*)$`
)

export const parseTicketAgentPids = (psOutput: string): Map<string, number> => {
  const ticketNumberByPid = new Map<string, number>()
  for (const line of psOutput.split('\n')) {
    const lineMatch = AGENT_COMMAND_LINE_PATTERN.exec(line)
    if (!lineMatch) continue
    const [, pid, argsAfterExecutable] = lineMatch
    const sessionMatch = TICKET_SESSION_PATTERN.exec(argsAfterExecutable)
    if (sessionMatch) ticketNumberByPid.set(pid, Number(sessionMatch[1]))
  }
  return ticketNumberByPid
}

// `lsof -Fpn` prints a `p<pid>` line, then `f<fd>` and `n<path>` lines for it.
export const parseLsofCwds = (lsofOutput: string): { pid: string; cwd: string }[] => {
  const processCwds: { pid: string; cwd: string }[] = []
  let currentPid = ''
  for (const line of lsofOutput.split('\n')) {
    if (line.startsWith('p')) currentPid = line.slice(1)
    if (line.startsWith('n')) processCwds.push({ pid: currentPid, cwd: line.slice(1) })
  }
  return processCwds
}

// Counts distinct tickets, not processes: one ticket often has sessions left
// open from earlier lanes. The longest matching path wins, so a project nested
// in another project's folder gets its own agents. Worktrees under
// <project>/.worktrees match too.
export const countAgentsByProject = (
  agents: { cwd: string; ticketNumber: number }[],
  projectPaths: string[]
): Record<string, number> => {
  const ticketsByProject = new Map(projectPaths.map((projectPath) => [projectPath, new Set<number>()]))
  const longestFirst = [...projectPaths].sort((first, second) => second.length - first.length)
  for (const { cwd, ticketNumber } of agents) {
    const owner = longestFirst.find((projectPath) => cwd === projectPath || cwd.startsWith(`${projectPath}/`))
    if (owner) ticketsByProject.get(owner)?.add(ticketNumber)
  }
  const ticketCountEntries = [...ticketsByProject].map(([projectPath, tickets]) => [projectPath, tickets.size])
  return Object.fromEntries(ticketCountEntries)
}

const runForOutput = (command: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(command, args, { timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      // lsof exits 1 when a listed pid has already exited but still prints the
      // rest. Any other failure (a timeout kill included) would be an undercount.
      const isPartialListing = error?.code === 1 && stdout !== ''
      if (error && !isPartialListing) return reject(error)
      resolve(stdout)
    })
  })

export const runningAgentsByProject = async (projectPaths: string[]): Promise<Record<string, number>> => {
  // -ww: never truncate args, or a long prompt could cut off the session name.
  const psOutput = await runForOutput('/bin/ps', ['-axo', 'pid=,args=', '-ww'])
  const ticketNumberByPid = parseTicketAgentPids(psOutput)
  if (ticketNumberByPid.size === 0) return countAgentsByProject([], projectPaths)
  const agentPids = [...ticketNumberByPid.keys()].join(',')
  const lsofOutput = await runForOutput('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', agentPids, '-Fpn'])
  const agents = parseLsofCwds(lsofOutput).flatMap(({ pid, cwd }) => {
    const ticketNumber = ticketNumberByPid.get(pid)
    return ticketNumber === undefined ? [] : [{ cwd, ticketNumber }]
  })
  return countAgentsByProject(agents, projectPaths)
}
