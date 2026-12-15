import { describe, expect, it } from 'vitest'

import {
  ghosttyOsascriptArgs,
  itermOsascriptArgs,
  orchestratorTab,
  tabLiveness,
  missingTitleMeansGone,
  focusTabOsascriptArgs,
  tabTitlesOsascriptArgs,
  terminalOsascriptArgs,
  warpLaunchConfigYaml,
  warpTabConfigToml
} from './terminalLaunch.js'
import type { TerminalTab } from '../src/shared/projectTypes.js'

const tabs = (...commands: string[]): TerminalTab[] => commands.map((command) => ({ command }))
const scriptLines = (args: string[]) => args.slice(0, args.indexOf('--')).filter((arg) => arg !== '-e')
const argvAfterSeparator = (args: string[]) => args.slice(args.indexOf('--') + 1)

// A prompt that breaks every naive escaping attempt at once.
const AWKWARD_COMMAND = `claude 'Fix the "parser" bug\n\nIt drops C:\\path, $HOME and it'\\''s late'`

describe('warpLaunchConfigYaml', () => {
  const scalarAfter = (yaml: string, key: string) => {
    const keyPrefix = `${key}: `
    const hasKey = (line: string) => line.trimStart().replace(/^- /, '').startsWith(keyPrefix)
    const parseScalar = (line: string) => {
      const valueStart = line.indexOf(keyPrefix) + keyPrefix.length
      const rawScalar = line.slice(valueStart)
      return JSON.parse(rawScalar)
    }
    return yaml.split('\n').filter(hasKey).map(parseScalar)
  }

  it('puts every tab in one window, named after the file so warp://launch/<name> finds it', () => {
    const yaml = warpLaunchConfigYaml('project_tracker_launch_abc', '/tmp/project', [
      { command: 'claude one', title: '#1 One' },
      { command: 'claude orchestrate', title: 'AUTORUN-ORCHESTRATOR-PRD' }
    ])
    expect(yaml.split('\n').filter((line) => line === '  - tabs:')).toHaveLength(1)
    expect(scalarAfter(yaml, 'name')).toEqual(['project_tracker_launch_abc'])
    expect(scalarAfter(yaml, 'title')).toEqual(['#1 One', 'AUTORUN-ORCHESTRATOR-PRD'])
    expect(scalarAfter(yaml, 'cwd')).toEqual(['/tmp/project', '/tmp/project'])
    expect(scalarAfter(yaml, 'exec')).toEqual(['claude one; exit 0', 'claude orchestrate; exit 0'])
  })

  it('carries hostile titles, paths and commands as quoted scalars', () => {
    const hostile = 'a"b\\c\nd $(rm -rf ~) `x` #: - [ ]'
    const yaml = warpLaunchConfigYaml('n', `/tmp/${hostile}`, [{ command: hostile, title: hostile }])
    expect(scalarAfter(yaml, 'title')).toEqual([hostile])
    expect(scalarAfter(yaml, 'cwd')).toEqual([`/tmp/${hostile}`])
    expect(scalarAfter(yaml, 'exec')).toEqual([`${hostile}; exit 0`])
    expect(yaml.split('\n')).toHaveLength(10)
  })

  it('leaves out the title of an untitled tab so Warp names it', () => {
    const yaml = warpLaunchConfigYaml('n', '/tmp/project', [{ command: 'claude one' }])
    expect(scalarAfter(yaml, 'title')).toEqual([])
    expect(yaml).toContain('      - layout:')
  })
})

