import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { homeRelativeRemotePath } from '../src/shared/autoRun.js'
import { shellQuote } from '../src/shared/projectTypes.js'
import { ensureRemoteRepository, GIT_TIMEOUT_MS, type MachineRunner, prepareTicketWorktrees } from './ticketWorktree.js'
import type { TerminalTab, TicketWorktreeRequest } from '../src/shared/projectTypes.js'

const execFileAsync = promisify(execFile)

export const DEFAULT_SSH_DIRECTORY = path.join(os.homedir(), '.ssh')
const MAX_INCLUDE_DEPTH = 8
const PATTERN_CHARACTERS = /[*?!]/
const SAFE_HOST_ALIAS = /^[A-Za-z0-9._@-]+$/
const CONTROL_CHARACTERS = /\p{Cc}/u
const SSH_CONNECT_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10']
const TEST_FALSE_EXIT_CODE = 1
const POSIX_SHELL_NAMES = '*/sh|*/bash|*/zsh|*/ksh|*/dash'

type IncludeReader = (pattern: string) => string[]

const configLineWords = (line: string): string[] => {
  const trimmedLine = line.trim()
  if (trimmedLine === '' || trimmedLine.startsWith('#')) return []
  const keywordMatch = /^(\S+?)(?:\s*=\s*|\s+)(.*)$/.exec(trimmedLine)
  if (!keywordMatch) return [trimmedLine]
  const [, keyword, argumentText] = keywordMatch
  const argumentMatches = argumentText.matchAll(/"([^"]*)"|(\S+)/g)
  const argumentWords = [...argumentMatches].map((match) => match[1] ?? match[2])
  return [keyword, ...argumentWords]
}

const isLiteralAlias = (alias: string) => alias !== '' && !PATTERN_CHARACTERS.test(alias)

const configHostsAtDepth = (configText: string, readInclude: IncludeReader, depth: number): string[] =>
  configText.split(/\r?\n/).flatMap((line) => {
    const [keyword = '', ...argumentWords] = configLineWords(line)
    const normalizedKeyword = keyword.toLowerCase()
    if (normalizedKeyword === 'host') return argumentWords.filter(isLiteralAlias)
    if (normalizedKeyword !== 'include' || depth >= MAX_INCLUDE_DEPTH) return []
    const includedTexts = argumentWords.flatMap(readInclude)
    return includedTexts.flatMap((includedText) => configHostsAtDepth(includedText, readInclude, depth + 1))
  })

export const parseSshConfigHosts = (configText: string, readInclude: IncludeReader = () => []): string[] => {
  const hostAliases = configHostsAtDepth(configText, readInclude, 0)
  return [...new Set(hostAliases)]
}

const globSegmentPattern = (segment: string) => {
  const escapedSegment = segment.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  const wildcardSource = escapedSegment.replaceAll('*', '.*').replaceAll('?', '.')
  return new RegExp(`^${wildcardSource}$`)
}

const absoluteIncludePath = (pattern: string, sshDirectory: string) => {
  if (pattern === '~' || pattern.startsWith('~/')) return path.join(os.homedir(), pattern.slice(1))
  return path.resolve(sshDirectory, pattern)
}

export const includedFilePaths = (pattern: string, sshDirectory: string): string[] => {
  const includePath = absoluteIncludePath(pattern, sshDirectory)
  const fileName = path.basename(includePath)
  if (!PATTERN_CHARACTERS.test(fileName)) return [includePath]
  const directory = path.dirname(includePath)
  const fileNamePattern = globSegmentPattern(fileName)
  const directoryEntries = readdirSync(directory, { withFileTypes: true })
  const matchingFiles = directoryEntries.filter((entry) => entry.isFile() && fileNamePattern.test(entry.name))
  return matchingFiles.map((entry) => path.join(directory, entry.name)).sort()
}

const readTextOrEmpty = (filePath: string) => {
  try {
    return readFileSync(filePath, 'utf8')
  } catch {
    return ''
  }
}

const diskIncludeReader = (sshDirectory: string): IncludeReader => (pattern) => {
  try {
    return includedFilePaths(pattern, sshDirectory).map(readTextOrEmpty)
  } catch {
    return []
  }
}

export const listSshHosts = (sshDirectory = DEFAULT_SSH_DIRECTORY): string[] => {
  const configText = readTextOrEmpty(path.join(sshDirectory, 'config'))
  const configHosts = parseSshConfigHosts(configText, diskIncludeReader(sshDirectory))
  return configHosts.filter(isSafeHostAlias)
}

export function isSafeHostAlias(alias: unknown): alias is string {
  return typeof alias === 'string' && SAFE_HOST_ALIAS.test(alias) && !alias.startsWith('-')
}

export const assertKnownHost = (host: unknown, knownHosts: string[] = listSshHosts()): string => {
  if (!isSafeHostAlias(host) || !knownHosts.includes(host)) throw new Error(`Unknown SSH host: ${String(host)}`)
  return host
}

