import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shellQuote } from '../src/shared/projectTypes.js'
import {
  assertKnownHost,
  assertRemoteRepoPath,
  homeRelativeRemotePath,
  isSafeHostAlias,
  listSshHosts,
  parseSshConfigHosts,
  prepareRemoteRun,
  remoteRepositoryRoot,
  sshRunner,
  remoteTab,
  sshTabCommand
} from './sshHosts.js'

const includeReaderOf = (files: Record<string, string>) => (pattern: string) => (pattern in files ? [files[pattern]] : [])

describe('parseSshConfigHosts', () => {
  it('lists every literal alias, several per line, keyword in any case, in file order', () => {
    const configText = ['# comment', 'Host alpha beta', '  HostName 10.0.0.1', 'HOST=gamma', 'host "delta"', 'Host alpha'].join('\n')
    expect(parseSshConfigHosts(configText)).toEqual(['alpha', 'beta', 'gamma', 'delta'])
  })

  it('skips wildcards, negations and Host *', () => {
    const configText = 'Host *\nHost web-? *.corp !bastion real\nMatch host x\nHost after-match'
    expect(parseSshConfigHosts(configText)).toEqual(['real', 'after-match'])
  })

  it('follows Include and stops a loop at the depth cap', () => {
    const files = { 'config.d/work': 'Host work\nInclude loop', loop: 'Host looped\nInclude loop' }
    const hosts = parseSshConfigHosts('Host home\nInclude config.d/work', includeReaderOf(files))
    expect(hosts).toEqual(['home', 'work', 'looped'])
  })
})

describe('listSshHosts on disk', () => {
  const sshDirectory = mkdtempSync(path.join(os.tmpdir(), 'ssh-config-'))
  afterAll(() => rmSync(sshDirectory, { recursive: true, force: true }))

  it('returns nothing when there is no config file', () => {
    expect(listSshHosts(sshDirectory)).toEqual([])
  })

  it('reads relative, globbed and absolute includes', () => {
    const absoluteInclude = path.join(sshDirectory, 'absolute.conf')
    mkdirSync(path.join(sshDirectory, 'config.d'))
    writeFileSync(path.join(sshDirectory, 'config.d', 'a'), 'Host from-glob-a')
    writeFileSync(path.join(sshDirectory, 'config.d', 'b'), 'Host from-glob-b')
    writeFileSync(path.join(sshDirectory, 'relative.conf'), 'Host from-relative')
    writeFileSync(absoluteInclude, 'Host from-absolute')
    const configLines = ['Host main', 'Include config.d/*', 'Include relative.conf', `Include ${absoluteInclude}`, 'Include missing']
    writeFileSync(path.join(sshDirectory, 'config'), configLines.join('\n'))
    expect(listSshHosts(sshDirectory)).toEqual(['main', 'from-glob-a', 'from-glob-b', 'from-relative', 'from-absolute'])
  })
})

describe('host and path validation', () => {
  it.each(['-oProxyCommand=evil', 'a;b', '$(x)', 'a b', '`x`', '', 'a\nb'])('rejects %j', (alias) => {
    expect(isSafeHostAlias(alias)).toBe(false)
  })

  it('accepts an alias only when it is listed', () => {
    expect(assertKnownHost('box', ['box'])).toBe('box')
    expect(() => assertKnownHost('other', ['box'])).toThrow('Unknown SSH host: other')
    expect(() => assertKnownHost('-oProxyCommand=x', ['-oProxyCommand=x'])).toThrow('Unknown SSH host')
  })

  it('takes absolute or home paths without control characters', () => {
    expect(assertRemoteRepoPath('/srv/repo')).toBe('/srv/repo')
    expect(assertRemoteRepoPath('~/code/repo')).toBe('~/code/repo')
    for (const badPath of ['repo', '~other/repo', '/srv/a\nb', 7]) {
      expect(() => assertRemoteRepoPath(badPath)).toThrow('Invalid remote repo path.')
    }
    expect(homeRelativeRemotePath('~/code/repo')).toBe('code/repo')
  })
})