describe('warpTabConfigToml', () => {
  // The emitted strings are JSON strings, so parsing them back is a genuine
  // round-trip: whatever survives this survives Warp's TOML reader.
  const tomlValue = (toml: string, key: string) => {
    const prefix = `${key} = `
    const line = toml.split('\n').find((candidate) => candidate.startsWith(prefix))
    if (!line) throw new Error(`no ${key} line emitted`)
    return JSON.parse(line.slice(prefix.length))
  }
  const commandValue = (toml: string) => tomlValue(toml, 'commands')[0]

  it('declares one terminal pane with the Tab Config schema Warp requires', () => {
    const toml = warpTabConfigToml('/tmp/project', { command: 'claude hello' })
    expect(tomlValue(toml, 'name')).toBe('Project Tracker ticket')
    expect(toml.split('\n').filter((line) => line === '[[panes]]')).toHaveLength(1)
    expect(toml).toContain('id = "main"')
    expect(toml).toContain('type = "terminal"')
  })

  it('runs the command in the project directory', () => {
    const toml = warpTabConfigToml('/tmp/my project', { command: 'claude hello' })
    expect(tomlValue(toml, 'directory')).toBe('/tmp/my project')
    expect(tomlValue(toml, 'commands')).toEqual(['claude hello; exit 0'])
  })

  it('keeps a prompt containing quotes, newlines and backslashes intact', () => {
    const toml = warpTabConfigToml('/tmp/project', { command: AWKWARD_COMMAND })
    expect(commandValue(toml)).toBe(`${AWKWARD_COMMAND}; exit 0`)
  })

  it('emits a multi-line command on a single line', () => {
    const toml = warpTabConfigToml('/tmp/project', { command: 'claude one\ntwo' })
    expect(toml.split('\n').filter((line) => line.startsWith('commands = '))).toHaveLength(1)
    expect(commandValue(toml)).toBe('claude one\ntwo; exit 0')
  })

  // `; exit 0`, not `&& exit`: a SIGTERM'd agent exits 143 and must still close its tab.
  it('ends every tab, ticket and orchestrator alike, with its agent', () => {
    const ticketTab = warpTabConfigToml('/tmp/project', { command: 'claude hello', title: '12-In-Dev' })
    const orchestrator = warpTabConfigToml('/tmp/project', { command: 'claude watch', title: 'AUTORUN-ORCHESTRATOR-IN-DEV' })
    expect(commandValue(ticketTab)).toBe('claude hello; exit 0')
    expect(commandValue(orchestrator)).toBe('claude watch; exit 0')
  })

  it('escapes DEL, which JSON leaves raw but TOML forbids', () => {
    const toml = warpTabConfigToml('/tmp/project', { command: 'claude a\x7fb' })
    expect(toml).not.toContain('\x7f')
    expect(commandValue(toml)).toBe('claude a\x7fb; exit 0')
  })

  it('replaces a lone surrogate, which TOML rejects, and keeps paired ones', () => {
    const toml = warpTabConfigToml('/tmp/project', { command: 'claude \ud800 🚀' })
    expect(toml).not.toMatch(/\\ud[89a-f]/i)
    expect(commandValue(toml)).toBe('claude \ufffd 🚀; exit 0')
  })
})

describe('terminalOsascriptArgs', () => {
  const firstCommandArgument = (args: string[]) => args[args.indexOf('--') + 1]

  it('passes the command after -- so AppleScript reads it as data', () => {
    const args = terminalOsascriptArgs('/tmp/project', tabs('claude hello'))
    expect(args[args.length - 3]).toBe('--')
    expect(args).toContain('set newTab to do script (item 1 of argv)')
  })

  it('cds into the project before running, quoting a path with spaces', () => {
    const args = terminalOsascriptArgs('/tmp/my project', tabs('claude hello'))
    expect(firstCommandArgument(args)).toBe(`cd '/tmp/my project' && claude hello; exit 0`)
  })

  it('leaves the command untouched so its own quoting survives', () => {
    const args = terminalOsascriptArgs('/tmp/project', tabs(AWKWARD_COMMAND))
    expect(firstCommandArgument(args)).toBe(`cd '/tmp/project' && ${AWKWARD_COMMAND}; exit 0`)
  })
})

// Auto Run: every multi-tab script hands each command over as its own argv entry.
describe('multi-tab AppleScript launches', () => {
  it('Terminal opens later tabs with ⌘T, cd-ing each into the project', () => {
    const args = terminalOsascriptArgs('/tmp/project', tabs('claude one', 'claude two'))
    expect(args).toContain('tell application "System Events" to keystroke "t" using command down')
    expect(argvAfterSeparator(args)).toEqual([`cd '/tmp/project' && claude one; exit 0`, '', `cd '/tmp/project' && claude two; exit 0`, ''])
  })

  it('iTerm2 creates one window and a tab per further command', () => {
    const args = itermOsascriptArgs('/tmp/project', tabs('claude one', AWKWARD_COMMAND))
    expect(args).toContain('set targetWindow to (create window with default profile)')
    expect(argvAfterSeparator(args)).toEqual([
      `cd '/tmp/project' && claude one; exit 0`,
      '',
      `cd '/tmp/project' && ${AWKWARD_COMMAND}; exit 0`,
      ''
    ])
  })

  it('Ghostty gets the directory first, then the commands untouched', () => {
    const args = ghosttyOsascriptArgs('/tmp/my project', tabs('claude one', AWKWARD_COMMAND))
    expect(args).toContain('set newTab to new tab in targetWindow with configuration surfaceConfig')
    expect(argvAfterSeparator(args)).toEqual(['/tmp/my project', '', 'claude one; exit 0', '', `${AWKWARD_COMMAND}; exit 0`, ''])
  })
})

