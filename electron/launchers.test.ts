import { describe, expect, it } from 'vitest'

import { createGhosttyLauncher, ghosttyWindowKey } from './launchers.js'
import { orchestratorTabTitle } from '../src/shared/orchestrator.js'
import type { TerminalTab } from '../src/shared/projectTypes.js'

const ticketTab: TerminalTab = { command: 'claude ticket', title: '274-In-Development-Windows' }
const orchestratorTab: TerminalTab = { command: 'claude watch', title: orchestratorTabTitle({ name: 'In Development' }, '/repo') }

const argvAfterSeparator = (args: string[]) => args.slice(args.indexOf('--') + 1)
const reusedWindowIdOf = (args: string[]) => argvAfterSeparator(args)[1]
const commandsOf = (args: string[]) => argvAfterSeparator(args).filter((_value, index) => index >= 2 && index % 2 === 0)

const fakeGhostty = (initialSpaceId: number | null = 7) => {
  const launches: string[][] = []
  let spaceId = initialSpaceId
  let windowsOpened = 0
  const launch = createGhosttyLauncher({
    readActiveSpaceId: async () => spaceId,
    runOsascript: async (args) => {
      launches.push(args)
      const reusedWindowId = reusedWindowIdOf(args)
      if (reusedWindowId) return reusedWindowId
      windowsOpened += 1
      return `window-${windowsOpened}`
    }
  })
  const switchSpace = (nextSpaceId: number | null) => {
    spaceId = nextSpaceId
  }
  return { launch, launches, switchSpace }
}

describe('ghosttyWindowKey', () => {
  it('keys a window by project, Space and role', () => {
    expect(ghosttyWindowKey('/repo', 7, 'ticket')).toBe('/repo|7|ticket')
    expect(ghosttyWindowKey('/repo', 7, 'orchestrator')).toBe('/repo|7|orchestrator')
  })

  it('keys an unreadable Space as none', () => {
    expect(ghosttyWindowKey('/repo', null, 'ticket')).toBe('/repo|none|ticket')
  })
})

describe('createGhosttyLauncher', () => {
  it('opens ticket and orchestrator tabs of one launch in separate windows', async () => {
    const ghostty = fakeGhostty()
    await ghostty.launch('/repo', [ticketTab, orchestratorTab])
    expect(ghostty.launches).toHaveLength(2)
    expect(commandsOf(ghostty.launches[0])).toEqual(['claude ticket; exit 0'])
    expect(commandsOf(ghostty.launches[1])).toEqual(['claude watch; exit 0'])
    expect(ghostty.launches.map(reusedWindowIdOf)).toEqual(['', ''])
  })

  it('reuses each role window for the same project and Space', async () => {
    const ghostty = fakeGhostty()
    await ghostty.launch('/repo', [ticketTab, orchestratorTab])
    await ghostty.launch('/repo', [ticketTab, orchestratorTab])
    expect(ghostty.launches.slice(2).map(reusedWindowIdOf)).toEqual(['window-1', 'window-2'])
  })

  it('opens new windows for another project', async () => {
    const ghostty = fakeGhostty()
    await ghostty.launch('/repo', [ticketTab])
    await ghostty.launch('/other', [ticketTab])
    expect(ghostty.launches.map(reusedWindowIdOf)).toEqual(['', ''])
  })

  it('opens new windows on another Space and returns to the first pair after', async () => {
    const ghostty = fakeGhostty(7)
    await ghostty.launch('/repo', [ticketTab])
    ghostty.switchSpace(8)
    await ghostty.launch('/repo', [ticketTab])
    ghostty.switchSpace(7)
    await ghostty.launch('/repo', [ticketTab])
    expect(ghostty.launches.map(reusedWindowIdOf)).toEqual(['', '', 'window-1'])
  })

  it('skips the orchestrator run when a launch has only ticket tabs', async () => {
    const ghostty = fakeGhostty()
    await ghostty.launch('/repo', [ticketTab])
    expect(ghostty.launches).toHaveLength(1)
  })

  it('replaces a stored id with the one a fallback window returns', async () => {
    const returnedIds = ['window-1', 'window-9', 'window-9']
    const reusedIds: string[] = []
    const launch = createGhosttyLauncher({
      readActiveSpaceId: async () => 7,
      runOsascript: async (args) => {
        reusedIds.push(reusedWindowIdOf(args))
        return returnedIds.shift() ?? ''
      }
    })
    await launch('/repo', [ticketTab])
    await launch('/repo', [ticketTab])
    await launch('/repo', [ticketTab])
    expect(reusedIds).toEqual(['', 'window-1', 'window-9'])
  })

  it('keeps launching after a failed launch', async () => {
    let calls = 0
    const launch = createGhosttyLauncher({
      readActiveSpaceId: async () => 7,
      runOsascript: async () => {
        calls += 1
        if (calls === 1) throw new Error('osascript failed')
        return 'window-1'
      }
    })
    await expect(launch('/repo', [ticketTab])).rejects.toThrow('osascript failed')
    await expect(launch('/repo', [ticketTab])).resolves.toBeUndefined()
  })
})