describe('over a fake ssh that runs the remote command locally', () => {
  const scratch = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ssh-runner-')))
  const binDirectory = path.join(scratch, 'bin')
  const originalPath = process.env.PATH

  beforeAll(() => {
    mkdirSync(binDirectory)
    const fakeSsh = path.join(binDirectory, 'ssh')
    const fakeSshScript = [
      '#!/bin/sh',
      '[ -n "$FAKE_SSH_EXIT" ] && exit "$FAKE_SSH_EXIT"',
      'while [ "$1" = "-o" ] || [ "$1" = "-t" ]; do [ "$1" = "-o" ] && shift; shift; done',
      'shift',
      'exec sh -c "$1"'
    ].join('\n')
    writeFileSync(fakeSsh, fakeSshScript)
    chmodSync(fakeSsh, 0o755)
    process.env.PATH = `${binDirectory}:${originalPath}`
  })

  afterAll(() => {
    process.env.PATH = originalPath
    delete process.env.FAKE_SSH_EXIT
    rmSync(scratch, { recursive: true, force: true })
  })

  it('keeps a path and a command with spaces and quotes intact through both shells', () => {
    const directory = path.join(scratch, "it's a dir")
    mkdirSync(directory)
    const message = "it's `not` $HOME"
    const command = `pwd && printf %s ${shellQuote(message)}`
    const tabCommand = sshTabCommand('box', directory, command)
    const output = execFileSync('sh', ['-c', tabCommand], { env: { ...process.env, SHELL: '/bin/sh' }, encoding: 'utf8' })
    expect(output.trim().split('\n').slice(-2)).toEqual([directory, message])
  })

  it('reads a missing file as false and a failed connection as an error', async () => {
    const runner = sshRunner('box')
    await expect(runner.pathExists(path.join(scratch, 'nothing here'))).resolves.toBe(false)
    await expect(runner.pathExists(scratch)).resolves.toBe(true)
    process.env.FAKE_SSH_EXIT = '255'
    await expect(runner.pathExists(scratch)).rejects.toThrow()
    delete process.env.FAKE_SSH_EXIT
  })

  it('appends and reads text with quotes', async () => {
    const runner = sshRunner('box')
    const filePath = path.join(scratch, 'notes file')
    await runner.appendText(filePath, "line 'one'\n")
    await runner.appendText(filePath, '$HOME\n')
    await expect(runner.readText(filePath)).resolves.toBe("line 'one'\n$HOME\n")
  })

  it('prepares worktrees in a remote repository and fails a non-git path', async () => {
    const repository = path.join(scratch, 'remote repo')
    mkdirSync(repository)
    const git = (...args: string[]) => execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' })
    git('init', '-q', '-b', 'main')
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
    const tickets = [{ number: 4, branchName: 't4-remote' }]
    const { remoteRoot, worktreePaths } = await prepareRemoteRun({ host: 'box', path: repository }, tickets, true)
    expect(remoteRoot).toBe(repository)
    expect(worktreePaths).toEqual([path.join(repository, '.worktrees', 't4')])
    expect(git('branch', '--show-current').trim()).toBe('main')

    const notGit = path.join(scratch, 'plain')
    mkdirSync(notGit)
    await expect(prepareRemoteRun({ host: 'box', path: notGit }, tickets, true)).rejects.toThrow(`box:${notGit} is not a git repository.`)
  })

  it('resolves an orchestrator path inside a repo to its root, and fails a non-git one (#165)', async () => {
    const repository = path.join(scratch, 'orchestrator repo')
    const subdirectory = path.join(repository, 'packages')
    mkdirSync(subdirectory, { recursive: true })
    execFileSync('git', ['-C', repository, 'init', '-q'])
    await expect(remoteRepositoryRoot({ host: 'box', path: subdirectory })).resolves.toBe(repository)
    const notGit = path.join(scratch, 'not a repo')
    mkdirSync(notGit)
    await expect(remoteRepositoryRoot({ host: 'box', path: notGit })).rejects.toThrow(`box:${notGit} is not a git repository.`)
  })

  it('fails a run on an unreachable host before touching the repository', async () => {
    process.env.FAKE_SSH_EXIT = '255'
    await expect(prepareRemoteRun({ host: 'box', path: '/srv/repo' }, [], false)).rejects.toThrow('Cannot reach box over SSH')
    delete process.env.FAKE_SSH_EXIT
  })
})

describe('remoteTab (#165)', () => {
  const orchestrator = { command: "claude 'watch #1'", title: 'AUTORUN-ORCHESTRATOR-IN-DEV' }

  it('keeps the title and wraps the command in ssh -t, cd into the repo first', () => {
    const tab = remoteTab(orchestrator, 'box', "/srv/it's here")
    expect(tab.title).toBe(orchestrator.title)
    expect(tab.command).toBe(sshTabCommand('box', "/srv/it's here", orchestrator.command))
    expect(tab.command.startsWith("ssh -t 'box' ")).toBe(true)
  })

  it('round-trips through two shells back to the original cd and command', async () => {
    const { execFileSync } = await import('node:child_process')
    const tab = remoteTab(orchestrator, 'box', "/srv/it's here")
    const loginShellCommand = execFileSync('sh', ['-c', `printf %s ${tab.command.replace(/^ssh -t 'box' /, '')}`], { encoding: 'utf8' })
    const remoteCommand = execFileSync('sh', ['-c', `printf %s ${loginShellCommand.replace(/^exec "\$\{SHELL:-\/bin\/sh\}" -lic /, '')}`], { encoding: 'utf8' })
    expect(remoteCommand).toBe(`cd '/srv/it'\\''s here' && ${orchestrator.command}`)
  })
})
