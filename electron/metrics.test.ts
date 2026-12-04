import { describe, expect, it } from 'vitest'

import { ticketSessionName } from '../src/shared/projectTypes.js'
import {
  countAgentsByProject,
  metricWindows,
  monthSlices,
  parseLsofCwds,
  parseTicketAgentPids,
  prCounts,
  pullRequestTimestamps
} from './metrics.js'

describe('metricWindows', () => {
  it('starts today, the month and the year at local midnight; the week is a rolling 7×24h', () => {
    const now = new Date(2026, 10, 9, 15, 30) // 9 Nov 2026, 15:30 local
    const windows = metricWindows(now)
    expect(windows.today).toBe(new Date(2026, 10, 9).toISOString())
    expect(windows.week).toBe(new Date(now.getTime() - 7 * 86_400_000).toISOString())
    expect(windows.month).toBe(new Date(2026, 10, 1).toISOString())
    expect(windows.year).toBe(new Date(2026, 0, 1).toISOString())
  })

  it('on the 1st of January every calendar window starts at the same midnight', () => {
    const windows = metricWindows(new Date(2026, 0, 1, 0, 5))
    expect(windows.today).toBe(windows.month)
    expect(windows.month).toBe(windows.year)
  })
})

describe('agent process discovery', () => {
  const sessionName = (number: number) => ticketSessionName({ number }, { id: 'in-pr', name: 'Merge Request' })

  it('picks only processes the app launched for a ticket, keyed to that ticket number', () => {
    const psOutput = [
      `  101 claude --name t104 --name ${sessionName(104)} --session-id abc Instructions: do it`,
      `  102 /Users/me/.local/bin/claude --name ${sessionName(7)}`,
      `  103 claude --name ${sessionName(10)} --model opus`,
      `  104 /Users/me/Library/Application Support/Claude/claude-code/2.1/claude --name ${sessionName(3)}`,
      '  201 claude --model opus --name AUTORUN-ORCHESTRATOR-IDEA',
      '  202 /Applications/Codex.app/Contents/Resources/codex app-server daemon',
      '  203 codex app-server --listen stdio',
      '  204 claude',
      '  205 claude -p fix the bug',
      `  206 zsh -c claude --name ${sessionName(5)}`,
      '  207 claude --name t12', // the wrapper's name alone isn't a ticket session
      ''
    ].join('\n')
    expect(parseTicketAgentPids(psOutput)).toEqual(
      new Map([
        ['101', 104],
        ['102', 7],
        ['103', 10],
        ['104', 3]
      ])
    )
  })

  it('reads pid and cwd pairs out of lsof -Fpn output, spaces included', () => {
    const lsofOutput = 'p101\nfcwd\nn/Users/me/Code/app\np102\nfcwd\nn/Users/me/My Projects/site\n'
    expect(parseLsofCwds(lsofOutput)).toEqual([
      { pid: '101', cwd: '/Users/me/Code/app' },
      { pid: '102', cwd: '/Users/me/My Projects/site' }
    ])
  })

  it('counts distinct tickets per project, worktrees included, nested projects separately', () => {
    const projects = ['/code/app', '/code/app/packages/cli', '/code/other']
    const agents = [
      { cwd: '/code/app', ticketNumber: 1 },
      { cwd: '/code/app/.worktrees/t27', ticketNumber: 27 },
      { cwd: '/code/app/.worktrees/t27', ticketNumber: 27 }, // a second session for the same ticket
      { cwd: '/code/app/packages/cli/src', ticketNumber: 1 }, // same number, different project
      { cwd: '/code/other', ticketNumber: 1 },
      { cwd: '/code/application', ticketNumber: 9 }, // a sibling sharing the prefix, not a subfolder
      { cwd: '/Users/me', ticketNumber: 9 }
    ]
    expect(countAgentsByProject(agents, projects)).toEqual({
      '/code/app': 2,
      '/code/app/packages/cli': 1,
      '/code/other': 1
    })
  })
})

