/**
 * Gives each Auto Run ticket its own git worktree and branch, so agents working
 * a lane in parallel never write into the same checkout or the same diff.
 *
 * Kept out of main.ts — which cannot be imported under test because it touches
 * the Electron app object at module load — so it can run against a real
 * throwaway repo in tests.
 */

import { execFile } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { TicketWorktreeRequest } from '../src/shared/projectTypes.js'

const execFileAsync = promisify(execFile)

// Inside the project rather than beside it: sibling directories would be picked
// up by the project scanner as new projects. Excluded locally (never committed)
// so the worktrees stay out of the main checkout's git status.
export const TICKET_WORKTREE_DIRECTORY = '.worktrees'
const EXCLUDE_ENTRY = `/${TICKET_WORKTREE_DIRECTORY}/`

// A fetch must never sit waiting on a credential prompt nobody can see: with no
// terminal attached, git fails fast instead, and the timeout covers a dead remote.
export const GIT_TIMEOUT_MS = 60 * 1000
const gitEnvironment = { ...process.env, GIT_TERMINAL_PROMPT: '0' }

export const CLONE_TIMEOUT_MS = 10 * 60 * 1000

export type MachineRunOptions = { timeoutMs?: number }

export type MachineRunner = {
  machineKey?: string
  run: (args: string[], options?: MachineRunOptions) => Promise<string>
  pathExists: (filePath: string) => boolean | Promise<boolean>
  readText: (filePath: string) => string | Promise<string>
  appendText: (filePath: string, text: string) => void | Promise<void>
}

export const localRunner: MachineRunner = {
  run: async (args, { timeoutMs = GIT_TIMEOUT_MS } = {}) => {
    const options = { env: gitEnvironment, timeout: timeoutMs }
    const { stdout } = await execFileAsync('git', args, options)
    return stdout
  },
  pathExists: existsSync,
  readText: (filePath) => readFileSync(filePath, 'utf8'),
  appendText: (filePath, text) => appendFileSync(filePath, text, 'utf8')
}

const gitOn = (runner: MachineRunner) => async (repositoryPath: string, args: string[]) => {
  const stdout = await runner.run(['-C', repositoryPath, ...args])
  return stdout.trim()
}

const gitErrorMessage = (error: unknown) => (error as { stderr?: string }).stderr?.trim() || String(error)

const gitSucceedsOn = (runner: MachineRunner) => (repositoryPath: string, args: string[]) =>
  gitOn(runner)(repositoryPath, args).then(
    () => true,
    () => false
  )

export const ticketWorktreePath = (repositoryRoot: string, ticketNumber: number) =>
  path.join(repositoryRoot, TICKET_WORKTREE_DIRECTORY, `t${ticketNumber}`)

