import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { homeRelativeRemotePath } from '../src/shared/autoRun.js'
import { shellQuote } from '../src/shared/projectTypes.js'
import {
  ensureRemoteRepository,
  GIT_TIMEOUT_MS,
  TICKET_WORKTREE_DIRECTORY,
  type MachineRunner,
  prepareTicketWorktrees
} from './ticketWorktree.js'
import type { MachineTestResult } from '../src/shared/machines.js'
import type { TerminalTab, TicketWorktreeRequest } from '../src/shared/projectTypes.js'

const execFileAsync = promisify(execFile)

export const DEFAULT_SSH_DIRECTORY = path.join(os.homedir(), '.ssh')
const MAX_INCLUDE_DEPTH = 8
const PATTERN_CHARACTERS = /[*?!]/
const SAFE_HOST_ALIAS = /^[A-Za-z0-9._@-]+$/
const CONTROL_CHARACTERS = /\p{Cc}/u
const SSH_CONNECT_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10']
const SSH_KEEPALIVE_OPTIONS = ['-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3']
const CONNECTION_TEST_TIMEOUT_MS = 20 * 1000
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


export const listSshConfigHosts = (configPath: string, sshDirectory = DEFAULT_SSH_DIRECTORY): string[] => {
  const configText = readTextOrEmpty(configPath)
  const configHosts = parseSshConfigHosts(configText, diskIncludeReader(sshDirectory))
  return configHosts.filter(isSafeHostAlias)
}

export const listSshHosts = (sshDirectory = DEFAULT_SSH_DIRECTORY): string[] =>
  listSshConfigHosts(path.join(sshDirectory, 'config'), sshDirectory)

export function isSafeHostAlias(alias: unknown): alias is string {
  return typeof alias === 'string' && SAFE_HOST_ALIAS.test(alias) && !alias.startsWith('-')
}

export const assertRemoteRepoPath = (remotePath: unknown): string => {
  const isAnchored = typeof remotePath === 'string' && (remotePath.startsWith('/') || remotePath.startsWith('~/'))
  if (!isAnchored || CONTROL_CHARACTERS.test(remotePath)) throw new Error('Invalid remote repo path.')
  return remotePath
}

export type SshMachine = { label: string; sshArgs: string[] }

export const posixLoginShellCommand = (command: string, shellFlags: '-lc' | '-lic') => {
  const quotedCommand = shellQuote(command)
  const loginShellScript = [
    `case "\${SHELL:-}" in ${POSIX_SHELL_NAMES}) exec "$SHELL" ${shellFlags} ${quotedCommand};; esac`,
    `exec /bin/sh ${shellFlags} ${quotedCommand}`
  ].join('; ')
  return `sh -c ${shellQuote(loginShellScript)}`
}

const quotedSshArgs = (machine: SshMachine) => machine.sshArgs.map(shellQuote).join(' ')

export const sshCommand = (machine: SshMachine, remoteCommand: string): string => {
  const loginShellCommand = posixLoginShellCommand(remoteCommand, '-lic')
  return `ssh -t ${quotedSshArgs(machine)} ${shellQuote(loginShellCommand)}`
}

export const sshTabCommand = (machine: SshMachine, directory: string, command: string): string =>
  sshCommand(machine, `cd ${shellQuote(directory)} && ${command}`)

export const remoteTab = (tab: TerminalTab, machine: SshMachine, directory: string): TerminalTab => ({
  ...tab,
  command: sshTabCommand(machine, directory, tab.command)
})

export const sshAgentArgs = (machine: SshMachine, directory: string, agentArgv: string[]): string[] => {
  const agentCommand = agentArgv.map(shellQuote).join(' ')
  const remoteCommand = `cd ${shellQuote(directory)} && ${agentCommand}`
  const loginShellCommand = posixLoginShellCommand(remoteCommand, '-lic')
  return [...SSH_CONNECT_OPTIONS, ...SSH_KEEPALIVE_OPTIONS, ...machine.sshArgs, loginShellCommand]
}

