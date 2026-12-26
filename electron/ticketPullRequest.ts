import { pullRequestNumber, toPullRequestStatus, type GithubPullRequest } from '../src/shared/github.js'
import { parseGithubRepo } from './github.js'
import type { GithubRequest } from './githubRequest.js'

export interface TicketPullRequestLookup {
  githubUrl: string
  branchName?: string
  pullRequestUrl?: string
}

export const findTicketPullRequest = async (
  requestGithub: GithubRequest,
  { githubUrl, branchName, pullRequestUrl }: TicketPullRequestLookup
): Promise<GithubPullRequest | null> => {
  if (pullRequestUrl) {
    const pastedNumber = pullRequestNumber(pullRequestUrl)
    const isGithubDotCom = pullRequestUrl.trim().startsWith('https://github.com/')
    if (!pastedNumber || !isGithubDotCom) return null
    const pastedRepo = parseGithubRepo(pullRequestUrl)
    const pastedPath = `/repos/${pastedRepo.owner}/${pastedRepo.repo}/pulls/${pastedNumber}`
    const pastedPullRequest = await requestGithub<GithubPullRequest>(pastedPath)
    const isClosedUnmerged = toPullRequestStatus(pastedPullRequest).state === 'closed'
    const isFromTicketBranch = pastedPullRequest.head?.ref === branchName
    const mayHaveSuccessor = isClosedUnmerged && isFromTicketBranch
    if (!mayHaveSuccessor) return pastedPullRequest
  }

  if (!branchName) return null
  const { owner, repo } = parseGithubRepo(githubUrl)
  const head = encodeURIComponent(`${owner}:${branchName}`)
  const query = `head=${head}&state=all&sort=created&direction=desc&per_page=1`
  const [newestPullRequest] = await requestGithub<GithubPullRequest[]>(`/repos/${owner}/${repo}/pulls?${query}`)
  return newestPullRequest ?? null
}