// #53: separate launches share the window the app opened last, never a window
// the user opened themselves.
describe('Ghostty window reuse', () => {
  it('passes the window id to reuse as argv item 2, outside the script text', () => {
    const args = ghosttyOsascriptArgs('/tmp/project', tabs('claude one'), 'window-42')
    expect(argvAfterSeparator(args)).toEqual(['/tmp/project', 'window-42', 'claude one; exit 0', ''])
    expect(scriptLines(args).some((line) => line.includes('window-42'))).toBe(false)
  })

  it('looks the window up by id and falls back to a new window when it is gone', () => {
    const lines = scriptLines(ghosttyOsascriptArgs('/tmp/project', tabs('claude one'), 'window-42'))
    const lookupIndex = lines.indexOf('set targetWindow to window id reuseWindowId')
    expect(lookupIndex).toBeGreaterThan(-1)
    expect(lines[lookupIndex - 1]).toBe('try')
    expect(lines[lookupIndex + 1]).toBe('get id of targetWindow')
    expect(lines.slice(lookupIndex, lookupIndex + 4)).toContain('set targetWindow to missing value')
    const branchIndex = lines.indexOf('if targetWindow is missing value then')
    expect(lines[branchIndex + 1]).toBe('set targetWindow to new window with configuration surfaceConfig')
    expect(lines[branchIndex + 3]).toBe('else')
    expect(lines[branchIndex + 4]).toBe('set newTab to new tab in targetWindow with configuration surfaceConfig')
  })

  it('returns the window id so the next launch can reuse it', () => {
    const lines = scriptLines(ghosttyOsascriptArgs('/tmp/project', tabs('claude one')))
    const readIdIndex = lines.indexOf('set targetWindowId to id of targetWindow')
    expect(lines[readIdIndex - 2]).toBe('set targetWindowId to ""')
    expect(lines[readIdIndex - 1]).toBe('try')
    expect(lines.at(-2)).toBe('return targetWindowId')
  })
})

// #38: a single-ticket Run must open exactly one window. The app asks for one
// tab, and a terminal that is not running must not add a blank window of its
// own, which `activate` before the script's window would make it do.
describe('single-ticket launches', () => {
  const singleTab: TerminalTab[] = [{ command: 'claude hello', title: '#38 Only' }]

  it('Terminal gets one command and title pair', () => {
    const args = terminalOsascriptArgs('/tmp/project', singleTab)
    expect(argvAfterSeparator(args)).toEqual([`cd '/tmp/project' && claude hello; exit 0`, '#38 Only'])
  })

  it('iTerm2 gets one command and title pair', () => {
    const args = itermOsascriptArgs('/tmp/project', singleTab)
    expect(argvAfterSeparator(args)).toEqual([`cd '/tmp/project' && claude hello; exit 0`, '#38 Only'])
  })

  it('Ghostty gets the directory and one command and title pair', () => {
    const args = ghosttyOsascriptArgs('/tmp/project', singleTab)
    expect(argvAfterSeparator(args)).toEqual(['/tmp/project', '', 'claude hello; exit 0', '#38 Only'])
  })

  it.each([
    ['Terminal', terminalOsascriptArgs, 'set newTab to do script (item 1 of argv)'],
    ['iTerm2', itermOsascriptArgs, 'set targetWindow to (create window with default profile)']
  ])('%s launches without a default window and activates only after making its own', (_name, build, makesWindow) => {
    const lines = scriptLines(build('/tmp/project', singleTab))
    const tellIndex = lines.findIndex((line) => line.startsWith('tell application'))
    const makesWindowIndex = lines.indexOf(makesWindow)
    expect(lines[tellIndex + 1]).toBe('launch')
    expect(makesWindowIndex).toBeGreaterThan(tellIndex)
    expect(lines.indexOf('activate')).toBeGreaterThan(makesWindowIndex)
    expect(lines.filter((line) => line === 'activate')).toHaveLength(1)
  })

  it('Ghostty launches without a default window and hands the focus back (#274)', () => {
    const lines = scriptLines(ghosttyOsascriptArgs('/tmp/project', singleTab, 'window-42'))
    const tellIndex = lines.indexOf('tell application "Ghostty"')
    expect(lines[tellIndex + 1]).toBe('launch')
    const handFocusBack = 'if application "Ghostty" is frontmost then tell application previousFrontmostApp to activate'
    expect(lines[1]).toBe('set previousFrontmostApp to (path to frontmost application as text)')
    expect(lines.indexOf(handFocusBack)).toBeGreaterThan(lines.lastIndexOf('end tell'))
    expect(lines.filter((line) => /\bactivate\b/.test(line))).toEqual(['activate window previousWindow', handFocusBack])
  })

  it('Ghostty puts the user back on their own tab when it was already frontmost (#274)', () => {
    const lines = scriptLines(ghosttyOsascriptArgs('/tmp/project', singleTab))
    const rememberIndex = lines.indexOf('set previousTab to selected tab of previousWindow')
    const lastNewTabIndex = lines.lastIndexOf('set newTab to new tab in targetWindow with configuration surfaceConfig')
    expect(rememberIndex).toBeGreaterThan(-1)
    expect(rememberIndex).toBeLessThan(lastNewTabIndex)
    expect(lines.indexOf('select tab previousTab')).toBeGreaterThan(lastNewTabIndex)
  })
})