export const remoteShell = async (machine: SshMachine, command: string, timeoutMs = GIT_TIMEOUT_MS) => {
  const loginShellCommand = posixLoginShellCommand(command, '-lc')
  const sshArgs = [...SSH_CONNECT_OPTIONS, ...machine.sshArgs, loginShellCommand]
  const { stdout } = await execFileAsync('ssh', sshArgs, { timeout: timeoutMs })
  return stdout
}

const exitCodeOf = (error: unknown) => (error as { code?: unknown }).code

const stderrOf = (error: unknown) => (error as { stderr?: string }).stderr?.trim() || String(error)

export const sshRunner = (machine: SshMachine): MachineRunner => ({
  machineKey: machine.sshArgs.join(' '),
  run: (args, { timeoutMs } = {}) => {
    const quotedArgs = args.map(shellQuote).join(' ')
    return remoteShell(machine, `GIT_TERMINAL_PROMPT=0 git ${quotedArgs}`, timeoutMs)
  },
  pathExists: async (filePath) => {
    try {
      await remoteShell(machine, `test -e ${shellQuote(filePath)}`)
      return true
    } catch (error) {
      if (exitCodeOf(error) === TEST_FALSE_EXIT_CODE) return false
      throw error
    }
  },
  readText: (filePath) => remoteShell(machine, `cat ${shellQuote(filePath)}`),
  appendText: async (filePath, text) => {
    await remoteShell(machine, `printf %s ${shellQuote(text)} >> ${shellQuote(filePath)}`)
  }
})

export const assertReachable = async (machine: SshMachine) => {
  try {
    const sshArgs = [...SSH_CONNECT_OPTIONS, ...machine.sshArgs, 'true']
    await execFileAsync('ssh', sshArgs, { timeout: CONNECTION_TEST_TIMEOUT_MS })
  } catch (error) {
    throw new Error(`Cannot reach ${machine.label} over SSH: ${stderrOf(error)}`)
  }
}

export const testConnection = async (machine: SshMachine): Promise<MachineTestResult> => {
  try {
    await assertReachable(machine)
    return { ok: true, message: `Connected to ${machine.label}.` }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export type RemoteRunRequest = { machine: SshMachine; path: string }

const repositoryRootOn = async (remote: RemoteRunRequest, runner: MachineRunner) => {
  const repositoryPath = homeRelativeRemotePath(remote.path)
  const topLevelOutput = await runner.run(['-C', repositoryPath, 'rev-parse', '--show-toplevel']).catch((error: unknown) => {
    throw new Error(`${remote.machine.label}:${remote.path} is not a git repository: ${stderrOf(error)}`)
  })
  return topLevelOutput.trim()
}

export const remoteRepositoryRoot = async (remote: RemoteRunRequest, runner = sshRunner(remote.machine)) => {
  await assertReachable(remote.machine)
  return repositoryRootOn(remote, runner)
}

export const prepareRemoteRun = async (
  remote: RemoteRunRequest,
  tickets: TicketWorktreeRequest[],
  useWorktrees: boolean,
  readCloneUrl: () => Promise<string>,
  runnerFor: (machine: SshMachine) => MachineRunner = sshRunner
) => {
  await assertReachable(remote.machine)
  const runner = runnerFor(remote.machine)
  const remoteLabel = `${remote.machine.label}:${remote.path}`
  await ensureRemoteRepository(homeRelativeRemotePath(remote.path), runner, readCloneUrl, remoteLabel)
  const remoteRoot = await repositoryRootOn(remote, runner)
  const worktreePaths = useWorktrees ? await prepareTicketWorktrees(remoteRoot, tickets, runner) : []
  return { remoteRoot, worktreePaths }
}

export const remoteRunDirectory = (remoteRoot: string, requestedDirectory: unknown): string => {
  if (requestedDirectory === undefined || requestedDirectory === remoteRoot) return remoteRoot
  const worktreesPrefix = `${remoteRoot}/${TICKET_WORKTREE_DIRECTORY}/`
  const isTicketWorktree =
    typeof requestedDirectory === 'string' &&
    requestedDirectory.startsWith(worktreesPrefix) &&
    !requestedDirectory.split('/').includes('..') &&
    !CONTROL_CHARACTERS.test(requestedDirectory)
  if (!isTicketWorktree) throw new Error('Agent directory is not a worktree of this project.')
  return requestedDirectory
}