describe('prCounts', () => {
  it('asks GitHub search, in one GraphQL request, for open PRs plus merged PRs since each window start', async () => {
    const requests: { apiPath: string; variables: Record<string, string> }[] = []
    const requestGithub = async <T,>(apiPath: string, body?: unknown) => {
      const { variables } = body as { variables: Record<string, string> }
      requests.push({ apiPath, variables })
      const issueCounts = Object.keys(variables).map((key, index) => [key, { issueCount: index + 1 }])
      return { data: Object.fromEntries(issueCounts) } as T
    }
    const windows = {
      today: '2026-11-09T05:00:00.000Z',
      week: '2026-11-02T20:30:00.000Z',
      month: '2026-11-01T04:00:00.000Z',
      year: '2026-01-01T05:00:00.000Z'
    }
    const result = await prCounts('owner', 'repo', windows, requestGithub)
    expect(requests).toEqual([
      {
        apiPath: '/graphql',
        variables: {
          open: 'repo:owner/repo is:pr is:open',
          today: 'repo:owner/repo is:pr is:merged merged:>=2026-11-09T05:00:00+00:00',
          week: 'repo:owner/repo is:pr is:merged merged:>=2026-11-02T20:30:00+00:00',
          month: 'repo:owner/repo is:pr is:merged merged:>=2026-11-01T04:00:00+00:00',
          year: 'repo:owner/repo is:pr is:merged merged:>=2026-01-01T05:00:00+00:00'
        }
      }
    ])
    expect(result).toEqual({ open: 1, merged: { today: 2, week: 3, month: 4, year: 5 } })
  })

  it('turns a GraphQL error (e.g. a repo it cannot see) into a thrown message for that row', async () => {
    const requestGithub = async <T,>() => ({ errors: [{ message: 'Could not resolve to a Repository' }] }) as T
    const windows = { today: '', week: '', month: '', year: '' }
    await expect(prCounts('owner', 'gone', windows, requestGithub)).rejects.toThrow('Could not resolve')
  })
})

describe('pullRequestTimestamps', () => {
  type SearchVariables = { search: string; cursor: string | null }
  const pageOf = (issueCount: number, nodes: object[], endCursor: string | null) => ({
    data: { search: { issueCount, pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes } }
  })

  it('follows cursors and widens the range a day each side for time zones', async () => {
    const searches: SearchVariables[] = []
    const requestGithub = async <T,>(_path: string, body?: unknown) => {
      const variables = (body as { variables: SearchVariables }).variables
      searches.push(variables)
      const isFirstPage = variables.cursor === null
      const node = { createdAt: isFirstPage ? 'c1' : 'c2', mergedAt: isFirstPage ? 'm1' : null }
      return pageOf(2, [node], isFirstPage ? 'next' : null) as T
    }
    const timestamps = await pullRequestTimestamps('o', 'r', '2026-07-01', '2026-07-31', requestGithub)
    expect(timestamps).toEqual({ openedAt: ['c1', 'c2'], mergedAt: ['m1'] })
    expect(searches.map((variables) => variables.search)).toContain('repo:o/r is:pr created:2026-06-30..2026-08-01')
    expect(searches.map((variables) => variables.search)).toContain('repo:o/r is:pr merged:2026-06-30..2026-08-01')
  })

  it('splits by month when a search passes the 1000 result cap', async () => {
    const searches: string[] = []
    const requestGithub = async <T,>(_path: string, body?: unknown) => {
      const { search } = (body as { variables: SearchVariables }).variables
      searches.push(search)
      const isWholeRange = search.endsWith('2026-05-31..2026-07-02')
      return pageOf(isWholeRange ? 1500 : 1, [{ createdAt: search, mergedAt: search }], null) as T
    }
    const { openedAt } = await pullRequestTimestamps('o', 'r', '2026-06-01', '2026-07-01', requestGithub)
    expect(openedAt).toEqual([
      'repo:o/r is:pr created:2026-05-31..2026-05-31',
      'repo:o/r is:pr created:2026-06-01..2026-06-30',
      'repo:o/r is:pr created:2026-07-01..2026-07-02'
    ])
  })

  it('splits a single month past the cap into days', async () => {
    const requestGithub = async <T,>(_path: string, body?: unknown) => {
      const { search } = (body as { variables: SearchVariables }).variables
      const isMultiDay = search.endsWith('2026-06-09..2026-06-11')
      return pageOf(isMultiDay ? 1500 : 1, [{ createdAt: search, mergedAt: search }], null) as T
    }
    const { openedAt } = await pullRequestTimestamps('o', 'r', '2026-06-10', '2026-06-10', requestGithub)
    expect(openedAt).toEqual([
      'repo:o/r is:pr created:2026-06-09..2026-06-09',
      'repo:o/r is:pr created:2026-06-10..2026-06-10',
      'repo:o/r is:pr created:2026-06-11..2026-06-11'
    ])
  })

  it('cuts a range into calendar months', () => {
    expect(monthSlices('2026-01-15', '2026-03-02')).toEqual([
      ['2026-01-15', '2026-01-31'],
      ['2026-02-01', '2026-02-28'],
      ['2026-03-01', '2026-03-02']
    ])
  })
})