const excludeWorktreeDirectory = async (repositoryRoot: string, runner: MachineRunner) => {
  const git = gitOn(runner)
  const commonGitDirectory = await git(repositoryRoot, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  const excludePath = path.join(commonGitDirectory, 'info', 'exclude')
  const excludeExists = await runner.pathExists(excludePath)
  const excludeText = excludeExists ? await runner.readText(excludePath) : ''
  const alreadyExcluded = excludeText.split('\n').includes(EXCLUDE_ENTRY)
  if (alreadyExcluded) return
  const separator = excludeText === '' || excludeText.endsWith('\n') ? '' : '\n'
  await runner.appendText(excludePath, `${separator}${EXCLUDE_ENTRY}\n`)
}

export const repositoryRootOf = async (projectPath: string, runner = localRunner): Promise<string> => {
  try {
    return await gitOn(runner)(projectPath, ['rev-parse', '--show-toplevel'])
  } catch {
    throw new Error('Auto Run needs the project to be a git repository.')
  }
}

const LOCAL_DEFAULT_BRANCH = 'main'

const REF_LOCK_RACE_MARKERS = ['cannot lock ref', 'unable to update local ref']
const FETCH_RETRY_DELAYS_MS = [250, 750]
const fetchQueues = new Map<string, Promise<void>>()

const isRefLockRace = (message: string) => REF_LOCK_RACE_MARKERS.some((marker) => message.includes(marker))

const runInQueue = <T>(queueKey: string, task: () => Promise<T>): Promise<T> => {
  const previousTail = fetchQueues.get(queueKey) ?? Promise.resolve()
  const result = previousTail.then(task)
  const tail = result.then(
    () => {},
    () => {}
  )
  fetchQueues.set(queueKey, tail)
  void tail.then(() => {
    if (fetchQueues.get(queueKey) === tail) fetchQueues.delete(queueKey)
  })
  return result
}

const fetchOrigin = async (repositoryRoot: string, runner: MachineRunner) => {
  for (let attempt = 0; ; attempt++) {
    try {
      await gitOn(runner)(repositoryRoot, ['fetch', '--quiet', '--prune', 'origin'])
      return
    } catch (error) {
      const message = gitErrorMessage(error)
      const retryDelayMs = FETCH_RETRY_DELAYS_MS[attempt]
      const canRetry = isRefLockRace(message) && retryDelayMs !== undefined
      if (!canRetry) throw new Error(`Could not fetch origin — ${message}`)
      await sleep(retryDelayMs)
    }
  }
}

// New ticket branches start from the remote's default branch as of right now,
// never from whatever the main checkout happens to have checked out. Every Auto
// Run fetches, and arrivals in the same lane run concurrently, so fetches of one
// repository on one machine queue behind each other: git aborts a fetch whose
// remote-tracking ref another writer moved mid-update ("cannot lock ref"), and
// agents pushing from worktrees still race it, hence the retry. A project with
// no origin has nothing to fetch, so its local main is the freshest main there is.
export const freshMainRef = async (repositoryRoot: string, runner = localRunner): Promise<string> => {
  const git = gitOn(runner)
  const gitSucceeds = gitSucceedsOn(runner)
  const remotes = (await git(repositoryRoot, ['remote'])).split('\n')
  if (!remotes.includes('origin')) {
    const hasLocalMain = await gitSucceeds(repositoryRoot, ['rev-parse', '--verify', '--quiet', `refs/heads/${LOCAL_DEFAULT_BRANCH}`])
    if (!hasLocalMain) throw new Error(`Auto Run needs an origin remote or a local "${LOCAL_DEFAULT_BRANCH}" branch.`)
    return LOCAL_DEFAULT_BRANCH
  }

  const fetchQueueKey = `${runner.machineKey ?? 'local'}:${repositoryRoot}`
  await runInQueue(fetchQueueKey, () => fetchOrigin(repositoryRoot, runner))
  // origin/HEAD names the remote's default branch, but only once a clone or
  // `git remote set-head` has recorded it; origin/main covers repos where it hasn't.
  const remoteDefault = await git(repositoryRoot, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')
  if (remoteDefault) return remoteDefault
  const fallbackRef = `origin/${LOCAL_DEFAULT_BRANCH}`
  const hasFallback = await gitSucceeds(repositoryRoot, ['rev-parse', '--verify', '--quiet', `refs/remotes/${fallbackRef}`])
  if (!hasFallback) throw new Error('Could not tell which branch is origin\'s default. Run `git remote set-head origin --auto`.')
  return fallbackRef
}

// git refuses to check one branch out in two worktrees, so a branch already
// checked out elsewhere (a worktree from before the tN directory naming, or one
// made by hand) is reused where it lives. The main checkout never counts: agents
// must not write into it.
const linkedWorktreeHoldingBranch = async (repositoryRoot: string, branchName: string, runner: MachineRunner) => {
  const porcelain = await gitOn(runner)(repositoryRoot, ['worktree', 'list', '--porcelain'])
  const worktreeEntries = porcelain.split('\n\n')
  const branchLine = `branch refs/heads/${branchName}`
  const holdingEntry = worktreeEntries.find((entry) => entry.split('\n').includes(branchLine))
  if (!holdingEntry) return null
  const holdingPath = holdingEntry.split('\n')[0].replace(/^worktree /, '')
  const isMainCheckout = path.resolve(holdingPath) === path.resolve(repositoryRoot)
  return isMainCheckout ? null : holdingPath
}

const worktreeAddArgs = async (
  worktreePath: string,
  branchName: string,
  baseRef: string,
  refExists: (ref: string) => Promise<boolean>
) => {
  if (await refExists(`refs/heads/${branchName}`)) return ['worktree', 'add', worktreePath, branchName]
  const remoteBranch = `origin/${branchName}`
  if (await refExists(`refs/remotes/${remoteBranch}`)) return ['worktree', 'add', '--track', '-b', branchName, worktreePath, remoteBranch]
  return ['worktree', 'add', '--no-track', '-b', branchName, worktreePath, baseRef]
}

// Re-running Auto Run on the same ticket reuses its worktree, so an agent picks
// up where the last one left off instead of failing on "already exists". An
// existing branch is checked out as-is; only brand-new branches use baseRef.
// ponytail: a reused worktree is trusted as-is; check its branch matches if
// tickets ever get renamed mid-flight.
export const ensureTicketWorktree = async (
  repositoryRoot: string,
  ticketNumber: number,
  branchName: string,
  baseRef: string,
  runner = localRunner
): Promise<string> => {
  const git = gitOn(runner)
  const gitSucceeds = gitSucceedsOn(runner)
  const branchNameIsValid = await gitSucceeds(repositoryRoot, ['check-ref-format', '--branch', branchName])
  if (!branchNameIsValid) throw new Error(`#${ticketNumber}: "${branchName}" is not a valid branch name.`)

  await excludeWorktreeDirectory(repositoryRoot, runner)
  const worktreePath = ticketWorktreePath(repositoryRoot, ticketNumber)
  const worktreeAlreadyExists = await runner.pathExists(path.join(worktreePath, '.git'))
  if (worktreeAlreadyExists) return worktreePath

  // Drops registrations whose directory was deleted by hand; otherwise git
  // still counts their branch as checked out and refuses to add it again.
  await git(repositoryRoot, ['worktree', 'prune'])
  const existingWorktree = await linkedWorktreeHoldingBranch(repositoryRoot, branchName, runner)
  if (existingWorktree) return existingWorktree

  const refExists = (ref: string) => gitSucceeds(repositoryRoot, ['rev-parse', '--verify', '--quiet', ref])
  const addArgs = await worktreeAddArgs(worktreePath, branchName, baseRef, refExists)
  try {
    await git(repositoryRoot, addArgs)
  } catch (error) {
    throw new Error(`#${ticketNumber}: could not create worktree — ${gitErrorMessage(error)}`)
  }
  return worktreePath
}

// Fetched once for the whole lane. Worktrees are made one at a time: git
// locks the repository's worktree list, so parallel adds would trip on it.
export const prepareTicketWorktrees = async (projectPath: string, tickets: TicketWorktreeRequest[], runner = localRunner) => {
  const repositoryRoot = await repositoryRootOf(projectPath, runner)
  const baseRef = await freshMainRef(repositoryRoot, runner)
  const worktreePaths: string[] = []
  for (const ticket of tickets) {
    const worktreePath = await ensureTicketWorktree(repositoryRoot, ticket.number, ticket.branchName, baseRef, runner)
    worktreePaths.push(worktreePath)
  }
  return worktreePaths
}

const resolvedPath = (candidatePath: string) => {
  try {
    return realpathSync(candidatePath)
  } catch {
    return path.resolve(candidatePath)
  }
}

export const isWorktreeOf = async (
  projectPath: string,
  candidatePath: string,
  runner = localRunner
): Promise<boolean> => {
  const porcelain = await gitOn(runner)(projectPath, ['worktree', 'list', '--porcelain']).catch(() => '')
  const worktreeLines = porcelain.split('\n').filter((line) => line.startsWith('worktree '))
  const worktreePaths = worktreeLines.map((line) => line.slice('worktree '.length))
  const candidate = resolvedPath(candidatePath)
  return worktreePaths.some((worktreePath) => resolvedPath(worktreePath) === candidate)
}

const rejectCloneUrl = (reason: string): never => {
  throw new Error(`Refusing to clone: origin URL ${reason}.`)
}

const hasControlCharacter = (text: string) => [...text].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)

const carriesCredentials = (url: string) => {
  if (!URL.canParse(url)) return false
  const parsed = new URL(url)
  const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:'
  return parsed.password !== '' || (isHttp && parsed.username !== '')
}

export const validateCloneUrl = (url: string) => {
  const cloneUrl = url.trim()
  if (cloneUrl === '') throw new Error('Auto Run needs an origin remote to clone the repository.')
  if (cloneUrl.startsWith('-')) rejectCloneUrl('starts with "-"')
  if (hasControlCharacter(cloneUrl)) rejectCloneUrl('contains control characters')
  if (carriesCredentials(cloneUrl)) rejectCloneUrl('contains credentials. Use a credential helper instead')
  return cloneUrl
}

const NO_SUCH_REMOTE_EXIT_CODE = 2

export const readOriginUrl = async (repositoryRoot: string, runner = localRunner) => {
  try {
    return await gitOn(runner)(repositoryRoot, ['remote', 'get-url', 'origin'])
  } catch (error) {
    if ((error as { code?: unknown }).code === NO_SUCH_REMOTE_EXIT_CODE) return ''
    throw new Error(`Could not read origin — ${gitErrorMessage(error)}`)
  }
}

const cloneFailureMessage = (error: unknown, displayPath: string) => {
  const stderr = (error as { stderr?: string }).stderr?.trim()
  return stderr || `git clone timed out or lost the connection. Remove ${displayPath} if it was left behind`
}

export const ensureRemoteRepository = async (
  remotePath: string,
  runner: MachineRunner,
  readCloneUrl: () => Promise<string>,
  displayPath = remotePath
): Promise<'cloned' | 'existing'> => {
  if (await runner.pathExists(remotePath)) return 'existing'
  const cloneUrl = validateCloneUrl(await readCloneUrl())
  const cloneArgs = ['clone', '--quiet', '--', cloneUrl, remotePath]
  try {
    await runner.run(cloneArgs, { timeoutMs: CLONE_TIMEOUT_MS })
  } catch (error) {
    throw new Error(`Could not clone origin into ${displayPath} — ${cloneFailureMessage(error, displayPath)}`)
  }
  return 'cloned'
}