export const assertRemoteRepoPath = (remotePath: unknown): string => {
  const isAnchored = typeof remotePath === 'string' && (remotePath.startsWith('/') || remotePath.startsWith('~/'))
  if (!isAnchored || CONTROL_CHARACTERS.test(remotePath)) throw new Error('Invalid remote repo path.')
  return remotePath
}

export const assertRemoteRun = (remote: unknown, knownHosts: string[]): RemoteRunRequest => {
  const { host, path: remotePath } = (remote ?? {}) as { host?: unknown; path?: unknown }
  return { host: assertKnownHost(host, knownHosts), path: assertRemoteRepoPath(remotePath) }
}

export const posixLoginShellCommand = (command: string, shellFlags: '-lc' | '-lic') => {
  const quotedCommand = shellQuote(command)
  const loginShellScript = [
    `case "\${SHELL:-}" in ${POSIX_SHELL_NAMES}) exec "$SHELL" ${shellFlags} ${quotedCommand};; esac`,
    `exec /bin/sh ${shellFlags} ${quotedCommand}`
  ].join('; ')
  return `sh -c ${shellQuote(loginShellScript)}`
}

export const sshCommand = (host: string, remoteCommand: string): string => {
  const loginShellCommand = posixLoginShellCommand(remoteCommand, '-lic')
  return `ssh -t ${shellQuote(host)} ${shellQuote(loginShellCommand)}`
}

export const sshTabCommand = (host: string, directory: string, command: string): string =>
  sshCommand(host, `cd ${shellQuote(directory)} && ${command}`)

export const remoteTab = (tab: TerminalTab, host: string, directory: string): TerminalTab => ({
  ...tab,
  command: sshTabCommand(host, directory, tab.command)
})

const remoteShell = async (host: string, command: string, timeoutMs = GIT_TIMEOUT_MS) => {
  const loginShellCommand = posixLoginShellCommand(command, '-lc')
  const sshArgs = [...SSH_CONNECT_OPTIONS, host, loginShellCommand]
  const { stdout } = await execFileAsync('ssh', sshArgs, { timeout: timeoutMs })
  return stdout
}

const exitCodeOf = (error: unknown) => (error as { code?: unknown }).code

const stderrOf = (error: unknown) => (error as { stderr?: string }).stderr?.trim() || String(error)

export const sshRunner = (host: string): MachineRunner => ({
  run: (args, { timeoutMs } = {}) => {
    const quotedArgs = args.map(shellQuote).join(' ')
    return remoteShell(host, `GIT_TERMINAL_PROMPT=0 git ${quotedArgs}`, timeoutMs)
  },
  pathExists: async (filePath) => {
    try {
      await remoteShell(host, `test -e ${shellQuote(filePath)}`)
      return true
    } catch (error) {
      if (exitCodeOf(error) === TEST_FALSE_EXIT_CODE) return false
      throw error
    }
  },
  readText: (filePath) => remoteShell(host, `cat ${shellQuote(filePath)}`),
  appendText: async (filePath, text) => {
    await remoteShell(host, `printf %s ${shellQuote(text)} >> ${shellQuote(filePath)}`)
  }
})

export const assertReachable = async (host: string) => {
  try {
    await execFileAsync('ssh', [...SSH_CONNECT_OPTIONS, host, 'true'], { timeout: GIT_TIMEOUT_MS })
  } catch (error) {
    throw new Error(`Cannot reach ${host} over SSH: ${stderrOf(error)}`)
  }
}

export type RemoteRunRequest = { host: string; path: string }

const repositoryRootOn = async (remote: RemoteRunRequest, runner: MachineRunner) => {
  const repositoryPath = homeRelativeRemotePath(remote.path)
  const topLevelOutput = await runner.run(['-C', repositoryPath, 'rev-parse', '--show-toplevel']).catch((error: unknown) => {
    throw new Error(`${remote.host}:${remote.path} is not a git repository: ${stderrOf(error)}`)
  })
  return topLevelOutput.trim()
}

export const remoteRepositoryRoot = async (remote: RemoteRunRequest, runner = sshRunner(remote.host)) => {
  await assertReachable(remote.host)
  return repositoryRootOn(remote, runner)
}

export const prepareRemoteRun = async (
  remote: RemoteRunRequest,
  tickets: TicketWorktreeRequest[],
  useWorktrees: boolean,
  readCloneUrl: () => Promise<string>,
  runnerFor: (host: string) => MachineRunner = sshRunner
) => {
  await assertReachable(remote.host)
  const runner = runnerFor(remote.host)
  await ensureRemoteRepository(homeRelativeRemotePath(remote.path), runner, readCloneUrl, `${remote.host}:${remote.path}`)
  const remoteRoot = await repositoryRootOn(remote, runner)
  const worktreePaths = useWorktrees ? await prepareTicketWorktrees(remoteRoot, tickets, runner) : []
  return { remoteRoot, worktreePaths }
}