// Titles ride argv beside their commands; a hostile one must never reach script
// text or shift a command into the title slot.
describe('tab titles', () => {
  const HOSTILE_TITLE = `#33 it's "$HOME" \`id\` \\ 🚀 % \u001b]0;pwn\u0007 'x'`
  const titledTabs: TerminalTab[] = [
    { command: 'claude one', title: HOSTILE_TITLE },
    { command: 'claude two', title: '#34 Second' }
  ]

  it('Warp sets the tab title and round-trips a hostile one', () => {
    const toml = warpTabConfigToml('/tmp/project', titledTabs[0])
    const titleLine = toml.split('\n').find((line) => line.startsWith('title = '))
    expect(JSON.parse(titleLine!.slice('title = '.length))).toBe(HOSTILE_TITLE)
  })

  it('Warp emits no title line for an untitled tab', () => {
    expect(warpTabConfigToml('/tmp/project', { command: 'claude one' })).not.toContain('title =')
  })

  it('Terminal pairs each command with its title, in order', () => {
    const args = terminalOsascriptArgs('/tmp/project', titledTabs)
    expect(argvAfterSeparator(args)).toEqual([
      `cd '/tmp/project' && claude one; exit 0`,
      HOSTILE_TITLE,
      `cd '/tmp/project' && claude two; exit 0`,
      '#34 Second'
    ])
    expect(args).toContain('set custom title of item i of openedTabs to tabTitle')
  })

  it('iTerm2 pairs each command with its title, in order', () => {
    const args = itermOsascriptArgs('/tmp/project', titledTabs)
    expect(argvAfterSeparator(args)).toEqual([
      `cd '/tmp/project' && claude one; exit 0`,
      HOSTILE_TITLE,
      `cd '/tmp/project' && claude two; exit 0`,
      '#34 Second'
    ])
    expect(args).toContain('set name of item i of tabSessions to tabTitle')
  })

  it('Ghostty pairs each command with its title after the directory', () => {
    const args = ghosttyOsascriptArgs('/tmp/project', titledTabs)
    expect(argvAfterSeparator(args)).toEqual(['/tmp/project', '', 'claude one; exit 0', HOSTILE_TITLE, 'claude two; exit 0', '#34 Second'])
    expect(args).toContain('set «class GTno» of newTab to tabTitle')
  })

  it.each([
    ['Terminal', terminalOsascriptArgs],
    ['iTerm2', itermOsascriptArgs],
    ['Ghostty', ghosttyOsascriptArgs]
  ])('%s never puts a title into the script text, and only sets it inside try', (_name, build) => {
    const args = build('/tmp/project', titledTabs)
    const lines = scriptLines(args)
    expect(lines.some((line) => line.includes('pwn') || line.includes('Second'))).toBe(false)
    const setterIndex = lines.findIndex((line) => line.includes('to tabTitle'))
    expect(lines[setterIndex - 1]).toBe('try')
  })
})

describe('orchestratorTab', () => {
  const valid = { command: "claude 'watch'", title: 'AUTORUN-ORCHESTRATOR-IN-DEV' }

  it('passes a run without an orchestrator', () => {
    expect(orchestratorTab(undefined)).toBeUndefined()
  })

  it('keeps a well-formed orchestrator', () => {
    expect(orchestratorTab(valid)).toEqual(valid)
  })

  it.each([
    ['null', null],
    ['a string', 'claude'],
    ['a missing command', { title: valid.title }],
    ['an empty command', { ...valid, command: '' }],
    ['a non-string command', { ...valid, command: 7 }],
    ['a missing title', { command: valid.command }],
    ['a title with an escape sequence', { ...valid, title: 'AUTORUN\u001b]0;pwn\u0007' }],
    ['an oversized title', { ...valid, title: 'A'.repeat(201) }]
  ])('rejects %s', (_label, payload) => {
    expect(() => orchestratorTab(payload)).toThrow('Invalid Auto Run orchestrator.')
  })
})

describe('tab liveness', () => {
  it('builds a read-only Terminal listing, checking it is running before telling it anything', () => {
    const lines = (tabTitlesOsascriptArgs('terminal') ?? []).filter((arg) => arg !== '-e')
    expect(lines[0]).toBe('if application "Terminal" is not running then return ""')
    expect(lines).toContain('set end of titles to custom title of t')
    expect(lines.join('\n')).not.toMatch(/activate|launch|close|keystroke/)
  })

  it('lists Ghostty tab names and iTerm2 session names', () => {
    const ghosttyLines = (tabTitlesOsascriptArgs('ghostty') ?? []).filter((arg) => arg !== '-e')
    const itermLines = (tabTitlesOsascriptArgs('iterm2') ?? []).filter((arg) => arg !== '-e')
    expect(ghosttyLines).toContain('set end of titles to name of t')
    expect(itermLines).toContain('set end of titles to name of s')
  })

  it('treats a missing title as gone only in Terminal, where the agent cannot rename the tab', () => {
    expect(tabLiveness(['a'], ['a', 'b'], missingTitleMeansGone('terminal'))).toEqual(['alive', 'gone'])
    expect(tabLiveness(['a'], ['a', 'b'], missingTitleMeansGone('ghostty'))).toEqual(['alive', 'unknown'])
    expect(tabLiveness(['a'], ['a', 'b'], missingTitleMeansGone('iterm2'))).toEqual(['alive', 'unknown'])
  })

  it('has no listing for Warp or an unknown id', () => {
    expect(tabTitlesOsascriptArgs('warp')).toBeUndefined()
    expect(tabTitlesOsascriptArgs('constructor')).toBeUndefined()
  })

  it('matches whole titles, and says unknown when there is no listing', () => {
    expect(tabLiveness(['#7 Add the thing', '#8 Other'], ['#7 Add the thing', '#7 Add'])).toEqual(['alive', 'gone'])
    expect(tabLiveness(undefined, ['#7 Add the thing'])).toEqual(['unknown'])
  })
})

describe('focusTabOsascriptArgs', () => {
  const hostileTitle = `273 "quoted" \\ it's 🚀 · end tell`
  const scriptLinesOf = (args: string[]) => args.slice(0, args.indexOf('--')).filter((arg) => arg !== '-e')

  it.each([
    ['terminal', 'Terminal', ['set selected of t to true', 'set miniaturized of w to false', 'set index of w to 1']],
    ['ghostty', 'Ghostty', ['if «class GTno» of t is wantedTitle then', 'focus (focused terminal of matchedTab)']],
    ['iterm2', 'iTerm', ['select t', 'select s', 'set miniaturized of w to false', 'set index of w to 1']]
  ])('focuses a %s tab by exact title without launching the app', (targetId, appName, focusVerbs) => {
    const args = focusTabOsascriptArgs(targetId, hostileTitle) ?? []
    const scriptLines = scriptLinesOf(args)
    expect(scriptLines[1]).toBe(`if application "${appName}" is not running then return "not-found"`)
    expect(scriptLines).toEqual(expect.arrayContaining([...focusVerbs, 'activate', 'considering case', 'set wantedTitle to item 1 of argv']))
    expect(args.slice(args.indexOf('--') + 1)).toEqual([hostileTitle])
  })

  it('focuses the Ghostty tab through an id reference that survives window reordering, then activates the app', () => {
    const scriptLines = scriptLinesOf(focusTabOsascriptArgs('ghostty', hostileTitle) ?? [])
    const dereferenceIndex = scriptLines.indexOf('set matchedTab to contents of t')
    const focusIndex = scriptLines.indexOf('focus (focused terminal of matchedTab)')
    const activateIndex = scriptLines.indexOf('activate')
    expect(dereferenceIndex).toBeGreaterThan(-1)
    expect(focusIndex).toBeGreaterThan(dereferenceIndex)
    expect(activateIndex).toBeGreaterThan(focusIndex)
    expect(scriptLines.some((line) => /\b(select tab|activate window)\b/.test(line))).toBe(false)
  })

  it('keeps the title out of the script text', () => {
    const scriptText = scriptLinesOf(focusTabOsascriptArgs('ghostty', hostileTitle) ?? []).join('\n')
    expect(scriptText).not.toContain('quoted')
  })

  it('has no script for Warp or an unknown id', () => {
    expect(focusTabOsascriptArgs('warp', 't')).toBeUndefined()
    expect(focusTabOsascriptArgs('constructor', 't')).toBeUndefined()
  })
})
